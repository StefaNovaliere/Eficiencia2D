import { useCallback, useEffect, useState } from "react";

const clave = (fileId: string) => `e2d-eje-ok:${fileId}`;

/**
 * Si hay que preguntar «¿está parado?» por este archivo. Una vez que el backend dudó, la
 * pregunta sigue hasta que contesten, aunque después de girar el backend ya no dude
 * (el eje pasó a ser el elegido). La respuesta se recuerda en este navegador.
 */
export function usePreguntaDelEje(fileId: string | null | undefined, ejeDudoso: boolean | undefined) {
  const [dudo, setDudo] = useState<string | null>(null);
  const [contestado, setContestado] = useState<string | null>(null);

  useEffect(() => {
    if (!fileId) return;
    try {
      if (window.localStorage.getItem(clave(fileId))) setContestado(fileId);
    } catch {
      // Sin almacenamiento: se vuelve a preguntar en la próxima visita.
    }
  }, [fileId]);

  useEffect(() => {
    if (fileId && ejeDudoso) setDudo(fileId);
  }, [fileId, ejeDudoso]);

  const confirmar = useCallback(() => {
    if (!fileId) return;
    setContestado(fileId);
    try {
      window.localStorage.setItem(clave(fileId), "1");
    } catch {
      // Queda contestado mientras dure la página.
    }
  }, [fileId]);

  const duda = Boolean(fileId) && (Boolean(ejeDudoso) || dudo === fileId);
  return { preguntar: duda && contestado !== fileId, confirmar };
}
