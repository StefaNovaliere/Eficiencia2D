"use client";

import { textoAlto, textoLargo, type MedidasEdificio } from "@/core/medidas-modelo";
import type { UnidadDelArchivo } from "@/core/pipeline";

/**
 * La pregunta por la unidad del archivo, hecha por el tamaño: quien bajó un modelo de
 * internet no sabe si está en milímetros, pero sí cuánto mide una casa. Se hace SIEMPRE
 * (27/12): una casa en pulgadas se leía en centímetros, sin dudar, y salía 2,5 veces más chica.
 */
export default function TamanoDelEdificio({
  unidad,
  medidas,
  ocupado,
  onElegir,
  onCancelar,
}: {
  unidad: UnidadDelArchivo;
  /** Las del modelo como se leyó: de ahí sale el alto que da cada opción. */
  medidas?: MedidasEdificio | null;
  ocupado: boolean;
  onElegir: (unidad: string) => void;
  /** Sólo si ya contestó y lo está cambiando. */
  onCancelar?: () => void;
}) {
  return (
    <div tabIndex={-1} className="rounded-lg border border-warning p-4 outline-none" role="group" aria-labelledby="tamano-pregunta" data-testid="tamano-del-edificio">
      <p id="tamano-pregunta" className="font-bold text-base-content">
        ¿Cuánto mide tu edificio?
      </p>
      <p className="mt-1 text-sm text-base-content/70 leading-relaxed">
        El archivo no dice en qué unidad está, y con otra unidad la maqueta sale de otro tamaño. Elegí la medida
        que se parezca, de punta a punta y con el terreno si está dibujado. Si no sabés el largo, fijate en el alto:
        cada piso son unos 3 m.
        {onCancelar && " Si elegís otra, lo que ya hayas corregido en este modelo se pierde."}
      </p>
      <div className="mt-3 flex flex-col items-start gap-2">
        {unidad.opciones.map((o) => {
          // Hasta que contesta no aparece ninguna marcada: lo que leyó el programa no puede pasar por respuesta.
          const actual = unidad.elegida && o.unidad === unidad.unidad;
          const alto = medidas && unidad.largoM > 0 ? (medidas.alto * o.largoM) / unidad.largoM : null;
          return (
            <button
              key={o.unidad}
              type="button"
              className={`btn btn-sm h-auto min-h-11 text-left ${actual ? "btn-primary" : "btn-outline"}`}
              aria-pressed={actual}
              disabled={ocupado}
              onClick={() => onElegir(o.unidad)}
            >
              {textoLargo(o.largoM)}
              {alto != null && ` de largo y ${textoAlto(alto)} de alto`}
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
      <p className="mt-3 text-xs text-base-content/60">
        ¿Ninguna se parece? Corregí el tamaño en tu programa y volvé a subirlo.
      </p>
    </div>
  );
}
