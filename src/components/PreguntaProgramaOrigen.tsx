"use client";

import { useState } from "react";
import { ChevronDown, Info } from "lucide-react";
import { useCameraNavigation } from "@/context/CameraNavigationContext";
import {
  OPCIONES_DEL_SELECTOR,
  REGLAS_COMUNES,
  opcionDe,
  programaPorId,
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
      <ReglasComunes />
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

/** Las tres reglas, siempre a la vista debajo del recuadro para subir (26/12). Las tres se comprueban al subir (contrato §7.20). */
export function ReglasParaSubir() {
  return (
    <section aria-label="Antes de subir" data-testid="reglas-para-subir" className="text-sm leading-relaxed">
      <p className="font-semibold text-base-content">Antes de subirlo</p>
      <ol className="mt-1 list-decimal space-y-1 pl-5 text-base-content/70">
        {REGLAS_COMUNES.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ol>
    </section>
  );
}

/** Lista de las tres reglas que valen para cualquier programa. */
function ReglasComunes() {
  return (
    <div>
      <p className="font-semibold text-base-content/70">Para cualquier programa</p>
      <ul className="list-disc pl-5 space-y-0.5">
        {REGLAS_COMUNES.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Botones de programas (Blender, SketchUp…). Con `conVariantes`, una opción con
 * más de una variante (SketchUp Pro/Go o Free) pregunta después cuál.
 */
function SelectorProgramas({
  elegido,
  onElegir,
  ariaLabel,
  conVariantes,
}: {
  elegido: ProgramaDeOrigen | null;
  onElegir: (id: ProgramaId) => void;
  ariaLabel: string;
  conVariantes: boolean;
}) {
  const opcion = elegido ? opcionDe(elegido.id) : undefined;
  return (
    <>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={ariaLabel}>
        {OPCIONES_DEL_SELECTOR.map((o) => {
          const activa = opcion === o;
          return (
            <button
              key={o.etiqueta}
              type="button"
              aria-pressed={activa}
              className={`btn btn-xs h-7 min-h-7 rounded-full px-3 font-medium ${
                activa ? "btn-primary" : "btn-outline border-base-300"
              }`}
              onClick={() => onElegir(o.variantes[0].id)}
            >
              {o.etiqueta}
            </button>
          );
        })}
      </div>
      {conVariantes && elegido && opcion && opcion.variantes.length > 1 && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5" role="group" aria-label={`Qué ${opcion.etiqueta}`}>
          <span className="text-xs text-base-content/60">¿Cuál?</span>
          {opcion.variantes.map((v) => (
            <button
              key={v.id}
              type="button"
              aria-pressed={elegido.id === v.id}
              className={`btn btn-xs h-7 min-h-7 rounded-full px-3 font-normal ${
                elegido.id === v.id ? "btn-secondary" : "btn-ghost border border-base-300"
              }`}
              onClick={() => onElegir(v.id)}
            >
              {v.etiqueta}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

/**
 * Enlace chico de la pantalla de subir: "¿Cómo exporto mi modelo a .obj?".
 * Elegir un programa acá es para LEER sus pasos: no fija el programa de origen
 * ni cambia la navegación del visor.
 */
export function EnlaceGuiaExportar() {
  const [abierta, setAbierta] = useState(false);
  const [leyendo, setLeyendo] = useState<ProgramaId | null>(null);
  const programa = programaPorId(leyendo);
  return (
    <div data-testid="enlace-guia">
      <button
        type="button"
        className="link link-hover text-sm text-base-content/60 inline-flex items-center gap-1"
        aria-expanded={abierta}
        onClick={() => setAbierta((v) => !v)}
      >
        ¿Cómo exporto mi modelo a .obj?
        <ChevronDown size={12} className={`transition-transform ${abierta ? "rotate-180" : ""}`} />
      </button>
      {abierta && (
        <div className="mt-2 rounded-xl border border-base-300/70 bg-base-200/30 p-3 text-left space-y-2.5" data-testid="guia-abierta">
          <p className="text-xs text-base-content/70">Elegí tu programa para ver los pasos:</p>
          <SelectorProgramas
            elegido={programa}
            onElegir={(id) => setLeyendo(id === leyendo ? null : id)}
            ariaLabel="Programa para ver cómo exportar"
            conVariantes
          />
          {programa ? (
            <GuiaExportar programa={programa} />
          ) : (
            <div className="text-xs leading-relaxed text-base-content/80">
              <ReglasComunes />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Selector del programa de origen, abierto a pedido desde "cambiar": lo que se
 * elige acá es una corrección a mano, le gana a lo detectado y se recuerda.
 */
export default function PreguntaProgramaOrigen({ onListo }: { onListo: () => void }) {
  const { programaOrigen, programaDetectado, origenElegidoAMano, elegirProgramaOrigen } = useCameraNavigation();
  const detectado = programaDetectado ? opcionDe(programaDetectado.id) : undefined;
  return (
    <div className="mt-2 rounded-xl border border-base-300/70 bg-base-200/30 p-3 text-left" data-testid="pregunta-programa">
      <p className="text-xs font-semibold text-base-content/80 mb-2">¿De qué programa viene tu modelo?</p>
      <SelectorProgramas
        elegido={programaOrigen}
        onElegir={(id) => {
          elegirProgramaOrigen(id);
          onListo();
        }}
        ariaLabel="Programa de origen"
        conVariantes={false}
      />
      {origenElegidoAMano && detectado && programaOrigen?.id !== programaDetectado?.id && (
        <button
          type="button"
          className="link link-hover text-xs text-base-content/55 mt-2"
          onClick={() => {
            elegirProgramaOrigen(null);
            onListo();
          }}
        >
          Usar lo que dice el archivo ({detectado.etiqueta})
        </button>
      )}
    </div>
  );
}

/**
 * Línea discreta con el programa de origen: "Parece exportado desde SketchUp"
 * (o el que eligió la persona), si la navegación del visor cambió por eso, y un
 * "cambiar" que abre el selector. Si no se detectó nada ni se eligió nada, no
 * muestra nada (no se pregunta).
 */
export function LineaProgramaOrigen({ className = "" }: { className?: string }) {
  const { programaOrigen, origenElegidoAMano, navegacionPorOrigen } = useCameraNavigation();
  const [cambiando, setCambiando] = useState(false);
  if (!programaOrigen) return null;
  const etiqueta = opcionDe(programaOrigen.id)?.etiqueta ?? programaOrigen.nombre;
  return (
    <div className={className} data-testid="linea-programa-origen">
      <p className="text-xs text-base-content/55">
        {origenElegidoAMano ? `Programa de origen: ${etiqueta} (lo elegiste vos)` : `Parece exportado desde ${etiqueta}`}
        {navegacionPorOrigen && " · navegación ajustada"}
        {" · "}
        <button
          type="button"
          className="link underline-offset-2 hover:text-base-content/80"
          aria-expanded={cambiando}
          onClick={(e) => {
            e.stopPropagation();
            setCambiando((v) => !v);
          }}
        >
          cambiar
        </button>
      </p>
      {cambiando && <PreguntaProgramaOrigen onListo={() => setCambiando(false)} />}
    </div>
  );
}
