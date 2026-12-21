// Pago por maqueta: pedidos al backend (CONTRATO_verificacion.md §7.9).

import { apiFetch } from "@/services/api";
import { parseApiError } from "@/services/api-errors";
import { leerConfigDePago, usePago } from "@/core/pago";

export interface ModeloAPagar {
  file_id: string;
  original_filename: string;
}

export interface PagoVigente {
  pagoId: string;
  nombre: string;
  vence: string | null;
  cambiosQueQuedan: number;
}

export interface EstadoDelPago {
  /** El pago que cubre este modelo, si hay. */
  pagado: PagoVigente | null;
  /** Otros pagos vigentes que pueden cubrir este modelo como corrección. */
  reutilizables: PagoVigente[];
}

/** Lee del backend si se cobra y cuánto. Si falla, queda como estaba. */
export async function cargarConfigDePago(): Promise<void> {
  try {
    const res = await apiFetch("/api/pago/config");
    if (res.ok) usePago.setState(leerConfigDePago(await res.json()));
  } catch {
    /* sin backend: apagado; la descarga la controla el servidor */
  } finally {
    usePago.setState({ leida: true });
  }
}

function leerPago(raw: unknown): PagoVigente | null {
  const r = raw as Record<string, unknown> | null;
  if (!r?.pago_id) return null;
  return {
    pagoId: String(r.pago_id),
    nombre: String(r.nombre ?? "Tu proyecto"),
    vence: typeof r.vence === "string" ? r.vence : null,
    cambiosQueQuedan: Number(r.cambios_que_quedan) || 0,
  };
}

/** Con sesión el modelo va como `proyecto_id`, igual que en el resto de los pedidos. */
const comoProyecto = ({ file_id, original_filename }: ModeloAPagar) => ({ proyecto_id: file_id, original_filename });

async function pedir(ruta: string, cuerpo: object, token: string, error: string): Promise<Record<string, unknown>> {
  const res = await apiFetch(
    `/api/pago/${ruta}`,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) },
    { token },
  );
  if (!res.ok) await parseApiError(res, error);
  return res.json();
}

export async function estadoDelPago(modelo: ModeloAPagar, token: string): Promise<EstadoDelPago> {
  const r = await pedir("estado", comoProyecto(modelo), token, "No pudimos ver si este proyecto ya está pago.");
  return {
    pagado: leerPago(r.pagado),
    reutilizables: (Array.isArray(r.reutilizables) ? r.reutilizables : [])
      .map(leerPago)
      .filter((p): p is PagoVigente => p != null),
  };
}

/** Crea la orden. El precio lo pone el backend. `null`: ya estaba pago. */
export async function iniciarPago(modelo: ModeloAPagar, token: string): Promise<string | null> {
  const r = await pedir("iniciar", comoProyecto(modelo), token, "No pudimos preparar el pago.");
  if (r.pagado === true) return null;
  if (typeof r.preference_id !== "string") throw new Error("No pudimos preparar el pago.");
  return r.preference_id;
}

export async function confirmarPago(paymentId: string, token: string): Promise<void> {
  await pedir("confirmar", { payment_id: paymentId }, token, "No pudimos comprobar el pago.");
}

export async function reutilizarPago(pagoId: string, modelo: ModeloAPagar, token: string): Promise<void> {
  await pedir("reutilizar", { ...comoProyecto(modelo), pago_id: pagoId }, token, "No pudimos usar ese pago.");
}

export async function usarCodigo(codigo: string, modelo: ModeloAPagar, token: string): Promise<void> {
  await pedir("codigo", { ...comoProyecto(modelo), codigo }, token, "No pudimos usar ese código.");
}
