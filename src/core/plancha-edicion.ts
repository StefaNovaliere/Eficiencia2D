// ============================================================================
// Dibujo y selección sobre la vista de planchas (ENTREGA_FRONT §6.11, §6.12).
//
// Puro: sin canvas ni React. `NestingPreview` lo usa para dibujar y para saber
// qué se tocó; los tests lo usan sin navegador.
// ============================================================================

import type { Vec2 } from "./types";
import type { AristaPieza, NestingSheet, PlacedNestingPanel, SheetConfig } from "./sheet-nester";
import { rotateEdges } from "./sheet-nester";
import { aPlancha, COLOR_MARCAR, distanciaASegmento, type Operacion } from "./operaciones";
import type { ErrorEnPlancha } from "./verificacion";
import type { BordeDePlancha } from "./ediciones-borde";

/** Cómo se acomodan las planchas en el lienzo y cuánto mide un metro en pantalla. */
export interface LayoutPlanchas {
  /** Píxeles por metro de plancha. */
  scale: number;
  offsetX: number;
  offsetY: number;
  /** Esquina de la plancha `i`, en metros del lienzo. */
  origen: (i: number) => Vec2;
}

/** El mismo acomodo que dibuja `SheetCanvas`: hasta 4 planchas por fila. */
export function layoutPlanchas(
  cantidad: number,
  config: Pick<SheetConfig, "widthM" | "heightM">,
  dims: { w: number; h: number },
  aplicarVista: (base: { scale: number; offsetX: number; offsetY: number }) => {
    scale: number;
    offsetX: number;
    offsetY: number;
  } = (b) => b,
): LayoutPlanchas {
  const cols = Math.max(1, Math.min(cantidad, 4));
  const rows = Math.max(1, Math.ceil(cantidad / cols));
  const spacing = 0.05;
  const totalW = cols * config.widthM + (cols - 1) * spacing;
  const padding = 40;
  const availW = dims.w - padding * 2;
  const availH = dims.h - padding * 2;
  // E8: entre filas queda siempre lugar para el rótulo "Plancha N" (22 px a la
  // vista completa); con 5 cm fijos, en planchas grandes el rótulo de la fila
  // de abajo se pisaba con la de arriba.
  const ROTULO_PX = 22;
  const fitW = availW / totalW;
  const fitH = Math.max(availH - (rows - 1) * ROTULO_PX, 1) / (rows * config.heightM);
  const fitScale = Math.min(fitW, fitH);
  const spacingY = Math.max(spacing, ROTULO_PX / fitScale);
  const totalH = rows * config.heightM + (rows - 1) * spacingY;
  const { scale, offsetX, offsetY } = aplicarVista({
    scale: fitScale,
    offsetX: padding + (availW - totalW * fitScale) / 2,
    offsetY: padding + (availH - totalH * fitScale) / 2,
  });
  return {
    scale,
    offsetX,
    offsetY,
    origen: (i) => ({
      x: (i % cols) * (config.widthM + spacing),
      y: Math.floor(i / cols) * (config.heightM + spacingY),
    }),
  };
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

/**
 * La vista (zoom y desplazamiento, `CanvasView`) que deja la pieza `placed` de
 * la plancha `plancha` en el centro del recuadro, ocupando cerca de la mitad.
 * `base` es el acomodo sin zoom (`layoutPlanchas` con la vista identidad).
 */
export function vistaParaEnfocar(
  base: LayoutPlanchas,
  plancha: number,
  placed: Pick<PlacedNestingPanel, "x" | "y" | "effectiveW" | "effectiveH">,
  dims: { w: number; h: number },
  maxZoom = 8,
): { zoom: number; panX: number; panY: number } {
  const o = base.origen(plancha);
  const cx = base.offsetX + (o.x + placed.x + placed.effectiveW / 2) * base.scale;
  const cy = base.offsetY + (o.y + placed.y + placed.effectiveH / 2) * base.scale;
  const wPx = Math.max(placed.effectiveW * base.scale, 1);
  const hPx = Math.max(placed.effectiveH * base.scale, 1);
  const zoom = Math.max(1, Math.min(maxZoom, Math.min((dims.w * 0.5) / wPx, (dims.h * 0.5) / hPx)));
  // Pantalla = base · zoom + pan: el centro de la pieza al centro del recuadro.
  const panX = Math.min(0, Math.max(dims.w * (1 - zoom), dims.w / 2 - cx * zoom));
  const panY = Math.min(0, Math.max(dims.h * (1 - zoom), dims.h / 2 - cy * zoom));
  return { zoom, panX, panY };
}

/** Cómo quedó el armado después de un cambio en la plancha. */
export interface ResultadoDeCambio {
  /** Lugares que dejaron de tener problema. */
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
    resueltos: Math.max(antes.resumen.nudos - despues.resumen.nudos, 0),
    nuevos: Math.max(despues.resumen.unionesNoArma - antes.resumen.unionesNoArma, 0),
    estadoPieza,
    medido: true,
  };
}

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
  elemento: { id: string; tipo: string };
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
        out.push({ pieza: p.panel.id, grupo: g, elemento: { id: el.id, tipo: el.tipo }, operacion: el.operacion, porDefecto: el.porDefecto });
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
