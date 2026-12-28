// ============================================================================
// Las piezas que la persona sacó, con el código que vio ("A42"), recordadas por
// proyecto. El proyecto guarda sólo el grupo descartado, y el reporte nuevo ya no
// trae su código: sin esto, la pieza volvía con el nombre interno de su grupo
// ("Pared Vertical - Sur #919"), y recuperarla perdía lo que se había decidido antes.
// ============================================================================

import { piezasEliminadas, type PiezaEliminada } from "./eliminar-planchas";
import type { ClassificationOverride } from "./pipeline";
import type { FaltanteVerificacion, Verificacion } from "./verificacion";

const CLAVE = "e2d-piezas-sacadas";
const CLAVE_VISTAS = "e2d-codigos-vistos";
/** Lo que guarda la pregunta «¿Las cortamos?» de la revisión (`use-respuesta-cortar.ts`). */
const claveDelCartel = (proyecto: string) => `e2d-cortar:${proyecto}`;

/** Cómo se llama lo sacado cuando no se sabe qué código tenía. */
export const PARTE_DEL_MODELO = "una parte del modelo";

export interface PiezaSacada extends PiezaEliminada {
  /** `nombre` es el código que la persona vio ("A16"). Si no, es `PARTE_DEL_MODELO`. */
  conCodigo?: boolean;
  /** Se sacó en Planchas. */
  enPlanchas?: boolean;
  /** Sin código, qué es: "pared, 3,2 m² en el edificio". */
  detalle?: string;
  /** Lo que empezó a faltar al sacarla (`claveDeFaltante`). */
  faltan?: string[];
}

export interface RecuerdoDeSacadas {
  /** Código de cada pieza sacada en Planchas, por grupo. */
  nombres: ReadonlyMap<number, string>;
  /** Lo que la persona había decidido sobre ese grupo antes de sacarlo. */
  previos: ReadonlyMap<number, ClassificationOverride>;
  /** Lo que empezó a faltar al sacar cada una en Planchas. */
  faltan?: ReadonlyMap<number, string[]>;
  /** Códigos que se vieron en la revisión. Se leen: no los guarda `guardarSacadas`. */
  vistos?: ReadonlyMap<number, string>;
}

export const SIN_SACADAS: RecuerdoDeSacadas = { nombres: new Map(), previos: new Map() };

function leer(donde: "sessionStorage" | "localStorage", clave: string): any {
  try {
    return JSON.parse(window[donde].getItem(clave) ?? "null");
  } catch {
    return null;
  }
}
const mapa = <T,>(x: unknown): Map<number, T> => new Map(Array.isArray(x) ? (x as [number, T][]) : []);

export function leerSacadas(proyecto: string | null | undefined): RecuerdoDeSacadas {
  if (!proyecto || typeof window === "undefined") return SIN_SACADAS;
  const x = leer("sessionStorage", CLAVE);
  const mio = x?.proyecto === proyecto ? x : null;
  const v = leer("sessionStorage", CLAVE_VISTAS);
  const vistos = mapa<string>(v?.proyecto === proyecto ? v.codigos : null);
  const cartel = leer("localStorage", claveDelCartel(proyecto))?.sacadas;
  if (Array.isArray(cartel)) for (const p of cartel) if (p?.nombre) vistos.set(p.grupo, p.nombre);
  return { nombres: mapa(mio?.nombres), previos: mapa(mio?.previos), faltan: mapa(mio?.faltan), vistos };
}

function guardar(clave: string, x: object): void {
  try {
    sessionStorage.setItem(clave, JSON.stringify(x));
  } catch {
    /* sin lugar: mientras no se salga de la pantalla se recuerda igual */
  }
}

export function guardarSacadas(proyecto: string | null | undefined, r: RecuerdoDeSacadas): void {
  if (!proyecto) return;
  guardar(CLAVE, { proyecto, nombres: [...r.nombres], previos: [...r.previos], faltan: [...(r.faltan ?? [])] });
}

/**
 * Para la revisión: con cada reporte que se muestra, el código de cada pieza. El de una pieza que
 * se saca queda como se vio por última vez, y Planchas y Descarga la nombran igual.
 */
export function recordarCodigos(proyecto: string | null | undefined, v: Verificacion | null | undefined): void {
  if (!proyecto || !v) return;
  const x = leer("sessionStorage", CLAVE_VISTAS);
  const codigos = mapa<string>(x?.proyecto === proyecto ? x.codigos : null);
  for (const [codigo, p] of v.piezas) codigos.set(p.grupo, codigo);
  guardar(CLAVE_VISTAS, { proyecto, codigos: [...codigos] });
}

/** El nombre que arma el servidor para un grupo ("Pared Vertical - Norte #924"): no es un objeto del modelo ni un código. */
export function esNombreInterno(t: string): boolean {
  return /^(Pared|Piso|Losa|Techo|Descartado)\b.* #\d+$/.test(t.trim());
}

type Grupo = Parameters<typeof piezasEliminadas>[1][number] & { totalArea?: number };

/** "pared, 3,2 m² en el edificio". */
function queEs(g: Grupo | undefined): string | undefined {
  if (!g) return undefined;
  const que = g.category === "wall" ? "pared" : g.category === "floor" ? "piso o techo" : "";
  const m2 = g.totalArea && g.totalArea >= 0.05 ? `${g.totalArea.toLocaleString("es-AR", { maximumFractionDigits: 1 })} m² en el edificio` : "";
  return [que, m2].filter(Boolean).join(", ") || undefined;
}

/** Lo que la persona sacó, con el código que vio. Primero las que lo tienen. */
export function piezasSacadas(
  overrides: ClassificationOverride[],
  grupos: ReadonlyArray<Grupo>,
  recuerdo: RecuerdoDeSacadas,
): PiezaSacada[] {
  const porId = new Map(grupos.map((g) => [g.id, g]));
  return piezasEliminadas(overrides, grupos, recuerdo.nombres)
    .map(({ grupo }): PiezaSacada => {
      const codigo = recuerdo.nombres.get(grupo) ?? recuerdo.vistos?.get(grupo);
      return {
        grupo,
        nombre: codigo ?? PARTE_DEL_MODELO,
        conCodigo: codigo !== undefined,
        enPlanchas: recuerdo.nombres.has(grupo),
        detalle: codigo === undefined ? queEs(porId.get(grupo)) : undefined,
        faltan: recuerdo.faltan?.get(grupo),
      };
    })
    .sort((a, b) => Number(b.conCodigo) - Number(a.conCodigo));
}

/** Un faltante por los grupos del modelo que lo forman: su `id` cambia con cada reporte. */
export const claveDeFaltante = (f: Pick<FaltanteVerificacion, "grupos">): string =>
  [...f.grupos].sort((a, b) => a - b).join(",");

/** Lo que falta ahora y antes no: si el único cambio fue sacar piezas, falta por eso. */
export function faltantesNuevos(antes: Verificacion | null | undefined, despues: Verificacion | null | undefined): string[] {
  if (!antes || !despues) return [];
  const habia = new Set(antes.faltantes.map(claveDeFaltante));
  return despues.faltantes.map(claveDeFaltante).filter((k) => k !== "" && !habia.has(k));
}
