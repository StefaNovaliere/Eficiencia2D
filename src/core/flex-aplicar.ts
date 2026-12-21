/**
 * Curvado (kerf / auxético) como acción EXPLÍCITA.
 *
 * Antes, elegir un patrón en el panel ya lo guardaba en el proyecto: las ranuras
 * quedaban en la pieza (y en lo que se corta) sin un "Aplicar", sin pasar por el
 * deshacer y sin que quedara a la vista. Ahora el panel trabaja sobre una VISTA
 * PREVIA (borrador) que sólo se dibuja; recién "Aplicar el curvado" la guarda.
 */

import {
  FLEX_METHOD_LABEL,
  findFlexForGroup,
  isAuxetic,
  upsertFlexSpec,
  type FlexSpec,
} from "@/core/flex-bending";

/** Lo que se dibuja en el visor: lo aplicado, con la vista previa encima (si hay). */
export function flexParaVisor(aplicados: FlexSpec[], borrador: FlexSpec | null): FlexSpec[] {
  if (!borrador) return aplicados;
  return upsertFlexSpec(aplicados, borrador);
}

/** Dos specs dan el mismo patrón (para saber si la vista previa cambia algo). */
export function mismoCurvado(a: FlexSpec | null, b: FlexSpec | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  const mm = (m: number | undefined) => (m == null ? null : Math.round(m * 20000));
  return (
    a.groupId === b.groupId &&
    a.method === b.method &&
    mm(a.spacingM) === mm(b.spacingM) &&
    (a.method !== "kerf" || (a.direction ?? "vertical") === (b.direction ?? "vertical"))
  );
}

/** Texto corto de un curvado aplicado: "Kerf bending, ranuras verticales cada 3 mm". */
export function describirCurvado(spec: FlexSpec): string {
  const mm = (Math.round(spec.spacingM * 1000 * 2) / 2).toString().replace(".", ",");
  if (isAuxetic(spec.method)) {
    return `${FLEX_METHOD_LABEL[spec.method]}, celdas cada ${mm} mm`;
  }
  const dir = (spec.direction ?? "vertical") === "vertical" ? "verticales" : "horizontales";
  return `${FLEX_METHOD_LABEL[spec.method]}, ranuras ${dir} cada ${mm} mm`;
}

/** Ids de las piezas que tienen un curvado APLICADO (no cuenta la vista previa). */
export function piezasConCurvado(aplicados: FlexSpec[]): Set<number> {
  return new Set(aplicados.map((s) => s.groupId));
}

/** Estado del panel de curvado de una pieza. */
export type EstadoCurvado =
  | { tipo: "sin_curvado" }
  | { tipo: "aplicado"; spec: FlexSpec }
  | { tipo: "vista_previa"; spec: FlexSpec; reemplaza: FlexSpec | null };

export function estadoCurvado(
  aplicados: FlexSpec[],
  borrador: FlexSpec | null,
  groupId: number,
): EstadoCurvado {
  const aplicado = findFlexForGroup(aplicados, groupId);
  const propio = borrador && borrador.groupId === groupId ? borrador : null;
  if (propio && !mismoCurvado(propio, aplicado)) {
    return { tipo: "vista_previa", spec: propio, reemplaza: aplicado };
  }
  if (aplicado) return { tipo: "aplicado", spec: aplicado };
  return { tipo: "sin_curvado" };
}
