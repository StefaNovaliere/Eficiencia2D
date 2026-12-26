import { useCallback, useEffect, useState } from "react";

/** Lo que la persona contestó a «¿Las cortamos?» (contrato §7.19). Los descartes viajan aparte, en el proyecto. */
export interface RespuestaCortar {
  /** Los grupos para los que dijo «Cortarlas» (firma). */
  cortar: string;
  /** Las que sacó desde el cartel, con el nombre que tenían: al sacarlas la numeración cambia. */
  sacadas: { grupo: number; nombre: string }[];
}

const VACIA: RespuestaCortar = { cortar: "", sacadas: [] };
const clave = (proyecto: string) => `e2d-cortar:${proyecto}`;

export function useRespuestaCortar(proyecto: string | null | undefined) {
  const [respuesta, setRespuesta] = useState<RespuestaCortar>(VACIA);

  useEffect(() => {
    if (!proyecto) return setRespuesta(VACIA);
    try {
      const v = JSON.parse(window.localStorage.getItem(clave(proyecto)) ?? "null") as RespuestaCortar | null;
      setRespuesta(v && typeof v.cortar === "string" && Array.isArray(v.sacadas) ? v : VACIA);
    } catch {
      setRespuesta(VACIA);
    }
  }, [proyecto]);

  const guardar = useCallback(
    (cambio: Partial<RespuestaCortar>) =>
      setRespuesta((prev) => {
        const next = { ...prev, ...cambio };
        try {
          if (proyecto) window.localStorage.setItem(clave(proyecto), JSON.stringify(next));
        } catch {
          // Sin almacenamiento: vale mientras dure la página.
        }
        return next;
      }),
    [proyecto],
  );
  return { respuesta, guardar };
}
