/**
 * Espesor de la placa con la que se corta la maqueta (CONTRATO §7.11). Lo elige el
 * usuario; el backend sólo acepta estos valores. 3 mm es el valor por defecto y no se
 * manda: el pedido queda igual que siempre.
 */
export const PLACAS_MM = [3, 2, 1.5, 1] as const;
export type PlacaMm = (typeof PLACAS_MM)[number];
export const PLACA_POR_DEFECTO: PlacaMm = 3;

/** Cada espesor se ofrece con su material; las piezas dependen sólo del espesor. */
export function nombreMaterial(mm: number): string {
  return mm <= 1.5 ? "Cartón gris" : "MDF";
}

const mmTexto = (mm: number) => mm.toLocaleString("es-AR", { maximumFractionDigits: 1 });

/** "MDF 3 mm" / "Cartón gris 1,5 mm". */
export function nombrePlaca(mm: number): string {
  return `${nombreMaterial(mm)} ${mmTexto(mm)} mm`;
}

/**
 * Cuánto edificio representa la placa decide si la maqueta sale bien. Medido con los 40
 * modelos de prueba (22/12): de 7,5 a 30 cm anda; con 5 cm y desde 40 cm la mayoría de los
 * modelos bien hechos deja de dar "listo".
 */
const CM_MIN = 7;
const CM_MAX = 35;

export function consejoDePlaca(mm: PlacaMm, escala: number): string | null {
  const cm = (x: number) => (x * escala) / 10;
  const c = cm(mm);
  if (c >= CM_MIN && c <= CM_MAX) return null;
  const mejor = PLACAS_MM.filter((x) => cm(x) >= 10 && cm(x) <= 30).sort(
    (a, b) => Math.abs(cm(a) - 20) - Math.abs(cm(b) - 20),
  )[0];
  const que =
    c > CM_MAX
      ? `A 1:${escala} esta placa representa ${mmTexto(c)} cm de edificio, más que un muro común: varias piezas pueden no entrar.`
      : `A 1:${escala} esta placa representa ${mmTexto(c)} cm de edificio, menos que un muro común: pueden quedar huecos en los encuentros.`;
  if (mejor) return `${que} Para esa escala conviene ${nombrePlaca(mejor)}.`;
  return `${que} Conviene otra escala.`;
}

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
  const mm = mmTexto(calculada);
  return `Elegiste placa de ${mmTexto(elegida)} mm, pero el servidor calculó estas piezas para ${mm} mm: hay que actualizarlo. No las cortes en ${mmTexto(elegida)} mm.`;
}
