const DEFAULT_LOCAL = "http://localhost:8081";
// Fallback SÓLO si no está seteada la env `NEXT_PUBLIC_API_URL` (Vercel). En
// producción la env manda; este valor mantiene el fallback alineado con el
// backend actual (GCP detrás de HTTPS: api.eficiencia2d.com.ar).
const DEFAULT_REMOTE = "https://api.eficiencia2d.com.ar";
const HEALTH_CHECK_TIMEOUT_MS = 1500;

let cachedBaseUrl: string | null = null;
let resolvePromise: Promise<string> | null = null;

export interface ApiFetchOptions {
  /** JWT de sesión — se envía como `Authorization: Bearer …`. */
  token?: string;
  /** Solo para flujos basados en cookies (no JWT). */
  useCookies?: boolean;
}

function normalizeBaseUrl(url: string): string {
  const trimmed = url.trim().replace(/\/$/, "");
  if (!/^https?:\/\//i.test(trimmed)) {
    return `https://${trimmed.replace(/^\//, "")}`;
  }
  return trimmed;
}

export function getLocalApiUrl(): string {
  return normalizeBaseUrl(
    process.env.NEXT_PUBLIC_LOCAL_API_URL ?? DEFAULT_LOCAL,
  );
}

/**
 * Con `NEXT_PUBLIC_LOCAL_API_URL` definido (desarrollo, pruebas) TODO va a ese
 * backend: nunca se cae al remoto. Antes, si el local tardaba más de 1,5 s en el
 * control de salud (por ejemplo, ocupado calculando un modelo grande) o un pedido
 * se cortaba, el navegador se pasaba a producción sin avisar.
 */
export function soloBackendLocal(): boolean {
  const v = process.env.NEXT_PUBLIC_LOCAL_API_URL;
  return typeof v === "string" && v.trim() !== "";
}

/**
 * ¿La página se está viendo en la misma máquina donde se programa? Publicada, buscar
 * `localhost` es mirar la computadora de quien la visita: no hay nada y el navegador
 * puede pedirle un permiso de red local.
 */
export function paginaEnEstaMaquina(host?: string): boolean {
  const h = host ?? (typeof window === "undefined" ? "localhost" : window.location.hostname);
  return h === "localhost" || h === "127.0.0.1" || h === "[::1]" || h === "";
}

export function getRemoteApiUrl(): string {
  return normalizeBaseUrl(
    process.env.NEXT_PUBLIC_API_URL ?? DEFAULT_REMOTE,
  );
}

async function isApiReachable(baseUrl: string): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), HEALTH_CHECK_TIMEOUT_MS);
    const res = await fetch(`${baseUrl}/`, {
      method: "GET",
      signal: controller.signal,
    });
    clearTimeout(timeout);
    return res.ok;
  } catch {
    return false;
  }
}

/** La URL del backend: localhost primero (sólo en desarrollo), remoto si no responde. */
export async function resolveApiBaseUrl(force = false): Promise<string> {
  if (!force && cachedBaseUrl) return cachedBaseUrl;
  if (!force && resolvePromise) return resolvePromise;

  resolvePromise = (async () => {
    const local = getLocalApiUrl();
    if (soloBackendLocal()) {
      cachedBaseUrl = local;
      return local;
    }
    const remote = getRemoteApiUrl();

    if (paginaEnEstaMaquina() && (await isApiReachable(local))) {
      cachedBaseUrl = local;
      return local;
    }

    cachedBaseUrl = remote;
    return remote;
  })();

  try {
    return await resolvePromise;
  } finally {
    resolvePromise = null;
  }
}

export function invalidateApiBaseUrl(): void {
  cachedBaseUrl = null;
}

function cloneRequestBody(body: BodyInit | null | undefined): BodyInit | null | undefined {
  if (body instanceof FormData) {
    const clone = new FormData();
    for (const [key, value] of body.entries()) {
      clone.append(key, value);
    }
    return clone;
  }
  return body;
}

function buildRequestInit(init: RequestInit | undefined, options?: ApiFetchOptions): RequestInit {
  const headers = new Headers(init?.headers);

  if (options?.token) {
    headers.set("Authorization", `Bearer ${options.token}`);
  }

  return {
    ...init,
    headers,
    ...(options?.useCookies ? { credentials: "include" as RequestCredentials } : {}),
  };
}

async function fetchAtBase(
  baseUrl: string,
  path: string,
  init: RequestInit,
): Promise<Response> {
  return fetch(`${baseUrl}${path}`, init);
}

/**
 * Desde cuándo un pedido que se corta sin respuesta es "tardó demasiado" y no "no hay
 * servidor". El nginx del servidor corta a los 10 minutos y su página de error no trae
 * permisos de CORS: el navegador sólo dice "Failed to fetch", igual que con el servidor
 * apagado (26/12: se le decía a la persona que verificara que el backend estuviera en
 * ejecución, y encima se repetía el pedido en silencio: otros 10 minutos).
 */
export const MS_DE_CORTE = 60_000;

const INICIO_ESPERA_AGOTADA = "Este modelo necesita más tiempo";

/** El pedido se cortó por tardar, con el servidor andando. */
export class EsperaAgotadaError extends Error {
  constructor(path: string, ms: number) {
    const min = Math.max(1, Math.round(ms / 60_000));
    const pasado = `${INICIO_ESPERA_AGOTADA}: ${min === 1 ? "ya pasó 1 minuto" : `ya pasaron ${min} minutos`} y la página no puede esperar más de corrido.`;
    super(
      path.startsWith("/api/verificacion")
        ? `${pasado} No se perdió nada: el servidor lo sigue calculando. Esperá unos minutos y tocá «Reintentar».`
        : `${pasado} Probá de nuevo en unos minutos. Si vuelve a pasar, sacale al modelo lo que no va en la maqueta (terreno, árboles, muebles) y volvé a subirlo.`,
    );
    this.name = "EsperaAgotadaError";
  }
}

/** Para las pantallas que reciben sólo el texto del error. */
export function esEsperaAgotada(mensaje: string | null | undefined): boolean {
  return !!mensaje?.startsWith(INICIO_ESPERA_AGOTADA);
}

/**
 * Fetch al backend con fallback local → remoto.
 * JWT: pasar `options.token` (sin `credentials: "include"`).
 * Cookies: pasar `options.useCookies: true`.
 */
export async function fetchWithApiFallback(
  path: string,
  init?: RequestInit,
  options?: ApiFetchOptions,
): Promise<Response> {
  let baseUrl = await resolveApiBaseUrl();
  const requestInit = buildRequestInit(init, options);
  const desde = Date.now();

  try {
    const res = await fetchAtBase(baseUrl, path, requestInit);
    if (res.status === 504) throw new EsperaAgotadaError(path, Date.now() - desde);
    return res;
  } catch (error) {
    if (error instanceof EsperaAgotadaError) throw error;
    if (error instanceof TypeError && Date.now() - desde >= MS_DE_CORTE) {
      throw new EsperaAgotadaError(path, Date.now() - desde);
    }
    if (soloBackendLocal()) {
      throw error instanceof TypeError
        ? new Error(
            "No se pudo conectar al servidor. Verificá que el backend esté en ejecución.",
          )
        : error;
    }
    invalidateApiBaseUrl();
    baseUrl = await resolveApiBaseUrl(true);

    try {
      const retryInit: RequestInit = {
        ...requestInit,
        body: cloneRequestBody(requestInit.body),
      };
      return await fetchAtBase(baseUrl, path, retryInit);
    } catch (retryError) {
      const message =
        retryError instanceof TypeError || error instanceof TypeError
          ? "No se pudo conectar al servidor. Verificá que el backend esté en ejecución."
          : undefined;
      throw message ? new Error(message) : retryError ?? error;
    }
  }
}
