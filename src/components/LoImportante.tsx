"use client";

import { AlertTriangle, XCircle } from "lucide-react";
import type { FilaImportante } from "@/core/lo-importante";
import { comaDecimal } from "@/core/revision-resumen";
import type { AccionProblema } from "@/core/verificacion";

export const CLAVE_LO_IMPORTANTE = "importante:";

/** Los pocos avisos que importan, primeros: qué pasa, qué hacer y un botón al lugar (§7.22). */
export default function LoImportante({
  filas,
  seleccion,
  onSeleccionar,
  onAplicar,
  enCurso,
}: {
  filas: FilaImportante[];
  seleccion: string | null;
  onSeleccionar?: (clave: string | null) => void;
  onAplicar?: (accion: AccionProblema, clave: string, indice: number) => void;
  enCurso: { clave: string; indice: number } | null;
}) {
  if (filas.length === 0) return null;
  return (
    <section className="mx-2 mt-2 rounded-lg border border-base-content/25 bg-base-100 p-2.5" aria-label="Lo importante" data-testid="lo-importante">
      <h4 className="pb-1.5 text-xs font-bold">Primero, esto</h4>
      <ol className="space-y-2.5">
        {filas.map((f) => {
          const grave = f.tipo === "piso" || f.tipo === "pared" || f.tipo === "no_arma";
          const Icono = grave ? XCircle : AlertTriangle;
          // `m:3:1` (un lugar de un aviso) es la fila `m:3`.
          const donde = f.lugares.findIndex((l) => seleccion === l || seleccion?.startsWith(`${l}:`));
          const varios = f.lugares.length > 1;
          const clave = `${CLAVE_LO_IMPORTANTE}${f.tipo}`;
          return (
            <li key={f.tipo} className="flex items-start gap-2">
              <Icono className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${grave ? "text-error" : "text-warning"}`} />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold leading-snug">{comaDecimal(f.titulo)}</p>
                <p className="mt-0.5 text-[11px] leading-snug text-base-content/80">
                  <b className="font-semibold">Qué hacer:</b> {f.queHacer}
                </p>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {f.lugares.length > 0 && onSeleccionar && (
                    <button
                      type="button"
                      className="btn btn-xs btn-outline"
                      aria-label={`Ver en el 3D: ${f.titulo}`}
                      onClick={() => onSeleccionar(f.lugares[(donde + 1) % f.lugares.length])}
                    >
                      {donde < 0 ? "Ver" : varios ? `Ver el siguiente (${donde + 1} de ${f.lugares.length})` : "Ver de nuevo"}
                    </button>
                  )}
                  {f.accion && onAplicar && (
                    <button
                      type="button"
                      className="btn btn-xs btn-primary"
                      disabled={enCurso !== null}
                      onClick={() => onAplicar(f.accion!, clave, 0)}
                    >
                      {enCurso?.clave === clave ? (
                        <>
                          <span className="loading loading-spinner loading-xs" /> Recalculando…
                        </>
                      ) : (
                        f.accion.etiqueta
                      )}
                    </button>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
