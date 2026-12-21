// ============================================================================
// Dibujo y selección sobre la vista de planchas (ENTREGA_FRONT §6.11, §6.12).
//
// Puro: sin canvas ni React. `NestingPreview` lo usa para dibujar y para saber
// qué se tocó; los tests lo usan sin navegador.
// ============================================================================

import type { Vec2 } from "./types";
import type { AristaPieza, NestingSheet, PlacedNestingPanel, SheetConfig } from "./sheet-nester";
import { rotateEdges } from "./sheet-nester";
import { aPlancha, COLOR_MARCAR, distanciaASegmento } from "./operaciones";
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
  const totalH = rows * config.heightM + (rows - 1) * spacing;
  const padding = 40;
  const availW = dims.w - padding * 2;
  const availH = dims.h - padding * 2;
  const fitScale = Math.min(availW / totalW, availH / totalH);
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
      y: Math.floor(i / cols) * (config.heightM + spacing),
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
  toleranciaPx = 6,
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
  toleranciaPx = 6,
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
