// ============================================================================
// Editar las planchas: cortar / marcar / omitir cada elemento de cada pieza
// (CONTRATO_verificacion §7.3, ENTREGA_FRONT §6.11), y los errores del
// instructivo dibujados sobre la plancha (§2.5.2, ENTREGA_FRONT §6.12).
//
// Convención del dueño: negro = cortar, rojo = marcar (el láser quema la línea
// y no corta), omitir = no sale en el archivo. El azul es de los textos
// grabados y no se toca.
// ============================================================================

import type { Vec2 } from "./types";

export type Operacion = "cortar" | "marcar" | "omitir";
export const OPERACIONES: Operacion[] = ["cortar", "marcar", "omitir"];

export function esOperacion(v: unknown): v is Operacion {
  return v === "cortar" || v === "marcar" || v === "omitir";
}

/** Tipo de elemento de una pieza. Uno que el front no conoce se conserva. */
export type TipoElemento =
  | "contorno"
  | "abertura"
  | "ranura"
  | "corte_usuario"
  | "linea"
  | "flex"
  | (string & {});

/**
 * Qué es el elemento, dicho por el backend (`clase`, nuevo): `vano` (abertura del
 * modelo), `ranura`, `hueco` (lo dejó el recorte o un corte del usuario, no es del
 * modelo), `contorno`, `linea`, `flex`. Puede faltar (backend anterior).
 */
export type ClaseElemento = "vano" | "ranura" | "hueco" | "contorno" | "linea" | "flex" | (string & {});

/** Un elemento de una pieza (`panel.elementos`), con lo que hace la cortadora. */
export interface ElementoPieza {
  /** Id estable: tipo + lugar en el edificio (`abertura@-260,150`). */
  id: string;
  tipo: TipoElemento;
  /** `null` si el backend no la manda: entonces se nombra por `tipo`, como antes. */
  clase?: ClaseElemento | null;
  /** La vigente, con lo que haya decidido el usuario. */
  operacion: Operacion;
  porDefecto: Operacion;
  /** Las únicas que se ofrecen (`linea`: marcar u omitir; `flex`: sólo cortar). */
  permitidas: Operacion[];
  /** Qué rompe la operación vigente (una ranura que no encastra). */
  aviso: string | null;
}

/** Decisiones del proyecto: `{ "<id de grupo>": { "<id de elemento>": operación } }`. */
export type OperacionesProyecto = Record<string, Record<string, Operacion>>;

export interface OperacionIgnorada {
  groupId: number;
  elemento: string;
  operacion: string;
  /** `no_existe` | `sin_pieza` | `no_permitida` | `operacion_desconocida` | `grupo_invalido`. */
  motivo: string;
  mensaje: string;
}

export interface AvisoDeOperacion {
  pieza: string;
  groupId: number;
  elemento: string;
  tipo: string;
  operacion: string;
  mensaje: string;
}

type Rec = Record<string, unknown>;

function rec(v: unknown): Rec | null {
  return v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : null;
}

function str(v: unknown): string {
  return typeof v === "string" ? v : v == null ? "" : String(v);
}

function lista(v: unknown): Rec[] {
  return (Array.isArray(v) ? v : []).map(rec).filter((x): x is Rec => x !== null);
}

/** Una clave puede llegar en snake_case (crudo) o camelCase (camelizado). */
function campo(o: Rec, snake: string, camel: string): unknown {
  return o[snake] !== undefined ? o[snake] : o[camel];
}

export function parseElementos(raw: unknown): ElementoPieza[] {
  return lista(raw)
    .map((e) => {
      const operacion = esOperacion(e.operacion) ? e.operacion : "cortar";
      const pd = campo(e, "por_defecto", "porDefecto");
      const permitidas = (Array.isArray(e.permitidas) ? e.permitidas : []).filter(esOperacion);
      return {
        id: str(e.id),
        tipo: str(e.tipo),
        clase: typeof e.clase === "string" && e.clase.trim() ? e.clase.trim() : null,
        operacion,
        porDefecto: esOperacion(pd) ? pd : "cortar",
        // Sin lista, sólo la vigente: no se ofrece algo que el backend no permitió.
        permitidas: permitidas.length > 0 ? permitidas : [operacion],
        aviso: typeof e.aviso === "string" && e.aviso.trim() ? e.aviso : null,
      };
    })
    .filter((e) => e.id !== "");
}

export function parseOperacionesIgnoradas(raw: unknown): OperacionIgnorada[] {
  return lista(raw).map((x) => ({
    groupId: Number(campo(x, "group_id", "groupId")),
    elemento: str(x.elemento),
    operacion: str(x.operacion),
    motivo: str(x.motivo),
    mensaje: str(x.mensaje),
  }));
}

export function parseAvisosDeOperaciones(raw: unknown): AvisoDeOperacion[] {
  return lista(raw).map((x) => ({
    pieza: str(x.pieza),
    groupId: Number(campo(x, "group_id", "groupId")),
    elemento: str(x.elemento),
    tipo: str(x.tipo),
    operacion: str(x.operacion),
    mensaje: str(x.mensaje),
  }));
}

/** Lee `operaciones` guardadas en el proyecto. Descarta lo que no tiene forma válida. */
export function parseOperacionesProyecto(raw: unknown): OperacionesProyecto | undefined {
  const o = rec(raw);
  if (!o) return undefined;
  const out: OperacionesProyecto = {};
  for (const [g, porElemento] of Object.entries(o)) {
    const pe = rec(porElemento);
    if (!pe) continue;
    const validas = Object.entries(pe).filter((e): e is [string, Operacion] => esOperacion(e[1]));
    if (validas.length > 0) out[g] = Object.fromEntries(validas);
  }
  return out;
}

/**
 * Las operaciones con una decisión nueva. `null` quita la entrada: el elemento
 * vuelve a lo de siempre. Un grupo sin entradas desaparece del mapa.
 */
export function conOperacion(
  actuales: OperacionesProyecto,
  grupo: number,
  elemento: string,
  operacion: Operacion | null,
): OperacionesProyecto {
  const g = String(grupo);
  const delGrupo = { ...(actuales[g] ?? {}) };
  if (operacion) delGrupo[elemento] = operacion;
  else delete delGrupo[elemento];
  const out = { ...actuales };
  if (Object.keys(delGrupo).length > 0) out[g] = delGrupo;
  else delete out[g];
  return out;
}

/**
 * Varias decisiones de una vez (selección múltiple, deshacer un grupo): el
 * estado resultante va en UN solo pedido al backend.
 */
export function conOperaciones(
  actuales: OperacionesProyecto,
  cambios: Array<{ grupo: number; elemento: string; operacion: Operacion | null }>,
): OperacionesProyecto {
  return cambios.reduce((ops, c) => conOperacion(ops, c.grupo, c.elemento, c.operacion), actuales);
}

/** Saca del proyecto las decisiones que el backend no pudo aplicar. */
export function sinIgnoradas(
  actuales: OperacionesProyecto,
  ignoradas: Array<Pick<OperacionIgnorada, "groupId" | "elemento">>,
): OperacionesProyecto {
  let out = actuales;
  for (const x of ignoradas) {
    if (Number.isFinite(x.groupId)) out = conOperacion(out, x.groupId, x.elemento, null);
  }
  return out;
}

/**
 * Qué elegir al tocar una opción: la `porDefecto` no se guarda (es lo de
 * siempre); cualquier otra sí. Así el proyecto sólo lleva lo que se cambió.
 */
export function decisionParaGuardar(elemento: ElementoPieza, elegida: Operacion): Operacion | null {
  return elegida === elemento.porDefecto ? null : elegida;
}

// ---------------------------------------------------------------------------
// Dibujo
// ---------------------------------------------------------------------------

/** Rojo de taller para lo que se marca (MARK_VECTOR): no depende del tema. */
export const COLOR_MARCAR = "#dc2626";
/** Errores del instructivo sobre la plancha: nunca negro, rojo ni azul. */
export const COLOR_ERROR_PLANCHA = "#d946ef";

/** Lleva un punto del marco propio de la pieza a la plancha (§2.5.2). */
export function aPlancha(
  p: Vec2,
  ubicacion: { x: number; y: number; rotated: boolean },
  anchoPieza: number,
): Vec2 {
  const local = ubicacion.rotated ? { x: p.y, y: anchoPieza - p.x } : p;
  return { x: local.x + ubicacion.x, y: local.y + ubicacion.y };
}

/** Distancia de un punto a un segmento (las dos en las mismas unidades). */
export function distanciaASegmento(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/**
 * La clase con la que se nombra y se agrupa un elemento en la UI: la `clase` del
 * backend si vino; si no, su `tipo` (como antes). Los "Todas las aberturas…"
 * agrupan por esto: con el dato, una abertura es sólo un `vano`.
 */
export function claseDe(e: { tipo: string; clase?: string | null }): string {
  return e.clase ? e.clase : e.tipo;
}

/** Nombre corto de un elemento para la UI. */
export function nombreDeElemento(e: { id: string; tipo: string; clase?: string | null }): string {
  switch (claseDe(e)) {
    case "vano":
      return "Abertura del modelo (ventana, puerta o paso)";
    case "hueco":
      return "Hueco";
    case "contorno":
      return "Contorno";
    case "abertura":
      return "Abertura (ventana o puerta)";
    case "ranura":
      return "Ranura de encastre";
    case "corte_usuario":
      return "Corte propio";
    case "linea":
      return "Línea";
    case "flex":
      return "Patrón de flexión";
    default:
      return e.id;
  }
}

/** Una línea más para los que se pueden confundir (un hueco no es una abertura del modelo). */
export function explicacionDeElemento(e: { tipo: string; clase?: string | null }): string | null {
  return claseDe(e) === "hueco" ? "No es del modelo: lo dejó el recorte o un corte tuyo." : null;
}

export const ETIQUETA_OPERACION: Record<Operacion, string> = {
  cortar: "Cortar",
  marcar: "Marcar",
  omitir: "No sale",
};
