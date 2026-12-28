"use client";

import { AlertTriangle, CheckCircle2, XCircle } from "lucide-react";
import type { VeredictoUnico } from "@/core/revision-resumen";

/** Qué se sabe hoy de si la maqueta arma, visto desde el modo Modelo. */
export type EstadoDelVeredicto = "listo" | "calculando" | "cambio" | "error" | "sin_revisar";

const SIN_VEREDICTO: Record<Exclude<EstadoDelVeredicto, "listo">, string> = {
  calculando: "Calculando si la maqueta arma…",
  // El reporte es de antes del cambio: repetirlo acá podría mentir.
  cambio: "Cambió algo desde la última revisión. Volvé a «Armado» para saber si arma.",
  error: "No pudimos medir si la maqueta arma.",
  sin_revisar: "Todavía no medimos si la maqueta arma.",
};

const COLOR = { arma: "text-success", mirar: "text-warning", no_arma: "text-error" } as const;
const ICONO = { arma: CheckCircle2, mirar: AlertTriangle, no_arma: XCircle } as const;

/** C7: el veredicto, con las mismas palabras que en Armado, también en el modo Modelo. */
export default function VeredictoEnModelo({
  estado,
  veredicto,
  onVerEnArmado,
}: {
  estado: EstadoDelVeredicto;
  veredicto: Pick<VeredictoUnico, "nivel" | "fraseSola"> | null;
  onVerEnArmado: () => void;
}) {
  const v = estado === "listo" ? veredicto : null;
  const Icono = v ? ICONO[v.nivel] : null;
  return (
    <div data-testid="veredicto-en-modelo" className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 text-sm leading-snug">
      <p role="status" className="flex min-w-0 items-center gap-2 py-1">
        {estado === "calculando" && <span className="loading loading-spinner loading-xs shrink-0 text-primary" />}
        {v && Icono ? (
          <>
            <Icono size={16} className={`shrink-0 ${COLOR[v.nivel]}`} />
            <b className={`font-semibold ${COLOR[v.nivel]}`}>{v.fraseSola}</b>
          </>
        ) : (
          <span>{SIN_VEREDICTO[estado === "listo" ? "sin_revisar" : estado]}</span>
        )}
      </p>
      <button type="button" className="link link-primary min-h-10 shrink-0 pointer-coarse:min-h-11" onClick={onVerEnArmado}>
        Ver en Armado
      </button>
    </div>
  );
}
