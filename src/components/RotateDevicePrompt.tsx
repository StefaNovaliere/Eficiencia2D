"use client";

import { useState } from "react";
import { RotateCcw, Smartphone } from "lucide-react";

/**
 * Aviso de "girá el celular" para la revisión.
 *
 * El visor 3D es un lienzo que necesita ancho: en vertical el modelo queda en
 * una franja donde no se puede ni seleccionar una pared. En vez de degradar la
 * herramienta, proponemos la orientación en la que sí se usa.
 *
 * NO es un bloqueo: ocupa sólo el lugar del dibujo (las solapas Armado / Modelo quedan a la
 * vista, H3) y quien quiera sigue en vertical.
 */
/** La elección "seguir en vertical" se recuerda en este celular: se pregunta una sola vez. */
export const CLAVE_SEGUIR_VERTICAL = "e2d.seguirEnVertical";

function yaEligioVertical(): boolean {
  try {
    return typeof window !== "undefined" && window.localStorage.getItem(CLAVE_SEGUIR_VERTICAL) === "1";
  } catch {
    return false;
  }
}

export default function RotateDevicePrompt({ onDismiss }: { onDismiss?: () => void }) {
  const [dismissed, setDismissed] = useState(yaEligioVertical);

  if (dismissed) return null;

  return (
    <div
      className="absolute inset-0 z-[70] flex flex-col items-center justify-center gap-5 overflow-y-auto px-8 py-4 text-center bg-base-100"
      role="dialog"
      aria-label="Girá el celular para usar el visor 3D"
    >
      <div className="relative flex items-center justify-center">
        <Smartphone
          size={72}
          strokeWidth={1.25}
          className="text-primary e2d-rotate-hint"
          aria-hidden
        />
        <RotateCcw
          size={22}
          strokeWidth={2}
          className="absolute -right-6 -top-2 text-secondary"
          aria-hidden
        />
      </div>

      <div className="space-y-2">
        <h2 className="text-lg font-bold tracking-tight">Girá el celular</h2>
        <p className="text-sm text-base-content/85 leading-relaxed max-w-xs">
          Acostado, el dibujo se ve más grande y es más fácil tocar cada pieza.
        </p>
      </div>

      <button
        type="button"
        className="btn btn-primary min-h-12 shrink-0 px-6 text-base"
        onClick={() => {
          try {
            window.localStorage.setItem(CLAVE_SEGUIR_VERTICAL, "1");
          } catch {
            /* sin almacenamiento: se pregunta de nuevo, nada más */
          }
          setDismissed(true);
          onDismiss?.();
        }}
      >
        Seguir en vertical
      </button>
    </div>
  );
}
