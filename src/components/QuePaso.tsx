import { Fragment } from "react";
import type { QueCambio } from "@/core/que-cambio";

/** La frase de después de un arreglo: la misma en la revisión y en Planchas. Lo que quedó peor, en rojo. */
export default function QuePaso({ q }: { q: QueCambio }) {
  return (
    <>
      {q.oraciones.map((o, i) => (
        <Fragment key={i}>
          {i > 0 && " "}
          {o.map((s, k) => (
            <Fragment key={k}>
              {k > 0 && "; "}
              <span className={`${s.tono === "peor" ? "text-error" : ""} ${i === 0 && q.oraciones.length > 1 ? "font-semibold" : ""}`}>{s.texto}</span>
            </Fragment>
          ))}
          .
        </Fragment>
      ))}
    </>
  );
}
