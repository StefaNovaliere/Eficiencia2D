/**
 * Lógica pura de la cámara del visor 3D (modo Modelo), separada para poder
 * probarla sin WebGL. Arreglos de la prueba de herramientas del 21/12 (V2–V5, V9).
 */
import * as THREE from "three";

// ─── V2: un arrastre no selecciona ──────────────────────────────────────────

/** Más que esto entre apretar y soltar es un arrastre (mover la cámara), no un clic. */
export const UMBRAL_CLIC_PX = { mouse: 5, touch: 10 } as const;

/**
 * ¿El puntero se soltó casi donde se apretó? Sólo entonces el clic (o toque)
 * elige una pieza. Sirve igual para mouse, lápiz y dedo.
 */
export function esClicSinArrastre(
  desde: { x: number; y: number } | null,
  hasta: { x: number; y: number },
  pointerType: string = "mouse",
): boolean {
  if (!desde) return false;
  const umbral = pointerType === "touch" ? UMBRAL_CLIC_PX.touch : UMBRAL_CLIC_PX.mouse;
  return Math.hypot(hasta.x - desde.x, hasta.y - desde.y) <= umbral;
}

/**
 * Menú del clic derecho: con el botón derecho también se gira o se mueve la
 * cámara, así que el menú se abre sólo si el botón se soltó sin arrastrar.
 * Algunos sistemas mandan `contextmenu` al apretar (Linux, macOS) y otros al
 * soltar (Windows): por eso se decide con las dos posiciones.
 */
export function abrirMenuTrasClicDerecho(
  desde: { x: number; y: number } | null,
  hasta: { x: number; y: number },
): boolean {
  return esClicSinArrastre(desde, hasta, "mouse");
}

// ─── V5: sensibilidad ───────────────────────────────────────────────────────

/**
 * Velocidad de giro de OrbitControls. Con 1 (el valor de fábrica) 180 px de
 * arrastre en un visor de 800 px giraban ~80°: muy nervioso. Con 0,55, ~45°.
 */
export const VELOCIDAD_GIRO = 0.55;

/** Un paso de rueda de mouse (deltaY ≈ 100 px) acerca un 12 %. */
export const PASO_RUEDA = 0.12;

/**
 * Factor por el que se multiplica la distancia de la cámara al girar la rueda.
 * Proporcional a cuánto giró (un touchpad manda muchos pasos chiquitos y no
 * tiene que salir disparado); cada evento está acotado a dos pasos de mouse.
 * `deltaY` < 0 acerca (factor < 1); > 0 aleja (factor > 1).
 */
export function factorDeZoomRueda(deltaY: number, deltaMode = 0): number {
  if (!Number.isFinite(deltaY) || deltaY === 0) return 1;
  // deltaMode 1 = líneas (Firefox): una línea ≈ 33 px; 2 = páginas.
  const px = deltaMode === 1 ? deltaY * 33 : deltaMode === 2 ? deltaY * 800 : deltaY;
  const pasos = Math.min(Math.abs(px), 200) / 100;
  const acercar = Math.pow(1 - PASO_RUEDA, pasos);
  return px < 0 ? acercar : 1 / acercar;
}

/** Hasta cuántas diagonales del modelo se puede alejar la cámara. */
export const ALEJAMIENTO_MAXIMO_DIAGONALES = 8;

// ─── V3 / V9: encuadre sobre el área visible ───────────────────────────────

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export const SIN_INSETS: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

/**
 * Cuánto del visor tapan los controles que flotan encima (barra de arriba,
 * paneles que lo cubren de costado). Sólo cuentan las franjas anchas pegadas a
 * un borde: un botón suelto no achica el encuadre.
 */
export function insetsDeChrome(canvas: Rect, chrome: Rect[]): Insets {
  const w = canvas.right - canvas.left;
  const h = canvas.bottom - canvas.top;
  const out: Insets = { ...SIN_INSETS };
  if (w <= 0 || h <= 0) return out;
  for (const r of chrome) {
    const iw = Math.min(r.right, canvas.right) - Math.max(r.left, canvas.left);
    const ih = Math.min(r.bottom, canvas.bottom) - Math.max(r.top, canvas.top);
    if (iw <= 0 || ih <= 0) continue;
    if (iw >= w * 0.5 && ih < h * 0.5) {
      const cy = (Math.max(r.top, canvas.top) + Math.min(r.bottom, canvas.bottom)) / 2;
      if (cy < canvas.top + h / 2) out.top = Math.max(out.top, Math.min(r.bottom, canvas.bottom) - canvas.top);
      else out.bottom = Math.max(out.bottom, canvas.bottom - Math.max(r.top, canvas.top));
    } else if (ih >= h * 0.5 && iw < w * 0.5) {
      const cx = (Math.max(r.left, canvas.left) + Math.min(r.right, canvas.right)) / 2;
      if (cx < canvas.left + w / 2) out.left = Math.max(out.left, Math.min(r.right, canvas.right) - canvas.left);
      else out.right = Math.max(out.right, canvas.right - Math.max(r.left, canvas.left));
    }
  }
  // Nunca dejar menos de un tercio del visor para el modelo.
  out.top = Math.min(out.top, h / 3);
  out.bottom = Math.min(out.bottom, h / 3);
  out.left = Math.min(out.left, w / 3);
  out.right = Math.min(out.right, w / 3);
  return out;
}

export interface Encuadre {
  /** Distancia de la cámara al centro de la esfera. */
  distancia: number;
  /**
   * Dónde tiene que quedar el centro de la esfera respecto del centro del
   * lienzo, en píxeles (x a la derecha, y hacia abajo): el centro del área
   * que no tapan los controles.
   */
  corrimientoPx: { x: number; y: number };
}

/**
 * Distancia para que una esfera entre ENTERA en el área visible del visor,
 * mirando el fov vertical Y el horizontal (en un celular en vertical el
 * horizontal es el que manda: antes sólo se miraba el vertical y el modelo
 * salía cortado a los costados).
 */
export function encuadreEnAreaVisible(p: {
  radio: number;
  fovDeg: number;
  ancho: number;
  alto: number;
  insets?: Insets;
  margen?: number;
}): Encuadre {
  const { radio, fovDeg, ancho, alto, insets = SIN_INSETS, margen = 1.1 } = p;
  const r = Math.max(radio, 1e-3);
  const W = Math.max(ancho, 1);
  const H = Math.max(alto, 1);
  const visW = Math.max(W - insets.left - insets.right, W / 3);
  const visH = Math.max(H - insets.top - insets.bottom, H / 3);
  const tanV = Math.tan((Math.max(1, Math.min(179, fovDeg)) * Math.PI) / 360);
  // tan del medio ángulo que abarca el área visible en cada sentido.
  const tanVis = tanV * (visH / H);
  const tanHis = tanV * (W / H) * (visW / W);
  const tanMin = Math.min(tanVis, tanHis);
  const medio = Math.atan(tanMin);
  const distancia = (r / Math.sin(medio)) * margen;
  return {
    distancia,
    corrimientoPx: {
      x: (insets.left - insets.right) / 2,
      y: (insets.top - insets.bottom) / 2,
    },
  };
}

/**
 * Posición de cámara y pivote para un encuadre: mirando en `direccion`
 * (desde el centro hacia la cámara), con el centro de la esfera corrido en
 * pantalla lo que pide `corrimientoPx`.
 */
export function camaraParaEncuadre(
  centro: THREE.Vector3,
  direccion: THREE.Vector3,
  enc: Encuadre,
  fovDeg: number,
  altoPx: number,
  up: THREE.Vector3 = new THREE.Vector3(0, 1, 0),
): { posicion: THREE.Vector3; pivote: THREE.Vector3 } {
  const dir = direccion.clone().normalize();
  const adelante = dir.clone().negate();
  let derecha = new THREE.Vector3().crossVectors(adelante, up);
  if (derecha.lengthSq() < 1e-9) derecha = new THREE.Vector3(1, 0, 0);
  derecha.normalize();
  const arriba = new THREE.Vector3().crossVectors(derecha, adelante).normalize();
  const mPorPx = (2 * enc.distancia * Math.tan((fovDeg * Math.PI) / 360)) / Math.max(altoPx, 1);
  // Para que el centro se vea corrido (+x a la derecha, +y abajo), el pivote
  // se corre al revés.
  const pivote = centro
    .clone()
    .addScaledVector(derecha, -enc.corrimientoPx.x * mPorPx)
    .addScaledVector(arriba, enc.corrimientoPx.y * mPorPx);
  const posicion = pivote.clone().addScaledVector(dir, enc.distancia);
  return { posicion, pivote };
}

// ─── V3 / V4: ¿está a la vista? ─────────────────────────────────────────────

/** ¿El punto (coords de escena) queda fuera de la pantalla o detrás de la cámara? */
export function puntoFueraDeVista(camera: THREE.Camera, punto: THREE.Vector3, margen = 0.9): boolean {
  camera.updateMatrixWorld();
  const enCamara = punto.clone().applyMatrix4(camera.matrixWorldInverse);
  if (enCamara.z > 0) return true; // detrás
  const ndc = punto.clone().project(camera);
  return Math.abs(ndc.x) > margen || Math.abs(ndc.y) > margen || ndc.z > 1;
}

const _frustum = new THREE.Frustum();
const _m = new THREE.Matrix4();
const _caja = new THREE.Box3();

/**
 * V4: ¿no se ve NADA del modelo? (su caja envolvente, en coords de escena, cae
 * entera fuera del cuadro). Es conservador: si la caja asoma, no avisa.
 */
export function cajaFueraDeVista(
  camera: THREE.Camera,
  min: { x: number; y: number; z: number },
  max: { x: number; y: number; z: number },
): boolean {
  camera.updateMatrixWorld();
  _m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  _frustum.setFromProjectionMatrix(_m);
  _caja.min.set(min.x, min.y, min.z);
  _caja.max.set(max.x, max.y, max.z);
  return !_frustum.intersectsBox(_caja);
}
