import type { AvisoDelModelo } from "./verificacion";

/**
 * El mismo defecto entre los mismos objetos, contado una vez (27/12): en un modelo con un solo
 * objeto, 100 renglones iguales de "House y House se pisan" tapaban lo importante.
 */
export interface GrupoDeAvisos {
  clave: string;
  /** Del más grande al más chico. No se pierde ninguno. */
  avisos: AvisoDelModelo[];
  peor: AvisoDelModelo;
  /** En cuántos lugares está, contando los que cada aviso ya traía repetidos. */
  lugares: number;
  titulo: string;
}

const nf = (n: number, dec = 1) => n.toLocaleString("es-AR", { maximumFractionDigits: dec });

const magnitud = (a: AvisoDelModelo) => a.medidaM ?? a.medidaGrados ?? 0;

/** "4 cm" o "2,5°"; `null` si el aviso no trae medida. */
export function medidaCorta(a: Pick<AvisoDelModelo, "medidaM" | "medidaGrados">): string | null {
  if (a.medidaM != null && a.medidaM > 0) return `${nf(a.medidaM * 100)} cm`;
  if (a.medidaGrados != null && a.medidaGrados > 0) return `${nf(a.medidaGrados, 2)}°`;
  return null;
}

/** Lo que impide armar y lo que no está comprobado nunca se mezclan con lo demás. */
const claveDe = (a: AvisoDelModelo) =>
  JSON.stringify([a.tipo, [...new Set(a.objetos)].sort(), a.estado, a.gravedad, a.comprobado]);

export function agruparAvisos(avisos: readonly AvisoDelModelo[]): GrupoDeAvisos[] {
  const por = new Map<string, AvisoDelModelo[]>();
  for (const a of avisos) {
    // Sin nombre de objeto no se sabe si son los mismos: cada uno queda solo.
    const clave = a.objetos.length > 0 ? claveDe(a) : `solo:${a.id}`;
    por.set(clave, [...(por.get(clave) ?? []), a]);
  }
  return [...por].map(([clave, xs]) => {
    const orden = [...xs].sort((a, b) => magnitud(b) - magnitud(a));
    const lugares = xs.reduce((n, a) => n + Math.max(1, a.lugares.length), 0);
    return { clave, avisos: orden, peor: orden[0], lugares, titulo: tituloDe(orden, lugares) };
  });
}

function tituloDe(orden: AvisoDelModelo[], lugares: number): string {
  const peor = orden[0].titulo;
  if (orden.length === 1) return peor;
  const medidas = orden.slice(1).map(medidaCorta).filter((m): m is string => m !== null);
  const [grande, chica] = [medidas[0], medidas[medidas.length - 1]];
  const rango =
    medidas.length === 0
      ? ""
      : grande === chica
        ? ` (${grande})`
        : ` (de ${chica.replace(/ cm$|°$/, "")} a ${grande})`;
  const otros = lugares - 1;
  return `${peor.replace(/\.$/, "")}, y en ${otros === 1 ? "otro lugar" : `otros ${otros} lugares`}${rango}`;
}

/** "40,1 cm · 6,5 cm · 4 cm (87 veces)", del más grande al más chico. */
export function medidasDelGrupo(g: GrupoDeAvisos): string | null {
  const veces = new Map<string, number>();
  for (const a of g.avisos) {
    const m = medidaCorta(a);
    if (m) veces.set(m, (veces.get(m) ?? 0) + Math.max(1, a.lugares.length));
  }
  if (veces.size === 0) return null;
  return [...veces].map(([m, n]) => (n === 1 ? m : `${m} (${n} veces)`)).join(" · ");
}
