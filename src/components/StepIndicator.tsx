"use client";

// Tubo de progreso del flujo (Subir → Revisar y armar → Planchas → Descarga):
// un tramo de neón por paso, encendido hasta el actual. Va UNA sola vez por
// pantalla, en el encabezado. En pantallas angostas sólo se lee el paso actual.

import { usePago } from "@/core/pago";

export type FlowStep = "upload" | "review" | "nesting" | "payment";

export const STEPS: { key: FlowStep; label: string }[] = [
  { key: "upload", label: "Subir" },
  { key: "review", label: "Revisar y armar" },
  { key: "nesting", label: "Planchas" },
  { key: "payment", label: "Descarga" },
];

export default function StepIndicator({ current, className = "" }: { current: FlowStep; className?: string }) {
  const actual = STEPS.findIndex((s) => s.key === current);
  const cobra = usePago((p) => p.activo);
  const etiqueta = (s: { key: FlowStep; label: string }) => (s.key === "payment" && cobra ? "Pago y descarga" : s.label);

  return (
    <ol className={`flex w-full min-w-0 gap-1.5 md:gap-2 ${className}`} aria-label={`Paso ${actual + 1} de ${STEPS.length}`}>
      {STEPS.map((s, i) => (
        <li key={s.key} className="min-w-0 flex-1" aria-current={i === actual ? "step" : undefined}>
          <span className="e2d-tubo block" data-encendido={i <= actual} />
          <span
            className={`mt-1.5 block whitespace-nowrap text-[13px] leading-tight md:text-[15px] ${
              i === actual
                ? "font-bold text-base-content"
                : `max-md:invisible ${i < actual ? "text-base-content" : "text-base-content/60"}`
            }`}
          >
            {etiqueta(s)}
          </span>
        </li>
      ))}
    </ol>
  );
}
