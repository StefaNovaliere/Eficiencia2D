// ============================================================================
// Qué cosa del reporte es cuál, contada una sola vez. Lo usan «Primero, esto»
// (`lo-importante`) y el veredicto (`revision-resumen`): si cada uno contara por
// su lado, las pantallas darían números distintos.
// ============================================================================

import { agruparAvisos } from "./avisos-agrupados";
import {
  problemasSinNudo,
  type AvisoDelModelo,
  type FaltanteVerificacion,
  type HuecoVerificacion,
  type NudoVerificacion,
  type ProblemaVerificacion,
  type Verificacion,
} from "./verificacion";

export type Lugar = NudoVerificacion | ProblemaVerificacion;

/** Un aviso del modelo impide armar si el backend lo deja en `no_arma` (el veredicto sale de ahí). */
export function avisoImpide(a: Pick<AvisoDelModelo, "estado">): boolean {
  return a.estado === "no_arma";
}

/** Un error comprobado del modelo que hay que corregir antes de cortar: va en «Primero, esto». */
export function avisoGrave(a: AvisoDelModelo): boolean {
  return avisoImpide(a) || (a.comprobado && a.gravedad === "impide");
}

/**
 * Los avisos menores, en los grupos en que se listan abajo: lo que no está en «Primero, esto».
 * El número de arriba (`avisosMenores`) sale de acá, así que es el que se puede contar.
 */
export function gruposMenores(v: Verificacion): {
  modelo: AvisoDelModelo[];
  dudosos: AvisoDelModelo[];
  terminaciones: Verificacion["terminaciones"];
} {
  const leves = v.avisosDelModelo.filter((a) => !avisoGrave(a));
  return {
    modelo: leves.filter((a) => a.comprobado),
    dudosos: leves.filter((a) => !a.comprobado),
    terminaciones: v.terminaciones,
  };
}

/** Los avisos que no cambian si se puede cortar: los del modelo que no son graves y los de terminación. */
export function avisosMenores(v: Verificacion): { modelo: number; terminacion: number } {
  const g = gruposMenores(v);
  return {
    modelo: agruparAvisos(g.modelo).length + agruparAvisos(g.dudosos).length,
    terminacion: g.terminaciones.length,
  };
}

/**
 * Huecos que no repiten un lugar ya listado (§2.6 y §2.2): un hueco entre dos
 * piezas que ya figuran juntas en un nudo es la MISMA cosa contada dos veces.
 */
export function huecosSinRepetir(v: Verificacion): HuecoVerificacion[] {
  const nudos = v.nudos.map((n) => new Set(n.grupos));
  return v.huecos.filter(
    (h) => h.grupos.length === 0 || !nudos.some((g) => h.grupos.every((x) => g.has(x))),
  );
}

/** Lo que se lista como lugar que no arma: nudos y problemas sueltos en `no_arma`. */
export function lugaresNoArma(v: Verificacion): Lugar[] {
  return [...v.nudos, ...problemasSinNudo(v)].filter((x) => x.estado === "no_arma");
}

/**
 * §7.23: los faltantes que ya se cuentan como "falta un pedazo de pared entre A y B": es la
 * misma cosa, no dos.
 */
export function pedazosYaListados(v: Verificacion): Set<number> {
  return new Set(
    [...v.nudos, ...problemasSinNudo(v)].map((x) => x.pedazoQueFalta).filter((id): id is number => id != null),
  );
}

/** Las partes que faltan y no se dijeron ya como un piso, una pared o un pedazo de pared. */
export function faltantesSinDecir(v: Verificacion): FaltanteVerificacion[] {
  const yaDichos = new Set([...v.loQueFalta.flatMap((x) => x.faltantes), ...pedazosYaListados(v)]);
  return v.faltantes.filter((f) => !yaDichos.has(f.id));
}
