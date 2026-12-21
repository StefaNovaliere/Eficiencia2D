// ============================================================================
// Pago de la descarga: si está activo y cuánto cuesta.
//
// Con `NEXT_PUBLIC_PAGO_DESACTIVADO=1` (pruebas) el último paso no cobra: en
// ese caso ningún texto habla de pago. El precio es el mismo que cobra
// `PaymentScreen` (no hay otro dato de precio para la descarga de un proyecto).
// ============================================================================

/** Se lee en cada llamada (Next lo reemplaza por el valor al compilar). */
export function pagoDesactivado(): boolean {
  return process.env.NEXT_PUBLIC_PAGO_DESACTIVADO === "1";
}

/** Lo que cobra la descarga de los planos de un proyecto. */
export const PRECIO_PLANOS = { monto: 30000, moneda: "ARS" } as const;

/** "$30.000 ARS". */
export function textoPrecio(p: { monto: number; moneda: string } = PRECIO_PLANOS): string {
  return `$${p.monto.toLocaleString("es-AR")} ${p.moneda}`;
}

/** Nombre del último paso del flujo. */
export function nombreUltimoPaso(): string {
  return pagoDesactivado() ? "Descarga" : "Pago y descarga";
}
