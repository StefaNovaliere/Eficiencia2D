"use client";

import { useState, type ReactNode } from "react";
import { textoMedidasEdificio, type MedidasEdificio } from "@/core/medidas-modelo";

const BOTON = "btn btn-outline btn-sm h-auto min-h-10 max-sm:min-h-11 whitespace-normal py-1 text-left text-xs font-medium leading-tight";

/**
 * D1 y D2: lo que el programa entendió del edificio, siempre a la vista debajo del
 * veredicto, y cómo corregirlo. `children`: la escala y el material, que son parte de lo mismo.
 */
export default function TuEdificio({
  medidas,
  onCambiarMedida,
  onGirar,
  girando = false,
  ocupado = false,
  aviso = null,
  children,
}: {
  medidas: MedidasEdificio | null;
  /** Lleva a Subir con la pregunta abierta. Sin esto (servidor anterior) no hay qué preguntar. */
  onCambiarMedida?: () => void;
  onGirar?: () => void;
  girando?: boolean;
  ocupado?: boolean;
  /** Cómo terminó el giro. */
  aviso?: string | null;
  children?: ReactNode;
}) {
  const [pregunta, setPregunta] = useState(false);
  return (
    <section aria-label="Tu edificio" data-testid="tu-edificio" className="assembly-no-print mt-1.5 rounded-lg border border-base-content/20 bg-base-100 px-2.5 py-2 text-[13px] leading-snug text-base-content">
      <p>
        <b className="font-semibold">Tu edificio</b>
        {medidas ? <> mide {textoMedidasEdificio(medidas)}.</> : ": no pudimos calcular cuánto mide."}
      </p>
      {girando ? (
        <p role="status" className="mt-1.5 flex min-h-10 items-center gap-2 font-medium text-primary">
          <span className="loading loading-spinner loading-sm" />
          Girando el edificio y calculando todo de nuevo…
        </p>
      ) : pregunta && onGirar ? (
        <div role="group" aria-label="Girar el edificio" className="mt-1.5 rounded-md border border-warning p-2">
          <p>Se vuelve a calcular todo, y las piezas que sacaste o cambiaste de tipo vuelven a como estaban.</p>
          <div className="mt-1.5 flex flex-wrap gap-2">
            <button
              type="button"
              className="btn btn-primary btn-sm min-h-10 max-sm:min-h-11"
              disabled={ocupado}
              onClick={() => {
                setPregunta(false);
                onGirar();
              }}
            >
              Girarlo
            </button>
            <button type="button" className="btn btn-ghost btn-sm min-h-10 border border-base-300 max-sm:min-h-11" onClick={() => setPregunta(false)}>
              Dejarlo así
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-1.5 flex flex-wrap gap-2">
          {onCambiarMedida && (
            <button type="button" className={BOTON} disabled={ocupado} onClick={onCambiarMedida}>
              ¿No mide eso? Cambiar la medida
            </button>
          )}
          {onGirar && (
            <button type="button" className={BOTON} disabled={ocupado} onClick={() => setPregunta(true)}>
              ¿Quedó acostado o de punta? Girarlo
            </button>
          )}
        </div>
      )}
      {aviso && !girando && <p role="status" className="mt-1.5">{aviso}</p>}
      {children}
    </section>
  );
}
