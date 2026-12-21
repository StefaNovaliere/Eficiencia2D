import { describe, it, expect } from "vitest";
import { normalizePlan, normalizePlanesList } from "@/services/planes";

describe("normalizePlan", () => {
  it("acepta snake_case del backend y aplica defaults", () => {
    const plan = normalizePlan({
      id: "pro",
      nombre: "Pro",
      precio_mensual: 8000,
      features: ["a", "b"],
      recomendado: true,
    });
    expect(plan).not.toBeNull();
    expect(plan!.moneda).toBe("ARS");
    expect(plan!.periodo).toBe("mes");
    expect(plan!.destacado).toBe(true);
    expect(plan!.features).toEqual(["a", "b"]);
  });

  it("descarta entradas sin id o sin nombre", () => {
    expect(normalizePlan({ nombre: "x" })).toBeNull();
    expect(normalizePlan({ id: "x", nombre: "" })).toBeNull();
    expect(normalizePlan(null)).toBeNull();
  });
});

describe("normalizePlanesList", () => {
  it("ordena por `orden` y tolera envoltorios {planes|items|data}", () => {
    const list = normalizePlanesList({
      planes: [
        { id: "b", nombre: "B", orden: 2 },
        { id: "a", nombre: "A", orden: 1 },
      ],
    });
    expect(list.map((p) => p.id)).toEqual(["a", "b"]);
  });

  it("devuelve [] para formas inesperadas", () => {
    expect(normalizePlanesList(null)).toEqual([]);
    expect(normalizePlanesList({ nope: 1 })).toEqual([]);
  });
});
