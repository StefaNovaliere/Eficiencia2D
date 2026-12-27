// ============================================================================
// Assembly lift — coloca cada pieza de CORTE en su pose 3D real.
//
// El instructivo de armado mostraba cajas primitivas en poses reconstruidas mal
// (un "frankenstein"). Acá, en cambio, "lifteamos" el contorno 2D de corte de
// cada pieza (con sus aberturas) a 3D usando el marco `Placement` que provee el
// backend (`topology.placements`):
//
//     world = origin + u_local·uAxis + v·vAxis        (u_local = widthM − u si mirrored)
//
// Es una transformación lineal pura (sin cálculo geométrico nuevo): el backend
// es dueño de la geometría; acá sólo mapeamos contorno local → mundo y
// triangulamos para dibujar. Reusa el mismo earcut que el visor de /review
// (`THREE.ShapeUtils.triangulateShape`, que admite huecos).
// ============================================================================

import * as THREE from "three";
import { difference } from "polyclip-ts";
import type { Face3D, Vec2, Vec3 } from "./types";
import type { Placement, PlateJoint } from "./pipeline";
import type { FinalPiece } from "./final-pieces";
import type { NestingPanel } from "./sheet-nester";

export interface LiftedPieceGeometry {
  /** Triángulos en coordenadas de mundo (x,y,z planos), listos para BufferGeometry. */
  positions: number[];
  /** Segmentos de las aberturas (huecos) en mundo: [x,y,z, x,y,z, …] para LineSegments. */
  openings: number[];
  /** True si la pieza tiene aberturas (huecos) lifteadas. */
  hasHoles: boolean;
  /**
   * Engrosar hacia ADENTRO (fachada exterior fija). Usado con la malla de
   * /review para no deformar cantos exteriores al aplicar el MDF.
   */
  inwardSlab?: boolean;
  /** Normal hacia AFUERA (para `buildInwardSlab`). */
  outwardNormal?: Vec3;
  /** Triángulos de las ranuras de encastre (overlay v2), en coords de mundo. */
  slots?: number[];
  /** Triángulos del footprint de APOYO (marca roja: dónde se pega un piso/estante). */
  supportMarks?: number[];
}

type Edge = { a: Vec2; b: Vec2; hole?: boolean };
type Ring = Vec2[];

const EPS = 1e-6;
const KEY_DECIMALS = 5;

function key(p: Vec2): string {
  return `${p.x.toFixed(KEY_DECIMALS)},${p.y.toFixed(KEY_DECIMALS)}`;
}

/**
 * Encadena una lista plana de segmentos en anillos cerrados, separando el
 * contorno exterior (`hole=false`) de los huecos (`hole=true`). Los `edges` de
 * un panel de nesting vienen como segmentos sueltos; acá los reconstruimos en
 * loops para poder triangular y dibujar.
 */
export function edgesToRings(edges: Edge[]): { outer: Ring[]; holes: Ring[] } {
  const outer = chainRings(edges.filter((e) => e.hole !== true));
  const holes = chainRings(edges.filter((e) => e.hole === true));
  return { outer, holes };
}

/**
 * Donde dos anillos comparten un vértice (una ranura de encastre apoyada en el
 * borde de una columna) hay más de una arista para seguir. Los contornos vienen
 * escritos en orden, un anillo atrás del otro: se sigue por la próxima de la
 * lista y sólo si ésa no engancha se busca otra.
 *
 * Una ranura puede llegar abierta, cuando el lado que falta ya es una línea del
 * contorno. Por eso, si no cierra para adelante, se estira también para atrás:
 * lo que queda por cerrar es ese lado recto y no una diagonal.
 */
function chainRings(edges: Edge[]): Ring[] {
  if (edges.length === 0) return [];

  // Adyacencia por punto: cada punto → lista de índices de aristas.
  const byPoint = new Map<string, number[]>();
  for (let i = 0; i < edges.length; i++) {
    for (const p of [edges[i].a, edges[i].b]) {
      const k = key(p);
      const arr = byPoint.get(k);
      if (arr) arr.push(i);
      else byPoint.set(k, [i]);
    }
  }

  const used = new Array<boolean>(edges.length).fill(false);
  const siguiente = (desde: Vec2, preferida: number): number => {
    const candidatas = byPoint.get(key(desde)) ?? [];
    if (!used[preferida] && candidatas.includes(preferida)) return preferida;
    return candidatas.find((i) => !used[i]) ?? -1;
  };
  const otraPunta = (i: number, p: Vec2): Vec2 => (pointsEqual(edges[i].a, p) ? edges[i].b : edges[i].a);

  const rings: Ring[] = [];
  for (let start = 0; start < edges.length; start++) {
    if (used[start]) continue;
    used[start] = true;
    const ring: Ring = [edges[start].a, edges[start].b];
    let cerrado = false;

    for (const adelante of [true, false]) {
      let ultima = start;
      while (!cerrado) {
        const punta = adelante ? ring[ring.length - 1] : ring[0];
        const i = siguiente(punta, adelante ? ultima + 1 : ultima - 1);
        if (i === -1) break;
        used[i] = true;
        ultima = i;
        const p = otraPunta(i, punta);
        if (pointsEqual(p, adelante ? ring[0] : ring[ring.length - 1])) cerrado = true;
        else if (!pointsEqual(p, punta)) {
          if (adelante) ring.push(p);
          else ring.unshift(p);
        }
      }
    }

    if (ring.length >= 3) rings.push(ring);
  }

  return rings;
}

function pointsEqual(a: Vec2, b: Vec2): boolean {
  return Math.abs(a.x - b.x) < EPS && Math.abs(a.y - b.y) < EPS;
}

/**
 * Liftea una pieza a 3D.
 *
 * - Con `panel` (contorno de nesting/PDF): usa sus aristas reales (exteriores +
 *   huecos). Si no se pueden reconstruir anillos, devuelve geometría vacía
 *   (el caller debe caer a otro método) — NUNCA rellena con el rectángulo del
 *   placement (eso inventaba material macizo entre columnas/aberturas).
 * - Sin `panel` (`null`): rectángulo del placement (útil para tests / preview
 *   sin nesting). El instructivo no usa este camino.
 */
export function liftPiece(
  placement: Placement,
  panel: NestingPanel | null,
): LiftedPieceGeometry {
  const { widthM, heightM, mirrored } = placement;

  let outerRings: Ring[];
  let holeRings: Ring[];

  if (panel && panel.edges.length > 0 && panel.widthM > EPS) {
    // Los edges del panel están a escala 1/scaleDenom; el factor real es
    // placement.widthM / panel.widthM (auto-corrige la convención de unidades).
    const scale = widthM / panel.widthM;
    const { outer, holes } = edgesToRings(panel.edges);
    outerRings = outer.map((r) => r.map((p) => scaleAndMirror(p, scale, widthM, mirrored)));
    holeRings = holes.map((r) => r.map((p) => scaleAndMirror(p, scale, widthM, mirrored)));
    // Sin exterior reconstruible: no inventar un bloque macizo del AABB.
    if (outerRings.length === 0) {
      return { positions: [], openings: [], hasHoles: false };
    }
  } else if (!panel) {
    outerRings = [rectRing(widthM, heightM, mirrored)];
    holeRings = [];
  } else {
    return { positions: [], openings: [], hasHoles: false };
  }

  const positions: number[] = [];
  for (const { contorno, huecos } of materialDeLosAnillos(outerRings, holeRings)) {
    triangulateRingWithHoles(contorno, huecos, placement, positions);
  }

  const openings: number[] = [];
  for (const ring of holeRings) {
    pushRingSegments(ring, placement, openings);
  }

  return { positions, openings, hasHoles: holeRings.length > 0 };
}

/** Una región de material: su borde y los huecos que tiene adentro. */
export interface Region {
  contorno: Ring;
  huecos: Ring[];
}

// Menos que esto (m) no es una distancia: es redondeo. El contorno viene en
// metros de edificio, con cinco decimales.
const MISMO_LUGAR_M = 1e-5;
// Una astilla de 1 cm² de edificio que deja la cuenta no es material.
const ASTILLA_M2 = 1e-4;

/**
 * El material de una pieza a partir de sus líneas de corte.
 *
 * El servidor manda las ranuras de encastre como líneas de corte comunes, sin
 * decir cuáles son. Se reconocen porque pisan a otra parte más grande; las
 * partes sueltas de una misma pieza se tocan a lo sumo en el borde.
 *
 * Una ranura no siempre está bien adentro: la de una pared que encastra en el
 * borde de una columna toca al contorno, se sale unos centímetros o llega
 * repetida, una por cada pared. La triangulación no admite huecos así y los
 * rellena mal: tapaba los espacios entre las columnas con un panel macizo. En
 * esos casos primero se resta la ranura del material y se triangula el resto.
 */
export function materialDeLosAnillos(corte: Ring[], huecos: Ring[]): Region[] {
  const partes: { contorno: Ring; huecos: Ring[] }[] = [];
  for (const ring of [...corte].sort((a, b) => ringArea(b) - ringArea(a))) {
    const pisadas = partes.filter((p) => sePisan(ring, p.contorno));
    if (pisadas.length === 0) partes.push({ contorno: ring, huecos: [] });
    else for (const p of pisadas) p.huecos.push(ring);
  }
  for (const h of huecos) {
    for (const p of partes) if (partes.length === 1 || sePisan(h, p.contorno)) p.huecos.push(h);
  }
  return partes.flatMap(({ contorno, huecos: hs }) => {
    const sueltos = hs.every((h, i) => !seTocan(h, contorno) && hs.slice(0, i).every((o) => !seTocan(h, o)));
    return sueltos ? [{ contorno, huecos: hs }] : restar(contorno, hs);
  });
}

type Plano = [number, number][];

function restar(contorno: Ring, huecos: Ring[]): Region[] {
  const redondeado = (v: number) => Math.round(v / MISMO_LUGAR_M) * MISMO_LUGAR_M;
  const plano = (r: Ring): Plano => r.map((p) => [redondeado(p.x), redondeado(p.y)]);
  const anillo = (r: Plano): Ring => r.slice(0, -1).map(([x, y]) => ({ x, y }));
  try {
    const resto = difference([plano(contorno)], ...huecos.map((h) => [plano(h)])) as Plano[][];
    return resto
      .map(([borde, ...hs]) => ({ contorno: anillo(borde), huecos: hs.map(anillo) }))
      .filter((r) => ringArea(r.contorno) > ASTILLA_M2);
  } catch {
    // Sin poder restar, mejor que falte ver una ranura y no que sobre material.
    return [{ contorno, huecos: huecos.filter((h, i) => !seTocan(h, contorno) && huecos.slice(0, i).every((o) => !seTocan(h, o))) }];
  }
}

/** ¿`chico` ocupa parte de lo que ocupa `grande`? Tocarse en el borde no cuenta. */
function sePisan(chico: Ring, grande: Ring): boolean {
  return trianguladoSeguro(chico, []).some(([a, b, c]) =>
    pointInRing((chico[a].x + chico[b].x + chico[c].x) / 3, (chico[a].y + chico[b].y + chico[c].y) / 3, grande));
}

/** ¿Los bordes de dos anillos se tocan o se cruzan en algún lado? */
function seTocan(r: Ring, s: Ring): boolean {
  const caja = (q: Ring) => {
    const xs = q.map((p) => p.x), ys = q.map((p) => p.y);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  };
  const [ax, ay, bx, by] = caja(r), [cx, cy, dx, dy] = caja(s), t = MISMO_LUGAR_M;
  if (ax > dx + t || cx > bx + t || ay > dy + t || cy > by + t) return false;
  return r.some((a, i) => s.some((c, j) => segmentosSeTocan(a, r[(i + 1) % r.length], c, s[(j + 1) % s.length])));
}

function segmentosSeTocan(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const lado = (p: Vec2, q: Vec2, w: Vec2) => (q.x - p.x) * (w.y - p.y) - (q.y - p.y) * (w.x - p.x);
  if (lado(a, b, c) * lado(a, b, d) < 0 && lado(c, d, a) * lado(c, d, b) < 0) return true;
  return [[a, c, d], [b, c, d], [c, a, b], [d, a, b]].some(([p, q, w]) => distanciaASegmento(p, q, w) < MISMO_LUGAR_M);
}

function distanciaASegmento(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

function pointInRing(x: number, y: number, ring: Ring): boolean {
  // Ray casting 2D.
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i].x;
    const yi = ring[i].y;
    const xj = ring[j].x;
    const yj = ring[j].y;
    const intersect =
      yi > y !== yj > y &&
      x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function rectRing(w: number, h: number, mirrored: boolean): Ring {
  const ring: Ring = [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: h },
    { x: 0, y: h },
  ];
  return mirrored ? ring.map((p) => ({ x: w - p.x, y: p.y })) : ring;
}

function scaleAndMirror(p: Vec2, scale: number, widthM: number, mirrored: boolean): Vec2 {
  const u = p.x * scale;
  const v = p.y * scale;
  return { x: mirrored ? widthM - u : u, y: v };
}

/**
 * Marco ortonormal de una pieza. `Placement` lo cumple estructuralmente, y las
 * piezas finales (`FinalPiece`) se adaptan renombrando uDir/vDir.
 */
interface PieceFrame {
  origin: Vec3;
  uAxis: Vec3;
  vAxis: Vec3;
}

/** P = origin + u·uAxis + v·vAxis (u,v en metros reales). */
function liftUV(u: number, v: number, placement: PieceFrame): THREE.Vector3 {
  const { origin, uAxis, vAxis } = placement;
  return new THREE.Vector3(
    origin.x + u * uAxis.x + v * vAxis.x,
    origin.y + u * uAxis.y + v * vAxis.y,
    origin.z + u * uAxis.z + v * vAxis.z,
  );
}

function trianguladoSeguro(outer: Ring, holes: Ring[]): number[][] {
  const plano = (r: Ring) => r.map((p) => new THREE.Vector2(p.x, p.y));
  try {
    return THREE.ShapeUtils.triangulateShape(plano(outer), holes.map(plano));
  } catch {
    return [];
  }
}

function triangulateRingWithHoles(
  outer: Ring,
  holes: Ring[],
  placement: PieceFrame,
  out: number[],
): void {
  // Vértices combinados (exterior + huecos) en el mismo orden que usa earcut.
  const combined: Vec2[] = [...outer, ...holes.flat()];
  const lifted = combined.map((p) => liftUV(p.x, p.y, placement));

  const tris = trianguladoSeguro(outer, holes);
  if (tris.length === 0) {
    // Fallback fan sobre el exterior (mejor algo que nada).
    const liftedOuter = outer.map((p) => liftUV(p.x, p.y, placement));
    for (let i = 1; i < liftedOuter.length - 1; i++) {
      pushTri(out, liftedOuter[0], liftedOuter[i], liftedOuter[i + 1]);
    }
    return;
  }

  for (const t of tris) {
    pushTri(out, lifted[t[0]], lifted[t[1]], lifted[t[2]]);
  }
}

function pushTri(out: number[], a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3): void {
  out.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
}

/** Área con signo de un anillo (para saber cuál es el contorno externo). */
function ringArea(ring: Ring): number {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    a += ring[j].x * ring[i].y - ring[i].x * ring[j].y;
  }
  return Math.abs(a) / 2;
}

/**
 * Coloca una pieza FINAL en su pose 3D. A diferencia de `liftPiece`, acá el
 * contorno ya viene en metros de edificio y con los recortes aplicados, así que
 * es la fórmula del contrato y nada más:
 *
 *     world = origin + u·uDir + v·vDir
 *
 * Sin escalar (el contorno no está a escala de maqueta) y sin espejar (`uDir` ya
 * apunta en el sentido correcto).
 *
 * Las aristas de encastre (`joint`) cuentan como contorno de corte: son material
 * cortado, y dejarlas afuera abriría el anillo exterior en cada muesca y la
 * pieza no se podría triangular. Si una ranura queda cerrada por dentro del
 * contorno, se trata como hueco para no rellenarla (`materialDeLosAnillos`).
 */
export function liftFinalPiece(piece: FinalPiece): LiftedPieceGeometry {
  return liftOutline(
    { origin: piece.origin, uAxis: piece.uDir, vAxis: piece.vDir, normal: piece.normal },
    piece.edges,
  );
}

/**
 * Coloca un contorno de corte en su pose 3D. Es el camino del contrato
 * consolidado: `placements` trae el `outline` de cada pieza junto con su marco,
 * así que no hace falta cruzarlo con nada.
 *
 * Dibujar el rectángulo `width_m × height_m` en vez del contorno es lo que hacía
 * ver material donde no hay: el bounding box de un faldón triangular tiene el
 * doble de superficie que el faldón, y tapa los huecos por donde entra la pieza
 * vecina.
 */
export function liftOutline(
  frame: { origin: Vec3; uAxis: Vec3; vAxis: Vec3; normal?: Vec3 },
  outline: Array<{ a: Vec2; b: Vec2; hole?: boolean; joint?: boolean }>,
): LiftedPieceGeometry {
  const { outer, holes } = edgesToRings(
    outline.map((e) => ({ a: e.a, b: e.b, hole: e.hole === true })),
  );
  if (outer.length === 0) {
    return { positions: [], openings: [], hasHoles: false };
  }

  const positions: number[] = [];
  for (const { contorno, huecos } of materialDeLosAnillos(outer, holes)) {
    triangulateRingWithHoles(contorno, huecos, frame, positions);
  }

  const openings: number[] = [];
  for (const ring of holes) {
    pushRingSegments(ring, frame, openings);
  }

  return {
    positions,
    openings,
    hasHoles: holes.length > 0,
    outwardNormal: frame.normal,
  };
}

/**
 * Fallback #1 (contrato): geometría ORIGINAL de la pieza, renderizando las caras
 * del grupo tal cual (coordenadas de mundo, pose exacta). No necesita
 * `placements`. Triangula cada cara como el visor de /review
 * (`ModelViewer.triangulateFace`): proyecta al plano que descarta el eje
 * dominante de la normal y usa earcut.
 */
export function liftFaces(faces: Face3D[]): LiftedPieceGeometry {
  const positions: number[] = [];
  for (const face of faces) {
    triangulateFaceWorld(face, positions);
  }
  return { positions, openings: [], hasHoles: false, inwardSlab: true };
}

function triangulateFaceWorld(face: Face3D, out: number[]): void {
  const vs = face.vertices;
  if (vs.length < 3) return;
  if (vs.length === 3) {
    pushTri(
      out,
      new THREE.Vector3(vs[0].x, vs[0].y, vs[0].z),
      new THREE.Vector3(vs[1].x, vs[1].y, vs[1].z),
      new THREE.Vector3(vs[2].x, vs[2].y, vs[2].z),
    );
    return;
  }

  const nx = Math.abs(face.normal.x);
  const ny = Math.abs(face.normal.y);
  const nz = Math.abs(face.normal.z);

  const contour: THREE.Vector2[] = [];
  if (nx >= ny && nx >= nz) {
    for (const v of vs) contour.push(new THREE.Vector2(v.y, v.z));
  } else if (ny >= nx && ny >= nz) {
    for (const v of vs) contour.push(new THREE.Vector2(v.x, v.z));
  } else {
    for (const v of vs) contour.push(new THREE.Vector2(v.x, v.y));
  }

  let tris: number[][];
  try {
    tris = THREE.ShapeUtils.triangulateShape(contour, []);
  } catch {
    tris = [];
  }

  if (tris.length === 0) {
    for (let i = 1; i < vs.length - 1; i++) {
      pushTri(
        out,
        new THREE.Vector3(vs[0].x, vs[0].y, vs[0].z),
        new THREE.Vector3(vs[i].x, vs[i].y, vs[i].z),
        new THREE.Vector3(vs[i + 1].x, vs[i + 1].y, vs[i + 1].z),
      );
    }
    return;
  }

  for (const t of tris) {
    const a = vs[t[0]];
    const b = vs[t[1]];
    const c = vs[t[2]];
    pushTri(
      out,
      new THREE.Vector3(a.x, a.y, a.z),
      new THREE.Vector3(b.x, b.y, b.z),
      new THREE.Vector3(c.x, c.y, c.z),
    );
  }
}

function pushRingSegments(ring: Ring, placement: PieceFrame, out: number[]): void {
  for (let i = 0; i < ring.length; i++) {
    const a = liftUV(ring[i].x, ring[i].y, placement);
    const b = liftUV(ring[(i + 1) % ring.length].x, ring[(i + 1) % ring.length].y, placement);
    out.push(a.x, a.y, a.z, b.x, b.y, b.z);
  }
}

/**
 * Overlay v2: ranuras de encastre. Cada `PlateJoint` (segmento a→b en mundo,
 * con `width`) se dibuja como un rectángulo fino sobre el plano de la cara
 * (perpendicular = normal × dirección), engrosado `width`. Ya viene en coords
 * de mundo → no se liftea nada. Devuelve triángulos (x,y,z planos).
 */
export function buildSlots(joints: PlateJoint[], normal: Vec3): number[] {
  const out: number[] = [];
  const n = new THREE.Vector3(normal.x, normal.y, normal.z);
  if (n.lengthSq() < EPS) n.set(0, 0, 1);
  n.normalize();

  for (const j of joints) {
    if (!j?.a || !j?.b) continue;
    const a = new THREE.Vector3(j.a.x, j.a.y, j.a.z);
    const b = new THREE.Vector3(j.b.x, j.b.y, j.b.z);
    const dir = new THREE.Vector3().subVectors(b, a);
    if (dir.lengthSq() < EPS) continue;
    dir.normalize();

    // Perpendicular dentro del plano de la cara.
    let perp = new THREE.Vector3().crossVectors(n, dir);
    if (perp.lengthSq() < EPS) continue;
    perp.normalize();
    const half = (Number.isFinite(j.width) && j.width > 0 ? j.width : 0.012) / 2;
    perp = perp.multiplyScalar(half);

    // Pequeño offset sobre la normal para evitar z-fighting con la malla.
    const off = n.clone().multiplyScalar(0.0015);

    const a1 = a.clone().add(perp).add(off);
    const a2 = a.clone().sub(perp).add(off);
    const b1 = b.clone().add(perp).add(off);
    const b2 = b.clone().sub(perp).add(off);

    pushTri(out, a1, a2, b1);
    pushTri(out, a2, b2, b1);
  }
  return out;
}
