"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { textoMedidasEdificio, type MedidasEdificio } from "@/core/medidas-modelo";

/**
 * D4: la persona sacó algo del modelo. La medida que llega es la del archivo entero, así que no se
 * puede decir «tu edificio mide». Lo avisa el panel, que es quien tiene el reporte.
 */
export const HayPiezasSacadas = createContext(false);

const BOTON = "btn btn-outline btn-sm min-h-10 shrink-0 px-2.5 text-xs font-medium max-sm:min-h-11";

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
  const sacadas = useContext(HayPiezasSacadas);
  const corregible = !girando && !(pregunta && onGirar);
  return (
    <section aria-label="Tu edificio" data-testid="tu-edificio" className="assembly-no-print rounded-lg border border-base-content/20 bg-base-100 px-2 py-1 text-[13px] leading-snug text-base-content">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <p className="min-w-0 flex-1 basis-36">
          <b className="font-semibold">{sacadas && medidas ? "Tu archivo" : "Tu edificio"}</b>
          {medidas ? (
            <>
              {" "}
              mide {textoMedidasEdificio(medidas)}
              {sacadas ? ", contando lo que sacaste." : "."}
            </>
          ) : (
            ": no pudimos calcular cuánto mide."
          )}
        </p>
        {corregible && (onCambiarMedida || onGirar) && (
          <div className="flex gap-1.5">
            {onCambiarMedida && (
              <button type="button" className={BOTON} title="¿No mide eso? Decinos cuánto mide" disabled={ocupado} onClick={onCambiarMedida}>
                Cambiar la medida
              </button>
            )}
            {onGirar && (
              <button type="button" className={BOTON} title="¿Quedó acostado o de punta?" disabled={ocupado} onClick={() => setPregunta(true)}>
                Girarlo
              </button>
            )}
          </div>
        )}
      </div>
      {girando ? (
        <p role="status" className="mt-1.5 flex min-h-10 items-center gap-2 font-medium text-primary">
          <span className="loading loading-spinner loading-sm" />
          Girando el edificio y calculando todo de nuevo…
        </p>
      ) : pregunta && onGirar ? (
        <div role="group" aria-label="Girar el edificio" className="mt-1.5 rounded-md border border-warning p-2">
          <p>¿Quedó acostado o de punta? Se vuelve a calcular todo, y las piezas que sacaste o cambiaste de tipo vuelven a como estaban.</p>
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
      ) : null}
      {aviso && !girando && <p role="status" className="mt-1.5">{aviso}</p>}
      {children}
    </section>
  );
}
