// ============================================================================
// Dibujo y selección sobre la vista de planchas (ENTREGA_FRONT §6.11, §6.12).
//
// Puro: sin canvas ni React. `NestingPreview` lo usa para dibujar y para saber
// qué se tocó; los tests lo usan sin navegador.
// ============================================================================

import type { Vec2 } from "./types";
import type { AristaPieza, NestingSheet, PlacedNestingPanel, SheetConfig } from "./sheet-nester";
import { rotateEdges } from "./sheet-nester";
import { aPlancha, claseDe, COLOR_MARCAR, distanciaASegmento, type ElementoPieza, type Operacion } from "./operaciones";
import type { ErrorEnPlancha, Veredicto } from "./verificacion";
import type { BordeDePlancha } from "./ediciones-borde";
import {
  columnasParaEncuadrar,
  encuadrar,
  grillaDePlanchas,
  type Caja,
  type Grilla,
  type Vista,
} from "./visor-planchas";

/** Cómo se acomodan las planchas en el lienzo y cuánto mide un metro en pantalla. */
export interface LayoutPlanchas {
  /** Píxeles por metro de plancha. */
  scale: number;
  offsetX: number;
  offsetY: number;
  /** Esquina de la plancha `i`, en metros del lienzo. */
  origen: (i: number) => Vec2;
}

/**
 * El acomodo que dibuja el visor: las planchas en grilla (`grillaDePlanchas`),
 * con las columnas que mejor llenan el recuadro, y "ver todo" como vista
 * (`aplicarVista` la cambia; por defecto, la de ver todo).
 */
export function layoutPlanchas(
  cantidad: number,
  config: Pick<SheetConfig, "widthM" | "heightM">,
  dims: { w: number; h: number },
  aplicarVista: (base: Vista) => Vista = (b) => b,
  cols?: number,
): LayoutPlanchas {
  const c = cols ?? columnasParaEncuadrar(cantidad, config, dims.w / Math.max(dims.h, 1));
  const g = grillaDePlanchas(cantidad, config, c);
  return layoutConVista(g, aplicarVista(encuadrar(g.caja, dims)));
}

/** El acomodo de una grilla con una vista dada. */
export function layoutConVista(g: Grilla, v: Vista): LayoutPlanchas {
  return { scale: v.scale, offsetX: v.offsetX, offsetY: v.offsetY, origen: g.origen };
}

/** Un trazo listo para el lienzo, en metros del lienzo. */
export interface TrazoPlancha {
  a: Vec2;
  b: Vec2;
  arista: AristaPieza;
  /** Grabado (`mark_segments`), no corte. */
  esMarca: boolean;
}

/** Las aristas de una pieza ubicada (corte y grabado), en metros del lienzo. */
export function trazosDePieza(placed: PlacedNestingPanel, origen: Vec2): TrazoPlancha[] {
  const px = origen.x + placed.x;
  const py = origen.y + placed.y;
  const rot = <E extends AristaPieza>(es: E[]) =>
    placed.rotated ? rotateEdges(es, placed.panel.widthM) : es;
  const mover = (e: AristaPieza, esMarca: boolean): TrazoPlancha => ({
    a: { x: px + e.a.x, y: py + e.a.y },
    b: { x: px + e.b.x, y: py + e.b.y },
    arista: e,
    esMarca,
  });
  return [
    ...rot(placed.panel.edges).map((e) => mover(e, false)),
    ...rot(placed.panel.markSegments ?? []).map((e) => mover(e, true)),
  ];
}

export interface EstiloTrazo {
  color: string;
  ancho: number;
  punteado: boolean;
}

/**
 * Negro = cortar, rojo = marcar, gris punteado = omitir (§6.11.4). Sin
 * `operacion` (backend anterior), como antes: el color de la pieza, o rojo si
 * es una abertura grabada o un grabado.
 */
export function estiloDeTrazo(
  t: TrazoPlancha,
  colores: { corte: string; pieza: string; flex: string; omitir: string },
  piezaGrabada: boolean,
): EstiloTrazo {
  const e = t.arista;
  switch (e.operacion) {
    case "omitir":
      return { color: colores.omitir, ancho: 1, punteado: true };
    case "marcar":
      return { color: COLOR_MARCAR, ancho: 1.25, punteado: false };
    case "cortar":
      return { color: e.flex ? colores.flex : colores.corte, ancho: e.flex ? 0.8 : 1.25, punteado: false };
    default:
      if (t.esMarca) return { color: COLOR_MARCAR, ancho: 1.25, punteado: false };
      if (e.flex) return { color: colores.flex, ancho: 0.8, punteado: false };
      if (piezaGrabada && e.hole) return { color: COLOR_MARCAR, ancho: 1.25, punteado: false };
      return { color: colores.pieza, ancho: 1.25, punteado: false };
  }
}

/**
 * Área de toque de una línea, en píxeles de pantalla (no depende del zoom).
 * Con 6 px había que acercarse al 800 % para acertarle a un borde: con 14 px
 * se elige con el dedo o el mouse a la vista normal, y entre dos líneas
 * cercanas gana la más próxima.
 */
export const TOQUE_PX = 14;

/** Lo que identifica un elemento elegido en la plancha. */
export interface ElementoElegido {
  panelId: string;
  groupId: number | null;
  elemento: string;
}

/**
 * La arista más cercana a un punto del lienzo (en metros), si está a menos de
 * `toleranciaPx`. Sólo aristas con `elemento`: las demás no se pueden editar.
 */
export function aristaTocada(
  sheets: NestingSheet[],
  layout: LayoutPlanchas,
  punto: Vec2,
  toleranciaPx = TOQUE_PX,
): ElementoElegido | null {
  let mejor: { d: number; sel: ElementoElegido } | null = null;
  sheets.forEach((sheet, si) => {
    const origen = layout.origen(si);
    for (const placed of sheet.panels) {
      for (const t of trazosDePieza(placed, origen)) {
        if (!t.arista.elemento) continue;
        const d = distanciaASegmento(punto, t.a, t.b) * layout.scale;
        if (d <= toleranciaPx && (!mejor || d < mejor.d)) {
          mejor = {
            d,
            sel: {
              panelId: placed.panel.id,
              groupId: placed.panel.groupId ?? null,
              elemento: t.arista.elemento,
            },
          };
        }
      }
    }
  });
  return (mejor as { d: number; sel: ElementoElegido } | null)?.sel ?? null;
}

/** ¿Este trazo es del elemento elegido? */
export function esDelElegido(
  placed: PlacedNestingPanel,
  t: TrazoPlancha,
  elegido: ElementoElegido | null,
): boolean {
  return !!elegido && placed.panel.id === elegido.panelId && t.arista.elemento === elegido.elemento;
}

/** Un tramo de un error, ya sobre la plancha (metros del lienzo). */
export interface TramoDeError {
  a: Vec2;
  b: Vec2;
  error: ErrorEnPlancha;
}

/**
 * Los tramos de los errores sobre cada pieza ubicada (§2.5.2): misma
 * transformación que `edges`. Se reconoce la pieza por su grupo; si el panel
 * no trae grupo (backend anterior), por su etiqueta.
 */
export function tramosDeErrores(
  sheets: NestingSheet[],
  layout: Pick<LayoutPlanchas, "origen">,
  errores: Map<number, ErrorEnPlancha[]>,
): TramoDeError[] {
  if (errores.size === 0) return [];
  const porEtiqueta = new Map<string, ErrorEnPlancha[]>();
  for (const lista of errores.values()) {
    for (const e of lista) porEtiqueta.set(e.pieza, [...(porEtiqueta.get(e.pieza) ?? []), e]);
  }
  const out: TramoDeError[] = [];
  sheets.forEach((sheet, si) => {
    const o = layout.origen(si);
    for (const placed of sheet.panels) {
      const g = placed.panel.groupId;
      const deLaPieza = g != null ? errores.get(g) : porEtiqueta.get(placed.panel.id);
      if (!deLaPieza) continue;
      const ubicacion = { x: o.x + placed.x, y: o.y + placed.y, rotated: placed.rotated };
      for (const error of deLaPieza) {
        for (const t of error.tramos) {
          out.push({
            a: aPlancha(t.a, ubicacion, placed.panel.widthM),
            b: aPlancha(t.b, ubicacion, placed.panel.widthM),
            error,
          });
        }
      }
    }
  });
  return out;
}

/** El tramo de error más cercano a un punto, si está a menos de `toleranciaPx`. */
export function errorTocado(
  tramos: TramoDeError[],
  scale: number,
  punto: Vec2,
  toleranciaPx = 8,
): TramoDeError | null {
  let mejor: { d: number; t: TramoDeError } | null = null;
  for (const t of tramos) {
    const d = distanciaASegmento(punto, t.a, t.b) * scale;
    if (d <= toleranciaPx && (!mejor || d < mejor.d)) mejor = { d, t };
  }
  return mejor?.t ?? null;
}

// ---------------------------------------------------------------------------
// §6.21: correr un borde a mano. Los bordes vienen en `panel.bordes`, en el
// marco de la pieza (el de `panel.edges`); acá se llevan a la plancha.

/** Un borde de una pieza, ya sobre la plancha (metros del lienzo). */
export interface BordeEnLienzo {
  a: Vec2;
  b: Vec2;
  panelId: string;
  groupId: number | null;
  indice: number;
  borde: BordeDePlancha;
}

/** Los bordes de una pieza ubicada, en metros del lienzo. */
export function bordesDePieza(placed: PlacedNestingPanel, origen: Vec2): BordeEnLienzo[] {
  const ubic = { x: origen.x + placed.x, y: origen.y + placed.y, rotated: placed.rotated };
  return (placed.panel.bordes ?? []).map((borde, indice) => ({
    a: aPlancha(borde.a, ubic, placed.panel.widthM),
    b: aPlancha(borde.b, ubic, placed.panel.widthM),
    panelId: placed.panel.id,
    groupId: placed.panel.groupId ?? null,
    indice,
    borde,
  }));
}

/** El borde elegido para correrlo. */
export interface BordeElegido {
  panelId: string;
  groupId: number;
  indice: number;
  borde: BordeDePlancha;
}

/** El borde más cercano al punto tocado (dentro de la tolerancia en píxeles), o `null`. */
export function bordeTocado(
  sheets: NestingSheet[],
  layout: LayoutPlanchas,
  punto: Vec2,
  toleranciaPx = TOQUE_PX,
): BordeElegido | null {
  let mejor: { d: number; sel: BordeElegido } | null = null;
  sheets.forEach((sheet, si) => {
    const origen = layout.origen(si);
    for (const placed of sheet.panels) {
      for (const b of bordesDePieza(placed, origen)) {
        if (b.groupId == null) continue;
        const d = distanciaASegmento(punto, b.a, b.b) * layout.scale;
        if (d <= toleranciaPx && (!mejor || d < mejor.d)) {
          mejor = { d, sel: { panelId: b.panelId, groupId: b.groupId, indice: b.indice, borde: b.borde } };
        }
      }
    }
  });
  return (mejor as { d: number; sel: BordeElegido } | null)?.sel ?? null;
}

/**
 * Tramos a resaltar (las sugerencias `mover_borde`: `borde_en_plancha`), por
 * grupo y en el marco de la pieza, llevados al lienzo.
 */
export function tramosResaltados(
  sheets: NestingSheet[],
  layout: LayoutPlanchas,
  porGrupo: Map<number, Array<{ a: Vec2; b: Vec2 }>>,
): Array<{ a: Vec2; b: Vec2 }> {
  if (porGrupo.size === 0) return [];
  const out: Array<{ a: Vec2; b: Vec2 }> = [];
  sheets.forEach((sheet, si) => {
    const origen = layout.origen(si);
    for (const placed of sheet.panels) {
      const g = placed.panel.groupId;
      const tramos = g != null ? porGrupo.get(g) : undefined;
      if (!tramos) continue;
      const ubic = { x: origen.x + placed.x, y: origen.y + placed.y, rotated: placed.rotated };
      for (const t of tramos) {
        out.push({ a: aPlancha(t.a, ubic, placed.panel.widthM), b: aPlancha(t.b, ubic, placed.panel.widthM) });
      }
    }
  });
  return out;
}

// ---------------------------------------------------------------------------
// Después de una edición (B12): el nesting se vuelve a calcular y las piezas
// pueden cambiar de plancha. Se busca la pieza editada donde haya quedado, se
// la encuadra y se dice cómo quedó, igual que el instructivo.

/** Dónde quedó una pieza (por grupo) en una lista de planchas. */
export function dondeQuedo(
  sheets: NestingSheet[],
  grupo: number,
): { plancha: number; placed: PlacedNestingPanel } | null {
  for (let si = 0; si < sheets.length; si++) {
    const placed = sheets[si].panels.find((p) => p.panel.groupId === grupo);
    if (placed) return { plancha: si, placed };
  }
  return null;
}

/** Cómo quedó el armado después de un cambio en la plancha. */
export interface ResultadoDeCambio {
  /** Lugares que dejaron de tener problema. */
  /** Sólo si el veredicto de la maqueta cambió: puede empeorar sin que falle ningún encuentro. */
  veredicto?: { antes: Veredicto; despues: Veredicto };
  resueltos: number;
  /** Uniones nuevas que no arman. */
  nuevos: number;
  /** El estado de la pieza tocada después del cambio, si se sabe. */
  estadoPieza: string | null;
  /** `false`: el reporte nuevo no vino (no se pudo medir). */
  medido: boolean;
}

type ResumenMin = { nudos: number; unionesNoArma: number };
type ReporteMin = {
  veredicto?: Veredicto;
  resumen: ResumenMin;
  piezas: Map<string, { grupo: number; estado: string }>;
} | null | undefined;

/** Antes y después, con la misma cuenta que el instructivo (`AssemblyWindow`). */
export function resultadoDeCambio(antes: ReporteMin, despues: ReporteMin, grupo: number): ResultadoDeCambio {
  if (!despues) return { resueltos: 0, nuevos: 0, estadoPieza: null, medido: false };
  let estadoPieza: string | null = null;
  for (const p of despues.piezas.values()) if (p.grupo === grupo) estadoPieza = p.estado;
  if (!antes) return { resueltos: 0, nuevos: 0, estadoPieza, medido: true };
  return {
    ...(antes.veredicto && despues.veredicto && antes.veredicto !== despues.veredicto && {
      veredicto: { antes: antes.veredicto, despues: despues.veredicto },
    }),
    resueltos: Math.max(antes.resumen.nudos - despues.resumen.nudos, 0),
    nuevos: Math.max(despues.resumen.unionesNoArma - antes.resumen.unionesNoArma, 0),
    estadoPieza,
    medido: true,
  };
}

/** Para saber si un cambio de veredicto es para peor. */
export const GRAVEDAD: Record<Veredicto, number> = { listo: 0, revisar: 1, no_arma: 2 };

/** Cómo se lee el estado de una pieza en una frase. */
export const ESTADO_DE_PIEZA: Record<string, string> = {
  ok: "encaja",
  revisar: "queda para revisar",
  no_arma: "no arma",
  sin_verificar: "sin uniones medidas",
};

/** Un elemento cuya operación no es la de siempre: un cambio del usuario. */
export interface CambioDeOperacion {
  pieza: string;
  grupo: number;
  elemento: { id: string; tipo: string; clase?: string | null };
  operacion: Operacion;
  porDefecto: Operacion;
}

/**
 * Los cambios de cortar / marcar / no sale que tiene la plancha: los elementos
 * que llegan con una operación distinta de la de siempre. Sale del nesting
 * mismo (lo que de verdad se va a cortar), no de lo que se pidió.
 */
export function cambiosDeOperacion(sheets: NestingSheet[]): CambioDeOperacion[] {
  const out: CambioDeOperacion[] = [];
  const vistos = new Set<string>();
  for (const sh of sheets) {
    for (const p of sh.panels) {
      const g = p.panel.groupId;
      if (g == null) continue;
      for (const el of p.panel.elementos ?? []) {
        if (el.operacion === el.porDefecto) continue;
        const k = `${g}:${el.id}`;
        if (vistos.has(k)) continue;
        vistos.add(k);
        out.push({ pieza: p.panel.id, grupo: g, elemento: { id: el.id, tipo: el.tipo, clase: el.clase ?? null }, operacion: el.operacion, porDefecto: el.porDefecto });
      }
    }
  }
  return out;
}

/** Un encuentro con problema (una unión), con cada una de sus piezas. */
export interface EncuentroEnPlancha {
  union: number;
  nudo: number | null;
  lados: ErrorEnPlancha[];
}

/**
 * E4: la lista de la plancha agrupada por encuentro. Cada unión trae un renglón
 * por pieza (el mismo problema visto desde cada lado): contarlos como fallas
 * aparte duplicaba los problemas.
 */
export function erroresPorEncuentro(lista: ErrorEnPlancha[]): EncuentroEnPlancha[] {
  const out = new Map<number, EncuentroEnPlancha>();
  for (const e of lista) {
    const ya = out.get(e.union);
    if (ya) ya.lados.push(e);
    else out.set(e.union, { union: e.union, nudo: e.nudo, lados: [e] });
  }
  return [...out.values()];
}

// ---------------------------------------------------------------------------
// Selección de varias líneas (cortar / marcar / no sale de a muchas).

/** Clave de un elemento elegido: pieza + elemento. */
export function claveDeElegido(e: Pick<ElementoElegido, "panelId" | "elemento">): string {
  return `${e.panelId}|${e.elemento}`;
}

/** ¿Este trazo es de alguno de los elegidos? */
export function esDeLosElegidos(
  placed: PlacedNestingPanel,
  t: TrazoPlancha,
  claves: Set<string>,
): boolean {
  return !!t.arista.elemento && claves.has(`${placed.panel.id}|${t.arista.elemento}`);
}

/** Suma o quita un elemento de la selección (Shift / Ctrl + clic). */
export function alternarEnSeleccion(sel: ElementoElegido[], e: ElementoElegido): ElementoElegido[] {
  const k = claveDeElegido(e);
  return sel.some((x) => claveDeElegido(x) === k)
    ? sel.filter((x) => claveDeElegido(x) !== k)
    : [...sel, e];
}

/** Une dos selecciones sin repetir. */
export function sumarSeleccion(sel: ElementoElegido[], mas: ElementoElegido[]): ElementoElegido[] {
  const ya = new Set(sel.map(claveDeElegido));
  return [...sel, ...mas.filter((e) => !ya.has(claveDeElegido(e)))];
}

/** ¿El segmento toca el rectángulo (los dos en metros)? */
export function segmentoTocaCaja(a: Vec2, b: Vec2, c: Caja): boolean {
  const dentro = (p: Vec2) => p.x >= c.minX && p.x <= c.maxX && p.y >= c.minY && p.y <= c.maxY;
  if (dentro(a) || dentro(b)) return true;
  // Liang–Barsky: recorta el segmento contra la caja.
  let t0 = 0;
  let t1 = 1;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lados: Array<[number, number]> = [
    [-dx, a.x - c.minX],
    [dx, c.maxX - a.x],
    [-dy, a.y - c.minY],
    [dy, c.maxY - a.y],
  ];
  for (const [p, q] of lados) {
    if (p === 0) {
      if (q < 0) return false;
      continue;
    }
    const r = q / p;
    if (p < 0) t0 = Math.max(t0, r);
    else t1 = Math.min(t1, r);
    if (t0 > t1) return false;
  }
  return true;
}

/** Los elementos con alguna línea dentro del recuadro (metros del lienzo). */
export function elementosEnRecuadro(
  sheets: NestingSheet[],
  layout: Pick<LayoutPlanchas, "origen">,
  caja: Caja,
): ElementoElegido[] {
  const out: ElementoElegido[] = [];
  const vistos = new Set<string>();
  sheets.forEach((sheet, si) => {
    const origen = layout.origen(si);
    for (const placed of sheet.panels) {
      for (const t of trazosDePieza(placed, origen)) {
        const el = t.arista.elemento;
        if (!el) continue;
        const k = `${placed.panel.id}|${el}`;
        if (vistos.has(k) || !segmentoTocaCaja(t.a, t.b, caja)) continue;
        vistos.add(k);
        out.push({ panelId: placed.panel.id, groupId: placed.panel.groupId ?? null, elemento: el });
      }
    }
  });
  return out;
}

/** Un elemento elegido con todo lo que hace falta para la ficha. */
export interface ElegidoConDatos {
  sel: ElementoElegido;
  pieza: string;
  plancha: number;
  elemento: ElementoPieza;
}

/** Los datos de cada elegido (los que ya no existen en el nesting se descartan). */
export function datosDeElegidos(sheets: NestingSheet[], sel: ElementoElegido[]): ElegidoConDatos[] {
  const pedidos = new Map(sel.map((e) => [claveDeElegido(e), e]));
  const out: ElegidoConDatos[] = [];
  sheets.forEach((sheet, si) => {
    for (const p of sheet.panels) {
      for (const el of p.panel.elementos ?? []) {
        const e = pedidos.get(`${p.panel.id}|${el.id}`);
        if (!e) continue;
        pedidos.delete(`${p.panel.id}|${el.id}`);
        out.push({ sel: e, pieza: p.panel.id, plancha: si, elemento: el });
      }
    }
  });
  return out;
}

/**
 * Atajos de selección: todos los elementos de un tipo en una pieza, en una
 * plancha (índice en `sheets`) o en toda la maqueta.
 */
export function elementosDelTipo(
  sheets: NestingSheet[],
  tipo: string,
  donde: { pieza?: string; plancha?: number } = {},
): ElementoElegido[] {
  const out: ElementoElegido[] = [];
  sheets.forEach((sheet, si) => {
    if (donde.plancha != null && si !== donde.plancha) return;
    for (const p of sheet.panels) {
      if (donde.pieza != null && p.panel.id !== donde.pieza) continue;
      for (const el of p.panel.elementos ?? []) {
        if (claseDe(el) !== tipo) continue;
        out.push({ panelId: p.panel.id, groupId: p.panel.groupId ?? null, elemento: el.id });
      }
    }
  });
  return out;
}

/** La caja (metros del lienzo) de las líneas de los elegidos, o `null`. */
export function cajaDeElegidos(
  sheets: NestingSheet[],
  layout: Pick<LayoutPlanchas, "origen">,
  claves: Set<string>,
): Caja | null {
  if (claves.size === 0) return null;
  let c: Caja | null = null;
  sheets.forEach((sheet, si) => {
    const origen = layout.origen(si);
    for (const placed of sheet.panels) {
      for (const t of trazosDePieza(placed, origen)) {
        if (!esDeLosElegidos(placed, t, claves)) continue;
        const k: Caja = {
          minX: Math.min(t.a.x, t.b.x),
          minY: Math.min(t.a.y, t.b.y),
          maxX: Math.max(t.a.x, t.b.x),
          maxY: Math.max(t.a.y, t.b.y),
        };
        c = c
          ? { minX: Math.min(c.minX, k.minX), minY: Math.min(c.minY, k.minY), maxX: Math.max(c.maxX, k.maxX), maxY: Math.max(c.maxY, k.maxY) }
          : k;
      }
    }
  });
  return c;
}

/** La caja de una pieza (por grupo o por etiqueta) en el lienzo, o `null`. */
export function cajaDePieza(
  sheets: NestingSheet[],
  layout: Pick<LayoutPlanchas, "origen">,
  quien: { grupo?: number; pieza?: string },
): Caja | null {
  for (let si = 0; si < sheets.length; si++) {
    const pl = sheets[si].panels.find((p) =>
      quien.grupo != null ? p.panel.groupId === quien.grupo : p.panel.id === quien.pieza,
    );
    if (!pl) continue;
    const o = layout.origen(si);
    return { minX: o.x + pl.x, minY: o.y + pl.y, maxX: o.x + pl.x + pl.effectiveW, maxY: o.y + pl.y + pl.effectiveH };
  }
  return null;
}

/** Nombre en plural de un tipo de elemento, para los atajos y la lista. */
export function pluralDeTipo(tipo: string, n: number): string {
  const uno = n === 1;
  switch (tipo) {
    case "abertura":
    case "vano":
      return uno ? "abertura" : "aberturas";
    case "hueco":
      return uno ? "hueco" : "huecos";
    case "ranura":
      return uno ? "ranura" : "ranuras";
    case "contorno":
      return uno ? "contorno" : "contornos";
    case "corte_usuario":
      return uno ? "corte propio" : "cortes propios";
    case "linea":
      return uno ? "línea" : "líneas";
    case "flex":
      return uno ? "patrón de flexión" : "patrones de flexión";
    default:
      return uno ? "línea" : "líneas";
  }
}

/** Un grupo de la lista "Cambios en las planchas": una pieza, un tipo, una operación. */
export interface GrupoDeCambios {
  clave: string;
  pieza: string;
  grupo: number;
  tipo: string;
  operacion: Operacion;
  porDefecto: Operacion;
  /** Cada línea, numerada dentro de su pieza y tipo ("abertura 2"). */
  lineas: Array<CambioDeOperacion & { numero: number }>;
}

/**
 * Agrupa los cambios por pieza, tipo y operación, y numera cada elemento según
 * su orden en la pieza (el mismo número siempre para la misma abertura), para
 * que dos cambios de la misma pieza se distingan.
 */
export function agruparCambios(sheets: NestingSheet[], cambios: CambioDeOperacion[]): GrupoDeCambios[] {
  // Número de cada elemento dentro de su pieza y tipo, en el orden del backend.
  const numero = new Map<string, number>();
  for (const sh of sheets) {
    for (const p of sh.panels) {
      const cuenta = new Map<string, number>();
      for (const el of p.panel.elementos ?? []) {
        const n = (cuenta.get(claseDe(el)) ?? 0) + 1;
        cuenta.set(claseDe(el), n);
        numero.set(`${p.panel.groupId}:${el.id}`, n);
      }
    }
  }
  const out = new Map<string, GrupoDeCambios>();
  for (const c of cambios) {
    const k = `${c.grupo}:${claseDe(c.elemento)}:${c.operacion}`;
    let g = out.get(k);
    if (!g) {
      g = { clave: k, pieza: c.pieza, grupo: c.grupo, tipo: claseDe(c.elemento), operacion: c.operacion, porDefecto: c.porDefecto, lineas: [] };
      out.set(k, g);
    }
    g.lineas.push({ ...c, numero: numero.get(`${c.grupo}:${c.elemento.id}`) ?? g.lineas.length + 1 });
  }
  for (const g of out.values()) g.lineas.sort((a, b) => a.numero - b.numero);
  return [...out.values()];
}

/**
 * Lo que mide un elemento en la plancha (mm, ancho × alto de sus líneas). El
 * backend manda todo hueco interior como "abertura" (también ranuras chicas):
 * la medida ayuda a reconocer cuál es cuál.
 */
export function medidaDeElemento(
  sheets: NestingSheet[],
  pieza: string,
  elemento: string,
): { anchoMm: number; altoMm: number } | null {
  for (const sh of sheets) {
    const p = sh.panels.find((x) => x.panel.id === pieza);
    if (!p) continue;
    const es = [...p.panel.edges, ...(p.panel.markSegments ?? [])].filter((e) => e.elemento === elemento);
    if (es.length === 0) return null;
    const xs = es.flatMap((e) => [e.a.x, e.b.x]);
    const ys = es.flatMap((e) => [e.a.y, e.b.y]);
    const r = (v: number) => Math.round(v * 10000) / 10;
    return { anchoMm: r(Math.max(...xs) - Math.min(...xs)), altoMm: r(Math.max(...ys) - Math.min(...ys)) };
  }
  return null;
}
