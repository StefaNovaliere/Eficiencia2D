// ============================================================================
// Si la maqueta se pega o lleva ranuras (C1). La misma regla que el LEEME del zip
// (backend, `lo_que_no_sale.py`, `como_se_une`): se cuentan las PIEZAS que tienen
// alguna ranura que se corta, leídas de las líneas que van a la plancha. No se mide nada.
// ============================================================================

import { listaCorta } from "./planchas-corte";
import type { NestingResult } from "./sheet-nester";

export interface ComoSeUne {
  /** Las piezas con alguna ranura que se corta. */
  cortan: string[];
  /** Las que tienen una ranura que la persona pasó a marcar o a «no sale». */
  sinCortar: string[];
}

interface Planchas {
  wallNesting: NestingResult;
  floorNesting: NestingResult;
  escalerasNesting?: NestingResult | null;
}

const porCodigo = (a: string, b: string) => a[0].localeCompare(b[0]) || a.length - b.length || a.localeCompare(b);

/** `null`: no hay piezas, o el servidor no dijo qué bordes son ranura. Ahí no se afirma nada. */
export function comoSeUne(n: Planchas | null | undefined): ComoSeUne | null {
  if (!n) return null;
  const cortan = new Set<string>();
  const sinCortar = new Set<string>();
  let hayDato = false;
  for (const r of [n.wallNesting, n.floorNesting, n.escalerasNesting]) {
    if (!r) continue;
    for (const p of [...r.sheets.flatMap((s) => s.panels.map((x) => x.panel)), ...r.unplaced]) {
      for (const e of p.edges ?? []) {
        if (typeof e.joint === "boolean") hayDato = true;
        if (e.joint) (e.operacion === undefined || e.operacion === "cortar" ? cortan : sinCortar).add(p.id);
      }
    }
  }
  return hayDato ? { cortan: [...cortan].sort(porCodigo), sinCortar: [...sinCortar].sort(porCodigo) } : null;
}

/** Sin el «Cómo se une:» de adelante, que lo pone cada pantalla. */
export function textoComoSeUne({ cortan, sinCortar }: ComoSeUne): string {
  const base =
    cortan.length > 0
      ? `${cortan.length === 1 ? "1 pieza lleva" : `${cortan.length} piezas llevan`} ranura (${listaCorta(cortan)}): ahí entra la pieza vecina. El resto se pega.`
      : `la maqueta se pega. ${sinCortar.length > 0 ? "Las piezas" : "Ninguna pieza lleva ranuras:"} se apoyan una contra otra (a veces, en una muesca del borde).`;
  return sinCortar.length > 0
    ? `${base} Ojo: elegiste no cortar ranuras de ${listaCorta(sinCortar)}: ahí la pieza vecina no va a entrar.`
    : base;
}
