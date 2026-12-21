"use client";

import { useState } from "react";
import { ChevronDown, Info } from "lucide-react";
import {
  CAMERA_NAVIGATION_PRESETS,
  type CameraNavigationStyle,
} from "@/core/camera-navigation";
import {
  OPCIONES_DE_LA_PREGUNTA,
  REGLAS_COMUNES,
  opcionDe,
  textoExportaObj,
  type AvisoDeFormato,
  type ProgramaDeOrigen,
  type ProgramaId,
} from "@/core/programa-origen";

/**
 * Pasos para exportar a .obj de una estrategia: sus pasos, sus opciones a cuidar
 * y las tres reglas comunes. Si el programa no exporta .obj, sólo sus límites.
 */
export function GuiaExportar({ programa }: { programa: ProgramaDeOrigen }) {
  if (programa.exportaObj === "no") {
    return (
      <div className="text-xs leading-relaxed space-y-1" data-testid="guia-limites">
        {programa.limites.map((l) => (
          <p key={l} className="text-base-content/90 border border-warning/50 bg-warning/10 rounded-lg px-2.5 py-1.5">
            {l}
          </p>
        ))}
      </div>
    );
  }
  return (
    <div className="text-xs leading-relaxed space-y-2 text-base-content/80" data-testid="guia-exportar">
      {textoExportaObj(programa) && (
        <p className="text-base-content/55">{textoExportaObj(programa)}</p>
      )}
      <ol className="list-decimal pl-5 space-y-0.5">
        {programa.pasosParaExportar.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ol>
      {programa.opcionesACuidar.length > 0 && (
        <div>
          <p className="font-semibold text-base-content/70">Opciones a cuidar</p>
          <ul className="list-disc pl-5 space-y-0.5">
            {programa.opcionesACuidar.map((o) => (
              <li key={o}>{o}</li>
            ))}
          </ul>
        </div>
      )}
      <div>
        <p className="font-semibold text-base-content/70">Para cualquier programa</p>
        <ul className="list-disc pl-5 space-y-0.5">
          {REGLAS_COMUNES.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      </div>
      <p className="text-base-content/45">Los nombres de los menús pueden variar según la versión y el idioma.</p>
    </div>
  );
}

/** Cartel para quien eligió o arrastró un archivo que no es .obj. */
export function AvisoOtroFormato({
  aviso,
  programa,
  nombreArchivo,
}: {
  aviso: AvisoDeFormato;
  programa: ProgramaDeOrigen;
  nombreArchivo: string;
}) {
  return (
    <div
      role="alert"
      className="mt-4 rounded-xl border border-warning/40 bg-warning/10 p-4 text-left"
      data-testid="aviso-otro-formato"
    >
      <p className="font-semibold text-sm text-base-content flex items-start gap-2">
        <Info size={16} className="shrink-0 mt-0.5 text-warning" />
        <span>{aviso.titulo}</span>
      </p>
      <p className="text-xs text-base-content/60 mt-0.5 break-all">{nombreArchivo}</p>
      <p className="text-sm text-base-content/85 mt-2 leading-relaxed">{aviso.texto}</p>
      {aviso.mostrarPasos && (
        <div className="mt-2">
          <GuiaExportar programa={programa} />
        </div>
      )}
      <p className="text-xs text-base-content/55 mt-2">No se subió nada. Cuando tengas el .obj, arrastralo acá.</p>
    </div>
  );
}

/**
 * "¿De qué programa viene tu modelo?" — opcional: quien ya tiene su .obj lo
 * sube sin tocarla. Al elegir, se despliega cómo exportar desde ese programa.
 */
export default function PreguntaProgramaOrigen({
  programa,
  onElegir,
  navegacionVisor,
  navegacionPorOrigen,
  navegacionElegidaAMano = false,
  ocultarGuia = false,
}: {
  programa: ProgramaDeOrigen | null;
  onElegir: (id: ProgramaId | null) => void;
  /** Modo con que va a navegar el visor (para decirlo). */
  navegacionVisor: CameraNavigationStyle;
  navegacionPorOrigen: boolean;
  /** Ya eligió un modo a mano: se conserva (y se dice). */
  navegacionElegidaAMano?: boolean;
  /** Con un aviso de otro formato a la vista, la guía ya está ahí. */
  ocultarGuia?: boolean;
}) {
  const [guiaAbierta, setGuiaAbierta] = useState(false);
  const opcion = programa ? opcionDe(programa.id) : undefined;

  const elegir = (id: ProgramaId) => {
    onElegir(id);
    setGuiaAbierta(true);
  };

  return (
    <div data-testid="pregunta-programa">
      <p className="text-sm font-semibold text-base-content/85">
        ¿De qué programa viene tu modelo?{" "}
        <span className="font-normal text-base-content/45">(opcional)</span>
      </p>
      <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Programa de origen">
        {OPCIONES_DE_LA_PREGUNTA.map((o) => {
          const elegida = opcion === o;
          return (
            <button
              key={o.etiqueta}
              type="button"
              aria-pressed={elegida}
              className={`btn btn-xs h-7 min-h-7 rounded-full px-3 font-medium ${
                elegida ? "btn-primary" : "btn-outline border-base-300"
              }`}
              onClick={() => (elegida ? onElegir(null) : elegir(o.variantes[0].id))}
            >
              {o.etiqueta}
            </button>
          );
        })}
      </div>

      {programa && opcion && opcion.variantes.length > 1 && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5" role="group" aria-label={`Qué ${opcion.etiqueta}`}>
          <span className="text-xs text-base-content/60">¿Cuál?</span>
          {opcion.variantes.map((v) => (
            <button
              key={v.id}
              type="button"
              aria-pressed={programa.id === v.id}
              className={`btn btn-xs h-7 min-h-7 rounded-full px-3 font-normal ${
                programa.id === v.id ? "btn-secondary" : "btn-ghost border border-base-300"
              }`}
              onClick={() => elegir(v.id)}
            >
              {v.etiqueta}
            </button>
          ))}
        </div>
      )}

      {programa && !ocultarGuia && (
        <div className="mt-3 rounded-xl border border-base-300/70 bg-base-200/30">
          <button
            type="button"
            className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-sm font-medium"
            aria-expanded={guiaAbierta}
            onClick={() => setGuiaAbierta((v) => !v)}
          >
            <span>
              {programa.exportaObj === "no"
                ? `${programa.nombre} no exporta .obj`
                : `Cómo exportar a .obj desde ${programa.nombre}`}
            </span>
            <ChevronDown size={16} className={`shrink-0 transition-transform ${guiaAbierta ? "rotate-180" : ""}`} />
          </button>
          {guiaAbierta && (
            <div className="px-3 pb-3 space-y-2">
              <GuiaExportar programa={programa} />
              <p className="text-xs text-base-content/55" data-testid="nota-navegacion">
                {navegacionPorOrigen
                  ? `En el visor 3D vas a moverte como en ${programa.nombre}. Lo podés cambiar en el visor (“Navegación”).`
                  : navegacionElegidaAMano
                    ? `En el visor 3D seguís con la navegación que elegiste (“${CAMERA_NAVIGATION_PRESETS[navegacionVisor].label}”).`
                    : `En el visor 3D vas a moverte con la navegación “${CAMERA_NAVIGATION_PRESETS[navegacionVisor].label}”. La podés cambiar en el visor.`}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
