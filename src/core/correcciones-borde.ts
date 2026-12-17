// Correcciones de borde (CONTRATO_verificacion §7.4, ENTREGA_FRONT §6.14):
// llevar el borde de una pieza hasta la cara de la vecina. El backend calcula
// cuánto y lo simula antes de ofrecerlo; el front sólo guarda QUÉ par se
// corrige y lo manda en cada pedido, como `merges` u `overrides`.

export type HastaBorde = "tocar" | "no_pisar" | "cubrir";

export function esHasta(v: unknown): v is HastaBorde {
  return v === "tocar" || v === "no_pisar" || v === "cubrir";
}

/** Una decisión del estado. La identidad es el par `(grupo, contra)`. */
export interface CorreccionDeBorde {
  grupo: number;
  contra: number;
  hasta: HastaBorde;
}

/** Qué cambia en cada pieza con una acción `*_borde` (viene ya simulado). */
export interface CambioDeBorde extends CorreccionDeBorde {
  pieza: string;
  piezaContra: string;
  creceMm: number;
  acortaMm: number;
  /** Lo que se agrega donde el modelo no tiene material, en cm de edificio. */
  aireCm: number;
  aireM2: number;
}

export interface UnionTrasCorreccion {
  tipo: string;
  estado: string;
  medidaMm: number;
}

/** Una corrección del estado, como la informa el reporte. */
export interface CorreccionInformada extends CambioDeBorde {
  aplicada: boolean;
  /** Por qué no se aplicó (la pieza se fusionó o descartó, una tercera ocupa el lugar). */
  motivo: string | null;
  aviso: string | null;
  /** `null`: ya no hay encuentro con problema entre esas dos piezas. */
  union: UnionTrasCorreccion | null;
  /** Listo para mostrar. */
  texto: string;
}

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec | null =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : null;
const num = (v: unknown, d = 0) => {
  const n = Number(v);
  return v != null && Number.isFinite(n) ? n : d;
};
const str = (v: unknown) => (v == null ? "" : String(v));

export function parseCorreccion(v: unknown): CorreccionDeBorde | null {
  const o = rec(v);
  if (!o) return null;
  const grupo = Number(o.grupo);
  const contra = Number(o.contra);
  if (!Number.isInteger(grupo) || !Number.isInteger(contra) || !esHasta(o.hasta)) return null;
  return { grupo, contra, hasta: o.hasta };
}

export function parseCorrecciones(v: unknown): CorreccionDeBorde[] {
  return (Array.isArray(v) ? v : [])
    .map(parseCorreccion)
    .filter((c): c is CorreccionDeBorde => c !== null);
}

export function parseCambiosDeBorde(v: unknown): CambioDeBorde[] {
  return (Array.isArray(v) ? v : []).flatMap((x) => {
    const c = parseCorreccion(x);
    const o = rec(x);
    if (!c || !o) return [];
    return [
      {
        ...c,
        pieza: str(o.pieza),
        piezaContra: str(o.pieza_contra),
        creceMm: num(o.crece_mm),
        acortaMm: num(o.acorta_mm),
        aireCm: num(o.aire_cm),
        aireM2: num(o.aire_m2),
      },
    ];
  });
}

export function parseCorreccionesInformadas(v: unknown): CorreccionInformada[] {
  const cambios = parseCambiosDeBorde(v);
  const crudos = (Array.isArray(v) ? v : []).filter((x) => parseCorreccion(x) !== null);
  return cambios.map((c, i) => {
    const o = rec(crudos[i]) ?? {};
    const u = rec(o.union);
    return {
      ...c,
      aplicada: o.aplicada !== false,
      motivo: o.motivo == null ? null : str(o.motivo),
      aviso: o.aviso == null ? null : str(o.aviso),
      union: u ? { tipo: str(u.tipo), estado: str(u.estado), medidaMm: num(u.medida_mm) } : null,
      texto: str(o.texto),
    };
  });
}

const mismoPar = (a: CorreccionDeBorde, b: CorreccionDeBorde) =>
  a.grupo === b.grupo && a.contra === b.contra;

/** Fusiona por par `(grupo, contra)`: la nueva reemplaza a la anterior. */
export function fusionarCorrecciones(
  actuales: CorreccionDeBorde[],
  nuevas: CorreccionDeBorde[],
): CorreccionDeBorde[] {
  const out = actuales.filter((a) => !nuevas.some((n) => mismoPar(a, n)));
  return [...out, ...nuevas.map((n) => ({ grupo: n.grupo, contra: n.contra, hasta: n.hasta }))];
}

/** Deshacer = quitar la entrada del par. */
export function sinCorreccion(
  actuales: CorreccionDeBorde[],
  par: Pick<CorreccionDeBorde, "grupo" | "contra">,
): CorreccionDeBorde[] {
  return actuales.filter((a) => !(a.grupo === par.grupo && a.contra === par.contra));
}

/** Como va al backend: sólo si hay alguna. */
export function correccionesParaApi(
  c: CorreccionDeBorde[],
): { correcciones_de_borde?: CorreccionDeBorde[] } {
  return c.length > 0 ? { correcciones_de_borde: c } : {};
}

/** Acciones que corrigen un borde (§3, §7.4): se muestran primero. */
export const ACCIONES_DE_BORDE = new Set(["alargar_borde", "acortar_borde", "ajustar_borde"]);
