"use client";

import { Play } from "lucide-react";

export interface DemoButtonProps {
  onClick: () => void;
}

/**
 * "Probar con un ejemplo", sólo en celular: en la computadora está en la barra de abajo.
 */
export default function DemoButton({ onClick }: DemoButtonProps) {
  return (
    <div className="flex mt-4 md:hidden">
      <button
        type="button"
        onClick={onClick}
        className="btn btn-outline w-full gap-2"
      >
        <Play className="w-3.5 h-3.5" />
        Probar con un ejemplo
      </button>
    </div>
  );
}
