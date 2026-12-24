// ============================================================================
// Nesting types (thin client)
//
// El algoritmo de nesting (MAXRECTS) vive en el backend. Acá sólo quedan los
// tipos que devuelve `/api/nesting-preview` y un helper de DIBUJO 2D puro
// (`rotateEdges`) que usa `NestingPreview` para pintar paneles rotados.
// ============================================================================

import type { Vec2 } from "./types";
import type { ElementoPieza, Operacion } from "./operaciones";
import type { BordeDePlancha } from "./ediciones-borde";

export interface SheetConfig {
  widthM: number;
  heightM: number;
  gapM: number;
  /**
   * Margen de cada borde de la plancha que no se usa (`config.margen_m` de
   * `/nesting-preview`): 0,003 en láser, 0 en papel. Sin el campo, 0.
   */
  margenM?: number;
}

export const DEFAULT_SHEET: SheetConfig = {
  widthM: 1.0,
  heightM: 0.6,
  gapM: 0.003,
};

/** Una arista de una pieza en su marco propio (metros de plancha). */
export interface AristaPieza {
  a: Vec2;
  b: Vec2;
  hole?: boolean;
  flex?: boolean;
  joint?: boolean;
  /** §7.3: id del elemento de la pieza al que pertenece. */
  elemento?: string | null;
  /** §7.3: lo que hace la cortadora con ella. Las omitidas llegan igual, para dibujarlas punteadas. */
  operacion?: Operacion;
}

export interface NestingPanel {
  id: string;
  category: "wall" | "floor" | "escalera";
  widthM: number;
  heightM: number;
  edges: AristaPieza[];
  /** Grabado (líneas de marca, cortes tipo línea): rojo, en el mismo marco que `edges`. */
  markSegments?: AristaPieza[];
  /** When true, this component's openings (hole edges) are engraved (red) not cut. */
  isMark?: boolean;
  /** §7.3: grupo del modelo. Las decisiones se guardan por grupo, no por etiqueta. */
  groupId?: number | null;
  /** §7.3: los elementos de la pieza con lo que hace la cortadora con cada uno. */
  elementos?: ElementoPieza[];
  /** §7.5: sus bordes rectos, para correrlos a mano. */
  bordes?: BordeDePlancha[];
}

export interface PlacedNestingPanel {
  panel: NestingPanel;
  x: number;
  y: number;
  rotated: boolean;
  effectiveW: number;
  effectiveH: number;
}

export interface NestingSheet {
  index: number;
  panels: PlacedNestingPanel[];
  utilization: number;
}

export interface NestingResult {
  sheets: NestingSheet[];
  config: SheetConfig;
  scaleDenom: number;
  unplaced: NestingPanel[];
}

/** Rota las aristas de un panel 90° (dibujo 2D puro). Lo usa NestingPreview. */
export function rotateEdges<E extends AristaPieza>(edges: E[], originalW: number): E[] {
  return edges.map((e) => ({
    ...e,
    a: { x: e.a.y, y: originalW - e.a.x },
    b: { x: e.b.y, y: originalW - e.b.x },
  }));
}
