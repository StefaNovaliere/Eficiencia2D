"use client";

import { useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { ALTO_HOJA_INSPECTOR } from "@/core/mobile-layout";

/** Cuánto hay que deslizar hacia abajo (px) para cerrarla. */
export const UMBRAL_CERRAR_PX = 60;

/**
 * Hoja inferior para pantallas angostas (va en el flujo, debajo del visor: el
 * visor se achica y el modelo queda a la vista arriba). Tiene
 * altura acotada, una manija para deslizarla hacia abajo y un botón «Cerrar».
 */
export default function HojaInferior({
  titulo,
  onCerrar,
  children,
}: {
  titulo: string;
  onCerrar: () => void;
  children: ReactNode;
}) {
  const inicio = useRef<number | null>(null);
  return (
    <div
      role="dialog"
      aria-label={titulo}
      data-testid="hoja-inferior"
      className="relative z-[65] flex shrink-0 flex-col overflow-hidden rounded-t-2xl border-t border-base-300/60 bg-base-100 shadow-2xl"
      style={{ height: `${ALTO_HOJA_INSPECTOR * 100}%` }}
    >
      <div
        className="flex shrink-0 touch-none items-center gap-2 border-b border-base-300/40 px-3 py-1.5"
        onPointerDown={(e) => {
          inicio.current = e.clientY;
        }}
        onPointerUp={(e) => {
          if (inicio.current != null && e.clientY - inicio.current > UMBRAL_CERRAR_PX) onCerrar();
          inicio.current = null;
        }}
        onPointerCancel={() => {
          inicio.current = null;
        }}
      >
        <span className="flex-1" />
        <span aria-hidden className="h-1.5 w-10 rounded-full bg-base-content/25" title="Deslizá hacia abajo para cerrar" />
        <span className="flex flex-1 justify-end">
          <button type="button" className="btn btn-ghost btn-sm min-h-10 gap-1" onClick={onCerrar} aria-label="Cerrar el panel">
            <X size={16} /> Cerrar
          </button>
        </span>
      </div>
      <div className="min-h-0 flex-1 overflow-hidden">{children}</div>
    </div>
  );
}
