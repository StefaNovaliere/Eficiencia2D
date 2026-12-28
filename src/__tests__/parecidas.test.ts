import { describe, expect, it } from "vitest";
import { ladosDePieza, nombresDistintos, piezasParecidas } from "@/core/parecidas";
import { getEffectiveCategory } from "@/core/discard-by-area";
import type { FaceCategory, GeometryGroup } from "@/core/group-classifier";
import type { Face3D } from "@/core/types";

const caras: Face3D[] = [];
const piezas: GeometryGroup[] = [];
/** Una placa de `ancho` × `alto` girada en planta; `area` para una con ventanas; partida en triángulos o no. */
function pieza(ancho: number, alto: number, o: { grados?: number; category?: FaceCategory; area?: number; triangulos?: boolean } = {}) {
  const t = ((o.grados ?? 0) * Math.PI) / 180;
  const n = { x: -Math.sin(t), y: 0, z: Math.cos(t) };
  const p = (u: number, y: number) => ({ x: 7 + u * Math.cos(t), y, z: 3 + u * Math.sin(t) });
  const [a, b, c, d] = [p(0, 0), p(ancho, 0), p(ancho, alto), p(0, alto)];
  const suyas = (o.triangulos ? [[a, b, c], [a, c, d]] : [[a, b, c, d]]).map((vertices) => ({ vertices, normal: n, innerLoops: [] }));
  const g = {
    id: piezas.length + 1,
    category: o.category ?? "wall",
    faceIndices: suyas.map((_, i) => caras.length + i),
    totalArea: o.area ?? ancho * alto,
    representativeNormal: n,
  } as GeometryGroup;
  caras.push(...suyas);
  piezas.push(g);
  return g.id;
}

const lama = pieza(0.75, 10.45);
const girada = pieza(0.75, 10.45, { grados: 37 });
const triangulada = pieza(0.75, 10.45, { triangulos: true });
const casi = pieza(0.76, 10.2);
const corta = pieza(0.75, 6.8);
const ancha = pieza(0.9, 10.45);
const conVentanas = pieza(0.75, 10.45, { area: 5 });
const piso = pieza(0.75, 10.45, { category: "floor" });
const descartada = pieza(0.75, 10.45, { category: "discard" });

const parecidas = (id: number, o?: Map<number, FaceCategory>) =>
  piezasParecidas(caras, piezas, piezas[id - 1], o).map((g) => g.id);

describe("piezas parecidas", () => {
  it("misma clase y casi la misma medida, mire para donde mire y como sea que venga dibujada", () => {
    expect(parecidas(lama)).toEqual([girada, triangulada, casi]);
    expect(parecidas(girada)).toEqual([lama, triangulada, casi]);
  });

  it("no junta otro largo, otro ancho, una con ventanas ni otra clase", () => {
    for (const id of [corta, ancha, conVentanas, piso]) expect(parecidas(id)).toEqual([]);
  });

  it("cuenta la clase de hoy: las sacadas a mano se parecen a las descartadas", () => {
    expect(parecidas(lama, new Map([[girada, "discard" as const]]))).toEqual([triangulada, casi]);
    expect(parecidas(descartada, new Map([[girada, "discard" as const]]))).toEqual([girada]);
    expect(getEffectiveCategory(piezas[descartada - 1], new Map([[descartada, "wall" as const]]))).toBe("wall");
  });

  it("en una tira angosta la tolerancia es de 2 cm, no el 5 %", () => {
    const fina = pieza(0.05, 3);
    const otra = pieza(0.053, 3);
    const doble = pieza(0.1, 3);
    expect(parecidas(fina)).toEqual([otra]);
    expect(parecidas(doble)).toEqual([]);
  });

  it("mide los lados en el plano de la pieza", () => {
    const [largo, ancho, grueso] = ladosDePieza(caras, piezas[girada - 1])!;
    expect([largo, ancho, grueso].map((x) => +x.toFixed(3))).toEqual([10.45, 0.75, 0]);
  });
});

describe("las que no se llaman como el resto", () => {
  const lamas = ["Pared - Oeste #53", "Pared - Este #57", "Pared - Oeste #61", "Pared - Este #71"];
  it("tres pedazos entre las lamas se marcan; el número y la orientación no cuentan", () => {
    expect([...nombresDistintos([...lamas, "Pared - Este #5 (4/4)", "Pared - Este #45 (4/4)", "Pared - Este #6 (4/4)"])]).toEqual([4, 5, 6]);
    expect(nombresDistintos(lamas).size).toBe(0);
  });
  it("sin una mayoría clara no se marca ninguna", () => {
    expect(nombresDistintos(["Pared #1", "Losa #2"]).size).toBe(0);
    expect(nombresDistintos(["Pared #1", "Losa #2", "Techo #3"]).size).toBe(0);
  });
});
