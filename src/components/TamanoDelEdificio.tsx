"use client";

import { textoLargo } from "@/core/medidas-modelo";
import type { UnidadDelArchivo } from "@/core/pipeline";

/**
 * La pregunta por la unidad del archivo, hecha por el tamaño: quien bajó un modelo de
 * internet no sabe si está en milímetros, pero sí cuánto mide una casa.
 */
export default function TamanoDelEdificio({
  unidad,
  ocupado,
  onElegir,
  onCancelar,
}: {
  unidad: UnidadDelArchivo;
  ocupado: boolean;
  onElegir: (unidad: string) => void;
  /** Sólo cuando no hace falta contestar (la unidad está clara). */
  onCancelar?: () => void;
}) {
  return (
    <div className="mt-3 rounded-lg border border-warning p-4" role="group" aria-labelledby="tamano-pregunta" data-testid="tamano-del-edificio">
      <p id="tamano-pregunta" className="font-bold text-base-content">
        ¿Cuánto mide tu edificio, en su lado más largo?
      </p>
      <p className="mt-1 text-sm text-base-content/70 leading-relaxed">
        {unidad.dudosa
          ? "El archivo no dice en qué unidad está y no nos quedó claro. Elegí el tamaño que se parezca para seguir."
          : "Elegí el tamaño que se parezca. Lo que ya hayas corregido en este modelo se pierde."}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {unidad.opciones.map((o) => {
          // Dudosa: ninguna aparece marcada, porque nadie contestó todavía.
          const actual = !unidad.dudosa && o.unidad === unidad.unidad;
          return (
            <button
              key={o.unidad}
              type="button"
              className={`btn btn-sm h-auto min-h-11 ${actual ? "btn-primary" : "btn-outline"}`}
              aria-pressed={actual}
              disabled={ocupado}
              onClick={() => onElegir(o.unidad)}
            >
              {textoLargo(o.largoM)}
              <span className="font-normal opacity-70">({o.nombre})</span>
            </button>
          );
        })}
        {onCancelar && (
          <button type="button" className="btn btn-sm btn-ghost min-h-11" onClick={onCancelar}>
            Dejarlo como está
          </button>
        )}
      </div>
    </div>
  );
}
