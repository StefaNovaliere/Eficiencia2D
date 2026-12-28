import type { Face3D, Vec3 } from "./types";
import type { PlateJoint } from "./pipeline";
import {
  liftFaces,
  liftFinalPiece,
  liftOutline,
  liftPiece,
  buildSlots,
  type LiftedPieceGeometry,
} from "./assembly-lift";
import type { FinalPiece, NestingPlacement } from "./final-pieces";
import type { NestingPanel } from "./sheet-nester";
import { computeSupportMarks3D } from "./support-marks";
import type {
  AssemblyPanel,
  AssemblyPreviewData,
  AssemblySequencePiecePayload,
} from "@/services/api";
import type { GeometryGroup } from "./group-classifier";
import {
  applyYieldClipsToPositions,
  type YieldClipSpec,
} from "./wall-yield-clip";
import {
  faceNormalFromPositions,
  orientOutwardNormal,
} from "./assembly-slab";

/**
 * Contexto del instructivo 3D:
 *  - CUERPO: malla del grupo (`liftFaces`) como en /review, engrosada hacia
 *    ADENTRO con espesor MDF (cantos exteriores fijos).
 *  - ENCUENTROS: la pared que cede se acorta contra el slab de la que manda
 *    (`yieldClips` desde wall_wall_decisions).
 *  - ENCASTRES / marcas de apoyo: overlay desde `plate_joints` del nesting.
 */
export interface AssemblyLiftContext {
  /** etiqueta de panel (A1, B2…) → id de grupo. */
  labelToGroupId: Map<string, number>;
  /** Caras originales del modelo (mismo espacio que el visor de review). */
  faces: Face3D[];
  /** etiqueta → índices de cara del grupo (cuerpo de la pieza). */
  faceIndicesByLabel: Map<string, number[]>;
  /** Encastres por id de grupo que los RECIBE (`cut_id`). */
  plateJointsByGroupId?: Map<number, PlateJoint[]>;
  /** Normal del plano de cada grupo (para orientar las ranuras). */
  normalByGroupId?: Map<number, Vec3>;
  /** Centroide de cada grupo — orienta la marca de apoyo hacia la CARA INTERIOR. */
  centroidByGroupId?: Map<number, Vec3>;
  /** Grupos por id (para clips de cesión). */
  groupById?: Map<number, GeometryGroup>;
  /** Clips: acortar paredes que ceden en encuentros pared-pared. */
  yieldClips?: YieldClipSpec[];
  /** Centroide del modelo — orienta el engrosado hacia afuera. */
  buildingCentroid?: Vec3;
  /**
   * Piezas FINALES por etiqueta (`final_pieces` de `/nesting-preview`). Cuando
   * están, son la fuente del instructivo: traen el contorno ya recortado, así
   * que las piezas no se pisan donde el encastre ya las resolvió. Sin ellas se
   * cae al camino viejo (caras originales del modelo, sin recortar).
   */
  finalPieceById?: Map<string, FinalPiece>;
  /**
   * Marcos YA RECORTADOS por el ensamble (`placements` de `/nesting-preview`),
   * por id de grupo. Combinados con el contorno de la plancha dan la pieza real.
   * Es la ruta que se usa cuando el backend no manda `final_pieces`.
   */
  nestingPlacementByGroupId?: Map<number, NestingPlacement>;
  /** Contorno de corte por etiqueta, tomado de las planchas del nesting. */
  nestingPanelByLabel?: Map<string, NestingPanel>;
}

/** One assembly step from the backend JSON. */
export interface AssemblySequenceStep {
  title: string;
  description: string;
  panel_ids: string[];
  camera_focus?: Vec3;
}

/**
 * De cuál de las fuentes salió la geometría de una pieza. El instructivo tiene
 * una cadena de respaldos y cada eslabón explica un síntoma distinto, así que
 * sin este dato no se puede diagnosticar una pieza mal dibujada:
 *
 *  - `outline`     contorno de corte del placement — la buena.
 *  - `panel`       marco recortado + aristas del panel de plancha.
 *  - `finalPiece`  `final_pieces` de `/nesting-preview`.
 *  - `faces`       malla CRUDA del modelo, sin recortar: mismas medidas que la
 *                  proyección, no las que se cortan.
 *  - `box`         ni siquiera eso: caja alineada a los ejes, rotación cero.
 */
export type LiftSource = "outline" | "panel" | "finalPiece" | "faces" | "box";

/** A single piece placed during the interactive assembly sequence. */
export interface AssemblySequencePiece {
  id: string;
  stepIndex: number;
  kind?: "oriented_box" | string;
  position: Vec3;
  /** Euler XYZ radians (Three.js). */
  rotation: Vec3;
  normal: Vec3;
  width_m: number;
  height_m: number;
  depth_m: number;
  category: string;
  color?: string;
  /** Geometría de corte lifteada a 3D (instructivo #2). Si está, el visor la
   *  dibuja en lugar de una caja. Coordenadas de mundo (metros). */
  lifted?: LiftedPieceGeometry;
  /** La pieza graba sus aberturas (rojo) en vez de cortarlas. */
  isMark?: boolean;
  /** Cuál eslabón de la cadena de respaldos dibujó esta pieza. */
  liftSource?: LiftSource;
  /** `depth_m` vino del backend (`thickness_m` del placement), no del default. */
  depthFromBackend?: boolean;
}

/** Prefer backend `pasos` / `steps`; fall back to elevations. */
export function resolveAssemblySteps(data: AssemblyPreviewData): AssemblySequenceStep[] {
  if (data.steps && data.steps.length > 0) {
    return data.steps.map((s) => ({
      title: s.title,
      description: s.description,
      panel_ids: s.panel_ids,
      camera_focus: s.camera_focus,
    }));
  }

  const elevations = data.elevations ?? {};
  return Object.values(elevations)
    .filter((elev) => (elev.panel_ids ?? []).length > 0)
    .map((elev) => ({
      title: elev.label,
      description: `Colocá las piezas de ${elev.label}.`,
      panel_ids: elev.panel_ids ?? [],
    }));
}

function findSequencePiece(
  pieceById: Map<string, AssemblySequencePiecePayload>,
  panelId: string,
): AssemblySequencePiecePayload | undefined {
  const trimmed = panelId.trim();
  const direct = pieceById.get(trimmed);
  if (direct) return direct;
  const lower = trimmed.toLowerCase();
  for (const [key, piece] of pieceById) {
    if (key.trim().toLowerCase() === lower) return piece;
  }
  return undefined;
}

function payloadToPiece(
  raw: AssemblySequencePiecePayload,
  stepIndex: number,
): AssemblySequencePiece {
  return {
    id: raw.id,
    stepIndex,
    kind: raw.kind,
    position: raw.position,
    rotation: raw.rotation ?? { x: 0, y: 0, z: 0 },
    normal: raw.normal,
    width_m: raw.width_m,
    height_m: raw.height_m,
    depth_m: raw.depth_m,
    category: raw.category,
    color: raw.color,
  };
}

/**
 * Arma la geometría 3D de la pieza con la malla del modelo (como en /review),
 * acorte de cesión en encuentros, y overlays de encastre/apoyo del nesting.
 */
function applyLift(
  piece: AssemblySequencePiece,
  lift: AssemblyLiftContext | undefined,
): AssemblySequencePiece {
  // Sin geometría lifteada el visor dibuja una caja: se marca como tal para que
  // el volcado de diagnóstico distinga "no hay datos" de "salió mal".
  const caja = (p: AssemblySequencePiece): AssemblySequencePiece => ({
    ...p,
    liftSource: "box",
  });
  if (!lift) return caja(piece);
  const label = piece.id.trim();
  const groupId = lift.labelToGroupId.get(label);

  try {
    // Preferir la pieza final: ya viene recortada. El camino de caras originales
    // dibuja el modelo sin recortar, que es lo que hacía que las piezas se
    // superpongan donde el encastre ya las había resuelto.
    let body: LiftedPieceGeometry | null = null;
    // `yaRecortada` marca que el cuerpo ya trae los recortes del ensamble, así
    // que no hay que volver a pasarlo por los clips de cesión.
    let yaRecortada = false;
    let fuente: LiftSource = "box";

    // Primera opción: marco recortado del nesting + contorno de la plancha.
    const nestingPlacement =
      groupId != null ? lift.nestingPlacementByGroupId?.get(groupId) : undefined;
    const nestingPanel = lift.nestingPanelByLabel?.get(label);
    // El contrato consolidado manda el contorno de corte dentro del propio
    // placement: es la fuente más directa, no hay que cruzarla con nada.
    if (nestingPlacement?.outline && nestingPlacement.outline.length > 0) {
      const conContorno = liftOutline(nestingPlacement, nestingPlacement.outline);
      if ((conContorno.positions?.length ?? 0) >= 9) {
        body = conContorno;
        yaRecortada = true;
        fuente = "outline";
      }
    }

    if (!yaRecortada && nestingPlacement && nestingPanel) {
      // NUNCA espejar acá. El espejado del contorno de corte (para que el
      // quemado del láser quede del lado interior) ya viene horneado en el
      // marco: el backend corrió el origen al otro extremo e invirtió u_axis,
      // y la fórmula del contrato es `origin + u·u_axis + v·v_axis`, sin
      // término de espejo. Compensarlo otra vez daría vuelta cada pieza
      // asimétrica sobre su propio eje.
      const recortada = liftPiece({ ...nestingPlacement, mirrored: false }, nestingPanel);
      if ((recortada.positions?.length ?? 0) >= 9) {
        body = recortada;
        yaRecortada = true;
        fuente = "panel";
      }
    }

    // Segunda opción: la pieza final, que trae el contorno ya resuelto.
    if (!yaRecortada) {
      const finalPiece = lift.finalPieceById?.get(label);
      const liftada = finalPiece ? liftFinalPiece(finalPiece) : null;
      if (liftada && (liftada.positions?.length ?? 0) >= 9) {
        body = liftada;
        yaRecortada = true;
        fuente = "finalPiece";
      }
    }

    // Última opción: las caras crudas del modelo, sin recortar.
    if (!yaRecortada) {
      const faceIndices = lift.faceIndicesByLabel.get(label);
      if (!faceIndices || faceIndices.length === 0) return caja(piece);
      const faces = faceIndices.map((i) => lift.faces[i]).filter(Boolean);
      if (faces.length === 0) return caja(piece);
      body = liftFaces(faces);
      fuente = "faces";
    }
    if (!body || (body.positions?.length ?? 0) < 9) return caja(piece);

    let positions = body.positions;
    const group =
      groupId != null && lift.groupById ? lift.groupById.get(groupId) : undefined;
    // Los recortes ya vienen aplicados en la pieza final: volver a clipear acá
    // la recortaría dos veces.
    if (!yaRecortada && groupId != null && group && lift.yieldClips?.length) {
      positions = applyYieldClipsToPositions(
        positions,
        groupId,
        group,
        lift.yieldClips,
      );
    }

    const isWall = group?.category === "wall" || piece.category === "wall";
    const faceN = faceNormalFromPositions(positions);
    const groupN =
      groupId === undefined ? undefined : lift.normalByGroupId?.get(groupId);
    const rawN = faceN ?? groupN ?? piece.normal;
    const facePoint =
      (groupId !== undefined ? lift.centroidByGroupId?.get(groupId) : undefined) ??
      piece.position;
    const building = lift.buildingCentroid ?? facePoint;
    const outwardNormal = isWall
      ? orientOutwardNormal(rawN, facePoint, building)
      : undefined;

    const joints = groupId === undefined ? undefined : lift.plateJointsByGroupId?.get(groupId);
    const normal = groupId === undefined ? undefined : lift.normalByGroupId?.get(groupId);
    const slots = joints && joints.length > 0 && normal ? buildSlots(joints, normal) : [];
    // Sólo los apoyos de verdad. Hoy `plate_joints` trae únicamente ranuras (sin `kind`):
    // pintarlas como apoyo dejaba el botón «Marcas de apoyo» con rayitas que no se veían.
    const apoyos = (joints ?? []).filter((j) => j.kind === "surface");
    const supportMarks =
      apoyos.length > 0 && normal ? computeSupportMarks3D(apoyos, normal, lift.centroidByGroupId) : [];

    return {
      ...piece,
      liftSource: fuente,
      // Espesor propio de la pieza cuando el backend lo manda; si no, el visor
      // aplica el global. `depthFromBackend` es lo que impide que el global lo
      // pise: sin esa marca el espesor por pieza no llegaba nunca a la pantalla.
      ...(nestingPlacement?.thicknessM && nestingPlacement.thicknessM > 0
        ? { depth_m: nestingPlacement.thicknessM, depthFromBackend: true }
        : {}),
      lifted: {
        ...body,
        positions,
        openings: body.openings ?? [],
        // La placa va CENTRADA en el plano medio de la pieza: es el invariante
        // con el que el backend calcula cada recorte y cada ranura (el borde de
        // A queda a media placa del plano medio de B). Engrosarla hacia adentro
        // el espesor entero la corría media placa — 15 cm de edificio a 1:100 —
        // y abría o encimaba cada encuentro. Sólo la malla cruda del modelo,
        // que ya trae la cara exterior, se engrosa hacia adentro.
        inwardSlab: isWall && !yaRecortada,
        outwardNormal,
        slots,
        supportMarks,
      },
    };
  } catch {
    return caja(piece);
  }
}

export function buildAssemblyPieces(
  data: AssemblyPreviewData,
  steps: AssemblySequenceStep[],
  lift?: AssemblyLiftContext,
): AssemblySequencePiece[] {
  return buildAssemblyPiecesRaw(data, steps).map((p) => applyLift(p, lift));
}

function buildAssemblyPiecesRaw(
  data: AssemblyPreviewData,
  steps: AssemblySequenceStep[],
): AssemblySequencePiece[] {
  if (data.sequencePieces && data.sequencePieces.length > 0) {
    const pieceById = new Map<string, AssemblySequencePiecePayload>();
    for (const p of data.sequencePieces) {
      pieceById.set(p.id, p);
    }

    const built: AssemblySequencePiece[] = [];
    const used = new Set<string>();

    for (let stepIndex = 0; stepIndex < steps.length; stepIndex++) {
      for (const panelId of steps[stepIndex].panel_ids) {
        const raw = findSequencePiece(pieceById, panelId);
        if (!raw || used.has(raw.id)) continue;
        used.add(raw.id);
        built.push(payloadToPiece(raw, stepIndex));
      }
    }

    const lastStep = Math.max(0, steps.length - 1);
    for (const raw of data.sequencePieces) {
      if (used.has(raw.id)) continue;
      built.push(payloadToPiece(raw, lastStep));
    }

    if (built.length > 0) return built;

    const stepCount = Math.max(steps.length, 1);
    return data.sequencePieces.map((raw, i) =>
      payloadToPiece(
        raw,
        Math.min(stepCount - 1, Math.floor((i * stepCount) / data.sequencePieces!.length)),
      ),
    );
  }

  // Sin sequencePieces: usar paneles del backend. Es el camino VIVO — la guía
  // que arma el front deja `sequencePieces` en undefined.
  const panelById = new Map((data.panels ?? []).map((p) => [p.id, p]));
  const pieces: AssemblySequencePiece[] = [];
  // Una etiqueta repetida entre pasos dibujaba la misma pieza dos veces, en dos
  // pasos distintos: dos placas superpuestas que además hacen z-fighting. El
  // camino de `sequencePieces` ya se protegía; éste no.
  const used = new Set<string>();

  for (let stepIndex = 0; stepIndex < steps.length; stepIndex++) {
    for (const panelId of steps[stepIndex].panel_ids) {
      const panel = panelById.get(panelId);
      if (!panel || used.has(panel.id)) continue;
      used.add(panel.id);
      pieces.push(panelToPiece(panel, stepIndex));
    }
  }

  return pieces;
}

function panelToPiece(panel: AssemblyPanel, stepIndex: number): AssemblySequencePiece {
  return {
    id: panel.id,
    stepIndex,
    position: panel.centroid,
    rotation: { x: 0, y: 0, z: 0 },
    normal: panel.normal,
    width_m: panel.width_m,
    height_m: panel.height_m,
    depth_m: panel.category === "floor" ? 0.04 : 0.012,
    category: panel.category,
  };
}

function finiteCoord(n: number): number {
  return Number.isFinite(n) ? n : 0;
}

function finiteDim(n: number, min = 0.03): number {
  return Number.isFinite(n) && n > 0 ? n : min;
}

/** Detect mm/cm coords and normalize to metres for Three.js. */
function detectMetreScale(pieces: AssemblySequencePiece[]): number {
  let maxAbs = 0;
  for (const p of pieces) {
    maxAbs = Math.max(
      maxAbs,
      Math.abs(p.position.x),
      Math.abs(p.position.y),
      Math.abs(p.position.z),
      p.width_m,
      p.height_m,
      p.depth_m,
    );
  }
  if (maxAbs > 500) return 0.001;
  if (maxAbs > 50) return 0.01;
  return 1;
}

/** Sanitize positions/dims so R3F never receives NaN (breaks the whole scene). */
export function prepareAssemblyPiecesForRender(
  pieces: AssemblySequencePiece[],
  options?: { viewerSchema?: string },
): AssemblySequencePiece[] {
  if (pieces.length === 0) return pieces;

  const isOrientedBoxV1 = options?.viewerSchema === "oriented_box_v1";
  // Las piezas lifteadas ya vienen en metros de mundo (desde `placements`); no
  // se reescalan, y su `position` (para centrado/cámara) tampoco.
  const hasLift = pieces.some((p) => p.lifted);
  const scale = hasLift || isOrientedBoxV1 ? 1 : detectMetreScale(pieces);

  return pieces.map((p) => ({
    ...p,
    position: {
      x: finiteCoord(p.position.x) * scale,
      y: finiteCoord(p.position.y) * scale,
      z: finiteCoord(p.position.z) * scale,
    },
    rotation: {
      x: finiteCoord(p.rotation?.x ?? 0),
      y: finiteCoord(p.rotation?.y ?? 0),
      z: finiteCoord(p.rotation?.z ?? 0),
    },
    width_m: finiteDim(p.width_m * scale, isOrientedBoxV1 ? 0.012 : 0.03),
    height_m: finiteDim(p.height_m * scale, isOrientedBoxV1 ? 0.012 : 0.03),
    depth_m: finiteDim(p.depth_m * scale, isOrientedBoxV1 ? 0.012 : 0.02),
  }));
}

/** Scene center for orbit target (model-space). */
export function computeSequenceCenter(pieces: AssemblySequencePiece[]): Vec3 {
  if (pieces.length === 0) return { x: 0, y: 0, z: 0 };

  let minX = Infinity,
    minY = Infinity,
    minZ = Infinity;
  let maxX = -Infinity,
    maxY = -Infinity,
    maxZ = -Infinity;

  for (const p of pieces) {
    const x = finiteCoord(p.position.x);
    const y = finiteCoord(p.position.y);
    const z = finiteCoord(p.position.z);
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    minZ = Math.min(minZ, z);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
    maxZ = Math.max(maxZ, z);
  }

  if (!Number.isFinite(minX)) return { x: 0, y: 0, z: 0 };

  return {
    x: (minX + maxX) / 2,
    y: (minY + maxY) / 2,
    z: (minZ + maxZ) / 2,
  };
}

export function computeSequenceDiag(pieces: AssemblySequencePiece[]): number {
  if (pieces.length === 0) return 4;
  let minX = Infinity,
    minY = Infinity,
    minZ = Infinity;
  let maxX = -Infinity,
    maxY = -Infinity,
    maxZ = -Infinity;
  for (const p of pieces) {
    const x = finiteCoord(p.position.x);
    const y = finiteCoord(p.position.y);
    const z = finiteCoord(p.position.z);
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    minZ = Math.min(minZ, z);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
    maxZ = Math.max(maxZ, z);
  }
  if (!Number.isFinite(minX)) return 4;
  return Math.max(
    Math.sqrt((maxX - minX) ** 2 + (maxY - minY) ** 2 + (maxZ - minZ) ** 2),
    1,
  );
}

/**
 * Caja que contiene la maqueta ENTERA, medida sobre la geometría real (los
 * triángulos lifteados) y no sobre los centroides.
 *
 * El visor la usa para centrar la escena y ubicar la cámara. Antes se medía
 * sólo con las piezas visibles en el paso actual y sólo con sus centroides: en
 * el paso 1 (un piso de 17 m) daba 3 m, la cámara arrancaba adentro del piso,
 * y como el centro cambiaba con cada paso toda la maqueta se corría al apretar
 * "Siguiente".
 */
export function computeSequenceBounds(pieces: AssemblySequencePiece[]): {
  center: Vec3;
  diag: number;
} {
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  const add = (x: number, y: number, z: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  };
  for (const p of pieces) {
    const pos = p.lifted?.positions;
    if (pos && pos.length >= 9) {
      for (let i = 0; i + 2 < pos.length; i += 3) add(pos[i], pos[i + 1], pos[i + 2]);
    } else {
      add(p.position.x, p.position.y, p.position.z);
    }
  }
  if (!Number.isFinite(minX)) return { center: { x: 0, y: 0, z: 0 }, diag: 4 };
  return {
    center: { x: (minX + maxX) / 2, y: (minY + maxY) / 2, z: (minZ + maxZ) / 2 },
    diag: Math.max(Math.hypot(maxX - minX, maxY - minY, maxZ - minZ), 1),
  };
}

