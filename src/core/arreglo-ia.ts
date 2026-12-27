import { parseEdiciones, type EdicionDeBorde } from "@/core/ediciones-borde";
import { acciones, type AccionProblema, type AplicarAccion, type Veredicto } from "@/core/verificacion";

/** `modelo`: revisa qué se corta y qué no. `encastres`: resuelve lo que no arma. */
export type PasoArregloIA = "modelo" | "encastres";

/** Un cambio de lectura del modelo: el usuario acepta los que quiera. */
export interface CambioDelModelo {
  id: string;
  /**
   * `dejar_afuera`: no se cortaba y está bien así; deja de figurar como faltante.
   * `completar`: salía más corta que en el modelo; la medida la puso el motor.
   */
  que: "cortar" | "no_cortar" | "dejar_afuera" | "piso" | "pared" | "completar";
  nombre: string | null;
  medida: string;
  motivo: string | null;
  overrides: Record<string, "wall" | "floor" | "discard">;
  /** Sólo con `completar`: van tal cual a `ediciones_de_borde`. */
  edicionesDeBorde: EdicionDeBorde[];
}

/** Una frase de la IA sobre el instructivo, con los avisos de los que habla. */
export interface FraseDelInstructivo {
  texto: string;
  avisos: string[];
  /** Cuántos de esos avisos dejan de estar con TODOS los cambios, medido por el motor. */
  seResuelven: number;
}

/** Arreglo con IA (CONTRATO §7.15): la IA maneja el motor y el motor mide. */
export interface PasoIA {
  texto: string;
  /** Lo que la IA cuenta antes de la orden. */
  nota: string | null;
  /** Qué cambió, según el motor. */
  resultado: string | null;
}

export interface PropuestaIA {
  /** Alcanzó con el motor: no se usó la IA y no se gastó nada. */
  sinIA: boolean;
  /** Por qué se cortó antes de terminar (`gasto`, `tiempo`…). */
  corte: string | null;
  informe: string | null;
  veredictoAntes: Veredicto;
  veredictoDespues: Veredicto;
  /** `motor`: después del motor solo, antes de la IA. */
  medidas: { que: string; antes: number; motor: number; despues: number }[];
  /** `false`: la mejora es toda del motor, la IA no encontró nada más. */
  iaCambio: boolean;
  empeora: string[];
  omitidas: string[];
  /** Lo que el modelo trae, no se cortaba y ahora sí. */
  recuperadas: string[];
  /** Sólo en el paso `modelo`. */
  cambios: CambioDelModelo[];
  /** Sólo en el paso `modelo`: el instructivo en pocas frases. No reemplaza la lista. */
  resumen: FraseDelInstructivo[];
  /** Avisos del instructivo que ninguna frase nombra. */
  sinResumir: number;
  /** `null`: no hay nada para aplicar. */
  accion: AccionProblema | null;
}

export interface ArregloIA {
  id: string;
  estado: "corriendo" | "listo" | "cancelado" | "error";
  etapa: string;
  nota: string | null;
  pasos: PasoIA[];
  gastoUsd: number;
  topeUsd: number;
  segundos: number;
  error: string | null;
  /** Por qué se canceló, si no fue la persona: `nadie_mira`. */
  motivo: string | null;
  propuesta: PropuestaIA | null;
}

/** Otra persona está usando la IA: no es una falla, se prueba más tarde. */
export class IAOcupadaError extends Error {
  constructor() {
    super("Hay otro arreglo en curso, probá en unos minutos.");
  }
}

/** El arreglo ya no está en el servidor (se reinició, o pasó mucho tiempo). */
export class ArregloPerdidoError extends Error {}

/** El arreglo empezado en este archivo, para retomarlo al recargar la página. */
export interface ArregloGuardado {
  id: string;
  paso: PasoArregloIA;
  /** Resumen del estado con el que se pidió: con otro, la propuesta no vale. */
  clave: string;
}

const LUGAR = (proyecto: string) => `e2d:arreglo-ia:${proyecto}`;

/** Resumen corto de un texto largo (el estado de la maqueta). */
export function huella(texto: string): string {
  let a = 5381;
  let b = 52711;
  for (let i = 0; i < texto.length; i++) {
    const c = texto.charCodeAt(i);
    a = (a * 33) ^ c;
    b = (b * 31) ^ c;
  }
  return `${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}${texto.length.toString(36)}`;
}

export function guardarArreglo(proyecto: string | null | undefined, a: ArregloGuardado | null): void {
  if (!proyecto) return;
  try {
    if (a) localStorage.setItem(LUGAR(proyecto), JSON.stringify(a));
    else localStorage.removeItem(LUGAR(proyecto));
  } catch {
    /* sin almacenamiento no se puede retomar; el arreglo anda igual */
  }
}

export function arregloGuardado(proyecto: string | null | undefined): ArregloGuardado | null {
  if (!proyecto) return null;
  try {
    const o = rec(JSON.parse(localStorage.getItem(LUGAR(proyecto)) ?? "null"));
    if (typeof o.id !== "string" || !o.id) return null;
    return { id: o.id, paso: o.paso === "encastres" ? "encastres" : "modelo", clave: String(o.clave ?? "") };
  } catch {
    return null;
  }
}

/** Lo que la ventana necesita para pedir un arreglo. `E`: el estado de la revisión. */
export interface ServicioArregloIA<E> {
  /** El archivo abierto: con él se retoma el arreglo al recargar. */
  proyecto?: string | null;
  /** Identifica el estado de la maqueta: una propuesta vale sólo para el suyo. */
  clave: (estado: E) => string;
  empezar: (estado: E, paso: PasoArregloIA) => Promise<ArregloIA>;
  ver: (id: string) => Promise<ArregloIA>;
  cancelar: (id: string) => Promise<ArregloIA>;
}

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec => (v && typeof v === "object" ? (v as Rec) : {});
const texto = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);
const numero = (v: unknown): number => (Number.isFinite(Number(v)) ? Number(v) : 0);
const textos = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);
const veredicto = (v: unknown): Veredicto => (v === "listo" || v === "no_arma" ? v : "revisar");

const QUE = ["cortar", "no_cortar", "dejar_afuera", "piso", "pared", "completar"] as const;

function cambiosDelModelo(v: unknown): CambioDelModelo[] {
  return (Array.isArray(v) ? v : []).map(rec).flatMap((c) => {
    const que = QUE.find((q) => q === c.que);
    const overrides = Object.fromEntries(
      Object.entries(rec(c.overrides)).filter(([, x]) => x === "wall" || x === "floor" || x === "discard"),
    ) as CambioDelModelo["overrides"];
    const edicionesDeBorde = que === "completar" ? parseEdiciones(c.ediciones_de_borde) : [];
    if (!que || (Object.keys(overrides).length === 0 && edicionesDeBorde.length === 0)) return [];
    return [
      { id: String(c.id ?? ""), que, nombre: texto(c.nombre), medida: String(c.medida ?? ""), motivo: texto(c.motivo), overrides, edicionesDeBorde },
    ];
  });
}

function frases(v: unknown): FraseDelInstructivo[] {
  return (Array.isArray(v) ? v : []).map(rec).flatMap((f) => {
    const t = texto(f.texto);
    return t ? [{ texto: t, avisos: textos(f.avisos), seResuelven: numero(f.se_resuelven) }] : [];
  });
}

/** Lo que se aplica al aceptar sólo algunos cambios. */
export function aplicarElegidos(cambios: CambioDelModelo[]): AplicarAccion {
  const overrides = Object.assign({}, ...cambios.map((c) => c.overrides)) as Record<string, string>;
  const ediciones = cambios.flatMap((c) => c.edicionesDeBorde);
  return {
    ...(Object.keys(overrides).length > 0 ? { overrides } : {}),
    ...(ediciones.length > 0 ? { ediciones_de_borde: ediciones } : {}),
  };
}

export function parseArregloIA(v: unknown): ArregloIA {
  const o = rec(v);
  const r = o.resultado ? rec(o.resultado) : null;
  const estado = o.estado;
  return {
    id: String(o.id ?? ""),
    estado: estado === "corriendo" || estado === "listo" || estado === "cancelado" ? estado : "error",
    etapa: String(o.etapa ?? ""),
    nota: texto(o.nota),
    pasos: (Array.isArray(o.pasos) ? o.pasos : []).map(rec).map((p) => ({
      texto: String(p.texto ?? ""),
      nota: texto(p.nota),
      resultado: texto(p.resultado),
    })),
    gastoUsd: numero(o.gasto_usd),
    topeUsd: numero(o.tope_usd),
    segundos: numero(o.segundos),
    error: texto(o.error),
    motivo: texto(o.motivo),
    propuesta: r && {
      sinIA: r.sin_ia === true,
      corte: texto(r.corte),
      informe: texto(r.informe),
      veredictoAntes: veredicto(r.veredicto_antes),
      veredictoDespues: veredicto(r.veredicto_despues),
      medidas: (Array.isArray(r.medidas) ? r.medidas : []).map(rec).map((m) => ({
        que: String(m.que ?? ""),
        antes: numero(m.antes),
        motor: numero(m.motor ?? m.antes),
        despues: numero(m.despues),
      })),
      iaCambio: r.ia_cambio !== false,
      empeora: textos(r.empeora),
      omitidas: textos(r.omitidas),
      recuperadas: textos(r.recuperadas),
      cambios: cambiosDelModelo(r.cambios),
      resumen: frases(r.resumen),
      sinResumir: numero(r.sin_resumir),
      accion: r.accion ? (acciones([r.accion])[0] ?? null) : null,
    },
  };
}
