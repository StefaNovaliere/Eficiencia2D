"use client";

import { useState, type ReactNode } from "react";
import { AlertTriangle, Info, XCircle } from "lucide-react";
import type { FilaImportante } from "@/core/lo-importante";
import { comaDecimal } from "@/core/revision-resumen";
import type { AccionProblema } from "@/core/verificacion";

export const CLAVE_LO_IMPORTANTE = "importante:";

/** Lo que se lee de entrada en un renglón; el resto, a un toque y con su cantidad. */
const DETALLES_A_LA_VISTA = 3;

const GRAVES: ReadonlyArray<FilaImportante["tipo"]> = ["piso", "pared", "no_arma"];
/** No es algo que esté mal: es algo que no va a estar en la caja de piezas. */
const PARA_SABER: ReadonlyArray<FilaImportante["tipo"]> = ["no_se_corta", "sacadas"];

function Detalle({ textos }: { textos: string[] }) {
  const [todos, setTodos] = useState(false);
  const ver = todos ? textos : textos.slice(0, DETALLES_A_LA_VISTA);
  return (
    <>
      <ul className="mt-0.5 space-y-0.5 text-xs leading-snug text-base-content/85">
        {ver.map((t, i) => (
          <li key={i}>{comaDecimal(t)}</li>
        ))}
      </ul>
      {textos.length > DETALLES_A_LA_VISTA && (
        <button type="button" className="link text-xs" aria-expanded={todos} onClick={() => setTodos((x) => !x)}>
          {todos ? "Ver menos" : `Ver los ${textos.length}`}
        </button>
      )}
    </>
  );
}

/** Lo que importa, primero y sin plegar: qué pasa, qué hacer y un botón al lugar (§7.22). */
export default function LoImportante({
  filas,
  titulo = "Primero, esto",
  seleccion,
  onSeleccionar,
  onAplicar,
  onRecuperar,
  enCurso,
  ocupado = false,
  soloHuecos = false,
  pie,
}: {
  filas: FilaImportante[];
  titulo?: string;
  seleccion: string | null;
  onSeleccionar?: (clave: string | null) => void;
  onAplicar?: (accion: AccionProblema, clave: string, indice: number) => void;
  /** Volver a cortar lo que la persona sacó. */
  onRecuperar?: (grupos: number[]) => void;
  enCurso: { clave: string; indice: number } | null;
  ocupado?: boolean;
  /** Cerrar los huecos es lo único que falta: su botón es el principal. */
  soloHuecos?: boolean;
  /** Lo que se puede hacer con todo el recuadro, después del último renglón. */
  pie?: ReactNode;
}) {
  if (filas.length === 0) return null;
  return (
    <section className="mx-2 mt-2 rounded-lg border border-base-content/25 bg-base-100 p-2.5" aria-label="Lo importante" data-testid="lo-importante">
      <h4 className="pb-1.5 text-sm font-bold">{titulo}</h4>
      <ol className="space-y-3">
        {filas.map((f) => {
          const grave = GRAVES.includes(f.tipo);
          const Icono = grave ? XCircle : PARA_SABER.includes(f.tipo) ? Info : AlertTriangle;
          // `m:3:1` (un lugar de un aviso) es la fila `m:3`.
          const donde = f.lugares.findIndex((l) => seleccion === l || seleccion?.startsWith(`${l}:`));
          const varios = f.lugares.length > 1;
          const clave = `${CLAVE_LO_IMPORTANTE}${f.tipo}`;
          return (
            <li key={f.tipo} data-fila={f.tipo} className="flex items-start gap-2">
              <Icono className={`mt-0.5 h-4 w-4 shrink-0 ${grave ? "text-error" : Icono === Info ? "text-info" : "text-warning"}`} />
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-semibold leading-snug">{comaDecimal(f.titulo)}</p>
                {f.detalle && f.detalle.length > 0 && <Detalle textos={f.detalle} />}
                <p className="mt-0.5 text-xs leading-snug text-base-content/80">
                  <b className="font-semibold">Qué hacer:</b> {f.queHacer}
                </p>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {f.lugares.length > 0 && onSeleccionar && (
                    <button
                      type="button"
                      className="btn btn-sm btn-outline min-h-10"
                      aria-label={`Ver en el 3D: ${f.titulo}`}
                      onClick={() => onSeleccionar(f.lugares[(donde + 1) % f.lugares.length])}
                    >
                      {donde < 0 ? "Ver" : varios ? `Ver el siguiente (${donde + 1} de ${f.lugares.length})` : "Ver de nuevo"}
                    </button>
                  )}
                  {f.accion && onAplicar && (
                    <button
                      type="button"
                      // Los huecos pueden ser a propósito: su botón no compite con lo que hay que corregir.
                      className={`btn btn-sm h-auto min-h-10 whitespace-normal py-1.5 text-left leading-tight ${
                        f.tipo === "huecos" && !soloHuecos ? "btn-outline" : "btn-primary"
                      }`}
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
                  {f.recuperar && f.recuperar.length > 0 && onRecuperar && (
                    <button
                      type="button"
                      className="btn btn-sm btn-outline min-h-10"
                      disabled={ocupado || enCurso !== null}
                      onClick={() => onRecuperar(f.recuperar!)}
                    >
                      {f.recuperar.length === 1 ? "Recuperarla" : "Recuperarlas"}
                    </button>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      {pie}
    </section>
  );
}
