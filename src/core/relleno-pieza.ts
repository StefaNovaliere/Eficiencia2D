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
