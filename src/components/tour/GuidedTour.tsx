"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, ArrowRight } from "lucide-react";
import {
  NOMBRE_DE_PANTALLA,
  anclaVisible,
  computeTooltipPosition,
  unionRects,
  type Rect,
  type TourStep,
} from "@/core/guided-tour";

const ANCHO = 340;
const SPOT_PAD = 6;

function sameRect(a: Rect | null, b: Rect | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height;
}

/** Caja inflada por el margen del spotlight, en coordenadas de viewport. */
function padded(r: Rect) {
  return {
    left: r.left - SPOT_PAD,
    top: r.top - SPOT_PAD,
    width: r.width + SPOT_PAD * 2,
    height: r.height + SPOT_PAD * 2,
  };
}

/** Lo que se ve de un elemento: una lista larga sigue escondida en su columna con scroll. */
function parteVisible(el: Element): Rect {
  const r = el.getBoundingClientRect();
  let [x0, y0, x1, y1] = [Math.max(0, r.left), Math.max(0, r.top), Math.min(window.innerWidth, r.right), Math.min(window.innerHeight, r.bottom)];
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    if (getComputedStyle(p).overflowY === "visible") continue;
    const c = p.getBoundingClientRect();
    [x0, y0, x1, y1] = [Math.max(x0, c.left), Math.max(y0, c.top), Math.min(x1, c.right), Math.min(y1, c.bottom)];
  }
  return { left: x0, top: y0, width: Math.max(0, x1 - x0), height: Math.max(0, y1 - y0) };
}

export interface GuidedTourProps {
  step: TourStep;
  index: number;
  total: number;
  onNext: () => void;
  onPrev?: () => void;
  onOmitir: () => void;
  /** Saltar a la pantalla que sigue, con su nombre. */
  saltar?: { a: string; ir: () => void } | null;
  /** La pantalla del paso todavía no está: qué está pasando. */
  espera?: string | null;
}

/**
 * Un paso del recorrido: oscurece la pantalla, ilumina el ancla (`data-tour`) y
 * muestra la tarjeta. Portal al <body> para quedar por encima de todo.
 *
 * El oscurecido es sólo visual (`pointer-events-none`): la app se puede usar
 * durante el recorrido para probar lo que cada paso explica. No se cierra por
 * interactuar: sólo con «Omitir» o al terminar.
 */
export default function GuidedTour({ step, index, total, onNext, onPrev, onOmitir, saltar, espera }: GuidedTourProps) {
  /**
   * `anchor` es lo que lleva el aro (el elemento exacto del paso); `box` suma
   * los acompañantes y define qué queda iluminado. Separarlos evita que un
   * panel abierto disuelva el resaltado.
   */
  const [spot, setSpot] = useState<{ anchor: Rect | null; box: Rect | null }>({ anchor: null, box: null });
  const [alto, setAlto] = useState(200);
  const tarjeta = useRef<HTMLDivElement>(null);

  // Seguir a los elementos en vivo (scroll, resize, layout async del canvas).
  useEffect(() => {
    let raf = 0;
    const companions = step.companions ?? [];
    const medir = () => {
      const ver = (target: string) => {
        const el = anclaVisible(target);
        return el ? parteVisible(el) : null;
      };
      const anchor = espera ? null : ver(step.target);
      const box = anchor ? unionRects([anchor, ...companions.map(ver).filter((r): r is Rect => r != null)]) : null;
      setSpot((prev) => (sameRect(prev.anchor, anchor) && sameRect(prev.box, box) ? prev : { anchor, box }));
      raf = requestAnimationFrame(medir);
    };
    medir();
    return () => cancelAnimationFrame(raf);
  }, [step, espera]);

  useLayoutEffect(() => {
    const h = tarjeta.current?.offsetHeight ?? 0;
    if (h > 0 && h !== alto) setAlto(h);
  });

  // El foco va a la tarjeta en cada paso: se puede seguir con Enter o con las flechas.
  useEffect(() => {
    tarjeta.current?.focus({ preventScroll: true });
  }, [step.id, espera]);

  // ←/→ sólo con el foco dentro de la tarjeta, para no pisar los atajos del visor.
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (espera) return;
    if (e.key === "ArrowRight") onNext();
    else if (e.key === "ArrowLeft") onPrev?.();
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const ancho = Math.min(ANCHO, vw - 16);
  const referencia = step.tarjetaJuntoAlAncla ? spot.anchor : spot.box;
  const pos = referencia
    ? computeTooltipPosition(referencia, { width: ancho, height: alto }, { width: vw, height: vh }, step.placement)
    : { left: vw / 2 - ancho / 2, top: vh / 2 - alto / 2 };
  const ultimo = index === total - 1;

  return createPortal(
    <div className="fixed inset-0 z-[400] pointer-events-none print:hidden" role="dialog" aria-label="Recorrido guiado">
      {spot.box ? (
        <div
          className="absolute rounded-lg transition-all duration-200 ease-out"
          style={{ ...padded(spot.box), boxShadow: "0 0 0 9999px rgba(0,0,0,0.5)" }}
        />
      ) : (
        <div className="absolute inset-0 bg-black/50" />
      )}

      {/* El aro marca sólo el elemento del paso, aunque quede más iluminado alrededor. */}
      {spot.anchor && (
        <div
          className="absolute rounded-lg ring-2 ring-primary shadow-[0_0_0_4px_rgba(0,0,0,0.25)] transition-all duration-200 ease-out"
          style={padded(spot.anchor)}
        />
      )}

      {/* La tarjeta: la única capa que captura el mouse. */}
      <div
        ref={tarjeta}
        tabIndex={-1}
        className="absolute pointer-events-auto rounded-lg border border-base-content/40 bg-base-100 p-4 shadow-2xl outline-none"
        style={{ left: pos.left, top: pos.top, width: ancho }}
        onKeyDown={onKeyDown}
      >
        {espera ? (
          <p className="flex items-center gap-2.5 text-sm" role="status">
            <span className="loading loading-spinner loading-sm text-primary" />
            {espera}
          </p>
        ) : (
          <>
            <p className="flex justify-between gap-2 text-xs text-base-content/70">
              <span>{step.pantalla && NOMBRE_DE_PANTALLA[step.pantalla]}</span>
              <span className="tabular-nums">
                {index + 1} de {total}
              </span>
            </p>
            <h3 className="mt-1 text-base font-bold leading-tight">{step.title}</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-base-content/85" aria-live="polite">
              {step.body}
            </p>
          </>
        )}
        <div className="mt-3 flex items-center justify-between gap-2">
          {ultimo && !espera ? (
            <span />
          ) : (
            <button type="button" onClick={onOmitir} className="btn btn-ghost btn-sm -ml-2 px-2 font-normal">
              Omitir
            </button>
          )}
          {!espera && (
            <div className="flex shrink-0 items-center gap-1.5">
              {onPrev && (
                <button type="button" onClick={onPrev} className="btn btn-ghost btn-sm btn-square" aria-label="Anterior" title="Anterior">
                  <ArrowLeft size={16} />
                </button>
              )}
              <button type="button" onClick={onNext} className="btn btn-primary btn-sm gap-1">
                {ultimo ? "Terminar" : "Siguiente"}
                {!ultimo && <ArrowRight size={14} />}
              </button>
            </div>
          )}
        </div>
        {saltar && !espera && (
          <button
            type="button"
            onClick={saltar.ir}
            className="mt-1 -ml-0.5 text-xs text-base-content/70 underline underline-offset-2 hover:text-base-content"
          >
            Saltar a {saltar.a}
          </button>
        )}
      </div>
    </div>,
    document.body,
  );
}
