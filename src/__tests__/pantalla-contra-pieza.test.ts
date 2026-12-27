import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";
import { liftOutline } from "@/core/assembly-lift";
import malas from "./fixtures/piezas-que-se-dibujaban-mal.json";

/**
 * Lo que se dibuja tiene que ser la pieza: ni material de más ni de menos. El material lo da el servidor: el contorno menos
 * huecos y ranuras.
 *
 * Acá van cuatro piezas del corpus que se dibujaban mal (27/12), sin redondear: con seis decimales alguna
 * dejaba de fallar. Para controlar todos los modelos, con el repo del backend:
 *   python3 herramientas/piezas_para_pantalla.py CARPETA
 *   PIEZAS_DIR=CARPETA npx vitest run src/__tests__/pantalla-contra-pieza.test.ts
 */
type Arista = { a: { x: number; y: number }; b: { x: number; y: number }; hole: boolean };
const MARCO = { origin: { x: 0, y: 0, z: 0 }, uAxis: { x: 1, y: 0, z: 0 }, vAxis: { x: 0, y: 1, z: 0 } };

const adentro = (x: number, y: number, anillos: number[][][]) => {
  let si = false;
  for (const r of anillos) {
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      if (r[i][1] > y !== r[j][1] > y && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) si = !si;
    }
  }
  return si;
};

/** Cuánto se dibuja y cuánto de eso cae fuera del material: con el área sola no se vería una pieza bien medida y corrida de lugar. */
function dibujada(outline: Arista[], material: number[][][]): { area: number; afuera: number } {
  const p = liftOutline(MARCO, outline).positions;
  let area = 0;
  let afuera = 0;
  for (let i = 0; i < p.length; i += 9) {
    const [ax, ay, , bx, by, , cx, cy] = p.slice(i, i + 9);
    const s = Math.abs((bx - ax) * (cy - ay) - (cx - ax) * (by - ay)) / 2;
    area += s;
    // El centro y tres puntos cerca de las esquinas.
    const puntos = [[1, 1, 1], [8, 1, 1], [1, 8, 1], [1, 1, 8]].map(([u, v, w]) =>
      [(u * ax + v * bx + w * cx) / (u + v + w), (u * ay + v * by + w * cy) / (u + v + w)]);
    if (!puntos.every(([x, y]) => adentro(x, y, material))) afuera += s;
  }
  return { area, afuera };
}

// El servidor no cuenta las migas que caen al cortar (menos que un cuadrado de una placa): de ahí la tolerancia.
function queTieneMal(outline: Arista[], material: number[][][], m2: number): string | null {
  const { area, afuera } = dibujada(outline, material);
  const t = Math.max(0.05, 0.01 * m2);
  if (Math.abs(area - m2) > t) return `dibuja ${area.toFixed(1)} m² de ${m2.toFixed(1)}`;
  return afuera > t ? `${afuera.toFixed(1)} m² dibujados donde la pieza no tiene material` : null;
}

describe("la pantalla contra la pieza", () => {
  it.each(malas.map((m) => [m.caso, m] as const))("%s", (_, m) => {
    const outline = m.outline.map(([ax, ay, bx, by, h]) => ({ a: { x: ax, y: ay }, b: { x: bx, y: by }, hole: h === 1 }));
    expect(queTieneMal(outline, m.material, m.area_material)).toBeNull();
  });

  const dir = process.env.PIEZAS_DIR;
  it.skipIf(!dir)("todos los modelos de PIEZAS_DIR", () => {
    expect(existsSync(dir!)).toBe(true);
    const mal: string[] = [];
    let n = 0;
    for (const f of readdirSync(dir!).filter((x) => x.endsWith(".json"))) {
      const piezas = JSON.parse(readFileSync(join(dir!, f), "utf8")) as Record<string, { panel_id: string; outline: Arista[]; area_material: number; material: number[][][] }>;
      for (const p of Object.values(piezas)) {
        n += 1;
        const que = queTieneMal(p.outline, p.material, p.area_material);
        if (que) mal.push(`${f} ${p.panel_id}: ${que}`);
      }
    }
    console.log(`${n} piezas comparadas, ${mal.length} mal dibujadas`);
    expect(n).toBeGreaterThan(0);
    expect(mal).toEqual([]);
  }, 120_000);
});
