import { describe, expect, it } from "vitest";
import { contornosDePieza, lugarDelNombre, pasoDeCuadriculaCm } from "@/core/relleno-pieza";
import type { TrazoPlancha } from "@/core/plancha-edicion";

const cuadro = (x: number, y: number, l: number, arista: object = { operacion: "cortar" }) => {
  const p = [[x, y], [x + l, y], [x + l, y + l], [x, y + l]].map(([a, b]) => ({ x: a, y: b }));
  return p.map((a, i) => ({ a, b: p[(i + 1) % 4], arista, esMarca: false }) as unknown as TrazoPlancha);
};

describe("contornosDePieza", () => {
  it("contorno y hueco que se corta: dos contornos, aunque las aristas vengan salteadas", () => {
    const t = [...cuadro(0, 0, 1), ...cuadro(0.3, 0.3, 0.2)];
    expect(contornosDePieza([t[3], t[6], t[0], t[2], t[5], t[1], t[7], t[4]])).toHaveLength(2);
  });

  it("un hueco que se marca o no sale no saca material", () => {
    for (const operacion of ["marcar", "omitir"]) {
      expect(contornosDePieza([...cuadro(0, 0, 1), ...cuadro(0.3, 0.3, 0.2, { operacion })])).toHaveLength(1);
    }
  });

  it("un tajo suelto no rompe el contorno, y sin contorno cerrado devuelve null", () => {
    const tajo = { a: { x: 0, y: 0 }, b: { x: 0.2, y: 0.2 }, arista: { operacion: "cortar" }, esMarca: false } as unknown as TrazoPlancha;
    expect(contornosDePieza([...cuadro(0, 0, 1), tajo])?.[0]).toHaveLength(4);
    expect(contornosDePieza([tajo])).toBeNull();
    expect(contornosDePieza(cuadro(0, 0, 1).slice(0, 3))).toBeNull();
  });
});

it("la cuadrícula mide centímetros de verdad y se abre al alejarse", () => {
  expect(pasoDeCuadriculaCm(1400)).toBe(1);
  expect(pasoDeCuadriculaCm(600)).toBe(5);
  expect(pasoDeCuadriculaCm(100)).toBe(20);
});

it("el nombre se escribe sobre material, no adentro de la ventana del centro", () => {
  const p = lugarDelNombre(contornosDePieza([...cuadro(0, 0, 1), ...cuadro(0.3, 0.3, 0.4)])!, { x: 0, y: 0, w: 1, h: 1 });
  expect(p.x > 0.3 && p.x < 0.7 && p.y > 0.3 && p.y < 0.7).toBe(false);
  expect(Math.min(p.x, p.y, 1 - p.x, 1 - p.y)).toBeGreaterThan(0.05);
});
