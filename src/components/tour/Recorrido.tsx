"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { ArrowRight } from "lucide-react";
import GuidedTour from "./GuidedTour";
import {
  NOMBRE_DE_PANTALLA,
  anclaVisible,
  markReviewTourSeen,
  pasosDelRecorrido,
  siguientePantalla,
  type AlcanceDelRecorrido,
} from "@/core/guided-tour";
import { useAuth } from "@/context/AuthContext";
import { completarFirstTime } from "@/services/users";
import { useUIStore } from "@/stores/uiStore";

/** Cuánto se espera un ancla de la pantalla actual antes de saltear su paso. */
export const ESPERA_ANCLA_MS = 1500;

/**
 * Recorrido guiado. Va montado en el armazón de la app, no en una pantalla:
 * empieza en Revisar y termina en Planchas.
 */
export default function Recorrido() {
  const recorrido = useUIStore((s) => s.recorrido);
  const listo = useUIStore((s) => s.armadoEnCurso !== null);
  const enRevision = (usePathname() ?? "").startsWith("/review");
  const { token } = useAuth();

  const cerrar = useCallback(() => {
    useUIStore.getState().cerrarRecorrido();
    markReviewTourSeen();
    // El recorrido ya terminó en pantalla: si falla, se reintenta en otra visita.
    if (token) void completarFirstTime(token).catch(() => {});
  }, [token]);

  if (!recorrido) return null;
  if (recorrido.fase === "andando") return <EnMarcha alcance={recorrido.alcance} onCerrar={cerrar} />;
  // Se ofrece cuando la maqueta ya está a la vista, no sobre la espera.
  return enRevision && listo ? <Oferta onOmitir={cerrar} /> : null;
}

/** Al entrar con el modelo de ejemplo. */
function Oferta({ onOmitir }: { onOmitir: () => void }) {
  const primero = useRef<HTMLButtonElement>(null);
  useEffect(() => primero.current?.focus(), []);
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
          Este modelo es un ejemplo. ¿Te mostramos cómo funciona todo?
        </h2>
        <p className="mt-3 leading-relaxed text-base-content/85">
          Es un recorrido por el armado, el modelo y las planchas. Podés tocar lo que quieras mientras tanto y
          salir cuando quieras.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
          <button type="button" className="btn btn-ghost font-normal" onClick={onOmitir}>
            Omitir
          </button>
          <button
            ref={primero}
            type="button"
            className="e2d-btn-neon inline-flex"
            onClick={() => useUIStore.getState().iniciarRecorrido("completo")}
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

function EnMarcha({ alcance, onCerrar }: { alcance: AlcanceDelRecorrido; onCerrar: () => void }) {
  const pathname = usePathname() ?? "";
  const pasos = useMemo(
    () => pasosDelRecorrido(alcance, window.matchMedia?.("(min-width: 1024px)").matches ?? true),
    [alcance],
  );
  const [{ i, sentido }, setPos] = useState<{ i: number; sentido: 1 | -1 }>({ i: 0, sentido: 1 });
  const [aLaVista, setALaVista] = useState(false);
  const paso = pasos[i];
  const enPlanchas = pathname.startsWith("/nesting");
  const primeroDePlanchas = pasos.findIndex((p) => p.pantalla === "planchas");
  /** Ya se pidió pasar a planchas: una sola vez, aunque el cálculo tarde. */
  const pedido = useRef(false);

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

  // La persona también puede moverse por su cuenta: el recorrido la sigue.
  useEffect(() => {
    if (enPlanchas) {
      if (primeroDePlanchas < 0) onCerrar();
      else if (i < primeroDePlanchas) irA(primeroDePlanchas, 1);
      return;
    }
    if (!pathname.startsWith("/review")) {
      onCerrar();
      return;
    }
    if (paso.pantalla !== "planchas") return;
    if (!pedido.current) {
      pedido.current = true;
      useUIStore.getState().flowNext();
    } else if (i > primeroDePlanchas) {
      // Volvió de planchas a revisar a mitad de camino.
      onCerrar();
    }
  }, [enPlanchas, pathname, paso, i, primeroDePlanchas, irA, onCerrar]);

  // Qué tiene que mostrar la pantalla en este paso.
  useEffect(() => {
    useUIStore.getState().setPasoDelRecorrido(
      paso.pantalla ? { pantalla: paso.pantalla, efecto: paso.efecto ?? null } : null,
    );
  }, [paso]);
  useEffect(() => () => useUIStore.getState().setPasoDelRecorrido(null), []);

  // Esperar el ancla. Si en su pantalla no aparece, el paso no aplica y se saltea.
  const pantallaPuesta = paso.pantalla !== "planchas" || enPlanchas;
  useEffect(() => {
    const desde = Date.now();
    const t = setInterval(() => {
      const el = anclaVisible(paso.target);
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

  const salto = siguientePantalla(pasos, i);
  const anterior = pasos[i - 1];
  return (
    <GuidedTour
      step={paso}
      index={i}
      total={pasos.length}
      espera={pantallaPuesta ? null : "Acomodando las piezas en las planchas…"}
      onNext={() => irA(i + 1, 1)}
      // De planchas no se vuelve a revisar: habría que calcular todo otra vez.
      onPrev={anterior && (anterior.pantalla === "planchas") === (paso.pantalla === "planchas") ? () => irA(i - 1, -1) : undefined}
      onOmitir={onCerrar}
      saltar={salto != null ? { a: NOMBRE_DE_PANTALLA[pasos[salto].pantalla!], ir: () => irA(salto, 1) } : null}
    />
  );
}
