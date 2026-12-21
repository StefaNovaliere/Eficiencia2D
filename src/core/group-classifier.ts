// ============================================================================
// Group types (thin client)
//
// La clasificación/agrupado real vive en el backend. Acá sólo quedan los tipos
// que consumen el visor 3D y la UI de Revisión.
// ============================================================================

import type { Vec3 } from "./types";

/** El nombre de un componente para el usuario: `etiqueta_visible` si vino, si no `label`. */
export function nombreVisible(g: { label: string; etiquetaVisible?: string | null } | null | undefined): string {
  if (!g) return "";
  const v = typeof g.etiquetaVisible === "string" ? g.etiquetaVisible.trim() : "";
  return v || g.label;
}

export type FaceCategory =
  | "floor"
  | "wall"
  | "discard";

export interface GeometryGroup {
  id: number;
  /** Identificador del backend ("Pared Vertical - Sur #2"). No se muestra: ver `nombreVisible`. */
  label: string;
  /**
   * §7.7: el nombre para mostrar ("Pared - Sur #2", "Losa #3", "No se corta · …"),
   * de `/upload` y `/recompute`. Falta con un backend anterior.
   */
  etiquetaVisible?: string;
  category: FaceCategory;
  faceIndices: number[];
  totalArea: number;
  centroid: Vec3;
  orientation: string;
  representativeNormal: Vec3;
  thickness?: number;
  minY?: number;
  maxY?: number;
  /** Category before the small-area demotion step. Lets consumers tell a
   *  demoted floor slab apart from a horizontal piece that was never a floor. */
  originalCategory?: FaceCategory;
}
