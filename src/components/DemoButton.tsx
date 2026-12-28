"use client";

import { EJEMPLOS, type Ejemplo } from "@/core/ejemplos";

/**
 * Los dos ejemplos en el celular, donde no entran en la barra de abajo. En la computadora
 * están ahí (`FlowNav.ejemplos`): juntos, con el mismo peso y siempre a la vista.
 */
export default function DemoButton({ onElegir }: { onElegir: (ejemplo: Ejemplo) => void }) {
  return (
    <div role="group" aria-label="Probar con un ejemplo" className="mt-4 md:hidden">
      <p className="mb-2 text-sm font-semibold">¿No tenés un modelo? Probá con un ejemplo:</p>
      <div className="grid grid-cols-2 gap-2.5">
        {EJEMPLOS.map((e) => (
          <button
            key={e.ruta}
            type="button"
            onClick={() => onElegir(e)}
            className="btn btn-outline h-auto min-h-14 flex-col items-start justify-center gap-0 px-3 py-2 text-left leading-tight"
          >
            <span>{e.titulo}</span>
            <span className="text-xs font-normal">{e.detalle}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
