// ============================================================================
// Pantalla de planchas: cómo se va a cortar, de qué tamaño es la plancha,
// qué piezas no entran y qué queda pendiente antes de generar.
//
// Puro: sin React. Lo usan `NestingPreview` y la pantalla de descarga.
//
// Lo que cambia de verdad cada modo (backend, `review_generate.py`):
//  - Láser (`page_mode: "single_page"`): la plancha es la de `sheet_config`
//    (el tamaño que elige el usuario). El PDF trae todas las planchas de cada
//    tipo en una sola página, a tamaño real.
//  - A mano (`"one_per_sheet"`): la plancha es la hoja de papel elegida menos
//    el margen de impresión; el PDF trae una hoja por plancha, para imprimirla
//    a tamaño real y pegarla sobre el cartón.
// En los dos modos los DXF son los mismos y las ranuras y encastres se calculan
// para el mismo espesor de placa (el que informa la verificación).
// ============================================================================

import { agruparAvisos } from "./avisos-agrupados";
import { nombreMaterial } from "./placa";
import type { PdfPageMode } from "@/context/ProjectContext";
import type { NestingPanel, NestingResult, SheetConfig } from "./sheet-nester";
import type { Verificacion } from "./verificacion";

/** Modo por defecto de un proyecto nuevo: el producto es para corte láser. */
export const MODO_POR_DEFECTO: PdfPageMode = "single_page";

/**
 * Paredes, pisos y escaleras en las mismas planchas en un proyecto nuevo (28/12, pedido del dueño). Los huecos
 * grandes son de los pisos y las piezas chicas, de las paredes: separadas, ninguna aprovecha a la otra.
 */
export const JUNTAS_POR_DEFECTO = true;

/**
 * Espesor de placa para el que se calcula todo, si todavía no llegó la
 * verificación. Es el que usa el backend si no se le dice otro (§7.11).
 */
export const ESPESOR_PLACA_MM = 3;

export function esLaser(modo: PdfPageMode): boolean {
  return modo === "single_page";
}

/** El espesor que informa el backend, o el fijo del backend si no vino. */
export function espesorMm(v: Verificacion | null | undefined): number {
  return v && v.espesorPlacaMm > 0 ? v.espesorPlacaMm : ESPESOR_PLACA_MM;
}

const fmt = (n: number) => n.toLocaleString("es-AR", { maximumFractionDigits: 1 });

/** "MDF de 3 mm" / "Cartón gris de 1 mm": sale del espesor, se corte como se corte. */
export function textoMaterial(espesor: number): string {
  return `${nombreMaterial(espesor)} de ${fmt(espesor)} mm`;
}

export const MODOS_DE_CORTE: Array<{
  valor: PdfPageMode;
  titulo: string;
  detalle: (espesor: number) => string;
}> = [
  {
    valor: "single_page",
    // E5: no es "todo en una plancha": salen tantas placas como hagan falta.
    titulo: "Láser · planchas grandes",
    detalle: (e) =>
      `Las piezas se acomodan en planchas del tamaño que elijas. Mandás los DXF de corte al láser. Ranuras y encastres calculados para placa de ${fmt(e)} mm.`,
  },
  {
    valor: "one_per_sheet",
    titulo: "A mano · hojas A4",
    detalle: (e) =>
      `Cada plancha es una hoja de papel (menos el margen): imprimís cada hoja a tamaño real, la pegás sobre la placa y cortás. Ranuras y encastres calculados para placa de ${fmt(e)} mm.`,
  },
];

/** Tamaños de plancha comunes para láser, en metros (ancho × alto). */
export const TAMANOS_COMUNES: Array<{ widthM: number; heightM: number }> = [
  { widthM: 0.6, heightM: 0.4 },
  { widthM: 0.9, heightM: 0.6 },
  { widthM: 1.0, heightM: 0.6 },
  { widthM: 1.2, heightM: 0.9 },
];

/** Índice en `TAMANOS_COMUNES` del tamaño de la plancha, o -1 si es otro. */
export function tamanoComun(c: Pick<SheetConfig, "widthM" | "heightM">): number {
  return TAMANOS_COMUNES.findIndex(
    (t) => Math.abs(t.widthM - c.widthM) < 1e-6 && Math.abs(t.heightM - c.heightM) < 1e-6,
  );
}

/** "100 × 60 cm". */
export function textoTamano(c: Pick<SheetConfig, "widthM" | "heightM">): string {
  return `${fmt(c.widthM * 100)} × ${fmt(c.heightM * 100)} cm`;
}

/** Tolerancia del nesting del backend (`sheet_nester.EPS`). */
const EPS_NESTING = 0.0005;

/**
 * ¿Entra la pieza entera en una plancha vacía? Misma cuenta que el backend
 * (`nest_panels`): derecha o girada 90°. Las medidas de la pieza ya vienen a
 * escala de plancha.
 */
export function entraEnPlancha(
  p: Pick<NestingPanel, "widthM" | "heightM">,
  c: Pick<SheetConfig, "widthM" | "heightM" | "margenM">,
): boolean {
  // Área útil: la plancha menos el margen de cada borde (`margen_m`; sin el dato, 0).
  const m = margenDe(c);
  const w = c.widthM - 2 * m;
  const h = c.heightM - 2 * m;
  const derecha = p.widthM <= w + EPS_NESTING && p.heightM <= h + EPS_NESTING;
  const girada = p.heightM <= w + EPS_NESTING && p.widthM <= h + EPS_NESTING;
  return derecha || girada;
}

/** El margen de la plancha en metros: `margenM` si vino y es válido; si no, 0. */
export function margenDe(c: { margenM?: number | null } | null | undefined): number {
  const m = c?.margenM;
  return typeof m === "number" && Number.isFinite(m) && m > 0 ? m : 0;
}

/**
 * La plancha común más chica en la que entran TODAS estas piezas, o `null`.
 * `margenM`: el de la plancha actual (el mismo para cualquier tamaño en el mismo modo).
 */
export function planchaComunParaQueEntren(
  piezas: Array<Pick<NestingPanel, "widthM" | "heightM">>,
  margenM = 0,
): { widthM: number; heightM: number } | null {
  if (piezas.length === 0) return null;
  const porArea = [...TAMANOS_COMUNES].sort((a, b) => a.widthM * a.heightM - b.widthM * b.heightM);
  return porArea.find((t) => piezas.every((p) => entraEnPlancha(p, { ...t, margenM }))) ?? null;
}

/** Una pieza que no entra en la plancha y por eso no sale en los archivos. */
export interface PiezaAfuera {
  id: string;
  categoria: "wall" | "floor" | "escalera";
  widthM: number;
  heightM: number;
}

/** Las planchas de un trabajo: paredes, pisos y, si hay, escaleras (§7.16). */
interface Planchas {
  wallNesting: NestingResult;
  floorNesting: NestingResult;
  escalerasNesting?: NestingResult | null;
}

/** Todos los resultados, en el orden en que se muestran y se cortan. */
export function resultadosDePlanchas(n: Planchas): NestingResult[] {
  return [n.wallNesting, n.floorNesting, ...(n.escalerasNesting ? [n.escalerasNesting] : [])];
}

export function piezasAfuera(n: Planchas): PiezaAfuera[] {
  return resultadosDePlanchas(n).flatMap((r) =>
    r.unplaced.map((p) => ({
      id: p.id,
      categoria: p.category,
      widthM: p.widthM,
      heightM: p.heightM,
    })),
  );
}

/** "A3, B1 y B2". */
export function listaDeNombres(ids: string[]): string {
  if (ids.length <= 1) return ids.join("");
  return `${ids.slice(0, -1).join(", ")} y ${ids[ids.length - 1]}`;
}

/** "la más grande mide 120 × 70 cm": el recuadro de la pieza afuera de mayor lado. */
export function piezaMasGrande(piezas: PiezaAfuera[]): PiezaAfuera | null {
  let mejor: PiezaAfuera | null = null;
  for (const p of piezas) {
    if (!mejor || Math.max(p.widthM, p.heightM) > Math.max(mejor.widthM, mejor.heightM)) mejor = p;
  }
  return mejor;
}

/** Cuántas planchas salen, por tipo. Con planchas combinadas todo viaja en paredes. */
export function planchasPorTipo(
  n: Planchas,
  combinadas: boolean,
): { total: number; paredes: number; pisos: number; escaleras: number; combinadas: boolean } {
  const paredes = n.wallNesting.sheets.length;
  const pisos = n.floorNesting.sheets.length;
  const escaleras = n.escalerasNesting?.sheets.length ?? 0;
  return { total: paredes + pisos + escaleras, paredes, pisos, escaleras, combinadas };
}

/** "5 planchas de 100 × 60 cm: 4 de paredes y 1 de pisos". */
export function textoPlanchas(
  cuenta: ReturnType<typeof planchasPorTipo>,
  c: Pick<SheetConfig, "widthM" | "heightM">,
): string {
  const n = (k: number) => `${k} plancha${k === 1 ? "" : "s"}`;
  const base = `${n(cuenta.total)} de ${textoTamano(c)}`;
  if (cuenta.combinadas || cuenta.total === 0) return base;
  const partes = [
    cuenta.paredes > 0 ? `${cuenta.paredes} de paredes` : null,
    cuenta.pisos > 0 ? `${cuenta.pisos} de pisos` : null,
    cuenta.escaleras > 0 ? `${cuenta.escaleras} de escaleras` : null,
  ].filter((p): p is string => p !== null);
  return partes.length > 1 ? `${base}: ${listaDeNombres(partes)}` : base;
}

/** Lo que queda pendiente antes de generar, para el aviso final (uno solo). */
export interface Pendientes {
  /** `undefined`: backend sin verificación. `null`: no se pudo verificar. */
  veredicto: Verificacion["veredicto"] | null | undefined;
  unionesNoArma: number;
  unionesRevisar: number;
  avisosDelModelo: number;
  /** §7.22: los pisos y paredes grandes que no van en ninguna plancha. */
  falta: string[];
  afuera: PiezaAfuera[];
  /** Piezas ubicadas en las planchas. */
  ubicadas: number;
  /** Los encuentros que no arman o quedan para revisar, cada uno para abrirlo. */
  encuentros: Array<{ titulo: string; estado: string; grupos: number[] }>;
  /** Hay algo que el usuario tiene que saber antes de generar. */
  hayAlgo: boolean;
}

export function pendientesParaGenerar(
  v: Verificacion | null | undefined,
  afuera: PiezaAfuera[],
  ubicadas = 0,
): Pendientes {
  const veredicto = v === undefined ? undefined : v === null ? null : v.veredicto;
  const unionesNoArma = v?.resumen.unionesNoArma ?? 0;
  const unionesRevisar = v?.resumen.unionesRevisar ?? 0;
  const avisosDelModelo = agruparAvisos(v?.avisosDelModelo ?? []).length;
  return {
    veredicto,
    unionesNoArma,
    unionesRevisar,
    avisosDelModelo,
    falta: (v?.loQueFalta ?? []).map((x) => conComaDecimal(x.titulo)),
    afuera,
    ubicadas,
    encuentros: (v?.nudos ?? [])
      .filter((n) => n.estado === "no_arma" || n.estado === "revisar")
      .map((n) => ({ titulo: conComaDecimal(n.titulo), estado: n.estado, grupos: n.grupos })),
    hayAlgo:
      veredicto === null ||
      veredicto === "no_arma" ||
      veredicto === "revisar" ||
      avisosDelModelo > 0 ||
      afuera.length > 0,
  };
}

/**
 * La pieza más chica frente al espesor de la placa: el único criterio que ya
 * usa la verificación (una pieza más fina que la placa queda "para revisar").
 */
export function textoPiezaMasChica(mm: number, espesor: number): { texto: string; mirar: boolean } {
  return mm < espesor
    ? { texto: `más fina que la placa de ${fmt(espesor)} mm: mirala antes de cortar`, mirar: true }
    : { texto: `más ancha que la placa de ${fmt(espesor)} mm: se corta`, mirar: false };
}

/**
 * E3: coma decimal en los textos que llegan del backend con punto ("(1.3 mm)").
 * Sólo toca números seguidos de una unidad, para no cambiar otra cosa.
 */
export function conComaDecimal(t: string): string {
  return t.replace(/(\d)\.(\d+)(?=\s*(mm|cm|m)\b)/g, "$1,$2");
}
