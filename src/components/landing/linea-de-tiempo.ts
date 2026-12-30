// La línea de tiempo de la portada. `t` es el número de sección: 0 el inicio, 1 «Subís tu modelo»… 7 «Y encaja»; 2,5 es a mitad de camino.

export const lim = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const suave = (x: number) => {
  const k = lim(x);
  return k * k * (3 - 2 * k);
};
/** 0 antes de `a`, 1 después de `b`, suave en el medio. */
export const entre = (t: number, a: number, b: number) => suave((t - a) / (b - a));

/** En qué punto del recorrido está la página. `altos`: dónde empieza cada sección y, al final, dónde termina la última. */
export function puntoDelRecorrido(y: number, altos: number[]): number {
  const n = altos.length - 1;
  let i = 0;
  while (i < n - 1 && y >= altos[i + 1]) i++;
  return i + lim((y - altos[i]) / (altos[i + 1] - altos[i] || 1));
}

/** Los pasos de arriba, con los mismos nombres que en la app: a qué sección llevan y entre qué puntos se encienden. */
export const PASOS = [
  { id: "subir", nombre: "Subir", de: 0.5, a: 1.5 },
  { id: "revisar", nombre: "Revisar y armar", de: 1.5, a: 3.66 },
  { id: "planchas", nombre: "Planchas", de: 3.66, a: 4.6 },
  { id: "descarga", nombre: "Descarga", de: 4.6, a: 5.5 },
  { id: "maqueta", nombre: "Tu maqueta", de: 5.5, a: 7.1 },
] as const;

export const encendido = (t: number, i: number) => lim((t - PASOS[i].de) / (PASOS[i].a - PASOS[i].de));

/** Una toma de la cámara: [t, giro°, altura°, distancia, mira x, mira y, mira z]. */
export type Toma = [number, number, number, number, number, number, number];

export function tomas(esquina: { x: number; y: number; z: number }, plancha: { x: number; z: number }): Toma[] {
  const { x: ex, y: ey, z: ez } = esquina, { x: px, z: pz } = plancha;
  return [
    [0, -38, 24, 91, 0, 7, 0], [0.55, -34, 26, 91, 0, 7, 0], [1.1, -28, 25, 89, 0, 7, 0],
    [2, -46, 17, 128, 0, 17, 0], [2.36, -52, 17, 128, 0, 17, 0],
    [2.92, -66, 9, 44, ex, ey - 1, ez - 2], [3.17, -62, 9, 44, ex, ey - 1, ez - 2],
    [3.36, -40, 30, 96, 0, 7.5, 0], [3.52, -34, 32, 100, 0, 7.5, 0],
    [3.9, -2, 60, 208, px - 3, 0, pz + 2], [4.5, 0, 62, 202, px - 3, 0, pz + 2],
    [4.95, 2, 52, 198, px - 5, 0, pz + 2], [5.36, 4, 50, 196, px - 5, 0, pz + 2],
    [5.72, -16, 38, 172, 28, 4, -20], [6.02, -40, 48, 94, 0, 4, 0], [6.36, -50, 46, 92, 0, 4, 0],
    [6.95, -38, 23, 95, 0, 7, 0], [8, -46, 21, 93, 0, 7, 0],
  ];
}

export function tomaEn(t: number, lista: Toma[]): Toma {
  let i = 0;
  while (i < lista.length - 2 && t > lista[i + 1][0]) i++;
  const a = lista[i], b = lista[i + 1], k = suave((t - a[0]) / (b[0] - a[0]));
  return a.map((x, j) => x + (b[j] - x) * k) as Toma;
}
