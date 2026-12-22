/**
 * Espesor de la placa con la que se corta la maqueta (CONTRATO §7.11). Lo elige el
 * usuario; el backend sólo acepta estos valores. 3 mm es el valor por defecto y no se
 * manda: el pedido queda igual que siempre.
 */
export const PLACAS_MM = [2, 3] as const;
export type PlacaMm = (typeof PLACAS_MM)[number];
export const PLACA_POR_DEFECTO: PlacaMm = 3;

/** Lo guardado o recibido, sólo si es uno de los espesores disponibles. */
export function parsePlaca(v: unknown): PlacaMm | null {
  return PLACAS_MM.find((mm) => mm === v) ?? null;
}

export function placaParaApi(mm: PlacaMm): { espesor_placa_mm?: PlacaMm } {
  return mm === PLACA_POR_DEFECTO ? {} : { espesor_placa_mm: mm };
}

/**
 * El servidor ignora los campos que no conoce: uno sin actualizar calcula con 3 mm
 * aunque se le pidan 2. Sin este aviso se cortaría una maqueta para la placa equivocada.
 */
export function avisoPlacaDistinta(elegida: PlacaMm, calculada: number | null | undefined): string | null {
  if (!calculada || calculada === elegida) return null;
  const mm = calculada.toLocaleString("es-AR");
  return `Elegiste placa de ${elegida} mm, pero el servidor calculó estas piezas para ${mm} mm: hay que actualizarlo. No las cortes en ${elegida} mm.`;
}
