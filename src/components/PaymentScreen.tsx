"use client";

import type React from "react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import TermsAcceptance from "@/components/TermsAcceptance";
import { textoCobertura, textoPrecio, usePago } from "@/core/pago";
import type { PagoVigente } from "@/services/pago";

export interface PaymentScreenProps {
  /** Sin sesión no se puede cobrar: el pago queda en la cuenta. */
  conSesion: boolean;
  /** Crea la orden en el backend y devuelve la preferencia de Mercado Pago (null: ya estaba pago). */
  onIniciar: () => Promise<string | null>;
  /** Comprueba el pago en el backend. Si falla, tira con el motivo. */
  onPago: (paymentId: string) => Promise<void>;
  /** Pagos vigentes que pueden cubrir este modelo como corrección. */
  reutilizables: PagoVigente[];
  onReutilizar: (pagoId: string) => Promise<void>;
  onCodigo: (codigo: string) => Promise<void>;
  /** Este modelo ya quedó pago: a generar. */
  onListo: () => void;
  onCancel: () => void;
  /** Se llama al aceptar los términos. Si falla, no se habilita el cobro. */
  onAcceptTerms: () => Promise<void>;
  /** Van adentro de la tarjeta porque esta pantalla es una capa fija. */
  antes?: React.ReactNode;
  despues?: React.ReactNode;
}

const WALLET_CONTAINER_ID = "mp-wallet-container";
const mensaje = (e: unknown, def: string) => (e instanceof Error ? e.message : def);

export default function PaymentScreen({
  conSesion,
  onIniciar,
  onPago,
  reutilizables,
  onReutilizar,
  onCodigo,
  onListo,
  onCancel,
  onAcceptTerms,
  antes,
  despues,
}: PaymentScreenProps) {
  const pago = usePago();
  const [acepto, setAcepto] = useState(false);
  const [ocupado, setOcupado] = useState("");
  const [error, setError] = useState("");
  const [intento, setIntento] = useState(0);
  const [verCodigo, setVerCodigo] = useState(false);
  const [codigo, setCodigo] = useState("");

  // Los pedidos cambian de identidad con cada dibujo; el botón de Mercado Pago no se rearma por eso.
  const acciones = useRef({ onIniciar, onPago, onListo });
  acciones.current = { onIniciar, onPago, onListo };

  const hacer = useCallback(async (texto: string, accion: () => Promise<void>) => {
    setOcupado(texto);
    setError("");
    try {
      await accion();
      return true;
    } catch (e) {
      setError(mensaje(e, "Algo falló. Probá de nuevo."));
      return false;
    } finally {
      setOcupado("");
    }
  }, []);

  // La ventana de Mercado Pago avisa cómo terminó (ver app/payment-callback).
  useEffect(() => {
    const alVolver = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.data?.type !== "mp_payment_result") return;
      const { status, paymentId } = event.data;
      if (status === "approved" && paymentId) {
        void hacer("Comprobando el pago…", () => acciones.current.onPago(String(paymentId))).then(
          (ok) => ok && acciones.current.onListo(),
        );
      } else if (status === "pending" || status === "in_process") {
        setError("Tu pago está pendiente. Cuando se acredite, volvé a esta pantalla y vas a poder descargar.");
      } else {
        setError("El pago no se aprobó. Probá de nuevo.");
      }
    };
    window.addEventListener("message", alVolver);
    return () => window.removeEventListener("message", alVolver);
  }, [hacer]);

  // El botón de Mercado Pago se arma recién al aceptar los términos.
  useEffect(() => {
    if (!acepto) return;
    let cancelado = false;
    let brick: { unmount?: () => void } | null = null;
    void hacer("Preparando el pago…", async () => {
      const preferenceId = await acciones.current.onIniciar();
      if (cancelado) return;
      if (preferenceId === null) return acciones.current.onListo();
      const publicKey = process.env.NEXT_PUBLIC_MP_PUBLIC_KEY;
      if (!publicKey) throw new Error("Mercado Pago no está configurado.");
      const { loadMercadoPago } = await import("@mercadopago/sdk-js");
      await loadMercadoPago();
      if (cancelado) return;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const mp = new (window as any).MercadoPago(publicKey, { locale: "es-AR" });
      brick = await mp.bricks().create("wallet", WALLET_CONTAINER_ID, {
        initialization: { preferenceId, redirectMode: "modal" },
        callbacks: {
          onError: (e: { message?: string }) => {
            if (!cancelado) setError(e?.message ?? "Falló Mercado Pago. Probá de nuevo.");
          },
        },
      });
      if (cancelado) brick?.unmount?.();
    });
    return () => {
      cancelado = true;
      brick?.unmount?.();
    };
  }, [acepto, intento, hacer]);

  return (
    <div className="fixed inset-x-0 bottom-0 top-[var(--flow-top-h)] z-[100] e2d-tapete flex items-start justify-center p-4 overflow-y-auto">
      <div className="card bg-base-100 border border-base-300 w-full max-w-md p-6 md:p-8 my-auto">
        {antes && <div className="mb-5">{antes}</div>}
        <h2 className="text-2xl font-bold">Descargá tus archivos de corte</h2>
        <p className="mt-3 text-4xl font-extrabold tabular-nums">{textoPrecio(pago)}</p>
        <p className="mt-2 text-base-content/70">
          Un solo pago por maqueta. {textoCobertura(pago)}
          {pago.cambiosDeModelo > 0 && " Si corregís el modelo, lo podés volver a subir sin pagar de nuevo."}
        </p>

        {!conSesion ? (
          <div className="mt-6">
            <p>Ingresá a tu cuenta para pagar: así el pago queda guardado y podés volver a descargar.</p>
            <Link href="/login" className="btn btn-primary mt-3 w-full">
              Ingresar
            </Link>
          </div>
        ) : (
          <>
            {reutilizables.length > 0 && (
              <div className="mt-6 space-y-3 rounded-lg border border-primary/60 p-4">
                <p className="font-bold">¿Es la corrección de una maqueta que ya pagaste?</p>
                {reutilizables.map((p) => (
                  <div key={p.pagoId} className="flex flex-wrap items-center justify-between gap-2">
                    <span className="min-w-0 text-sm">
                      <b className="break-words">{p.nombre}</b>
                      <br />
                      {p.cambiosQueQuedan === 1 ? "Queda 1 cambio" : `Quedan ${p.cambiosQueQuedan} cambios`} de modelo
                    </span>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      disabled={ocupado !== ""}
                      onClick={() =>
                        void hacer("Usando ese pago…", () => onReutilizar(p.pagoId)).then((ok) => ok && onListo())
                      }
                    >
                      Usar este pago
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-6">
              <TermsAcceptance
                id="pago-acepto-terminos"
                checked={acepto}
                onChange={(v) => {
                  if (!v) return setAcepto(false);
                  void hacer("Guardando…", onAcceptTerms).then((ok) => ok && setAcepto(true));
                }}
                disabled={ocupado !== ""}
                label="Para continuar, acepto los"
              />
            </div>
            <div id={WALLET_CONTAINER_ID} className={`mt-4 min-h-12 ${acepto ? "" : "hidden"}`} />
          </>
        )}

        {ocupado && (
          <p className="mt-4 flex items-center gap-2" role="status">
            <span className="loading loading-spinner loading-sm text-primary" />
            {ocupado}
          </p>
        )}
        {error && (
          <div className="mt-4 rounded-lg border-2 border-error px-4 py-3" role="alert">
            <p>{error}</p>
            {acepto && (
              <button type="button" className="btn btn-outline btn-sm mt-2" onClick={() => setIntento((n) => n + 1)}>
                Reintentar
              </button>
            )}
          </div>
        )}

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <button type="button" className="btn btn-ghost" onClick={onCancel}>
            Volver
          </button>
          {conSesion &&
            (verCodigo ? (
              <form
                className="flex items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!codigo.trim()) return;
                  void hacer("Comprobando el código…", () => onCodigo(codigo.trim())).then((ok) => ok && onListo());
                }}
              >
                <input
                  className="input input-sm w-32"
                  placeholder="Código"
                  aria-label="Código"
                  value={codigo}
                  onChange={(e) => setCodigo(e.target.value)}
                  autoFocus
                />
                <button type="submit" className="btn btn-primary btn-sm" disabled={ocupado !== "" || !codigo.trim()}>
                  Aplicar
                </button>
              </form>
            ) : (
              <button type="button" className="link text-sm" onClick={() => setVerCodigo(true)}>
                ¿Tenés un código?
              </button>
            ))}
        </div>
        {despues && <div className="mt-5">{despues}</div>}
      </div>
    </div>
  );
}
