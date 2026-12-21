/**
 * Relleno de una pieza en la plancha: las aristas que el láser corta, encadenadas en
 * contornos cerrados, para pintarla como material con sus huecos a la vista (relleno
 * par-impar). Un hueco que se marca o no sale NO es un hueco: ahí queda placa.
 */
import type { TrazoPlancha } from "./plancha-edicion";

type Punto = { x: number; y: number };

const clave = (p: Punto) => `${Math.round(p.x * 1e5)},${Math.round(p.y * 1e5)}`;

const seCorta = (t: TrazoPlancha, piezaGrabada: boolean) =>
  !t.esMarca &&
  !t.arista.flex &&
  (t.arista.operacion ? t.arista.operacion === "cortar" : !(piezaGrabada && t.arista.hole));

/**
 * `null` si los cortes no cierran ningún contorno: quien dibuja usa entonces la caja de la
 * pieza. Los cortes sueltos (un tajo que no encierra nada) no cuentan.
 */
export function contornosDePieza(trazos: TrazoPlancha[], piezaGrabada = false): Punto[][] | null {
  const vecinos = new Map<string, Array<{ i: number; hasta: string }>>();
  const puntos = new Map<string, Punto>();
  const usada: boolean[] = [];
  const sumar = (de: string, a: string, i: number) => {
    const l = vecinos.get(de);
    if (l) l.push({ i, hasta: a });
    else vecinos.set(de, [{ i, hasta: a }]);
  };
  trazos.forEach((t, i) => {
    const a = clave(t.a);
    const b = clave(t.b);
    usada[i] = !seCorta(t, piezaGrabada) || a === b;
    if (usada[i]) return;
    puntos.set(a, t.a);
    puntos.set(b, t.b);
    sumar(a, b, i);
    sumar(b, a, i);
  });

  const libres = (k: string) => (vecinos.get(k) ?? []).filter((v) => !usada[v.i]);
  // Podar las puntas sueltas.
  const pendientes = [...puntos.keys()];
  while (pendientes.length > 0) {
    const l = libres(pendientes.pop()!);
    if (l.length !== 1) continue;
    usada[l[0].i] = true;
    pendientes.push(l[0].hasta);
  }

  const contornos: Punto[][] = [];
  for (const inicio of puntos.keys()) {
    for (let l = libres(inicio); l.length > 0; l = libres(inicio)) {
      const c: Punto[] = [puntos.get(inicio)!];
      let k = inicio;
      let paso: { i: number; hasta: string } | undefined = l[0];
      while (paso) {
        usada[paso.i] = true;
        k = paso.hasta;
        if (k === inicio) break;
        c.push(puntos.get(k)!);
        paso = libres(k)[0];
      }
      if (k === inicio && c.length >= 3) contornos.push(c);
    }
  }
  return contornos.length > 0 ? contornos : null;
}

/** Paso de la cuadrícula en centímetros, para que las líneas finas queden a 14 px o más. */
export function pasoDeCuadriculaCm(pxPorMetro: number): number {
  for (const cm of [1, 2, 5, 10, 20, 50]) if ((cm / 100) * pxPorMetro >= 14) return cm;
  return 100;
}

/** Si el punto cae en material (par-impar) y a qué distancia está del corte más cercano. */
function holgura(p: Punto, contornos: Punto[][]): number {
  let adentro = false;
  let d2 = Infinity;
  for (const c of contornos) {
    for (let i = 0, j = c.length - 1; i < c.length; j = i++) {
      const a = c[j];
      const b = c[i];
      if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) adentro = !adentro;
      const l2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
      const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / l2)) : 0;
      d2 = Math.min(d2, (p.x - a.x - t * (b.x - a.x)) ** 2 + (p.y - a.y - t * (b.y - a.y)) ** 2);
    }
  }
  return adentro ? Math.sqrt(d2) : -1;
}

/**
 * Dónde escribir el nombre: sobre material, lejos de los cortes y, a igual lugar, cerca del
 * centro. Escrito en el centro caía adentro de una ventana y no se leía.
 */
export function lugarDelNombre(contornos: Punto[][], caja: { x: number; y: number; w: number; h: number }): Punto {
  const centro = { x: caja.x + caja.w / 2, y: caja.y + caja.h / 2 };
  const N = 12;
  let mejor = centro;
  let puntaje = -Infinity;
  for (let i = 0; i <= N; i++) {
    for (let j = 0; j <= N; j++) {
      const p = { x: caja.x + (caja.w * (i || 0.5)) / (N + 0.5), y: caja.y + (caja.h * (j || 0.5)) / (N + 0.5) };
      const h = holgura(p, contornos);
      if (h < 0) continue;
      const v = h - 0.08 * Math.hypot(p.x - centro.x, p.y - centro.y);
      if (v > puntaje) [mejor, puntaje] = [p, v];
    }
  }
  return mejor;
}
