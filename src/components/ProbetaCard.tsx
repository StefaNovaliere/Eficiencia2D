"use client";

import { useEffect, useRef, useState } from "react";
import { Ruler } from "lucide-react";
import { INTENCION_PROBETA, useUIStore } from "@/stores/uiStore";
import { PLACA_POR_DEFECTO, placaParaApi, type PlacaMm } from "@/core/placa";
import { base64ToBlob, fetchProbeta, type ProbetaResponse } from "@/services/api";

/**
 * Probeta de calibración (CONTRATO_verificacion.md §6): tres piezas en una
 * plancha de 12,6 × 8,6 cm para medir la placa y el láser ANTES de cortar la
 * maqueta. No depende del modelo. Las instrucciones del backend se muestran
 * tal cual: son las que explican cómo leer el resultado.
 */
export default function ProbetaCard({
  token,
  destacada = false,
  enBarra = false,
  compacta = false,
  placaMm = PLACA_POR_DEFECTO,
}: {
  token?: string | null;
  /** A8: en la descarga, más visible y recomendada antes del primer corte. */
  destacada?: boolean;
  /** La barra de abajo ya tiene el botón (en la computadora): acá no se repite. */
  enBarra?: boolean;
  /** Una línea con su botón: en el inicio y en Planchas. */
  compacta?: boolean;
  /** §7.11: la probeta se corta en la misma placa que la maqueta. */
  placaMm?: PlacaMm;
}) {
  const [probeta, setProbeta] = useState<ProbetaResponse | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");

  const descargar = async () => {
    setCargando(true);
    setError("");
    try {
      const p = probeta ?? (await fetchProbeta(placaParaApi(placaMm), token));
      setProbeta(p);
      const url = URL.createObjectURL(base64ToBlob(p.zipBase64));
      const a = document.createElement("a");
      a.href = url;
      a.download = p.zipFilename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo descargar la probeta.");
    } finally {
      setCargando(false);
    }
  };

  const intencion = useUIStore((s) => s.intent);
  const vista = useRef(intencion?.nonce);
  useEffect(() => {
    if (!enBarra || !intencion || intencion.nonce === vista.current) return;
    vista.current = intencion.nonce;
    if (intencion.id === INTENCION_PROBETA) void descargar();
    // Sólo reacciona a un pedido nuevo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [intencion, enBarra]);

  return (
    <div
      className={
        compacta
          ? "mt-4 border-t border-base-300 pt-4 text-left"
          : `rounded-xl border px-5 py-4 text-left text-sm ${destacada ? "border-base-content/60" : "border-base-300/60 bg-base-100"}`
      }
      data-testid="probeta"
    >
      <div className="flex items-start gap-3">
        <Ruler className="w-4 h-4 text-primary shrink-0 mt-0.5" />
        <div className="flex-1 min-w-0">
          <p className="text-base font-bold">
            {destacada
              ? "Antes del primer corte: cortá la probeta"
              : compacta
                ? "Probá tu placa y tu láser"
                : "¿Primera vez con esta placa o esta máquina?"}
          </p>
          <p className="text-sm text-base-content/60 mt-0.5">
            {destacada
              ? "Es una plancha chica de 12,6 × 8,6 cm con tres piezas: sirve para ver qué ranura entra justa con tu placa y tu láser, y cuánto material quita el corte. Conviene cortarla antes que la maqueta, en la misma placa."
              : compacta
                ? "Una plancha chica, de 12,6 × 8,6 cm, para ver qué ranura entra justa. Es gratis y no hace falta cargar un modelo."
                : "Cortá primero la probeta de calibración: 12,6 × 8,6 cm, tres piezas para ver qué ranura entra justa y cuánto material quita el láser."}
          </p>
          <button
            type="button"
            className={`btn mt-2 ${destacada ? "btn-sm btn-primary" : "btn-sm btn-outline"} ${enBarra ? "md:hidden" : ""}`}
            onClick={() => void descargar()}
            disabled={cargando}
          >
            {cargando ? "Preparando…" : probeta ? "Descargar de nuevo" : "Descargar probeta"}
          </button>
          {error && <p className="text-sm text-error mt-1.5">{error}</p>}
          {probeta && (
            <div className="mt-3 space-y-2">
              <ol className="list-decimal pl-4 space-y-1 text-sm text-base-content/75">
                {probeta.instrucciones.pasos.map((paso, i) => (
                  <li key={i}>{paso}</li>
                ))}
              </ol>
              {probeta.instrucciones.lectura && (
                <p className="text-sm text-base-content/60 border-l-2 border-primary/30 pl-2">
                  {probeta.instrucciones.lectura}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
