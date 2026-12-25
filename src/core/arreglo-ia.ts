import { acciones, type AccionProblema, type Veredicto } from "@/core/verificacion";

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
  propuesta: PropuestaIA | null;
}

/** Lo que la ventana necesita para pedir un arreglo. `E`: el estado de la revisión. */
export interface ServicioArregloIA<E> {
  /** Identifica el estado de la maqueta: una propuesta vale sólo para el suyo. */
  clave: (estado: E) => string;
  empezar: (estado: E) => Promise<ArregloIA>;
  ver: (id: string) => Promise<ArregloIA>;
  cancelar: (id: string) => Promise<ArregloIA>;
}

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec => (v && typeof v === "object" ? (v as Rec) : {});
const texto = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);
const numero = (v: unknown): number => (Number.isFinite(Number(v)) ? Number(v) : 0);
const textos = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);
const veredicto = (v: unknown): Veredicto => (v === "listo" || v === "no_arma" ? v : "revisar");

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
      accion: r.accion ? (acciones([r.accion])[0] ?? null) : null,
    },
  };
}
