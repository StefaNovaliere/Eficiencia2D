// ============================================================================
// Assembly guide — construcción en el FRONT desde la topología.
//
// El backend genera la guía sólo dentro del ZIP de /api/generate; no hay
// endpoint de preview (da 404). Acá armamos la misma estructura
// (`AssemblyPreviewData`) a partir de la topología que el front ya tiene
// (grupos + placements + faces), para previsualizar el instructivo sin depender
// del backend. La geometría 3D la resuelve el lift (placements → #2, o caras
// originales → #1) en `assembly-sequence.ts`.
// ============================================================================

import type { Phase1Result } from "./pipeline";
import type { GeometryGroup, FaceCategory } from "./group-classifier";
import type { Face3D, Vec3 } from "./types";
import type { NestingPlacement } from "./final-pieces";
import { getEffectiveCategory } from "./discard-by-area";
import type {
  AssemblyPanel,
  AssemblyPreviewData,
  AssemblySequenceStep,
} from "@/services/api";

/**
 * Etiqueta estable de una pieza (grupo). La usan tanto este builder como el
 * `AssemblyLiftContext` para que el join etiqueta→grupo sea consistente.
 */
export function groupLabel(
  group: GeometryGroup,
  panelIdByGroup?: Record<number, string>,
): string {
  const fromBackend = panelIdByGroup?.[group.id];
  if (fromBackend && String(fromBackend).trim()) return String(fromBackend).trim();
  if (group.label && group.label.trim()) return group.label.trim();
  return `P${group.id}`;
}

export interface BuildAssemblyOptions {
  overrides?: Map<number, FaceCategory>;
  /**
   * Área de MATERIAL por id de grupo (`area_m2` del nesting). `group.totalArea`
   * suma las caras de la malla: en un sólido cuenta las dos pieles, y una losa
   * con cielorraso 21 cm más abajo sumaba las dos superficies. Eso hacía que dos
   * losas parecidas se mostraran con casi 10 m² de diferencia.
   */
  areaByGroupId?: Map<number, number>;
  /**
   * Set de corte de `/nesting-preview`. Cuando está, la guía lista EXACTAMENTE
   * esas piezas, con las medidas y el área de la plancha: un grupo que la
   * topología no descarta pero que no se corta no tiene nada que armar.
   */
  setDeCorte?: Map<number, NestingPlacement>;
}

/** Bounding del grupo en el plano de la pieza (ancho horizontal × alto vertical). */
function groupSize(group: GeometryGroup, faces: Face3D[]): { width: number; height: number } {
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (const fi of group.faceIndices) {
    const f = faces[fi];
    if (!f) continue;
    for (const v of f.vertices) {
      minX = Math.min(minX, v.x); maxX = Math.max(maxX, v.x);
      minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y);
      minZ = Math.min(minZ, v.z); maxZ = Math.max(maxZ, v.z);
    }
  }
  if (!Number.isFinite(minX)) return { width: 0, height: 0 };
  const dx = maxX - minX, dy = maxY - minY, dz = maxZ - minZ;
  // Alto = extensión vertical (Y); ancho = la mayor extensión horizontal.
  return { width: Math.max(dx, dz), height: dy };
}

/** Bucket de orientación de un muro según su normal horizontal dominante. */
function wallOrientation(normal: Vec3): { key: string; label: string } {
  if (Math.abs(normal.x) >= Math.abs(normal.z)) {
    return normal.x >= 0
      ? { key: "east", label: "Muros (Este)" }
      : { key: "west", label: "Muros (Oeste)" };
  }
  return normal.z >= 0
    ? { key: "north", label: "Muros (Norte)" }
    : { key: "south", label: "Muros (Sur)" };
}

/** Categoría de una pieza del set de corte: la que trae; si no, la local. */
function categoriaDeCorte(
  corte: NestingPlacement,
  local: FaceCategory,
): Exclude<FaceCategory, "discard"> {
  if (corte.category === "wall" || corte.category === "floor") return corte.category;
  // §7.16: peldaños y descansos van acostados; las zancas, paradas.
  if (corte.category === "escalera") return Math.abs(corte.normal.y) > 0.5 ? "floor" : "wall";
  return local === "floor" ? "floor" : "wall";
}

/** Centro del rectángulo del marco de un placement, en el mundo. */
export function centroDePlacement(pl: NestingPlacement): Vec3 {
  const u = pl.widthM / 2;
  const v = pl.heightM / 2;
  return {
    x: pl.origin.x + pl.uAxis.x * u + pl.vAxis.x * v,
    y: pl.origin.y + pl.uAxis.y * u + pl.vAxis.y * v,
    z: pl.origin.z + pl.uAxis.z * u + pl.vAxis.z * v,
  };
}

/**
 * Construye la guía de armado desde la topología (sin llamar al backend).
 * `placement.widthM/heightM` se prefiere para las dimensiones; si no hay
 * placement, se calcula del bounding de las caras del grupo.
 */
export function buildAssemblyGuideFromTopology(
  phase1: Phase1Result,
  opts: BuildAssemblyOptions = {},
): AssemblyPreviewData {
  const { overrides, areaByGroupId, setDeCorte } = opts;
  const placements = phase1.placements;

  const panels: AssemblyPanel[] = [];
  const floorIds: string[] = [];
  const wallBuckets = new Map<string, { label: string; ids: string[] }>();

  const deEscalera: string[] = [];
  const agregar = (panel: AssemblyPanel, escalera = false) => {
    panels.push(panel);
    if (escalera) {
      deEscalera.push(panel.id);
    } else if (panel.category === "floor") {
      floorIds.push(panel.id);
    } else {
      const bucket = wallOrientation(panel.normal);
      const entry = wallBuckets.get(bucket.key) ?? { label: bucket.label, ids: [] };
      entry.ids.push(panel.id);
      wallBuckets.set(bucket.key, entry);
    }
  };

  const conGrupo = new Set<number>();
  for (const group of phase1.groups) {
    conGrupo.add(group.id);
    const corte = setDeCorte?.get(group.id);
    // Con set de corte, ÉL decide qué piezas hay (CONTRATO_verificacion §0.3):
    // lo que está en `placements` se dibuja; lo que no, o está dentro de otra
    // pieza (`absorbed_groups`) o no se corta. La categoría local sólo decide
    // cuando no hay set de corte.
    if (setDeCorte && !corte) continue;
    const local = getEffectiveCategory(group, overrides);
    const category = corte ? categoriaDeCorte(corte, local) : local;
    if (category === "discard") continue;

    const label = groupLabel(group, phase1.panelIdByGroup);
    const placement = corte ?? placements?.[group.id];
    const size = placement
      ? { width: placement.widthM, height: placement.heightM }
      : groupSize(group, phase1.faces);

    agregar({
      id: label,
      category,
      source_group_id: group.id,
      width_m: size.width,
      height_m: size.height,
      area_m2:
        (corte && corte.areaM2 > 0 ? corte.areaM2 : undefined) ??
        areaByGroupId?.get(group.id) ??
        group.totalArea,
      centroid: group.centroid,
      normal: group.representativeNormal,
      label,
    });
  }

  // Piezas del set de corte cuyo grupo no figura en la topología que tiene el
  // front (quedó atrás de una fusión, por ejemplo). Se cortan, así que van: el
  // placement trae todo lo necesario para ubicarlas y nombrarlas.
  for (const [groupId, corte] of setDeCorte ?? []) {
    if (conGrupo.has(groupId)) continue;
    const label = corte.panelId || `G${groupId}`;
    agregar({
      id: label,
      category: categoriaDeCorte(corte, "wall"),
      source_group_id: groupId,
      width_m: corte.widthM,
      height_m: corte.heightM,
      area_m2: corte.areaM2 > 0 ? corte.areaM2 : corte.widthM * corte.heightM,
      centroid: centroDePlacement(corte),
      normal: corte.normal,
      label,
    }, corte.category === "escalera");
  }

  // Elevations (vista "Por cara" del panel lateral): pisos + muros por orientación.
  const elevations: AssemblyPreviewData["elevations"] = {};
  if (floorIds.length > 0) elevations["floor"] = { label: "Pisos", panel_ids: floorIds };
  for (const [key, bucket] of wallBuckets) {
    if (bucket.ids.length > 0) elevations[key] = { label: bucket.label, panel_ids: bucket.ids };
  }

  if (deEscalera.length > 0) elevations["escaleras"] = { label: "Escaleras", panel_ids: deEscalera };

  // Pasos: orden del backend (`assembly_steps`) si viene; si no, fallback front
  // (pisos primero, luego muros por orientación).
  const validLabels = new Set(panels.map((p) => p.id));
  const steps =
    stepsFromAssemblySteps(phase1, overrides, validLabels) ??
    stepsFromBuckets(floorIds, wallBuckets);

  const escaleras = new Set(deEscalera);
  const wallCount = panels.filter((p) => p.category === "wall" && !escaleras.has(p.id)).length;
  const floorCount = panels.filter((p) => p.category === "floor" && !escaleras.has(p.id)).length;

  return {
    panels,
    elevations,
    steps: steps.length > 0 ? steps : undefined,
    sequencePieces: undefined,
    viewerSchema: undefined,
    totals: {
      wall_count: wallCount,
      floor_count: floorCount,
      total_panels: panels.length,
    },
  };
}

function pieceStepTitle(
  category: FaceCategory,
  label: string,
  multiLevel: boolean,
  level: number,
  techo = false,
): string {
  const kind = category === "floor" ? "Piso" : techo ? "Techo" : "Muro";
  return multiLevel ? `Nivel ${level} · ${kind} ${label}` : `${kind} ${label}`;
}

/**
 * Pasos a partir del orden del backend (`assembly_steps`): un paso por pieza,
 * en el orden dado (piso base → paredes → siguiente nivel). Devuelve null si no
 * hay `assembly_steps`.
 */
export function stepsFromAssemblySteps(
  phase1: Phase1Result,
  overrides: Map<number, FaceCategory> | undefined,
  validLabels: Set<string>,
  /** Área de material del nesting; sin ella se ordena por el área de la malla. */
  areaByGroupId?: Map<number, number>,
): AssemblySequenceStep[] | null {
  const entries = phase1.assemblySteps;
  if (!entries || entries.length === 0) return null;

  const groupById = new Map(phase1.groups.map((g) => [g.id, g]));
  const sorted = [...entries].sort((a, b) => a.step - b.step);
  const multiLevel = new Set(entries.map((e) => e.level)).size > 1;

  // Piezas elegibles en el orden de `assembly_steps` (piso base → paredes →
  // siguiente nivel). Se conserva ese orden como desempate del reordenamiento.
  const placed = new Set<string>();
  type Eligible = {
    groupId: number;
    level: number;
    category: FaceCategory;
    label: string;
    area: number;
    techo: boolean;
  };
  const eligible: Eligible[] = [];
  for (const e of sorted) {
    const group = groupById.get(e.groupId);
    if (!group) continue;
    const category = getEffectiveCategory(group, overrides);
    if (category === "discard") continue;
    const label = groupLabel(group, phase1.panelIdByGroup);
    if (!validLabels.has(label) || placed.has(label)) continue;
    placed.add(label);
    eligible.push({
      groupId: group.id,
      level: e.level,
      category,
      label,
      area: areaByGroupId?.get(group.id) ?? group.totalArea,
      techo: esTechoInclinado(category, group.representativeNormal),
    });
  }

  // Dentro del flujo abajo→arriba (por nivel, pisos primero), armar del
  // componente más grande al más chico: así cada pared aparece antes que sus
  // aberturas (piezas chicas). El sort es estable → ante empate se mantiene el
  // orden original de `assembly_steps`.
  // A5: un faldón de techo (pieza inclinada) va DESPUÉS de los muros de su
  // nivel, que lo sostienen. Antes, por ser la pieza más grande, se colocaba
  // flotando en medio de los muros. El backend ya lo pone último.
  const catRank = (e: Eligible) => (e.category === "floor" ? 0 : e.techo ? 2 : 1);
  eligible.sort(
    (a, b) =>
      a.level - b.level || catRank(a) - catRank(b) || b.area - a.area,
  );

  // Armado ENCADENADO: cada pared debe quedar en contacto con otra pared ya
  // colocada (no sólo compartir piso). Grafo de adyacencia SÓLO pared-pared, a
  // partir de los contactos que ya trae el backend (joints / wallWallJoints). Si
  // no hay datos de contacto, el grafo queda vacío ⇒ orden = area-desc (actual).
  const ordered = chainWallsByContact(eligible, phase1);

  const steps: AssemblySequenceStep[] = ordered.map((p) => ({
    title: pieceStepTitle(p.category, p.label, multiLevel, p.level, p.techo),
    description: `Colocá la pieza ${p.label}.`,
    panel_ids: [p.label],
  }));

  // Si ningún paso del backend matcheó con las piezas visibles, no aplica
  // (evita reordenar por orden de panel). El caller cae a su fallback.
  if (placed.size === 0) return null;

  // Piezas no referenciadas por assembly_steps → un paso cada una al final.
  for (const label of validLabels) {
    if (placed.has(label)) continue;
    placed.add(label);
    steps.push({ title: `Pieza ${label}`, description: `Colocá la pieza ${label}.`, panel_ids: [label] });
  }

  return steps.length > 0 ? steps : null;
}

type ChainItem = {
  groupId: number;
  level: number;
  category: FaceCategory;
  area: number;
  label: string;
  /** Faldón de techo: va después de todos los muros de su nivel. */
  techo?: boolean;
};

/**
 * Una pieza que no es piso y está inclinada (ni vertical ni horizontal): un
 * faldón de techo. Sólo se usa para el ORDEN del paso a paso.
 */
export function esTechoInclinado(category: FaceCategory, normal: { y: number } | null | undefined): boolean {
  if (category === "floor" || !normal) return false;
  const ny = Math.abs(normal.y);
  return ny > 0.25 && ny < 0.97;
}

/**
 * Reordena las PAREDES para que el armado quede ENCADENADO: cada pared debe
 * quedar en contacto con otra pared ya colocada (no sólo compartir piso).
 * Conserva el flujo abajo→arriba (por nivel), los pisos primero, y el área como
 * prioridad (semilla y desempate). El grafo de adyacencia usa SÓLO contactos
 * pared-pared (`joints`/`wallWallJoints` del backend, excluyendo pisos). Si no
 * hay datos de contacto, devuelve `eligible` tal cual (= orden area-desc actual).
 */
function chainWallsByContact<T extends ChainItem>(eligible: T[], phase1: Phase1Result): T[] {
  const wallIds = new Set(
    eligible.filter((e) => e.category !== "floor").map((e) => e.groupId),
  );
  if (wallIds.size === 0) return eligible;

  const adj = new Map<number, Set<number>>();
  const ensure = (k: number): Set<number> => {
    let s = adj.get(k);
    if (!s) {
      s = new Set();
      adj.set(k, s);
    }
    return s;
  };
  const addEdge = (a: number, b: number) => {
    if (a === b || !wallIds.has(a) || !wallIds.has(b)) return;
    ensure(a).add(b);
    ensure(b).add(a);
  };
  for (const j of phase1.joints ?? []) addEdge(j.groupA, j.groupB);
  for (const j of phase1.wallWallJoints ?? []) addEdge(j.groupA, j.groupB);
  if (adj.size === 0) return eligible; // sin contactos pared-pared → orden actual

  // Niveles en orden ascendente (eligible ya viene ordenado por nivel).
  const levels: number[] = [];
  for (const e of eligible) if (!levels.includes(e.level)) levels.push(e.level);

  // `placedGroups` es GLOBAL: una pared de un nivel puede encadenarse con una
  // pared de un nivel inferior ya colocada.
  const placedGroups = new Set<number>();
  const out: T[] = [];
  for (const lvl of levels) {
    const inLvl = eligible.filter((e) => e.level === lvl);
    // Pisos primero (en su orden area-desc), como base del nivel.
    for (const f of inLvl.filter((e) => e.category === "floor")) {
      out.push(f);
      placedGroups.add(f.groupId);
    }
    // Paredes: greedy encadenado — la mayor de las que tocan lo ya colocado; si
    // ninguna toca, se siembra con la mayor restante (`remaining` es area-desc).
    const remaining = inLvl.filter((e) => e.category !== "floor");
    const toca = (w: T) => {
      const nb = adj.get(w.groupId);
      if (!nb) return false;
      for (const other of nb) if (placedGroups.has(other)) return true;
      return false;
    };
    while (remaining.length > 0) {
      // Primero los muros (encadenados); los faldones de techo, al final.
      let idx = remaining.findIndex((w) => !w.techo && toca(w));
      if (idx === -1) idx = remaining.findIndex((w) => !w.techo);
      if (idx === -1) idx = remaining.findIndex((w) => toca(w));
      if (idx === -1) idx = 0;
      const [w] = remaining.splice(idx, 1);
      out.push(w);
      placedGroups.add(w.groupId);
    }
  }
  return out;
}

/** Fallback front: pisos primero, luego muros agrupados por orientación. */
function stepsFromBuckets(
  floorIds: string[],
  wallBuckets: Map<string, { label: string; ids: string[] }>,
): AssemblySequenceStep[] {
  const steps: AssemblySequenceStep[] = [];
  if (floorIds.length > 0) {
    steps.push({
      title: "Base / Pisos",
      description: "Colocá las piezas de piso como base del armado.",
      panel_ids: floorIds,
    });
  }
  for (const bucket of wallBuckets.values()) {
    if (bucket.ids.length === 0) continue;
    steps.push({
      title: bucket.label,
      description: `Levantá ${bucket.ids.length} ${bucket.ids.length === 1 ? "muro" : "muros"} de esta cara.`,
      panel_ids: bucket.ids,
    });
  }
  return steps;
}
