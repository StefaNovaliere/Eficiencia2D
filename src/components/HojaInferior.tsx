"use client";

import { useRef, type ReactNode } from "react";
import { ChevronDown, ChevronUp, X } from "lucide-react";
import { ALTO_HOJA_INSPECTOR } from "@/core/mobile-layout";

/** Cuánto hay que deslizar hacia abajo (px) para cerrarla. */
export const UMBRAL_CERRAR_PX = 60;

/**
 * Hoja inferior para pantallas angostas (va en el flujo, debajo del visor: el
 * visor se achica y el modelo queda a la vista arriba). Tiene
 * altura acotada, una manija para deslizarla hacia abajo y un botón «Cerrar».
 * Con `resumen` tiene dos alturas: baja (sólo el resumen) y subida (todo).
 */
export default function HojaInferior({
  titulo,
  onCerrar,
  children,
  resumen,
  subida = true,
  onSubir,
}: {
  titulo: string;
  onCerrar: () => void;
  children: ReactNode;
  /** Lo que se ve con la hoja baja. */
  resumen?: ReactNode;
  subida?: boolean;
  onSubir?: (subida: boolean) => void;
}) {
  const inicio = useRef<number | null>(null);
  const baja = resumen != null && !subida;
  const alSoltar = (dy: number) => {
    if (dy < -UMBRAL_CERRAR_PX && baja) onSubir?.(true);
    else if (dy > UMBRAL_CERRAR_PX) {
      if (resumen != null && subida) onSubir?.(false);
      else onCerrar();
    }
  };
  return (
    <div
      role="dialog"
      aria-label={titulo}
      data-testid="hoja-inferior"
      className="relative z-[65] flex shrink-0 flex-col overflow-hidden rounded-t-2xl border-t border-base-300/60 bg-base-100 shadow-2xl"
      style={{ [baja ? "maxHeight" : "height"]: `${ALTO_HOJA_INSPECTOR * 100}%` }}
    >
      <div
        className="flex shrink-0 touch-none items-center gap-2 border-b border-base-300/40 px-3 py-1.5"
        onPointerDown={(e) => {
          inicio.current = e.clientY;
        }}
        onPointerUp={(e) => {
          if (inicio.current != null) alSoltar(e.clientY - inicio.current);
          inicio.current = null;
        }}
        onPointerCancel={() => {
          inicio.current = null;
        }}
      >
        <span className="flex flex-1 justify-start">
          {resumen != null && (
            <button
              type="button"
              className="btn btn-ghost btn-sm min-h-10 gap-1 px-1 pointer-coarse:min-h-11"
              aria-expanded={subida}
              onClick={() => onSubir?.(!subida)}
            >
              {subida ? <ChevronDown size={16} /> : <ChevronUp size={16} />} {subida ? "Ver menos" : "Ver más"}
            </button>
          )}
        </span>
        <span aria-hidden className="h-1.5 w-10 rounded-full bg-base-content/25" title="Deslizá hacia abajo para cerrar" />
        <span className="flex flex-1 justify-end">
          <button type="button" className="btn btn-ghost btn-sm min-h-10 gap-1 pointer-coarse:min-h-11" onClick={onCerrar} aria-label="Cerrar el panel">
            <X size={16} /> Cerrar
          </button>
        </span>
      </div>
      {baja ? <div className="min-h-0 overflow-y-auto">{resumen}</div> : <div className="min-h-0 flex-1 overflow-hidden">{children}</div>}
    </div>
  );
}
