/**
 * Escaleras que se cortan (CONTRATO §7.16): cada peldaño aparte, dos zancas en
 * serrucho por tramo y los descansos. Sus piezas no son grupos del modelo.
 */
import type { Vec3 } from "./types";

export type ClaseDeEscalera = "peldano" | "zanca" | "descanso";

export interface EscaleraCortada {
  /** "E1": con eso empiezan los nombres de sus piezas. */
  id: string;
  peldanos: number;
  zancas: number;
  descansos: number;
  desdeM: number;
  hastaM: number;
  punto: Vec3 | null;
  /** Grupos del modelo que reemplaza. */
  grupos: number[];
  piezas: string[];
  /** Lo que quedó distinto del modelo ("El escalón 1 apoya directo en B1…"). */
  ajustes: string[];
  texto: string;
  /** Cómo se arma, en orden: zancas, descansos (si hay) y peldaños. */
  pasos: string[];
}

/** `E1-Z1a` zanca, `E1-D1` descanso, `E1-3` peldaño. `null`: no es de escalera. */
export function claseDeEtiqueta(etiqueta: string): ClaseDeEscalera | null {
  const m = /^E\d+-([ZD]?)\d+[a-z]*$/.exec(etiqueta);
  if (!m) return null;
  return m[1] === "Z" ? "zanca" : m[1] === "D" ? "descanso" : "peldano";
}

/** "Escalera E1, 16 peldaños" para una pieza de escalera; `null` si no es una. */
export function nombreDeEscalera(etiqueta: string, escaleras: EscaleraCortada[]): string | null {
  const clase = claseDeEtiqueta(etiqueta);
  if (!clase) return null;
  const id = etiqueta.split("-")[0];
  const e = escaleras.find((x) => x.id === id);
  return e ? `Escalera ${e.id}, ${e.peldanos} peldaños` : `Escalera ${id}`;
}

const TITULO: Record<ClaseDeEscalera, string> = {
  zanca: "zancas",
  descanso: "descanso",
  peldano: "peldaños",
};

/** Un piso a esta distancia o menos por debajo de la llegada ya es el que la tapa (m). */
const LLEGADA_M = 0.3;

/**
 * Los pasos de armado con las escaleras en su lugar: justo antes del primer
 * piso o techo que las tapa (después no entra la mano) y, si no hay, al final.
 * Un paso por tanda (zancas, descanso, peldaños) y no uno por peldaño.
 * `alturaDePiso`: altura de una pieza de piso o techo; `null` en las demás.
 */
export function conPasosDeEscaleras<
  P extends { title: string; description?: string; panel_ids: string[] },
>(
  pasos: P[],
  escaleras: EscaleraCortada[],
  alturaDePiso: (id: string) => number | null = () => null,
): Array<P | { title: string; description: string; panel_ids: string[] }> {
  if (escaleras.length === 0) return pasos;
  const suyas = new Set(escaleras.flatMap((e) => e.piezas));
  const resto = pasos
    .map((p) => ({ ...p, panel_ids: p.panel_ids.filter((id) => !suyas.has(id)) }))
    .filter((p, i) => p.panel_ids.length > 0 || pasos[i].panel_ids.length === 0);
  const out: Array<P | { title: string; description: string; panel_ids: string[] }> = [...resto];
  for (const e of [...escaleras].sort((a, b) => a.hastaM - b.hastaM)) {
    const tandas = (["zanca", "descanso", "peldano"] as const)
      .map((clase) => ({ clase, ids: e.piezas.filter((id) => claseDeEtiqueta(id) === clase) }))
      .filter((t) => t.ids.length > 0);
    const nuevos = tandas.map((t, k) => ({
      title: `Escalera ${e.id} · ${TITULO[t.clase]}`,
      description: e.pasos.length === tandas.length ? e.pasos[k] : e.texto,
      panel_ids: t.ids,
    }));
    const tapa = out.findIndex((p) =>
      p.panel_ids.some((id) => (alturaDePiso(id) ?? -Infinity) >= e.hastaM - LLEGADA_M),
    );
    out.splice(tapa === -1 ? out.length : tapa, 0, ...nuevos);
  }
  return out;
}
