import { useEffect, useState } from "react";
import { fetchEstadoIA } from "@/services/api";

/**
 * ¿El backend tiene prendido el arreglo con IA (§7.15)? Si no contesta, vuelve a preguntar:
 * una falla de un momento no puede esconder el botón hasta recargar la página.
 */
export function useHayIA(token?: string | null): boolean {
  const [hayIA, setHayIA] = useState(false);
  useEffect(() => {
    let vivo = true;
    let espera = 2000;
    let timer: ReturnType<typeof setTimeout>;
    const preguntar = async () => {
      const si = await fetchEstadoIA(token);
      if (!vivo) return;
      if (si !== null) return setHayIA(si);
      timer = setTimeout(preguntar, espera);
      espera = Math.min(espera * 2, 30000);
    };
    void preguntar();
    return () => {
      vivo = false;
      clearTimeout(timer);
    };
  }, [token]);
  return hayIA;
}
