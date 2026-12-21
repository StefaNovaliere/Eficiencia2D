"use client";

import { Boxes, Hammer } from "lucide-react";

/**
 * Los dos modos de "Revisar y armar" (ENTREGA_FRONT §7): **Modelo** decide qué
 * entra a la maqueta; **Armado** muestra las piezas como se van a cortar y si
 * arman. Las dos vistas comparten el mismo estado de revisión: cambiar de modo
 * no pierde nada.
 */
export type ModoRevision = "armado" | "modelo";

const MODOS: Array<{ modo: ModoRevision; texto: string; ayuda: string; Icono: typeof Boxes }> = [
  {
    modo: "armado",
    texto: "Armado",
    ayuda: "Las piezas como se van a cortar, y si arman",
    Icono: Hammer,
  },
  {
    modo: "modelo",
    texto: "Modelo",
    ayuda: "Clasificar, fusionar, descartar, cortes y marcas: qué entra a la maqueta",
    Icono: Boxes,
  },
];

export default function SelectorModo({
  modo,
  onCambiar,
  className = "",
}: {
  modo: ModoRevision;
  onCambiar: (modo: ModoRevision) => void;
  className?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label="Modo de la revisión"
      className={`inline-flex items-center gap-0.5 rounded-xl border border-base-300/60 bg-base-200/60 p-0.5 ${className}`}
    >
      {MODOS.map(({ modo: m, texto, ayuda, Icono }) => {
        const activo = m === modo;
        return (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={activo}
            title={ayuda}
            onClick={() => !activo && onCambiar(m)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 max-sm:min-h-10 max-sm:px-3.5 text-xs font-semibold transition-colors ${
              activo
                ? "bg-primary text-primary-content shadow-sm"
                : "text-base-content/60 hover:text-base-content hover:bg-base-100/60"
            }`}
          >
            <Icono className="w-3.5 h-3.5" />
            {texto}
          </button>
        );
      })}
    </div>
  );
}
