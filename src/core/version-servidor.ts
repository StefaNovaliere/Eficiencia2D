import { create } from "zustand";

/**
 * Qué versión del servidor necesita esta página (CONTRATO_verificacion §7.21). Es el
 * `VERSION` de `core/version.py` en el backend: cuando sube allá, sube acá, y la página se
 * publica DESPUÉS de actualizar el servidor.
 *
 * Por qué existe: el servidor quedó dos semanas atrás sin que nadie se enterara. La página
 * andaba, decía "podés cortar" y entregaba planchas sin las correcciones pedidas.
 */
export const VERSION_DEL_SERVIDOR = 11;

export type EstadoDelServidor =
  /** Todavía no contestó. */
  | "mirando"
  | "coincide"
  /** Contestó, y es otra versión (o una tan vieja que no sabe decir cuál es). */
  | "no-coincide"
  /** No contestó: puede ser internet, o que se esté reiniciando. No se sabe. */
  | "sin-respuesta";

/** Un servidor viejo no conoce `/api/version` y contesta 404: es no coincidir, no una falla. */
export function evaluarVersion(status: number, cuerpo: unknown): EstadoDelServidor {
  if (status >= 500 || status === 429) return "sin-respuesta";
  const v = (cuerpo as { version?: unknown } | null | undefined)?.version;
  return status === 200 && v === VERSION_DEL_SERVIDOR ? "coincide" : "no-coincide";
}

export const useServidor = create<{ estado: EstadoDelServidor }>(() => ({ estado: "mirando" }));
