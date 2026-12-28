"use client";

import { useEffect, useRef, useState } from "react";
import { Ruler } from "lucide-react";
import { INTENCION_PROBETA, useUIStore } from "@/stores/uiStore";
import { PLACA_POR_DEFECTO, placaParaApi, type PlacaMm } from "@/core/placa";
import { base64ToBlob, fetchProbeta, type ProbetaResponse } from "@/services/api";

/** El backend escribe estas medidas con punto ("3.1 mm", "la de 3.1"). */
const conComa = (t: string) => t.replace(/(\d)\.(\d)/g, "$1,$2");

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
  enPlanchas = false,
  placaMm = PLACA_POR_DEFECTO,
  conRanuras = null,
}: {
  token?: string | null;
  /** A8: en la descarga, más visible y recomendada antes del primer corte. */
  destacada?: boolean;
  /** La barra de abajo ya tiene el botón (en la computadora): acá no se repite. */
  enBarra?: boolean;
  /** Una línea con su botón: en el inicio y en Planchas. */
  compacta?: boolean;
  /** E4: como la compacta, al pie del panel de Planchas y siempre a la vista. */
  enPlanchas?: boolean;
  /** §7.11: la probeta se corta en la misma placa que la maqueta. */
  placaMm?: PlacaMm;
  /** C1: `false`, la maqueta se pega y la probeta no hace falta: no se insiste. `null`: no se sabe. */
  conRanuras?: boolean | null;
}) {
  const sinRanuras = conRanuras === false;
  const [probeta, setProbeta] = useState<ProbetaResponse | null>(null);
  /** C3: «de nuevo» es sólo si se bajó: las instrucciones también traen la probeta. */
  const [bajada, setBajada] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  const [leyendo, setLeyendo] = useState(false);

  /** Las instrucciones vienen con la probeta: se piden una vez y se leen sin bajar nada. */
  const pedir = async (despues: (p: ProbetaResponse) => void = () => {}) => {
    setCargando(true);
    setError("");
    try {
      const p = probeta ?? (await fetchProbeta(placaParaApi(placaMm), token));
      setProbeta(p);
      setLeyendo(true);
      despues(p);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo pedir la probeta.");
    } finally {
      setCargando(false);
    }
  };

  const descargar = () =>
    pedir((p) => {
      const url = URL.createObjectURL(base64ToBlob(p.zipBase64));
      const a = document.createElement("a");
      a.href = url;
      a.download = p.zipFilename;
      a.click();
      setBajada(true);
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    });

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
        enPlanchas
          ? "text-left"
          : compacta
            ? "mt-4 border-t border-base-300 pt-4 text-left"
            : `rounded-xl border px-5 py-4 text-left text-sm ${destacada && !sinRanuras ? "border-base-content/60" : "border-base-300/60 bg-base-100"}`
      }
      data-testid="probeta"
    >
      <div className="flex items-start gap-3">
        <Ruler className="w-4 h-4 text-primary shrink-0 mt-0.5" />
        <div className="flex-1 min-w-0">
          {!enPlanchas && (
            <p className="text-base font-bold">
              {sinRanuras
                ? "La probeta, sólo si querés probar tu láser"
                : destacada
                ? "Antes del primer corte: cortá la probeta"
                : compacta
                  ? "Probá tu placa y tu láser"
                  : "¿Primera vez con esta placa o esta máquina?"}
            </p>
          )}
          <p className={`text-sm ${enPlanchas ? "text-base-content/80" : "text-base-content/60 mt-0.5"}`}>
            {sinRanuras
              ? "Tu maqueta se pega, sin ranuras: la probeta no hace falta. Sirve si querés ver cuánto quita tu láser."
              : destacada
              ? "Es una plancha chica de 12,6 × 8,6 cm con tres piezas: sirve para ver qué ranura entra justa con tu placa y tu láser, y cuánto material quita el corte. Conviene cortarla antes que la maqueta, en la misma placa."
              : enPlanchas
                ? "Antes que la maqueta, cortá la probeta: una plancha chica (12,6 × 8,6 cm) que te dice si las ranuras entran justas."
                : compacta
                  ? "Una plancha chica, de 12,6 × 8,6 cm, para ver qué ranura entra justa. Es gratis y no hace falta cargar un modelo."
                  : "Cortá primero la probeta de calibración: 12,6 × 8,6 cm, tres piezas para ver qué ranura entra justa y cuánto material quita el láser."}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              className={`btn btn-sm h-10 min-h-10 [@media(pointer:coarse)]:h-11 ${destacada && !sinRanuras ? "btn-primary" : "btn-outline"} ${enBarra ? "md:hidden" : ""}`}
              onClick={() => void descargar()}
              disabled={cargando}
            >
              {cargando ? "Preparando…" : bajada ? "Descargar de nuevo" : "Descargar probeta"}
            </button>
            <button
              type="button"
              className="btn btn-sm btn-ghost h-10 min-h-10 border border-base-300 [@media(pointer:coarse)]:h-11"
              aria-expanded={leyendo}
              onClick={() => (leyendo ? setLeyendo(false) : void pedir())}
              disabled={cargando}
            >
              {leyendo ? "Ocultar cómo se usa" : "Cómo se usa"}
            </button>
          </div>
          {error && <p className="text-sm text-error mt-1.5">{error}</p>}
          {probeta && leyendo && (
            <div data-testid="instrucciones-probeta" className="mt-3 space-y-2">
              <ol className="list-decimal pl-4 space-y-1 text-sm text-base-content/75">
                {probeta.instrucciones.pasos.map((paso, i) => (
                  <li key={i}>{conComa(paso)}</li>
                ))}
              </ol>
              {probeta.instrucciones.lectura && (
                <p className="text-sm text-base-content/60 border-l-2 border-primary/30 pl-2">
                  {conComa(probeta.instrucciones.lectura)}
                </p>
              )}
              <p className="text-sm">
                {sinRanuras ? (
                  "Tu maqueta no lleva ranuras: de la probeta, mirá sólo cuánto quita el láser."
                ) : (
                  <>
                    <b>Hoy esa medida no se puede cambiar acá.</b> Si la que entra justa es otra, no cortes la maqueta
                    todavía: probá con otra placa, o preguntá en el taller si pueden ajustar el láser.
                  </>
                )}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
