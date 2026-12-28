// ============================================================================
// Las ranuras por las que el servidor no pudo generar los archivos
// (`contorno_abierto`, CONTRATO §7.7 ter), recordadas por proyecto: se dicen en
// Descarga y se tocan en Planchas, que es otra pantalla.
// ============================================================================

import type { ElementoElegido } from "./plancha-edicion";
import type { NestingSheet } from "./sheet-nester";

const CLAVE = "e2d-ranuras-que-fallan";

/** Con el código de la pieza ("A1") y el id del elemento, los mismos de `/nesting-preview`. */
export interface RanuraQueFalla {
  pieza: string;
  elemento: string;
}

/** `null` o vacío: se generó bien, o no se sabe cuáles son. */
export function recordarRanurasQueFallan(proyecto: string | null | undefined, ranuras: RanuraQueFalla[] | null): void {
  if (!proyecto) return;
  try {
    if (ranuras?.length) sessionStorage.setItem(CLAVE, JSON.stringify({ proyecto, ranuras }));
    else sessionStorage.removeItem(CLAVE);
  } catch {
    /* sin almacenamiento: queda lo que dice Descarga */
  }
}

export function leerRanurasQueFallan(proyecto: string | null | undefined): RanuraQueFalla[] {
  if (!proyecto || typeof window === "undefined") return [];
  try {
    const x = JSON.parse(sessionStorage.getItem(CLAVE) ?? "null");
    return x?.proyecto === proyecto && Array.isArray(x.ranuras) ? x.ranuras : [];
  } catch {
    return [];
  }
}

/** Las que todavía están en las planchas y salen a cortar: con «No sale» dejan de molestar, y a otra escala son otras. */
export function ranurasPorResolver(sheets: NestingSheet[], ranuras: RanuraQueFalla[]): ElementoElegido[] {
  if (ranuras.length === 0) return [];
  return sheets.flatMap((s) =>
    s.panels.flatMap(({ panel }) =>
      (panel.elementos ?? [])
        .filter((e) => e.operacion !== "omitir" && ranuras.some((r) => r.pieza === panel.id && r.elemento === e.id))
        .map((e) => ({ panelId: panel.id, groupId: panel.groupId ?? null, elemento: e.id })),
    ),
  );
}
