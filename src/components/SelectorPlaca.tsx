"use client";

import { PLACAS_MM, type PlacaMm } from "@/core/placa";

/** Espesor de la placa (§7.11), con el mismo aspecto que las tarjetas de escala. */
export function SelectorPlaca({
  value,
  onChange,
  escala,
}: {
  value: PlacaMm;
  onChange: (mm: PlacaMm) => void;
  escala: number;
}) {
  return (
    <div className="flex w-full flex-wrap gap-2.5" role="group" aria-label="Espesor de la placa">
      {PLACAS_MM.map((mm) => (
        <button
          key={mm}
          type="button"
          aria-label={`${mm} mm`}
          aria-describedby={`placa-${mm}`}
          aria-pressed={value === mm}
          onClick={() => onChange(mm)}
          className={`flex min-h-[4.25rem] flex-1 basis-28 flex-col justify-center rounded-lg border-2 px-3.5 text-left ${
            value === mm
              ? "border-neutral bg-neutral text-neutral-content"
              : "border-base-300 text-base-content hover:border-base-content/60"
          }`}
        >
          <span className="font-mono text-xl font-bold leading-tight">{mm} mm</span>
          <span id={`placa-${mm}`} className="text-[13px]">
            {((mm * escala) / 10).toLocaleString("es-AR", { maximumFractionDigits: 1 })} cm de edificio
          </span>
        </button>
      ))}
    </div>
  );
}
