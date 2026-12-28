"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { ArrowRight } from "lucide-react";
import GuidedTour from "./GuidedTour";
import InvitacionAlRecorrido from "./InvitacionAlRecorrido";
import {
  anclaDelPaso,
  anclaVisible,
  marcarRecorridoVisto,
  pasosDelRecorrido,
  type AlcanceDelRecorrido,
} from "@/core/guided-tour";
import { useAuth } from "@/context/AuthContext";
import { completarFirstTime } from "@/services/users";
import { INTENCION_RECORRIDO, useUIStore } from "@/stores/uiStore";

/** Cuánto se espera un ancla de la pantalla actual antes de saltear su paso. */
export const ESPERA_ANCLA_MS = 1500;

/**
 * Los recorridos guiados: la invitación, la oferta y el que está en marcha. Va montado en el
 * armazón de la app, no en una pantalla.
 */
export default function Recorrido() {
  const recorrido = useUIStore((s) => s.recorrido);
  const listo = useUIStore((s) => s.armadoEnCurso !== null);
  const ruta = usePathname() ?? "";
  const { token } = useAuth();

  const darPorVisto = useCallback(
    (alcance: AlcanceDelRecorrido) => {
      marcarRecorridoVisto(alcance);
      // El recorrido ya terminó en pantalla: si falla, se reintenta en otra visita.
      if (token && alcance === "entrada") void completarFirstTime(token).catch(() => {});
    },
    [token],
  );
  const cerrar = useCallback(() => {
    const actual = useUIStore.getState().recorrido;
    useUIStore.getState().cerrarRecorrido();
    if (actual) darPorVisto(actual.alcance);
  }, [darPorVisto]);

  // El buscador (Ctrl K) lo abre en cualquier momento.
  const intencion = useUIStore((s) => s.intent);
  const vista = useRef(intencion?.nonce);
  useEffect(() => {
    if (!intencion || intencion.nonce === vista.current) return;
    vista.current = intencion.nonce;
    const alcance = (Object.keys(INTENCION_RECORRIDO) as AlcanceDelRecorrido[]).find(
      (a) => INTENCION_RECORRIDO[a] === intencion.id,
    );
    if (alcance) useUIStore.getState().iniciarRecorrido(alcance);
  }, [intencion]);

  if (!recorrido) return <InvitacionAlRecorrido onAhoraNo={darPorVisto} />;
  if (recorrido.fase === "andando")
    return <EnMarcha key={recorrido.alcance} alcance={recorrido.alcance} onCerrar={cerrar} />;
  // Se ofrece cuando la maqueta ya está a la vista, no sobre la espera.
  return ruta.startsWith("/nesting") || (ruta.startsWith("/review") && listo) ? (
    <Oferta alcance={recorrido.alcance} ejemplo={recorrido.ejemplo ?? false} onOmitir={cerrar} />
  ) : null;
}

const QUE_MUESTRA: Record<AlcanceDelRecorrido, string> = {
  entrada: "cómo saber si la podés cortar, qué mirar antes y cómo se sigue",
  herramientas: "cómo sacar o cambiar piezas, medir y mirar adentro",
  planchas: "cómo elegir la placa, qué hace el láser con cada línea y cómo se sigue",
};

/** Al entrar con el modelo de ejemplo y, en celular, al tocar la invitación de la barra. */
function Oferta({ alcance, ejemplo, onOmitir }: { alcance: AlcanceDelRecorrido; ejemplo: boolean; onOmitir: () => void }) {
  const primero = useRef<HTMLButtonElement>(null);
  useEffect(() => primero.current?.focus(), []);
  const n = pasosDelRecorrido(alcance, esAncha()).length;
  return createPortal(
    <div
      className="fixed inset-0 z-[400] flex items-center justify-center bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="recorrido-titulo"
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") onOmitir();
      }}
    >
      <div className="w-full max-w-md rounded-lg border border-base-content/40 bg-base-100 p-6 shadow-2xl">
        <h2 id="recorrido-titulo" className="text-xl font-bold leading-tight">
          {ejemplo ? "Este modelo es un ejemplo. ¿Te mostramos cómo se usa?" : "¿Primera vez? Te mostramos cómo se usa"}
        </h2>
        <p className="mt-3 leading-relaxed text-base-content/85">
          Son {n} carteles cortos: {QUE_MUESTRA[alcance]}. Podés tocar lo que quieras mientras tanto y salir cuando
          quieras.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
          <button type="button" className="btn btn-ghost min-h-11 font-normal" onClick={onOmitir}>
            {ejemplo ? "Omitir" : "Ahora no"}
          </button>
          <button
            ref={primero}
            type="button"
            className="e2d-btn-neon inline-flex"
            onClick={() => useUIStore.getState().iniciarRecorrido(alcance)}
          >
            Hacer el recorrido
            <ArrowRight size={18} />
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

const esAncha = () => window.matchMedia?.("(min-width: 1024px)").matches ?? true;

function EnMarcha({ alcance, onCerrar }: { alcance: AlcanceDelRecorrido; onCerrar: () => void }) {
  const pathname = usePathname() ?? "";
  const pasos = useMemo(() => pasosDelRecorrido(alcance, esAncha()), [alcance]);
  const [{ i, sentido }, setPos] = useState<{ i: number; sentido: 1 | -1 }>({ i: 0, sentido: 1 });
  const [aLaVista, setALaVista] = useState(false);
  const paso = pasos[i];
  const maquetaLista = useUIStore((s) => s.armadoEnCurso !== null);

  const irA = useCallback(
    (j: number, s: 1 | -1) => {
      if (j >= pasos.length) onCerrar();
      else if (j >= 0) {
        setALaVista(false);
        setPos({ i: j, sentido: s });
      }
    },
    [pasos.length, onCerrar],
  );

  // Cada recorrido es de una pantalla: si la persona se va, terminó.
  const enSuRuta = pathname.startsWith(alcance === "planchas" ? "/nesting" : "/review");
  useEffect(() => {
    if (!enSuRuta) onCerrar();
  }, [enSuRuta, onCerrar]);

  // Qué tiene que mostrar la pantalla en este paso.
  useEffect(() => {
    useUIStore.getState().setPasoDelRecorrido({ pantalla: paso.pantalla, efecto: paso.efecto ?? null });
  }, [paso]);
  useEffect(() => () => useUIStore.getState().setPasoDelRecorrido(null), []);

  // Esperar el ancla. Si en su pantalla no aparece, el paso no aplica y se saltea.
  const pantallaPuesta = paso.pantalla !== "armado" || maquetaLista;
  useEffect(() => {
    const desde = Date.now();
    const t = setInterval(() => {
      const el = anclaDelPaso(paso);
      if (el && pantallaPuesta) {
        clearInterval(t);
        // Primero los acompañantes y al final el ancla, que es la que tiene que quedar a la vista.
        for (const e of [...(paso.companions ?? []).map((c) => anclaVisible(c)), el]) {
          e?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
        }
        setALaVista(true);
      } else if (pantallaPuesta && Date.now() - desde > ESPERA_ANCLA_MS) {
        clearInterval(t);
        irA(i === 0 && sentido === -1 ? 1 : i + sentido, i === 0 ? 1 : sentido);
      }
    }, 60);
    return () => clearInterval(t);
  }, [paso, pantallaPuesta, i, sentido, irA]);

  // Los que duran un instante no muestran cartel: parpadearía entre pasos.
  if (!aLaVista && pantallaPuesta) return null;

  return (
    <GuidedTour
      step={paso}
      index={i}
      total={pasos.length}
      espera={pantallaPuesta ? null : "Esperando a que termine la revisión…"}
      onNext={() => irA(i + 1, 1)}
      onPrev={i > 0 ? () => irA(i - 1, -1) : undefined}
      onOmitir={onCerrar}
    />
  );
}
