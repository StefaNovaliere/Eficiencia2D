import type { FaceCategory, GeometryGroup } from "./group-classifier";

/** La clase de una pieza hoy: la que cambió la persona o, si no, la que vino. */
export function getEffectiveCategory(
  group: GeometryGroup,
  overrides?: Map<number, FaceCategory>,
): FaceCategory {
  return overrides?.get(group.id) ?? group.category;
}
