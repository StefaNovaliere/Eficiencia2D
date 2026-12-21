/**
 * Cuántas aberturas (huecos interiores: ventanas, puertas) tiene una pieza, para
 * que "Marcar aberturas" diga qué hizo ("2 aberturas pasan a grabarse") o por qué
 * no hizo nada ("esta pieza no tiene aberturas"). Misma geometría que el dibujo
 * rojo del visor (`computeMarkedOpeningGroups3D`): los bordes `hole` del panel.
 */

import type { Face3D } from "@/core/types";
import type { GeometryGroup } from "@/core/group-classifier";
import { projectFacesTo2D } from "@/core/panel-projection";
import { edgesToRings } from "@/core/assembly-lift";

export function contarAberturas(
  faces: Face3D[],
  group: GeometryGroup,
  up: "Y" | "Z",
): number {
  const propias = group.faceIndices
    .map((fi) => faces[fi])
    .filter((f): f is Face3D => !!f && f.vertices.length >= 3);
  if (propias.length === 0) return 0;
  const proyectado = projectFacesTo2D(propias, group.representativeNormal, up);
  if (!proyectado) return 0;
  return edgesToRings(proyectado.edges).holes.length;
}

/** Mensaje después de tocar "Marcar aberturas" con estas piezas. */
export function mensajeMarcarAberturas(
  piezas: { nombre: string; aberturas: number; yaMarcada: boolean }[],
): { texto: string; cambia: boolean } {
  if (piezas.length === 0) {
    return { texto: "Marcar aberturas: elegí primero una pared con ventanas o puertas.", cambia: false };
  }
  const conAberturas = piezas.filter((p) => p.aberturas > 0);
  if (conAberturas.length === 0) {
    const quien = piezas.length === 1 ? `${piezas[0].nombre} no tiene` : "Estas piezas no tienen";
    return {
      texto: `${quien} aberturas (ventanas o puertas): no cambió nada.`,
      cambia: false,
    };
  }
  const total = conAberturas.reduce((n, p) => n + p.aberturas, 0);
  const s = total === 1 ? "" : "s";
  // Todas ya marcadas ⇒ el botón las vuelve a cortar.
  if (conAberturas.every((p) => p.yaMarcada)) {
    return {
      texto: `${total} abertura${s} vuelve${total === 1 ? "" : "n"} a cortarse (dejan de grabarse en rojo).`,
      cambia: true,
    };
  }
  return {
    texto: `${total} abertura${s} pasa${total === 1 ? "" : "n"} a grabarse en rojo en vez de cortarse.`,
    cambia: true,
  };
}
