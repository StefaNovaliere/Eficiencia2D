/**
 * Qué muestra el visor del modo Armado: la maqueta terminada, un paso del
 * armado o un lugar elegido en la lista (un hueco, una unión, una pieza).
 *
 * Regla (prueba de herramientas, A1/A2): elegir un lugar estando en el paso a
 * paso muestra el lugar y deja el paso a paso EN PAUSA (con "Volver al paso
 * N"); entrar al paso a paso, avanzar, retroceder o mover la barra SALE del
 * lugar y muestra el paso. "Ver terminada" muestra siempre la maqueta entera.
 */

export interface EstadoPasoAPaso {
  /** El paso a paso está empezado (aunque esté en pausa por un lugar). */
  activo: boolean;
  /** Índice del paso (0 = primero). */
  paso: number;
}

export type ModoVisorArmado = "terminada" | "paso" | "lugar" | "lugar_en_pausa";

export function modoVisorArmado(p: EstadoPasoAPaso, hayLugar: boolean): ModoVisorArmado {
  if (hayLugar) return p.activo ? "lugar_en_pausa" : "lugar";
  return p.activo ? "paso" : "terminada";
}

/** Hasta qué paso se dibuja: con un lugar o terminada, la maqueta entera. */
export function pasoDibujado(p: EstadoPasoAPaso, hayLugar: boolean, totalPasos: number): number {
  const ultimo = Math.max(totalPasos - 1, 0);
  return modoVisorArmado(p, hayLugar) === "paso" ? Math.min(Math.max(p.paso, 0), ultimo) : ultimo;
}

/**
 * Ir a un paso (Empezar, Anterior, Siguiente, la barra, "Volver al paso N").
 * Devuelve el estado nuevo y si hay que salir del lugar elegido.
 */
export function irAlPaso(
  paso: number,
  totalPasos: number,
  hayLugar: boolean,
): { estado: EstadoPasoAPaso; salirDelLugar: boolean } {
  const ultimo = Math.max(totalPasos - 1, 0);
  return {
    estado: { activo: true, paso: Math.min(Math.max(paso, 0), ultimo) },
    salirDelLugar: hayLugar,
  };
}

/** "Ver terminada": fuera del paso a paso y fuera de cualquier lugar. */
export function verTerminada(p: EstadoPasoAPaso, hayLugar: boolean): {
  estado: EstadoPasoAPaso;
  salirDelLugar: boolean;
} {
  return { estado: { activo: false, paso: p.paso }, salirDelLugar: hayLugar };
}

/**
 * Un toque es un clic si el puntero casi no se movió entre que se apretó y se
 * soltó (en px). Un arrastre para girar no elige nada.
 */
export const UMBRAL_CLIC_PX = 4;
export function esClicSinArrastre(delta: number | null | undefined): boolean {
  return delta == null || delta <= UMBRAL_CLIC_PX;
}

/**
 * Elegir una pieza (en la lista o en el visor): el segundo toque sobre la misma
 * la deselecciona.
 */
export function alternarPieza(actual: string | null, tocada: string | null): string | null {
  if (!tocada) return null;
  return actual === tocada ? null : tocada;
}

/**
 * El lugar y la pieza elegidos se excluyen: lo que se toca último manda. Con
 * un lugar elegido no hay pieza; con una pieza elegida no hay lugar.
 */
export function focoDelArmado<T>(lugar: T | null, pieza: T | null): T | null {
  return lugar ?? pieza;
}
