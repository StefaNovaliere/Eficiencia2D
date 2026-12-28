"use client";

import { Play } from "lucide-react";

export interface DemoButtonProps {
  onEdificio: () => void;
  onCasa: () => void;
}

/**
 * Los dos ejemplos. El principal, en la computadora, está en la barra de abajo: acá
 * sólo se ve en celular.
 */
export default function DemoButton({ onEdificio, onCasa }: DemoButtonProps) {
  return (
    <div className="mt-4">
      <button type="button" onClick={onEdificio} className="btn btn-outline mb-3 w-full gap-2 md:hidden">
        <Play className="w-3.5 h-3.5" />
        Probar con un ejemplo
      </button>
      <p className="text-sm text-base-content/70">
        El ejemplo es un edificio de cinco plantas. También podés{" "}
        <button type="button" onClick={onCasa} className="link text-base-content">
          probar con una casa más chica
        </button>{" "}
        que ya cortamos en láser y encajó.
      </p>
    </div>
  );
}
