"use client";

/**
 * Indicador de espera reutilizable (lista de arreglos B6).
 *
 * Muestra: qué está pasando (`titulo`, y opcionalmente `detalle`), cuánto lleva
 * (cronómetro desde que se montó o desde `desde`) y una frase orientativa según el
 * tamaño del modelo. NO muestra porcentajes: el backend no manda progreso.
 *
 * Uso:
 *   import EsperaProceso, { TextoEsperaEnLinea } from "@/components/EsperaProceso";
 *
 *   // Tarjeta (en lugar de un formulario o de una pantalla vacía):
 *   <EsperaProceso titulo="Procesando tu modelo" detalle="Separamos muros y losas…"
 *     medida={{ bytes: file.size }} />
 *
 *   // Encima de un visor que está cargando (ocupa todo el contenedor `relative`):
 *   <EsperaProceso variante="superpuesta" titulo="Calculando el instructivo"
 *     medida={{ superficies: phase1Result.faces.length }} />
 *
 *   // Dentro de un botón ocupado ("Generando… 12 s"):
 *   <TextoEsperaEnLinea texto="Generando…" />
 *
 * `desde` (ms de `Date.now()`) sirve para que el cronómetro no vuelva a cero si el
 * componente se vuelve a montar a mitad de la misma espera.
 */

import { useEffect, useState } from "react";
import {
  FRASE_DEMORA,
  formatearTranscurrido,
  fraseOrientativa,
  tamanoDelModelo,
  type MedidaDelModelo,
  type TamanoModelo,
} from "@/core/espera";

/** Segundos desde `desde` (o desde el montaje), actualizado cada segundo. */
export function useSegundosTranscurridos(activo = true, desde?: number): number {
  const [inicio] = useState(() => desde ?? Date.now());
  const origen = desde ?? inicio;
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    if (!activo) return;
    setAhora(Date.now());
    const id = window.setInterval(() => setAhora(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [activo]);
  return Math.max(0, Math.floor((ahora - origen) / 1000));
}

export interface EsperaProcesoProps {
  /** Qué está pasando, en una frase corta: "Procesando tu modelo". */
  titulo: string;
  /** Una línea más con lo que hace el programa, sin jerga. */
  detalle?: string;
  /** Tamaño del modelo para la frase orientativa. */
  medida?: MedidaDelModelo | null;
  /** Frases propias por tamaño (si la de por omisión no corresponde a esta espera). */
  frases?: Partial<Record<TamanoModelo, string>>;
  /** Frase fija (no depende del tamaño). Igual cambia al aviso de demora si se pasa del tiempo. */
  frase?: string;
  /** Segundos a partir de los que se avisa la demora, por tamaño (por omisión, `SEGUNDOS_DEMORA`). */
  demora?: Record<TamanoModelo | "desconocido", number>;
  /** Inicio de la espera (ms). Por omisión, el montaje. */
  desde?: number;
  variante?: "tarjeta" | "superpuesta" | "compacta";
  className?: string;
}

export default function EsperaProceso({
  titulo,
  detalle,
  medida,
  frases,
  frase: fraseFija,
  demora,
  desde,
  variante = "tarjeta",
  className = "",
}: EsperaProcesoProps) {
  const segundos = useSegundosTranscurridos(true, desde);
  const tamano = tamanoDelModelo(medida);
  const orientativa = fraseOrientativa(tamano, segundos, frases, demora);
  const frase =
    fraseFija && orientativa !== FRASE_DEMORA ? fraseFija : orientativa;

  const contenido = (
    <>
      <span
        className={`loading loading-spinner text-primary ${variante === "compacta" ? "loading-sm" : "loading-lg"}`}
        aria-hidden
      />
      <div className={variante === "compacta" ? "min-w-0 text-left" : "text-center max-w-md"}>
        <p className={`font-semibold text-base-content ${variante === "compacta" ? "text-sm" : ""}`}>
          {titulo}
          <span className="ml-2 font-mono text-sm font-normal text-base-content/55" data-testid="espera-tiempo">
            {formatearTranscurrido(segundos)}
          </span>
        </p>
        {detalle && (
          <p className={`${variante === "compacta" ? "text-xs" : "text-sm"} text-base-content/70 mt-1 leading-snug`}>
            {detalle}
          </p>
        )}
        <p className="text-xs text-base-content/55 mt-1.5 leading-snug" data-testid="espera-frase">
          {frase}
        </p>
      </div>
    </>
  );

  if (variante === "compacta") {
    return (
      <div role="status" aria-live="polite" className={`flex items-center gap-3 ${className}`}>
        {contenido}
      </div>
    );
  }

  if (variante === "superpuesta") {
    return (
      <div
        role="status"
        aria-live="polite"
        className={`absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 px-6 bg-base-200/70 backdrop-blur-sm ${className}`}
      >
        {contenido}
      </div>
    );
  }

  return (
    <div role="status" aria-live="polite" className={`flex flex-col items-center justify-center gap-4 ${className}`}>
      {contenido}
    </div>
  );
}

/** Para botones ocupados: "Generando… 12 s". */
export function TextoEsperaEnLinea({ texto, desde }: { texto: string; desde?: number }) {
  const segundos = useSegundosTranscurridos(true, desde);
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="loading loading-spinner loading-xs" aria-hidden />
      <span>{texto}</span>
      <span className="font-mono text-[11px] opacity-70">{formatearTranscurrido(segundos)}</span>
    </span>
  );
}
