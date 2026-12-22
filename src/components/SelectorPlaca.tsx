"use client";

import { PLACAS_MM, consejoDePlaca, nombreMaterial, nombrePlaca, type PlacaMm } from "@/core/placa";

/** Material y espesor (§7.11), con el mismo aspecto que las tarjetas de escala. */
export function SelectorPlaca({
  value,
  onChange,
  escala,
}: {
  value: PlacaMm;
  onChange: (mm: PlacaMm) => void;
  escala: number;
}) {
  const consejo = consejoDePlaca(value, escala);
  return (
    <div className="w-full">
    <div className="grid w-full grid-cols-2 gap-2.5" role="group" aria-label="Material y espesor">
      {PLACAS_MM.map((mm) => (
        <button
          key={mm}
          type="button"
          aria-label={nombrePlaca(mm)}
          aria-describedby={`placa-${mm}`}
          aria-pressed={value === mm}
          onClick={() => onChange(mm)}
          className={`flex min-h-[4.25rem] flex-col justify-center rounded-lg border-2 px-3.5 text-left ${
            value === mm
              ? "border-neutral bg-neutral text-neutral-content"
              : "border-base-300 text-base-content hover:border-base-content/60"
          }`}
        >
          <span className="text-[13px] font-medium">{nombreMaterial(mm)}</span>
          <span className="whitespace-nowrap font-mono text-xl font-bold leading-tight">{mm.toLocaleString("es-AR")} mm</span>
          <span id={`placa-${mm}`} className="text-[13px]">
            {((mm * escala) / 10).toLocaleString("es-AR", { maximumFractionDigits: 1 })} cm de edificio
          </span>
        </button>
      ))}
    </div>
      {consejo && (
        <p className="mt-2.5 text-sm font-medium leading-relaxed text-warning" data-testid="consejo-placa">
          {consejo}
        </p>
      )}
    </div>
  );
}
