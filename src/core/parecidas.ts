// ============================================================================
// «Elegir todas las parecidas» (modo Modelo): las piezas de la misma clase y casi la
// misma medida que la elegida. Sólo elige: sacarlas o recuperarlas lo decide la persona.
// ============================================================================

import { getEffectiveCategory } from "./discard-by-area";
import type { FaceCategory, GeometryGroup } from "./group-classifier";
import type { Face3D, Vec3 } from "./types";

/**
 * Qué es «casi la misma medida»: cada lado difiere en menos del 5 % o de 2 cm de edificio
 * (lo que sea más: a una tira de 5 cm el 5 % no le perdona ni el redondeo del dibujo), y la
 * superficie en menos del 10 %, para no juntar una pared lisa con otra igual llena de ventanas.
 * Se compara contra la pieza elegida, no en cadena: el grupo no se va corriendo de medida.
 */
export const TOLERANCIA_LADO = 0.05;
export const TOLERANCIA_LADO_M = 0.02;
export const TOLERANCIA_SUPERFICIE = 0.1;

const resta = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const punto = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const cruz = (a: Vec3, b: Vec3): Vec3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
const unitario = (a: Vec3): Vec3 | null => {
  const l = Math.hypot(a.x, a.y, a.z);
  return l > 1e-9 ? { x: a.x / l, y: a.y / l, z: a.z / l } : null;
};

/** Un borde, sin importar el sentido ni diferencias de menos de 1 mm. */
const clave = (a: Vec3, b: Vec3) => {
  const [p, q] = [a, b].map((v) => [v.x, v.y, v.z].map((c) => Math.round(c * 1000)).join(","));
  return p < q ? `${p}|${q}` : `${q}|${p}`;
};

/**
 * Los tres lados de la pieza en metros, de mayor a menor. Se mide en el plano de la propia
 * pieza y a lo largo de su borde más largo: girada en planta mide lo mismo. Los bordes que
 * comparten dos caras son de adentro (la diagonal de un rectángulo hecho de triángulos): no cuentan.
 */
export function ladosDePieza(faces: Face3D[], g: GeometryGroup): [number, number, number] | null {
  const n = unitario(g.representativeNormal);
  if (!n) return null;
  const vertices: Vec3[] = [];
  const bordes = new Map<string, { d: Vec3; veces: number }>();
  for (const i of g.faceIndices) {
    const vs = faces[i]?.vertices ?? [];
    vs.forEach((v, k) => {
      vertices.push(v);
      const w = vs[(k + 1) % vs.length];
      const borde = bordes.get(clave(v, w));
      if (borde) borde.veces++;
      else bordes.set(clave(v, w), { d: resta(w, v), veces: 1 });
    });
  }
  let largo = 0;
  let u: Vec3 | null = null;
  for (const { d, veces } of bordes.values()) {
    if (veces > 1) continue;
    const fuera = punto(d, n);
    const enElPlano = { x: d.x - n.x * fuera, y: d.y - n.y * fuera, z: d.z - n.z * fuera };
    const l = Math.hypot(enElPlano.x, enElPlano.y, enElPlano.z);
    if (l > largo + 1e-6) {
      largo = l;
      u = enElPlano;
    }
  }
  const eje = u && unitario(u);
  if (!eje) return null;
  const lados = [eje, cruz(n, eje), n].map((e) => {
    let min = Infinity;
    let max = -Infinity;
    for (const v of vertices) {
      const p = punto(v, e);
      if (p < min) min = p;
      if (p > max) max = p;
    }
    return max - min;
  });
  return lados.sort((a, b) => b - a) as [number, number, number];
}

const casiIgual = (a: number, b: number) =>
  Math.abs(a - b) <= Math.max(TOLERANCIA_LADO_M, TOLERANCIA_LADO * Math.max(a, b)) + 1e-9;

/** Las parecidas a `referencia` entre `candidatas` (sin contarla). */
export function piezasParecidas(
  faces: Face3D[],
  candidatas: GeometryGroup[],
  referencia: GeometryGroup,
  overrides?: Map<number, FaceCategory>,
): GeometryGroup[] {
  const lados = ladosDePieza(faces, referencia);
  if (!lados) return [];
  const clase = getEffectiveCategory(referencia, overrides);
  return candidatas.filter((g) => {
    if (g.id === referencia.id || getEffectiveCategory(g, overrides) !== clase) return false;
    const mayor = Math.max(g.totalArea, referencia.totalArea);
    if (Math.abs(g.totalArea - referencia.totalArea) > TOLERANCIA_SUPERFICIE * mayor) return false;
    const otros = ladosDePieza(faces, g);
    return otros !== null && lados.every((l, i) => casiIgual(l, otros[i]));
  });
}

/** Hacia dónde mira la pared no hace a su tipo: «Pared - Este #5» y «Pared - Oeste #9» son lo mismo. */
const ORIENTACION = / - (noreste|noroeste|sureste|suroeste|norte|sur|este|oeste)(?![\p{L}\d])/giu;

/**
 * Cuáles no se llaman como el resto, sin contar el número ni la orientación: tres «Pared - Este
 * #5 (4/4)» entre treinta «Pared - Oeste #53». Es sólo el nombre: no dice que estén mal elegidas.
 * Sin una mayoría clara (más de la mitad) no se marca ninguna.
 */
export function nombresDistintos(nombres: string[]): Set<number> {
  const tipos = nombres.map((n) => n.replace(ORIENTACION, "").replace(/\d+/g, "#").toLowerCase().trim());
  const cuantos = new Map<string, number>();
  for (const t of tipos) cuantos.set(t, (cuantos.get(t) ?? 0) + 1);
  const comun = [...cuantos].find(([, n]) => n * 2 > nombres.length)?.[0];
  if (nombres.length < 3 || comun === undefined) return new Set();
  return new Set(tipos.flatMap((t, i) => (t === comun ? [] : [i])));
}
