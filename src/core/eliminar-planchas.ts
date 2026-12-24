// ============================================================================
// Eliminar piezas o líneas desde la plancha (pedido del dueño, 24/12): si el
// modelo trae de más, se saca acá. Una pieza eliminada es un descarte
// (`overrides`); una línea eliminada es "no sale" (`operaciones: omitir`). Las dos
// cosas ya las entiende el backend, que vuelve a medir el armado.
// ============================================================================

import type { ClassificationOverride } from "./pipeline";
import type { ElegidoConDatos } from "./plancha-edicion";
import type { Operacion } from "./operaciones";

export interface PiezaEliminada {
  grupo: number;
  /** "A13" si se eliminó acá; si se descartó en el modelo, el nombre de su capa. */
  nombre: string;
}

export interface CambioDePiezas {
  eliminar?: PiezaEliminada[];
  restaurar?: number[];
  operaciones?: Array<{ grupo: number; elemento: string; operacion: Operacion | null }>;
}

/** Las piezas de lo elegido, sin repetir. Una sin grupo (de una escalera) no se elimina suelta. */
export function piezasDeElegidos(datos: ElegidoConDatos[]): PiezaEliminada[] {
  const out = new Map<number, string>();
  for (const d of datos) if (d.sel.groupId != null) out.set(d.sel.groupId, d.pieza);
  return [...out].map(([grupo, nombre]) => ({ grupo, nombre }));
}

/** Las líneas de lo elegido que se pueden sacar (el contorno no: eso es la pieza). */
export function lineasEliminables(datos: ElegidoConDatos[]): ElegidoConDatos[] {
  return datos.filter(
    (d) =>
      d.sel.groupId != null &&
      d.elemento.tipo !== "contorno" &&
      d.elemento.operacion !== "omitir" &&
      d.elemento.permitidas.includes("omitir"),
  );
}

/**
 * Qué borra la tecla Supr: con algún contorno elegido, esas piezas (y las líneas
 * sueltas de las otras); sin contornos, sólo las líneas.
 */
export function queEliminar(datos: ElegidoConDatos[]): { piezas: PiezaEliminada[]; lineas: ElegidoConDatos[] } {
  const piezas = piezasDeElegidos(datos.filter((d) => d.elemento.tipo === "contorno"));
  const van = new Set(piezas.map((p) => p.grupo));
  return { piezas, lineas: lineasEliminables(datos).filter((d) => !van.has(d.sel.groupId!)) };
}

/**
 * Los descartes del proyecto con piezas eliminadas o recuperadas. `previos`: lo que
 * cada grupo tenía antes de eliminarlo (recuperar lo deja como estaba).
 */
export function overridesConPiezas(
  overrides: ClassificationOverride[],
  cambio: Pick<CambioDePiezas, "eliminar" | "restaurar">,
  previos: ReadonlyMap<number, ClassificationOverride> = new Map(),
): ClassificationOverride[] {
  const sacar = (cambio.eliminar ?? []).map((p) => p.grupo);
  const volver = cambio.restaurar ?? [];
  const tocados = new Set([...sacar, ...volver]);
  return [
    ...overrides.filter((o) => !tocados.has(o.groupId)),
    ...volver.flatMap((g) => (previos.has(g) ? [previos.get(g)!] : [])),
    ...sacar.map((groupId): ClassificationOverride => ({ groupId, newCategory: "discard" })),
  ];
}

/** Las piezas que descartó el usuario (no las que descartó el motor), con nombre. */
export function piezasEliminadas(
  overrides: ClassificationOverride[],
  grupos: ReadonlyArray<{ id: number; label: string; category: string }>,
  nombres: ReadonlyMap<number, string> = new Map(),
): PiezaEliminada[] {
  const porId = new Map(grupos.map((g) => [g.id, g]));
  return overrides
    .filter((o) => o.newCategory === "discard")
    .filter((o) => nombres.has(o.groupId) || (porId.has(o.groupId) && porId.get(o.groupId)!.category !== "discard"))
    .map((o) => ({ grupo: o.groupId, nombre: nombres.get(o.groupId) ?? porId.get(o.groupId)!.label }));
}
