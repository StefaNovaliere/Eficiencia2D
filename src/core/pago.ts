// ============================================================================
// Cobro por maqueta: si está prendido, cuánto cuesta y qué cubre.
//
// Lo decide el backend (`PAGO_ACTIVADO`, CONTRATO §7.9) y acá sólo se lee. Está
// APAGADO hasta que el dueño diga: mientras tanto ningún texto habla de pago y la
// descarga es directa. Si no se puede leer queda apagado; igual no regala nada,
// porque el que controla la descarga es el backend (402).
// ============================================================================

import { create } from "zustand";

export interface ConfigDePago {
  activo: boolean;
  monto: number;
  moneda: string;
  /** Días que dura el pago de un proyecto. */
  dias: number;
  /** Cuántas veces se puede reemplazar el modelo por uno corregido. */
  cambiosDeModelo: number;
}

export const PAGO_POR_DEFECTO: ConfigDePago = {
  activo: false,
  monto: 30000,
  moneda: "ARS",
  dias: 60,
  cambiosDeModelo: 3,
};

/** `leida`: ya se le preguntó al backend (haya contestado o no). */
export const usePago = create<ConfigDePago & { leida: boolean }>(() => ({ ...PAGO_POR_DEFECTO, leida: false }));

export function leerConfigDePago(raw: unknown): ConfigDePago {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const positivo = (v: unknown, def: number) => (Number(v) > 0 ? Number(v) : def);
  return {
    activo: r.activo === true,
    monto: positivo(r.monto, PAGO_POR_DEFECTO.monto),
    moneda: typeof r.moneda === "string" && r.moneda ? r.moneda : PAGO_POR_DEFECTO.moneda,
    dias: positivo(r.dias, PAGO_POR_DEFECTO.dias),
    cambiosDeModelo: Number(r.cambios_de_modelo ?? PAGO_POR_DEFECTO.cambiosDeModelo) || 0,
  };
}

/** "$30.000 ARS". */
export function textoPrecio(p: { monto: number; moneda: string }): string {
  return `$${p.monto.toLocaleString("es-AR")} ${p.moneda}`;
}

/** Qué cubre el pago, en una frase. */
export function textoCobertura(p: ConfigDePago): string {
  return `Incluye todas las descargas y correcciones de este proyecto durante ${p.dias} días.`;
}
