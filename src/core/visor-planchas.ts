// ============================================================================
// Visor de planchas: grilla de planchas y movimiento (zoom y desplazamiento).
//
// Puro: sin canvas ni React. La vista es directamente la transformación
// "metros del lienzo → píxeles de pantalla" (`pantalla = m · scale + offset`),
// así no hay un "zoom 1" que dependa del tamaño del recuadro: cambiar de
// tamaño de ventana, recalcular o editar no mueve el dibujo si el usuario ya
// se movió. "Ver todo" es una vista más, calculada con `encuadrar`.
// ============================================================================

import type { Vec2 } from "./types";

/** Transformación de metros del lienzo a píxeles de pantalla. */
export interface Vista {
  scale: number;
  offsetX: number;
  offsetY: number;
}

/** Un rectángulo en metros del lienzo. */
export interface Caja {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface Dims {
  w: number;
  h: number;
}

/** Cómo quedan las planchas en el lienzo. */
export interface Grilla {
  cols: number;
  rows: number;
  /** Esquina superior izquierda de la plancha `i` (metros del lienzo). */
  origen: (i: number) => OrigenDePlancha;
  /** Alto reservado arriba de cada plancha para su rótulo (metros). */
  rotuloM: number;
  /** Todo el dibujo, rótulos incluidos. */
  caja: Caja;
  /** La plancha `i` con su rótulo. */
  cajaDePlancha: (i: number) => Caja;
}

/** Separación entre planchas, en fracción de su ancho y alto. */
const SEPARACION = 0.08;
/** Lugar del rótulo "Plancha N (xx%)" sobre cada plancha, en fracción del alto. */
const ROTULO = 0.09;

/**
 * Cuántas columnas usar para que las `n` planchas se vean lo más grandes
 * posible en un recuadro de esa proporción (ancho / alto).
 */
export function columnasParaEncuadrar(
  n: number,
  plancha: { widthM: number; heightM: number },
  proporcion: number,
): number {
  if (n <= 1) return 1;
  const W = plancha.widthM;
  const H = plancha.heightM;
  let mejor = 1;
  let mejorEscala = -Infinity;
  for (let c = 1; c <= n; c++) {
    const r = Math.ceil(n / c);
    // Con menos planchas en la última fila que columnas sobra lugar: se
    // descarta la grilla que deja una columna entera vacía.
    if (c > 1 && Math.ceil(n / (c - 1)) === r) continue;
    const ancho = c * W + (c - 1) * W * SEPARACION;
    const alto = r * H * (1 + ROTULO) + (r - 1) * H * SEPARACION;
    const escala = Math.min(proporcion / ancho, 1 / alto);
    if (escala > mejorEscala + 1e-12) {
      mejorEscala = escala;
      mejor = c;
    }
  }
  return mejor;
}

/** Dónde empieza una plancha en el lienzo. `alto`: el suyo, para dibujar adentro de abajo para arriba. */
export interface OrigenDePlancha extends Vec2 {
  alto?: number;
}

/**
 * Un punto de la plancha, al lienzo. La plancha se mide para arriba (como el DXF) y el lienzo para
 * abajo: sin darla vuelta, la pantalla mostraba el dibujo espejado respecto de lo que se corta (27/12).
 */
export function enElLienzo(o: OrigenDePlancha, p: Vec2): Vec2 {
  return { x: o.x + p.x, y: o.alto == null ? o.y + p.y : o.y + o.alto - p.y };
}

/**
 * Las planchas en una grilla ordenada: Plancha 1, 2, 3… de izquierda a derecha
 * y de arriba abajo, con lugar arriba de cada una para su rótulo.
 */
export function grillaDePlanchas(
  n: number,
  plancha: { widthM: number; heightM: number },
  cols: number,
): Grilla {
  const W = plancha.widthM;
  const H = plancha.heightM;
  const c = Math.max(1, Math.min(cols, Math.max(n, 1)));
  const rows = Math.max(1, Math.ceil(n / c));
  const gx = W * SEPARACION;
  const gy = H * SEPARACION;
  const rotuloM = H * ROTULO;
  const origen = (i: number): OrigenDePlancha => ({
    x: (i % c) * (W + gx),
    y: Math.floor(i / c) * (H + rotuloM + gy) + rotuloM,
    alto: H,
  });
  const cajaDePlancha = (i: number): Caja => {
    const o = origen(i);
    return { minX: o.x, minY: o.y - rotuloM, maxX: o.x + W, maxY: o.y + H };
  };
  const usadas = Math.min(c, Math.max(n, 1));
  return {
    cols: c,
    rows,
    origen,
    rotuloM,
    cajaDePlancha,
    caja: {
      minX: 0,
      minY: 0,
      maxX: usadas * W + (usadas - 1) * gx,
      maxY: rows * (H + rotuloM) + (rows - 1) * gy,
    },
  };
}

/** Márgenes del encuadre en px (arriba quedan la barra de edición; abajo, el índice y el zoom). */
export type Margenes = number | { top: number; right: number; bottom: number; left: number };

/** La vista que deja la caja entera a la vista, centrada, con un margen en px. */
export function encuadrar(caja: Caja, dims: Dims, margenPx: Margenes = 24, escalaTope = Infinity): Vista {
  const m = typeof margenPx === "number" ? { top: margenPx, right: margenPx, bottom: margenPx, left: margenPx } : margenPx;
  // Con un recuadro muy chico los márgenes no pueden comerse todo el lugar.
  const k = Math.min(1, (dims.h * 0.4) / Math.max(m.top + m.bottom, 1), (dims.w * 0.4) / Math.max(m.left + m.right, 1));
  const top = m.top * k;
  const bottom = m.bottom * k;
  const left = m.left * k;
  const right = m.right * k;
  const w = Math.max(caja.maxX - caja.minX, 1e-6);
  const h = Math.max(caja.maxY - caja.minY, 1e-6);
  const aw = Math.max(dims.w - left - right, 1);
  const ah = Math.max(dims.h - top - bottom, 1);
  const scale = Math.min(aw / w, ah / h, escalaTope);
  return {
    scale,
    offsetX: left + (aw - w * scale) / 2 - caja.minX * scale,
    offsetY: top + (ah - h * scale) / 2 - caja.minY * scale,
  };
}

// ---------------------------------------------------------------------------
// Encuadre que no queda debajo de los controles flotantes
// ---------------------------------------------------------------------------

/** Margen mínimo del encuadre y aire entre un control y lo que se aparta de él (px). */
const MARGEN_PX = 12;
const AIRE_PX = 6;

function seTocan(a: Caja, b: Caja): boolean {
  return a.minX < b.maxX && b.minX < a.maxX && a.minY < b.maxY && b.minY < a.maxY;
}

/**
 * Como `encuadrar`, pero ninguna de las `cajas` (planchas con su rótulo) queda
 * debajo de un control flotante. Los controles están en las esquinas: en vez de
 * reservar una franja entera arriba y abajo, se aparta el dibujo sólo del
 * control que de verdad lo tapa, hacia el lado que menos achica (si las
 * planchas ya están limitadas por el ancho, bajarlas no cuesta nada).
 */
export function encuadrarSinTapar(
  cajas: Caja[],
  total: Caja,
  dims: Dims,
  obstaculos: Caja[],
  escalaTope = Infinity,
): Vista {
  let m = { top: MARGEN_PX, right: MARGEN_PX, bottom: MARGEN_PX, left: MARGEN_PX };
  let v = encuadrar(total, dims, m, escalaTope);
  const tapa = (vista: Vista, o: Caja) => cajas.some((c) => seTocan(cajaEnPantalla(vista, c), o));
  for (let vuelta = 0; vuelta < 8; vuelta++) {
    const choque = obstaculos.find((o) => tapa(v, o));
    if (!choque) return v;
    // Se aparta del lado en el que está el control; uno que cruza el medio
    // (la pestaña centrada de abajo) sólo se puede esquivar en ese sentido.
    const candidatos: Array<typeof m> = [];
    if (choque.maxY <= dims.h / 2) candidatos.push({ ...m, top: Math.max(m.top, choque.maxY + AIRE_PX) });
    if (choque.minY >= dims.h / 2) candidatos.push({ ...m, bottom: Math.max(m.bottom, dims.h - choque.minY + AIRE_PX) });
    if (choque.maxX <= dims.w / 2) candidatos.push({ ...m, left: Math.max(m.left, choque.maxX + AIRE_PX) });
    if (choque.minX >= dims.w / 2) candidatos.push({ ...m, right: Math.max(m.right, dims.w - choque.minX + AIRE_PX) });
    let elegido: { m: typeof m; v: Vista } | null = null;
    for (const c of candidatos) {
      // Sin achicar los márgenes (`encuadrar` los achica en recuadros chicos):
      // si no entra, ese lado no sirve.
      if (c.top + c.bottom >= dims.h - 8 || c.left + c.right >= dims.w - 8) continue;
      const cv = encuadrarExacto(total, dims, c, escalaTope);
      if (tapa(cv, choque)) continue;
      if (!elegido || cv.scale > elegido.v.scale) elegido = { m: c, v: cv };
    }
    if (!elegido) return v; // no hay cómo esquivarlo (recuadro diminuto): se deja como está
    m = elegido.m;
    v = elegido.v;
  }
  return v;
}

/** `encuadrar` con los márgenes tal cual (sin achicarlos). */
function encuadrarExacto(
  caja: Caja,
  dims: Dims,
  m: { top: number; right: number; bottom: number; left: number },
  escalaTope: number,
): Vista {
  const w = Math.max(caja.maxX - caja.minX, 1e-6);
  const h = Math.max(caja.maxY - caja.minY, 1e-6);
  const aw = Math.max(dims.w - m.left - m.right, 1);
  const ah = Math.max(dims.h - m.top - m.bottom, 1);
  const scale = Math.min(aw / w, ah / h, escalaTope);
  return {
    scale,
    offsetX: m.left + (aw - w * scale) / 2 - caja.minX * scale,
    offsetY: m.top + (ah - h * scale) / 2 - caja.minY * scale,
  };
}

/** Las cajas de las `n` planchas de una grilla (cada una con su rótulo). */
export function cajasDePlanchas(g: Grilla, n: number): Caja[] {
  return Array.from({ length: Math.max(n, 0) }, (_, i) => g.cajaDePlancha(i));
}

/**
 * "Ver todo": las columnas y la vista con las que las `n` planchas se ven más
 * grandes sin que ningún control flotante tape una plancha o su rótulo.
 */
export function mejorEncuadre(
  n: number,
  plancha: { widthM: number; heightM: number },
  dims: Dims,
  obstaculos: Caja[],
): { cols: number; vista: Vista } {
  let mejor: { cols: number; vista: Vista } | null = null;
  for (let c = 1; c <= Math.max(n, 1); c++) {
    const r = Math.ceil(n / c);
    if (c > 1 && Math.ceil(n / (c - 1)) === r) continue;
    const g = grillaDePlanchas(n, plancha, c);
    const vista = encuadrarSinTapar(cajasDePlanchas(g, n), g.caja, dims, obstaculos);
    if (!mejor || vista.scale > mejor.vista.scale + 1e-9) mejor = { cols: c, vista };
  }
  return mejor!;
}

/** Límites del zoom, relativos a "ver todo". */
export const ZOOM_MIN = 0.5;
/** Hasta 20 px por mm de plancha: los detalles más chicos se ven enteros. */
export const ESCALA_MAX = 20000;

/** La escala máxima: 20 px/mm, o 4 veces "ver todo" si ese ya es más. */
export function escalaMaxima(ajuste: number): number {
  return Math.max(ESCALA_MAX, ajuste * 4);
}

/**
 * Que el dibujo no se pierda fuera de la pantalla: siempre queda a la vista al
 * menos un cuarto del recuadro (o el dibujo entero, si es más chico que eso).
 */
export function limitarVista(v: Vista, caja: Caja, dims: Dims): Vista {
  const x0 = caja.minX * v.scale + v.offsetX;
  const x1 = caja.maxX * v.scale + v.offsetX;
  const y0 = caja.minY * v.scale + v.offsetY;
  const y1 = caja.maxY * v.scale + v.offsetY;
  const queda = (a: number, b: number, lado: number) => Math.min(lado * 0.25, b - a);
  const qx = queda(x0, x1, dims.w);
  const qy = queda(y0, y1, dims.h);
  let dx = 0;
  let dy = 0;
  if (x1 < qx) dx = qx - x1; // se fue por la izquierda
  else if (x0 > dims.w - qx) dx = dims.w - qx - x0; // por la derecha
  if (y1 < qy) dy = qy - y1;
  else if (y0 > dims.h - qy) dy = dims.h - qy - y0;
  if (dx === 0 && dy === 0) return v;
  return { scale: v.scale, offsetX: v.offsetX + dx, offsetY: v.offsetY + dy };
}

/**
 * Zoom anclado en un punto de pantalla: lo que está bajo el cursor se queda
 * donde está. `ajuste` es la escala de "ver todo" (para los límites).
 */
export function zoomHacia(
  v: Vista,
  factor: number,
  cx: number,
  cy: number,
  ajuste: number,
  caja: Caja,
  dims: Dims,
): Vista {
  const scale = Math.max(ajuste * ZOOM_MIN, Math.min(escalaMaxima(ajuste), v.scale * factor));
  if (scale === v.scale) return v;
  const k = scale / v.scale;
  return limitarVista(
    { scale, offsetX: cx - (cx - v.offsetX) * k, offsetY: cy - (cy - v.offsetY) * k },
    caja,
    dims,
  );
}

/** Arrastre: mueve el dibujo `dx`/`dy` px de pantalla. */
export function desplazar(v: Vista, dx: number, dy: number, caja: Caja, dims: Dims): Vista {
  return limitarVista({ ...v, offsetX: v.offsetX + dx, offsetY: v.offsetY + dy }, caja, dims);
}

/** Pellizco con dos dedos: zoom alrededor del punto medio y desplazamiento. */
export function pellizcar(
  v: Vista,
  antes: { a: Vec2; b: Vec2 },
  ahora: { a: Vec2; b: Vec2 },
  ajuste: number,
  caja: Caja,
  dims: Dims,
): Vista {
  const d0 = Math.hypot(antes.b.x - antes.a.x, antes.b.y - antes.a.y);
  const d1 = Math.hypot(ahora.b.x - ahora.a.x, ahora.b.y - ahora.a.y);
  const m0 = { x: (antes.a.x + antes.b.x) / 2, y: (antes.a.y + antes.b.y) / 2 };
  const m1 = { x: (ahora.a.x + ahora.b.x) / 2, y: (ahora.a.y + ahora.b.y) / 2 };
  const zoomed = d0 > 0 ? zoomHacia(v, d1 / d0, m0.x, m0.y, ajuste, caja, dims) : v;
  return desplazar(zoomed, m1.x - m0.x, m1.y - m0.y, caja, dims);
}

/** Factor de zoom de un evento de rueda (Firefox manda líneas, no px). */
export function factorDeRueda(deltaY: number, deltaMode = 0): number {
  const px = deltaMode === 1 ? deltaY * 16 : deltaMode === 2 ? deltaY * 400 : deltaY;
  return Math.exp(-Math.max(-240, Math.min(240, px)) * 0.0015);
}

/** Pantalla → metros del lienzo. */
export function aMetros(v: Vista, p: Vec2): Vec2 {
  return { x: (p.x - v.offsetX) / v.scale, y: (p.y - v.offsetY) / v.scale };
}

/** Metros del lienzo → pantalla. */
export function aPantalla(v: Vista, p: Vec2): Vec2 {
  return { x: p.x * v.scale + v.offsetX, y: p.y * v.scale + v.offsetY };
}

/** La caja en pantalla (px). */
export function cajaEnPantalla(v: Vista, c: Caja): Caja {
  return {
    minX: c.minX * v.scale + v.offsetX,
    minY: c.minY * v.scale + v.offsetY,
    maxX: c.maxX * v.scale + v.offsetX,
    maxY: c.maxY * v.scale + v.offsetY,
  };
}

/** ¿Se ve algo de la caja en el recuadro? */
export function seVe(v: Vista, c: Caja, dims: Dims): boolean {
  const p = cajaEnPantalla(v, c);
  return p.maxX > 0 && p.minX < dims.w && p.maxY > 0 && p.minY < dims.h;
}

/** Misma escala, la caja al centro del recuadro. */
export function centrarEn(v: Vista, c: Caja, dims: Dims): Vista {
  const cx = ((c.minX + c.maxX) / 2) * v.scale;
  const cy = ((c.minY + c.maxY) / 2) * v.scale;
  return { scale: v.scale, offsetX: dims.w / 2 - cx, offsetY: dims.h / 2 - cy };
}

/** La plancha (índice) que contiene un punto en metros, rótulo incluido, o -1. */
export function planchaEnPunto(g: Grilla, n: number, p: Vec2): number {
  for (let i = 0; i < n; i++) {
    const c = g.cajaDePlancha(i);
    if (p.x >= c.minX && p.x <= c.maxX && p.y >= c.minY && p.y <= c.maxY) return i;
  }
  return -1;
}

/** Une cajas (o `null` si no hay ninguna). */
export function unirCajas(cajas: Caja[]): Caja | null {
  if (cajas.length === 0) return null;
  return cajas.reduce((a, b) => ({
    minX: Math.min(a.minX, b.minX),
    minY: Math.min(a.minY, b.minY),
    maxX: Math.max(a.maxX, b.maxX),
    maxY: Math.max(a.maxY, b.maxY),
  }));
}

/**
 * Dónde poner una ficha de `ficha` px junto a lo elegido (`ancla`, en px de
 * pantalla) sin taparlo: a la derecha, si no a la izquierda, si no abajo o
 * arriba; siempre dentro del recuadro. `null`: no entra al costado (recuadro
 * angosto): la ficha va abajo, de lado a lado.
 */
export function lugarDeFicha(
  ancla: Caja | null,
  ficha: { w: number; h: number },
  dims: Dims,
  margen = 12,
  /** Lo que ocupa la barra de arriba: la ficha no la tapa. */
  arriba = margen,
): { left: number; top: number } | null {
  if (dims.w < ficha.w * 2 + margen * 3) return null;
  const topDe = (y: number) => Math.max(arriba, Math.min(dims.h - ficha.h - margen, y));
  if (!ancla) return { left: dims.w - ficha.w - margen, top: arriba };
  const a = {
    minX: Math.max(0, ancla.minX),
    maxX: Math.min(dims.w, ancla.maxX),
    minY: Math.max(0, ancla.minY),
    maxY: Math.min(dims.h, ancla.maxY),
  };
  if (a.maxX + margen + ficha.w + margen <= dims.w) return { left: a.maxX + margen, top: topDe(a.minY) };
  if (a.minX - margen - ficha.w >= margen) return { left: a.minX - margen - ficha.w, top: topDe(a.minY) };
  const left = Math.max(margen, Math.min(dims.w - ficha.w - margen, (a.minX + a.maxX) / 2 - ficha.w / 2));
  if (a.maxY + margen + ficha.h + margen <= dims.h) return { left, top: a.maxY + margen };
  if (a.minY - margen - ficha.h >= margen) return { left, top: a.minY - margen - ficha.h };
  // Lo elegido ocupa casi todo: la ficha a la derecha, encima.
  return { left: dims.w - ficha.w - margen, top: arriba };
}
