/**
 * Dónde aparece una columna nueva ("+ Columna"). Antes se usaba el `centroid` y
 * `minY/maxY` del grupo, pero `minY/maxY` no llegan del backend: la columna salía
 * a media altura y, según el modelo, lejos de la pieza elegida. Ahora se toma la
 * caja de las caras de la pieza (las mismas coordenadas que dibuja el visor).
 */

import type { Face3D, Vec3 } from "@/core/types";
import type { GeometryGroup } from "@/core/group-classifier";

export interface Caja {
  min: Vec3;
  max: Vec3;
}

export function cajaDeGrupo(faces: Face3D[], group: GeometryGroup): Caja | null {
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (const fi of group.faceIndices) {
    const f = faces[fi];
    if (!f) continue;
    for (const v of f.vertices) {
      if (v.x < minX) minX = v.x;
      if (v.y < minY) minY = v.y;
      if (v.z < minZ) minZ = v.z;
      if (v.x > maxX) maxX = v.x;
      if (v.y > maxY) maxY = v.y;
      if (v.z > maxZ) maxZ = v.z;
    }
  }
  if (!Number.isFinite(minX)) return null;
  return { min: { x: minX, y: minY, z: minZ }, max: { x: maxX, y: maxY, z: maxZ } };
}

/**
 * Columna para la pieza elegida (eje vertical = Y del visor):
 * - pared: al centro de la pared, de abajo a arriba de la pared;
 * - piso: al centro del piso, desde su cara de arriba hasta el piso siguiente
 *   (o un 30 % de la altura del modelo si no hay otro piso arriba).
 */
export function colocarColumna(
  faces: Face3D[],
  group: GeometryGroup,
  pisos: GeometryGroup[],
  altoModelo: number,
): { position: Vec3; heightM: number } | null {
  const caja = cajaDeGrupo(faces, group);
  if (!caja) return null;
  const cx = (caja.min.x + caja.max.x) / 2;
  const cz = (caja.min.z + caja.max.z) / 2;
  const altoPieza = caja.max.y - caja.min.y;
  if (altoPieza >= 0.1) {
    return { position: { x: cx, y: caja.min.y, z: cz }, heightM: altoPieza };
  }
  const base = caja.max.y;
  let siguiente = Infinity;
  for (const p of pisos) {
    if (p.id === group.id) continue;
    const c = cajaDeGrupo(faces, p);
    if (c && c.min.y > base + 0.05 && c.min.y < siguiente) siguiente = c.min.y;
  }
  const heightM = Number.isFinite(siguiente)
    ? siguiente - base
    : Math.max(altoModelo * 0.3, 0.5);
  return { position: { x: cx, y: base, z: cz }, heightM };
}
