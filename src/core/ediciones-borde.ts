// Ediciones de borde (CONTRATO_verificacion §7.5, ENTREGA_FRONT §6.21): correr
// un borde ENTERO de una pieza, a mano, desde la plancha. El backend aplica la
// edición, vuelve a medir y dice la verdad en el reporte: el front sólo guarda
// QUÉ borde se corrió y cuánto, y lo manda en cada pedido. El borde no lo
// calcula el front: sale de `panel.bordes` o de una sugerencia `mover_borde`.

export interface P3 {
  x: number;
  y: number;
  z: number;
}

export interface P2 {
  x: number;
  y: number;
}

/** Los dos extremos del borde, en metros del modelo, de la pieza SIN editar. */
export interface BordeDelModelo {
  a: P3;
  b: P3;
}

/** Una decisión del estado. La identidad es `(grupo, borde)`. */
export interface EdicionDeBorde {
  grupo: number;
  borde: BordeDelModelo;
  /** Metros del modelo, desde la pieza sin editar. + hacia afuera (agrega), − hacia adentro (quita). */
  mover_m: number;
  /** La edición vale sólo a esta escala. */
  escala: number;
}

/** Estado de una edición, según el reporte. */
export type EstadoEdicion = "aplicada" | "ya_no_aplica" | "rechazada";

/** Una edición del estado, como la informa `verificacion.ediciones_de_borde`. */
export interface EdicionInformada extends EdicionDeBorde {
  pieza: string;
  estado: EstadoEdicion;
  /** `otra_escala`, `sin_pieza`, `contorno_se_cruza`, `borde_con_encastre`… `null` si se aplicó. */
  motivo: string | null;
  /** mm de plancha. */
  moverMm: number;
  hueco: boolean;
  /** Dónde quedó el borde en la plancha (marco de la pieza, como `panel.edges`). */
  bordeEnPlancha: { a: P2; b: P2 } | null;
  aireCm: number;
  quitadoCm: number;
  /** Mostrar en ámbar: agrega o saca material del modelo. */
  aviso: string | null;
  /** Listo para mostrar. */
  texto: string;
}

/** Un movimiento de una sugerencia `mover_borde`. */
export interface MovimientoDeBorde {
  pieza: string;
  grupo: number;
  contra: string;
  grupoContra: number;
  hasta: string;
  hueco: boolean;
  borde: BordeDelModelo;
  bordeEnPlancha: { a: P2; b: P2 } | null;
  /** Desde donde está AHORA. */
  moverM: number;
  moverMm: number;
  sentido: "afuera" | "adentro" | string;
  aireCm: number;
  quitadoCm: number;
  aviso: string | null;
}

/** Sugerencia comprobada "hasta dónde moverlo" (§7.5). No es una acción de §3. */
export interface MoverBorde {
  id: string;
  etiqueta: string;
  movimientos: MovimientoDeBorde[];
  /** Lo que se fusiona en el estado: el corrimiento TOTAL desde la pieza sin editar. */
  ediciones: EdicionDeBorde[];
  antes: { tipo: string; estado: string; medidaMm: number } | null;
  resultado: { tipo: string; estado: string; medidaMm: number } | null;
  aviso: string | null;
  verificada: boolean;
}

/** Un borde recto de una pieza en la plancha (`panel.bordes`). */
export interface BordeDePlancha {
  /** Metros de plancha, mismo marco que `panel.edges`. */
  a: P2;
  b: P2;
  /** El identificador para mandar. */
  borde: BordeDelModelo;
  /** Lo ya corrido (0 si nada), en metros del modelo. */
  moverM: number;
  hueco: boolean;
  /** `false`: ahí vive una ranura de encastre y no se puede correr. */
  editable: boolean;
}

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec | null =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : null;
const num = (v: unknown, d = 0) => {
  const n = Number(v);
  return v != null && Number.isFinite(n) ? n : d;
};
const str = (v: unknown) => (v == null ? "" : String(v));

function p3(v: unknown): P3 | null {
  const o = rec(v);
  if (!o) return null;
  const x = Number(o.x), y = Number(o.y), z = Number(o.z);
  return [x, y, z].every(Number.isFinite) ? { x, y, z } : null;
}

function p2(v: unknown): P2 | null {
  const o = rec(v);
  if (!o) return null;
  const x = Number(o.x), y = Number(o.y);
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}

function bordeDelModelo(v: unknown): BordeDelModelo | null {
  const o = rec(v);
  const a = p3(o?.a), b = p3(o?.b);
  return a && b ? { a, b } : null;
}

function segmento2(v: unknown): { a: P2; b: P2 } | null {
  const o = rec(v);
  const a = p2(o?.a), b = p2(o?.b);
  return a && b ? { a, b } : null;
}

export function parseEdicion(v: unknown): EdicionDeBorde | null {
  const o = rec(v);
  if (!o) return null;
  const grupo = Number(o.grupo);
  const borde = bordeDelModelo(o.borde);
  const mover = Number(o.mover_m);
  const escala = Number(o.escala);
  if (!Number.isInteger(grupo) || !borde || !Number.isFinite(mover) || !(escala > 0)) return null;
  return { grupo, borde, mover_m: mover, escala };
}

export function parseEdiciones(v: unknown): EdicionDeBorde[] {
  return (Array.isArray(v) ? v : [])
    .map(parseEdicion)
    .filter((e): e is EdicionDeBorde => e !== null);
}

function estadoEdicion(v: unknown): EstadoEdicion {
  return v === "ya_no_aplica" || v === "rechazada" ? v : "aplicada";
}

export function parseEdicionesInformadas(v: unknown): EdicionInformada[] {
  return (Array.isArray(v) ? v : []).flatMap((x) => {
    const e = parseEdicion(x);
    const o = rec(x);
    if (!e || !o) return [];
    return [
      {
        ...e,
        pieza: str(o.pieza),
        estado: estadoEdicion(o.estado),
        motivo: o.motivo == null ? null : str(o.motivo),
        moverMm: num(o.mover_mm),
        hueco: o.hueco === true,
        bordeEnPlancha: segmento2(o.borde_en_plancha),
        aireCm: num(o.aire_cm),
        quitadoCm: num(o.quitado_cm),
        aviso: o.aviso == null || o.aviso === "" ? null : str(o.aviso),
        texto: str(o.texto),
      },
    ];
  });
}

function antesODespues(v: unknown) {
  const o = rec(v);
  return o ? { tipo: str(o.tipo), estado: str(o.estado), medidaMm: num(o.medida_mm) } : null;
}

/** `mover_borde` de una unión, un problema o un nudo. Vacía si no hay. */
export function parseMoverBorde(v: unknown): MoverBorde[] {
  return (Array.isArray(v) ? v : []).flatMap((x) => {
    const o = rec(x);
    if (!o) return [];
    const ediciones = parseEdiciones(rec(o.aplicar)?.ediciones_de_borde);
    if (ediciones.length === 0) return [];
    const movimientos: MovimientoDeBorde[] = (Array.isArray(o.movimientos) ? o.movimientos : []).flatMap(
      (m) => {
        const r = rec(m);
        const borde = bordeDelModelo(r?.borde);
        if (!r || !borde) return [];
        return [
          {
            pieza: str(r.pieza),
            grupo: num(r.grupo, NaN),
            contra: str(r.contra),
            grupoContra: num(r.grupo_contra, NaN),
            hasta: str(r.hasta),
            hueco: r.hueco === true,
            borde,
            bordeEnPlancha: segmento2(r.borde_en_plancha),
            moverM: num(r.mover_m),
            moverMm: num(r.mover_mm),
            sentido: str(r.sentido),
            aireCm: num(r.aire_cm),
            quitadoCm: num(r.quitado_cm),
            aviso: r.aviso == null || r.aviso === "" ? null : str(r.aviso),
          },
        ];
      },
    );
    return [
      {
        id: str(o.id),
        etiqueta: str(o.etiqueta),
        movimientos,
        ediciones,
        antes: antesODespues(o.antes),
        resultado: antesODespues(o.resultado),
        aviso: o.aviso == null || o.aviso === "" ? null : str(o.aviso),
        verificada: o.verificada !== false,
      },
    ];
  });
}

export function parseBordesDePlancha(v: unknown): BordeDePlancha[] {
  return (Array.isArray(v) ? v : []).flatMap((x) => {
    const o = rec(x);
    const a = p2(o?.a), b = p2(o?.b);
    const borde = bordeDelModelo(o?.borde);
    if (!o || !a || !b || !borde) return [];
    return [{ a, b, borde, moverM: num(o.mover_m ?? o.moverM), hueco: o.hueco === true, editable: o.editable !== false }];
  });
}

const igual = (p: P3, q: P3) =>
  Math.abs(p.x - q.x) < 1e-9 && Math.abs(p.y - q.y) < 1e-9 && Math.abs(p.z - q.z) < 1e-9;

/** El mismo borde de la misma pieza (los extremos pueden venir en cualquier orden). */
export function mismoBorde(
  a: Pick<EdicionDeBorde, "grupo" | "borde">,
  b: Pick<EdicionDeBorde, "grupo" | "borde">,
): boolean {
  if (a.grupo !== b.grupo) return false;
  return (
    (igual(a.borde.a, b.borde.a) && igual(a.borde.b, b.borde.b)) ||
    (igual(a.borde.a, b.borde.b) && igual(a.borde.b, b.borde.a))
  );
}

/**
 * Fusiona por borde: la nueva reemplaza a la anterior. `mover_m: 0` la quita
 * (el backend da el mismo estado que sin ediciones).
 */
export function fusionarEdiciones(actuales: EdicionDeBorde[], nuevas: EdicionDeBorde[]): EdicionDeBorde[] {
  const out = actuales.filter((a) => !nuevas.some((n) => mismoBorde(a, n)));
  return [
    ...out,
    ...nuevas
      .filter((n) => n.mover_m !== 0)
      .map((n) => ({ grupo: n.grupo, borde: n.borde, mover_m: n.mover_m, escala: n.escala })),
  ];
}

/** Deshacer = quitar la edición de ese borde. */
export function sinEdicion(
  actuales: EdicionDeBorde[],
  e: Pick<EdicionDeBorde, "grupo" | "borde">,
): EdicionDeBorde[] {
  return actuales.filter((a) => !mismoBorde(a, e));
}

/** Como va al backend: sólo si hay alguna. */
export function edicionesParaApi(e: EdicionDeBorde[]): { ediciones_de_borde?: EdicionDeBorde[] } {
  return e.length > 0 ? { ediciones_de_borde: e } : {};
}

/**
 * La edición que corre un borde de la plancha `mm` milímetros de PLANCHA más
 * (con signo: + hacia afuera, agrega; − hacia adentro, quita), sumado a lo que
 * ya tenía corrido. Milímetros de plancha = `mover_m × 1000 / escala`.
 */
export function edicionDesdePlancha(
  grupo: number,
  borde: Pick<BordeDePlancha, "borde" | "moverM">,
  mm: number,
  escala: number,
): EdicionDeBorde {
  const mover = borde.moverM + (mm * escala) / 1000;
  return { grupo, borde: borde.borde, mover_m: Math.round(mover * 1e6) / 1e6, escala };
}

/** Por qué no se aplicó, en palabras. */
export const MOTIVOS_EDICION: Record<string, string> = {
  otra_escala: "se hizo a otra escala",
  sin_pieza: "la pieza ya no está",
  ya_no_aplica: "la pieza ya no tiene ese borde",
  contorno_se_cruza: "el contorno se cruzaría consigo mismo",
  borde_desaparece: "el borde desaparecería",
  sin_area: "la pieza se quedaría sin área",
  parte_la_pieza: "partiría la pieza",
  borra_un_encastre: "borraría un encastre",
  deja_grabado_afuera: "dejaría un grabado fuera de la pieza",
  borde_con_encastre: "en ese borde abre una ranura de encastre",
};
