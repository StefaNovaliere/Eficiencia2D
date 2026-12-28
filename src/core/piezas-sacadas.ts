// ============================================================================
// Las piezas que se sacaron desde Planchas, recordadas por pestaña y proyecto.
// El proyecto guarda sólo el grupo descartado: sin esto, al pasar por Descarga
// la pieza "A16" volvía con el nombre de su capa del modelo, y recuperarla
// perdía lo que la persona había decidido antes sobre ella.
// ============================================================================

import { piezasEliminadas, type PiezaEliminada } from "./eliminar-planchas";
import type { ClassificationOverride } from "./pipeline";

const CLAVE = "e2d-piezas-sacadas";

export interface PiezaSacada extends PiezaEliminada {
  /** Se sacó en Planchas: `nombre` es su código ("A16"). Si no, es el nombre que tiene en el modelo. */
  enPlanchas?: boolean;
}

export interface RecuerdoDeSacadas {
  /** Código de cada pieza sacada en Planchas, por grupo. */
  nombres: ReadonlyMap<number, string>;
  /** Lo que la persona había decidido sobre ese grupo antes de sacarlo. */
  previos: ReadonlyMap<number, ClassificationOverride>;
}

export const SIN_SACADAS: RecuerdoDeSacadas = { nombres: new Map(), previos: new Map() };

export function leerSacadas(proyecto: string | null | undefined): RecuerdoDeSacadas {
  if (!proyecto || typeof window === "undefined") return SIN_SACADAS;
  try {
    const x = JSON.parse(sessionStorage.getItem(CLAVE) ?? "null");
    if (x?.proyecto !== proyecto) return SIN_SACADAS;
    return { nombres: new Map(x.nombres), previos: new Map(x.previos) };
  } catch {
    return SIN_SACADAS;
  }
}

export function guardarSacadas(proyecto: string | null | undefined, r: RecuerdoDeSacadas): void {
  if (!proyecto) return;
  try {
    sessionStorage.setItem(CLAVE, JSON.stringify({ proyecto, nombres: [...r.nombres], previos: [...r.previos] }));
  } catch {
    /* sin lugar: mientras no se salga de la pantalla se recuerda igual */
  }
}

/** Lo que la persona sacó, con su código si lo sacó en Planchas. */
export function piezasSacadas(
  overrides: ClassificationOverride[],
  grupos: Parameters<typeof piezasEliminadas>[1],
  nombres: ReadonlyMap<number, string>,
): PiezaSacada[] {
  return piezasEliminadas(overrides, grupos, nombres).map((p) => ({ ...p, enPlanchas: nombres.has(p.grupo) }));
}
