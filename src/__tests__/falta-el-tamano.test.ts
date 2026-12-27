import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { faltaElTamano } from "@/core/medidas-modelo";

const u = (extra: object) => ({
  unidad: { unidad: "cm", dudosa: false, elegida: false, largoM: 9.3, opciones: [{ unidad: "cm", nombre: "centímetros", largoM: 9.3 }], ...extra },
});

describe("cuánto mide el edificio se contesta siempre (contrato §7.17, 27/12)", () => {
  it("falta hasta que la persona contesta, esté o no seguro el backend", () => {
    expect(faltaElTamano(u({}))).toBe(true);
    expect(faltaElTamano(u({ dudosa: true }))).toBe(true);
    expect(faltaElTamano(u({ elegida: true }))).toBe(false);
  });

  it("si ninguna medida es posible, tampoco se sigue", () => {
    expect(faltaElTamano(u({ dudosa: true, unidad: null, opciones: [] }))).toBe(true);
  });

  it("un .stl o un backend anterior no traen la unidad: no hay qué preguntar", () => {
    expect(faltaElTamano({ unidad: null })).toBe(false);
    expect(faltaElTamano({})).toBe(false);
    expect(faltaElTamano(null)).toBe(false);
  });

  it.each(["review", "nesting", "payment"])("a /%s no se entra sin contestar", (pagina) => {
    expect(readFileSync(`src/app/${pagina}/page.tsx`, "utf8")).toMatch(/faltaElTamano\(phase1Result\)\)+\s*\{?\s*router\.replace\("\/home"\)/);
  });
});
