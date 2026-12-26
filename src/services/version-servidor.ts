import { evaluarVersion, useServidor, type EstadoDelServidor } from "@/core/version-servidor";
import { fetchWithApiFallback } from "@/services/api-base";

/** Pregunta la versión del servidor y la deja anotada para toda la página. */
export async function mirarVersion(): Promise<EstadoDelServidor> {
  let estado: EstadoDelServidor;
  try {
    const res = await fetchWithApiFallback("/api/version", { cache: "no-store" });
    estado = evaluarVersion(res.status, await res.json().catch(() => null));
  } catch {
    estado = "sin-respuesta";
  }
  useServidor.setState({ estado });
  return estado;
}

/** No se entregó un archivo de corte porque no se sabe si el servidor es el que corresponde. */
export class ServidorNoCoincideError extends Error {}

/**
 * Se llama justo antes de pedir CUALQUIER archivo para cortar. Pregunta de nuevo cada vez:
 * el servidor puede cambiar con la página abierta. Si no se pudo comprobar, tampoco se corta.
 */
export async function exigirVersion(): Promise<void> {
  const estado = await mirarVersion();
  if (estado === "coincide") return;
  throw new ServidorNoCoincideError(
    estado === "no-coincide"
      ? "Estamos actualizando Eficiencia2D y por ahora no se pueden generar archivos para cortar. Probá de nuevo más tarde."
      : "No pudimos conectarnos para comprobar que los archivos salgan bien, así que no los generamos. Probá de nuevo en un minuto.",
  );
}
