import { describe, it, expect } from "vitest";
import { edgesToRings, liftOutline, liftPiece } from "@/core/assembly-lift";
import { buildSlab } from "@/core/assembly-slab";
import type { Placement } from "@/core/pipeline";
import type { NestingPanel } from "@/core/sheet-nester";

/**
 * 27/12: una fachada que apoya en columnas se veía tapada por un panel macizo con un borde en diagonal. El contorno que
 * llega del servidor está bien; el error era de cómo se rellenaba. Las ranuras de encastre llegan como líneas de corte
 * sueltas, y las que caen en el borde de una columna tocan al contorno, se salen unos centímetros, vienen repetidas (una por
 * cada pared que encastra ahí) o abiertas (el lado que falta ya es una línea del contorno).
 */
type P = [number, number];
const cadena = (...ps: P[]) =>
  ps.slice(1).map((b, i) => ({ a: { x: ps[i][0], y: ps[i][1] }, b: { x: b[0], y: b[1] }, hole: false }));
const anillo = (...ps: P[]) => cadena(...ps, ps[0]);

// Un peine de 21 × 8: una banda de 4 de alto sobre cinco columnas de 1 de ancho, cada 5.
const COLUMNAS = [0, 5, 10, 15, 20];
const PEINE = anillo(
  [0, 8], [21, 8],
  ...[...COLUMNAS].reverse().flatMap((x): P[] => (x === 0 ? [[1, 0], [0, 0]] : [[x + 1, 0], [x, 0], [x, 4], [x - 4, 4]])),
);
const AREA_PEINE = 21 * 4 + 5 * 4;

// Ranuras de 0,2 de ancho, apoyadas contra el borde derecho de dos columnas. Se salen 0,04 por el espacio de al lado.
const enColumna = (x: number): P[] => [[x + 1.04, 4], [x + 1, 4], [x + 1, 0], [x + 0.84, 0], [x + 0.84, 5], [x + 1.04, 5]];
const AREA_EN_COLUMNA = 0.16 * 4 + 0.2 * 1;
const girada = (ps: P[], n: number): P[] => [...ps.slice(n), ...ps.slice(0, n)];
const enElMedio: P[] = [[5.84, 7.8], [6.04, 7.8], [6.04, 5.2], [5.84, 5.2]];
// Con ésta sola alcanzaba para que se taparan casi todos los espacios.
const ABIERTA = cadena([1.04, 0], [1.04, 5], [0.84, 5], [0.84, 0]);
const RANURAS = [
  ...anillo(...enColumna(5)),
  ...anillo(...enColumna(15)),
  ...anillo(...girada(enColumna(5), 1)), // la misma, repetida y empezada en otro vértice
  ...anillo(...enElMedio),
  ...anillo(...girada(enColumna(5), 1)),
  ...anillo(...enElMedio),
  // Abiertas: el lado que falta es parte del contorno.
  ...cadena([12, 8], [12, 6], [12.2, 6], [12.2, 8]),
  ...ABIERTA,
];
const AREA_RANURAS = 3 * AREA_EN_COLUMNA + 0.2 * 2.6 + 0.2 * 2;

const MARCO = {
  origin: { x: 0, y: 0, z: 0 }, uAxis: { x: 1, y: 0, z: 0 }, vAxis: { x: 0, y: 1, z: 0 }, normal: { x: 0, y: 0, z: 1 },
};

const triangulos = (p: number[]) => Array.from({ length: p.length / 9 }, (_, i) => p.slice(9 * i, 9 * i + 9));
const area = (p: number[]) =>
  triangulos(p).reduce((s, [ax, ay, , bx, by, , cx, cy]) => s + Math.abs((bx - ax) * (cy - ay) - (cx - ax) * (by - ay)) / 2, 0);
/** Cuántos triángulos tapan ese punto. Una pieza bien rellenada da 1 donde hay material y 0 donde no. */
const capas = (p: number[], x: number, y: number) =>
  triangulos(p).filter(([ax, ay, , bx, by, , cx, cy]) => {
    const l = (px: number, py: number, qx: number, qy: number) => (qx - px) * (y - py) - (qy - py) * (x - px);
    const s = [l(ax, ay, bx, by), l(bx, by, cx, cy), l(cx, cy, ax, ay)];
    return s.every((v) => v > 0) || s.every((v) => v < 0);
  }).length;

describe("una pared en forma de peine, con ranuras en las columnas", () => {
  const { positions } = liftOutline(MARCO, [...PEINE, ...RANURAS]);

  it.each([["una sola ranura, abierta", ABIERTA], ["todas", RANURAS]])(
    "los espacios entre columnas quedan abiertos y las columnas, llenas: %s", (_, ranuras) => {
      const p = liftOutline(MARCO, [...PEINE, ...ranuras]).positions;
      const vanos = COLUMNAS.slice(0, -1).flatMap((x) => [1.3, 2.51, 4.7].flatMap((dx) => [0.13, 1.97, 3.71].map((y) => [x + dx, y])));
      expect(vanos.filter(([x, y]) => capas(p, x, y) > 0)).toEqual([]);
      for (const x of COLUMNAS) for (const y of [0.13, 1.97, 3.71]) expect(capas(p, x + 0.41, y)).toBe(1);
    });

  it("las ranuras se ven como huecos, también las repetidas y la que llega abierta", () => {
    expect(area(positions)).toBeCloseTo(AREA_PEINE - AREA_RANURAS, 6);
    for (const [x, y] of [[5.93, 2.03], [5.97, 4.61], [15.93, 2.03], [12.11, 7.07]]) expect(capas(positions, x, y)).toBe(0);
  });

  it("el canto sigue al contorno: ninguna diagonal", () => {
    const { walls } = buildSlab(positions, MARCO.normal, 0.2);
    for (const [ax, ay, , bx, by] of triangulos(walls)) expect(Math.min(Math.abs(ax - bx), Math.abs(ay - by))).toBeLessThan(1e-6);
  });

  it("sin ranuras, y también con el camino de la plancha", () => {
    expect(area(liftOutline(MARCO, PEINE).positions)).toBeCloseTo(AREA_PEINE, 6);
    const panel = { id: "A1", category: "wall", widthM: 0.21, heightM: 0.08, edges: [...PEINE, ...RANURAS].map((e) => ({
      ...e, a: { x: e.a.x / 100, y: e.a.y / 100 }, b: { x: e.b.x / 100, y: e.b.y / 100 } })) } as NestingPanel;
    const placement = { ...MARCO, widthM: 21, heightM: 8, mirrored: false } as Placement;
    expect(area(liftPiece(placement, panel).positions)).toBeCloseTo(AREA_PEINE - AREA_RANURAS, 4);
  });
});

describe("casos vecinos", () => {
  it("dos partes que se tocan en una esquina son material las dos, aunque una abrace a la otra", () => {
    const partes = [
      ...anillo([1, 4], [1, 1], [8, 1], [8, 4]),
      ...anillo([1, 0], [1, 1], [0.9, 1], [0.9, 4.1], [8.1, 4.1], [8.1, 0], [9, 0], [9, 5], [0, 5], [0, 0]),
    ];
    const { positions } = liftOutline(MARCO, partes);
    expect(area(positions)).toBeCloseTo(21 + (1 * 1 + 0.9 * 3.1 + 9 * 0.9 + 0.9 * 4.1), 6);
    expect(capas(positions, 2.03, 2.51)).toBe(1);
  });

  it("una ventana pegada a una ranura", () => {
    const ventana = anillo([2, 2], [4, 2], [4, 3], [2, 3]).map((e) => ({ ...e, hole: true }));
    const { positions } = liftOutline(MARCO, [...anillo([0, 0], [10, 0], [10, 5], [0, 5]), ...ventana, ...anillo([4, 1], [4.2, 1], [4.2, 4], [4, 4])]);
    expect(area(positions)).toBeCloseTo(50 - 2 - 0.6, 6);
  });

  it("los anillos se arman en el orden en que llegan, aunque compartan vértices", () => {
    const { outer } = edgesToRings([...PEINE, ...RANURAS]);
    expect(outer.map((r) => r.length)).toEqual([20, 6, 6, 6, 4, 6, 4, 4, 4]);
  });
});
