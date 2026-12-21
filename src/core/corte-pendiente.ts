/**
 * Cortes con vista previa: el clic (o el arrastre) arma un corte PENDIENTE que se
 * ve en naranja con sus medidas editables; recién "Aplicar el corte" (o un segundo
 * clic adentro del recuadro) lo agrega al modelo. Antes, el primer clic cerca de
 * un borde cortaba de una un rectángulo de 2 × 2 m.
 */

import type { UserCut } from "@/core/user-cuts";

const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));

/** Rectángulo de `w × h` centrado en (u, v), sin salirse de la pieza. */
export function corteCentradoEn(
  u: number,
  v: number,
  w: number,
  h: number,
  panelW: number,
  panelH: number,
): Pick<UserCut, "u0" | "v0" | "u1" | "v1"> {
  const ww = clamp(w, 0, panelW);
  const hh = clamp(h, 0, panelH);
  const u0 = clamp(u - ww / 2, 0, Math.max(0, panelW - ww));
  const v0 = clamp(v - hh / 2, 0, Math.max(0, panelH - hh));
  return { u0, v0, u1: u0 + ww, v1: v0 + hh };
}

/** (u, v) cae dentro del corte (con un margen en m, para acertar con el dedo). */
export function puntoDentroDelCorte(
  cut: Pick<UserCut, "groupId" | "kind" | "u0" | "v0" | "u1" | "v1">,
  groupId: number,
  u: number,
  v: number,
  margen = 0.05,
): boolean {
  if (cut.groupId !== groupId) return false;
  if (cut.kind === "line") {
    // Distancia al segmento.
    const dx = cut.u1 - cut.u0;
    const dy = cut.v1 - cut.v0;
    const l2 = dx * dx + dy * dy;
    const t = l2 > 0 ? clamp(((u - cut.u0) * dx + (v - cut.v0) * dy) / l2, 0, 1) : 0;
    return Math.hypot(u - (cut.u0 + t * dx), v - (cut.v0 + t * dy)) <= Math.max(margen, 0.1);
  }
  const minU = Math.min(cut.u0, cut.u1) - margen;
  const maxU = Math.max(cut.u0, cut.u1) + margen;
  const minV = Math.min(cut.v0, cut.v1) - margen;
  const maxV = Math.max(cut.v0, cut.v1) + margen;
  return u >= minU && u <= maxU && v >= minV && v <= maxV;
}

/** "Corte de 1,20 × 0,90 m" para la ficha del corte pendiente. */
export function describirCortePendiente(
  cut: Pick<UserCut, "kind" | "u0" | "v0" | "u1" | "v1">,
): string {
  const f = (n: number) => Math.abs(n).toFixed(2).replace(".", ",");
  if (cut.kind === "line") {
    return `Corte en línea de ${f(Math.hypot(cut.u1 - cut.u0, cut.v1 - cut.v0))} m`;
  }
  const w = f(cut.u1 - cut.u0);
  const h = f(cut.v1 - cut.v0);
  return cut.kind === "circle" ? `Círculo de ${w} × ${h} m` : `Rectángulo de ${w} × ${h} m`;
}
