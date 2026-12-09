// ============================================================================
// Zonas de problema en 3D (CONTRATO_verificacion §2.5.1, §10).
//
// Cada zona es un polígono sobre el plano medio de una pieza. Se dibuja como
// un prisma: el polígono extruido ± medio espesor a lo largo de la normal, un
// poco más que la placa para que asome por las dos caras sin pelearse con
// ellas por el mismo píxel.
// ============================================================================

import * as THREE from "three";
import type { Vec3 } from "./types";

/** Cuánto más gruesa que la placa se dibuja la zona, para que se vea encima. */
const SOBRESALE = 1.08;

/**
 * Triángulos (x, y, z por vértice) del prisma de una zona. Vacío si el
 * polígono no alcanza para una superficie.
 */
export function prismaDeZona(poligono: Vec3[], normal: Vec3, espesorM: number): number[] {
  const n = new THREE.Vector3(normal.x, normal.y, normal.z);
  if (poligono.length < 3 || n.lengthSq() < 1e-12) return [];
  n.normalize();

  // Marco local del plano: `u` a lo largo del primer lado que no sea nulo.
  const p0 = new THREE.Vector3(poligono[0].x, poligono[0].y, poligono[0].z);
  const u = new THREE.Vector3();
  for (let i = 1; i < poligono.length && u.lengthSq() < 1e-12; i++) {
    u.set(poligono[i].x, poligono[i].y, poligono[i].z).sub(p0);
    u.addScaledVector(n, -u.dot(n));
  }
  if (u.lengthSq() < 1e-12) return [];
  u.normalize();
  const v = new THREE.Vector3().crossVectors(n, u);

  const plano = poligono.map((p) => {
    const d = new THREE.Vector3(p.x, p.y, p.z).sub(p0);
    return new THREE.Vector2(d.dot(u), d.dot(v));
  });
  if (THREE.ShapeUtils.isClockWise(plano)) plano.reverse();
  const tris = THREE.ShapeUtils.triangulateShape(plano, []);
  if (tris.length === 0) return [];

  const media = (espesorM > 0 ? espesorM : 0.01) * SOBRESALE * 0.5;
  const punto = (q: THREE.Vector2, lado: number) =>
    p0.clone().addScaledVector(u, q.x).addScaledVector(v, q.y).addScaledVector(n, lado * media);
  const out: number[] = [];
  const push = (...ps: THREE.Vector3[]) => {
    for (const p of ps) out.push(p.x, p.y, p.z);
  };

  // Tapas: la de adelante mira hacia +normal; la de atrás, al revés.
  for (const [a, b, c] of tris) {
    push(punto(plano[a], 1), punto(plano[b], 1), punto(plano[c], 1));
    push(punto(plano[a], -1), punto(plano[c], -1), punto(plano[b], -1));
  }
  // Costados.
  for (let i = 0; i < plano.length; i++) {
    const a = plano[i];
    const b = plano[(i + 1) % plano.length];
    const a1 = punto(a, 1), b1 = punto(b, 1), a0 = punto(a, -1), b0 = punto(b, -1);
    push(a0, b0, b1, a0, b1, a1);
  }
  return out;
}
