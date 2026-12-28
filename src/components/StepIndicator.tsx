"use client";

// Tubo de progreso del flujo (Subir → Revisar y armar → Planchas → Descarga):
// un tramo de neón por paso, encendido hasta el actual. Va UNA sola vez por
// pantalla, en el encabezado. En pantallas angostas sólo se lee el paso actual.
// Los pasos anteriores se tocan para volver; a los que siguen se llega con el botón de abajo.

import { usePago } from "@/core/pago";

export type FlowStep = "upload" | "review" | "nesting" | "payment";

export const STEPS: { key: FlowStep; label: string }[] = [
  { key: "upload", label: "Subir" },
  { key: "review", label: "Revisar y armar" },
  { key: "nesting", label: "Planchas" },
  { key: "payment", label: "Descarga" },
];

/** Qué falta para llegar a un paso que todavía no se tocó. */
const COMO_SE_LLEGA: Record<FlowStep, string | undefined> = {
  upload: undefined,
  review: "Para llegar acá, subí tu modelo y seguí con «Continuar»",
  nesting: "Para llegar acá, terminá la revisión y seguí con «Continuar»",
  payment: "Para llegar acá, seguí desde las planchas con «Generar y descargar»",
};

export default function StepIndicator({
  current,
  className = "",
  volverA,
}: {
  current: FlowStep;
  className?: string;
  /** Cómo volver a un paso anterior, o `undefined` si ahora no se puede. */
  volverA?: (paso: FlowStep) => (() => void) | undefined;
}) {
  const actual = STEPS.findIndex((s) => s.key === current);
  const cobra = usePago((p) => p.activo);
  const etiqueta = (s: { key: FlowStep; label: string }) => (s.key === "payment" && cobra ? "Pago y descarga" : s.label);

  return (
    <ol className={`flex w-full min-w-0 gap-1.5 md:gap-2 ${className}`} aria-label={`Paso ${actual + 1} de ${STEPS.length}`}>
      {STEPS.map((s, i) => {
        const volver = i < actual ? volverA?.(s.key) : undefined;
        const contenido = (
          <>
            <span className="e2d-tubo block" data-encendido={i <= actual} />
            <span
              className={`mt-1.5 block whitespace-nowrap text-[13px] leading-tight md:text-[15px] ${
                i === actual
                  ? "font-bold text-base-content"
                  : `max-md:invisible ${i < actual ? "text-base-content" : "text-base-content/60"}`
              } ${volver ? "underline decoration-base-content/50 underline-offset-4 group-hover:decoration-2" : ""}`}
            >
              {etiqueta(s)}
            </span>
          </>
        );
        return (
          <li
            key={s.key}
            className={`min-w-0 flex-1 ${volver ? "" : "cursor-default"}`}
            aria-current={i === actual ? "step" : undefined}
            title={i > actual ? COMO_SE_LLEGA[s.key] : undefined}
          >
            {volver ? (
              // El área para tocar es más alta que lo que se ve, sin correr el tubo.
              <button
                type="button"
                onClick={volver}
                aria-label={`Volver a ${etiqueta(s)}`}
                title={`Volver a ${etiqueta(s)}`}
                className="group -my-2.5 block min-h-11 w-full cursor-pointer py-2.5 text-left"
              >
                {contenido}
              </button>
            ) : (
              contenido
            )}
          </li>
        );
      })}
    </ol>
  );
}
