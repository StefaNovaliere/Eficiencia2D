"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";

/**
 * Línea de instrucciones sobre el visor mientras hay una herramienta activa
 * (Medir, Cortes, Marcas, Selección por área…). Antes, al activarlas no había
 * ninguna señal de qué hacer y varias parecían rotas. El botón "Salir" sirve
 * también con el dedo (en el celular no hay Esc).
 */
export default function ToolHint({
  text,
  onExit,
}: {
  text: string | null;
  onExit: () => void;
}) {
  if (!text) return null;
  return (
    <div
      data-viewer-chrome
      role="status"
      aria-live="polite"
      data-testid="tool-hint"
      className="pointer-events-auto absolute bottom-4 left-4 z-[45] flex max-w-[min(34rem,calc(100%-2rem))] sm:max-w-[min(34rem,calc(100%-22rem))] items-center gap-2 rounded-xl border border-primary/40 bg-base-100/95 px-3 py-2 text-xs text-base-content/90 shadow-xl backdrop-blur-md"
    >
      <span className="leading-snug">{text}</span>
      <button
        type="button"
        onClick={onExit}
        className="btn btn-ghost btn-xs h-8 min-h-8 shrink-0 gap-1 rounded-lg"
        title="Salir de la herramienta (Esc)"
      >
        <X size={13} /> Salir
      </button>
    </div>
  );
}

/** true si el dispositivo es táctil (sin mouse que "pase por encima"). */
export function useEsTactil(): boolean {
  const [tactil, setTactil] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia?.("(pointer: coarse)");
    if (!mq) return;
    const update = () => setTactil(mq.matches);
    update();
    mq.addEventListener?.("change", update);
    return () => mq.removeEventListener?.("change", update);
  }, []);
  return tactil;
}
