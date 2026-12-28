"use client";

import { useEffect, useMemo, useState } from "react";
import type { PreguntaVerificacion } from "@/core/verificacion";

export interface PiezaSacada {
  grupo: number;
  nombre: string;
}

/**
 * «¿Las cortamos?» (contrato §7.19): un solo cartel con las piezas que parecen ventanas y
 * las más finas que la placa. Vienen todas marcadas; sin respuesta se cortan y no frena nada.
 */
export default function PreguntaCortar({
  pregunta,
  sacadas,
  respondida,
  ocupado,
  onCortar,
  onSacar,
  onRecuperar,
  onMarcadas,
  onSeñalar,
}: {
  pregunta: PreguntaVerificacion | null;
  /** Las que la persona ya sacó, para recuperarlas. */
  sacadas: PiezaSacada[];
  /** Ya contestó «Cortarlas» para estas mismas piezas: el cartel queda en una línea. */
  respondida: boolean;
  ocupado: boolean;
  onCortar: () => void;
  onSacar: (grupos: number[]) => void;
  onRecuperar: (grupos: number[]) => void;
  /** Qué piezas resaltar en el 3D. */
  onMarcadas: (piezas: string[]) => void;
  /** La pieza sobre la que está el mouse o el foco: se marca sola en el 3D. */
  onSeñalar?: (pieza: string | null) => void;
}) {
  const todas = useMemo(() => pregunta?.grupos.flatMap((g) => g.piezas) ?? [], [pregunta]);
  const firma = todas.map((p) => p.grupo).join(",");
  const [sinMarcar, setSinMarcar] = useState<ReadonlySet<number>>(new Set());
  const [abierta, setAbierta] = useState(false);
  useEffect(() => setSinMarcar(new Set()), [firma]);

  const visible = todas.length > 0 && (!respondida || abierta);
  const marcadas = useMemo(() => todas.filter((p) => !sinMarcar.has(p.grupo)), [todas, sinMarcar]);
  const resaltar = visible ? marcadas.map((p) => p.pieza).join(",") : "";
  useEffect(() => {
    onMarcadas(resaltar ? resaltar.split(",") : []);
    // Al cerrarse el cartel, el 3D vuelve a la normalidad.
    return () => onMarcadas([]);
  }, [resaltar, onMarcadas]);

  // Si el cartel se va con el mouse encima, no queda una pieza señalada.
  useEffect(() => () => onSeñalar?.(null), [onSeñalar, visible]);

  if (todas.length === 0 && sacadas.length === 0) return null;
  const nombres = sacadas.map((p) => p.nombre).filter(Boolean);

  const alternar = (grupos: number[], marcar: boolean) =>
    setSinMarcar((prev) => {
      const next = new Set(prev);
      for (const g of grupos) if (marcar) next.delete(g);
      else next.add(g);
      return next;
    });

  return (
    <section
      aria-label="¿Las cortamos?"
      data-testid="pregunta-cortar"
      className="assembly-no-print mx-2 mt-2 shrink-0 rounded-lg border border-info/40 bg-info/10 px-3 py-2 text-xs"
    >
      {visible &&
        pregunta!.grupos.map((g) => {
          const ids = g.piezas.map((p) => p.grupo);
          const n = ids.filter((i) => !sinMarcar.has(i)).length;
          return (
            <div key={g.id} className="mb-2">
              <label className="flex cursor-pointer items-start gap-2 font-medium text-base-content">
                <input
                  type="checkbox"
                  className="checkbox checkbox-xs mt-0.5"
                  checked={n === ids.length}
                  ref={(el) => {
                    if (el) el.indeterminate = n > 0 && n < ids.length;
                  }}
                  onChange={(e) => alternar(ids, e.target.checked)}
                />
                <span>{g.texto}</span>
              </label>
              <ul className="mt-1 flex max-h-24 flex-wrap gap-1 overflow-y-auto pl-6">
                {g.piezas.map((p) => (
                  <li key={p.grupo}>
                    <label
                      // Con el dedo no hay "pasar por encima": quedaría señalada para siempre.
                      onPointerEnter={(e) => e.pointerType !== "touch" && onSeñalar?.(p.pieza)}
                      onPointerLeave={() => onSeñalar?.(null)}
                      className={`flex cursor-pointer items-center gap-1 rounded border px-1.5 py-0.5 ${
                        sinMarcar.has(p.grupo) ? "border-base-300 opacity-60" : "border-info"
                      }`}
                    >
                      <input
                        type="checkbox"
                        className="checkbox checkbox-xs"
                        checked={!sinMarcar.has(p.grupo)}
                        onKeyUp={() => onSeñalar?.(p.pieza)}
                        onBlur={() => onSeñalar?.(null)}
                        onChange={(e) => alternar([p.grupo], e.target.checked)}
                      />
                      {p.pieza}
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      {visible && (
        <div className="space-y-2">
          <p className="text-sm font-semibold">{pregunta!.texto}</p>
          <div className="flex flex-wrap items-start gap-2">
            <div className="min-w-[9rem] flex-1">
              <button
                type="button"
                className="btn btn-sm btn-outline min-h-10 w-full"
                aria-describedby="que-pasa-cortar"
                disabled={ocupado}
                onClick={() => {
                  setAbierta(false);
                  onCortar();
                }}
              >
                Cortarlas
              </button>
              <p id="que-pasa-cortar" className="mt-1 leading-snug text-base-content/80">Salen como piezas.</p>
            </div>
            <div className="min-w-[9rem] flex-1">
              <button
                type="button"
                className="btn btn-sm btn-outline min-h-10 w-full"
                aria-describedby="que-pasa-sacar"
                disabled={ocupado || marcadas.length === 0}
                onClick={() => {
                  setAbierta(false);
                  onSacar(marcadas.map((p) => p.grupo));
                }}
              >
                {marcadas.length === todas.length ? "Sacarlas" : `Sacar ${marcadas.length}`}
              </button>
              <p id="que-pasa-sacar" className="mt-1 leading-snug text-base-content/80">
                No se cortan; las piezas vecinas se vuelven a calcular. Las podés recuperar.
              </p>
            </div>
          </div>
          <p className="text-base-content/70">Si no contestás, se cortan.</p>
        </div>
      )}
      {!visible && todas.length > 0 && (
        <p className="text-base-content/80">
          {todas.length === 1 ? "1 pieza en duda se corta." : `${todas.length} piezas en duda se cortan.`}{" "}
          <button type="button" className="link" onClick={() => setAbierta(true)}>
            Cambiar
          </button>
        </p>
      )}
      {sacadas.length > 0 && (
        <div className={`flex flex-wrap items-center gap-2 ${visible ? "mt-2" : ""}`}>
          <p className="min-w-0 flex-1 text-[13px] leading-snug">
            <b className="font-semibold">
              {sacadas.length === 1 ? "Sacaste 1 pieza: no se corta." : `Sacaste ${sacadas.length} piezas: no se cortan.`}
            </b>
            {nombres.length > 0 && <span className="block">{nombres.join(", ")}</span>}
          </p>
          <button
            type="button"
            className="btn btn-sm btn-outline min-h-10"
            disabled={ocupado}
            onClick={() => onRecuperar(sacadas.map((p) => p.grupo))}
          >
            {sacadas.length === 1 ? "Recuperarla" : "Recuperarlas"}
          </button>
        </div>
      )}
    </section>
  );
}
