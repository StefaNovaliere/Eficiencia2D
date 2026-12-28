/** Lo que el servidor explicó, y lo que mande al lado para poder seguir (si no lo manda, vacío). */
export class ErrorDelServidor extends Error {
  readonly code: string | null;
  /** Códigos de las piezas que tienen el problema ("A1"). */
  readonly piezas: string[];
  readonly queHacer: string | null;
  /** Qué líneas de qué pieza hay que tocar (ids de `/nesting-preview`). */
  readonly elementos: Array<{ pieza: string; elemento: string }>;
  constructor(message: string, datos: { code?: unknown; piezas?: unknown; que_hacer?: unknown; elementos?: unknown } = {}) {
    super(message);
    this.code = typeof datos.code === "string" ? datos.code : null;
    this.piezas = Array.isArray(datos.piezas) ? datos.piezas.filter((x): x is string => typeof x === "string" && x !== "") : [];
    this.queHacer = typeof datos.que_hacer === "string" && datos.que_hacer.trim() ? datos.que_hacer.trim() : null;
    this.elementos = Array.isArray(datos.elementos)
      ? datos.elementos.filter((e) => typeof e?.pieza === "string" && typeof e?.elemento === "string")
      : [];
  }
}

/** FastAPI: `{ "detail": "Mensaje de error en español" }` (o lista de validación). */
export async function parseApiError(res: Response, fallback: string): Promise<never> {
  const errorData = await res.json().catch(() => null);
  const detail = errorData?.detail;

  if (typeof detail === "string") {
    throw new ErrorDelServidor(detail, errorData);
  }

  if (Array.isArray(detail) && detail.length > 0) {
    const first = detail[0];
    if (typeof first?.msg === "string") {
      throw new Error(first.msg);
    }
  }

  throw new Error(fallback);
}

/** Cabeceras para endpoints protegidos con JWT (sin cookies). */
export function authHeaders(token: string, extra?: HeadersInit): HeadersInit {
  return {
    Authorization: `Bearer ${token}`,
    Accept: "application/json",
    ...extra,
  };
}
