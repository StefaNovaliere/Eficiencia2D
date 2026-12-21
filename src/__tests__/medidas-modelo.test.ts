import { describe, it, expect } from "vitest";
import {
  medidaSospechosa,
  medidasDelEdificio,
  textoMedidasEdificio,
  textoMedidasMaqueta,
  unidadDetectada,
} from "@/core/medidas-modelo";
import type { Face3D } from "@/core/types";

const cara = (pts: [number, number, number][]): Face3D => ({
  vertices: pts.map(([x, y, z]) => ({ x, y, z })),
  normal: { x: 0, y: 0, z: 1 },
  innerLoops: [],
});

describe("medidas del edificio (para confirmar la unidad, B1)", () => {
  const caras = [cara([[0, 0, 0], [12, 0, 0], [12, 6, 0]]), cara([[0, 0, 8], [0, 6, 8], [1, 0, 0]])];

  it("planta (mayor × menor) y alto según el eje vertical", () => {
    expect(medidasDelEdificio(caras, "Y")).toEqual({ planta: [12, 8], alto: 6 });
    expect(medidasDelEdificio(caras, "Z")).toEqual({ planta: [12, 6], alto: 8 });
    expect(medidasDelEdificio([], "Y")).toBeNull();
  });

  it("textos del edificio y de la maqueta a escala", () => {
    const m = { planta: [12, 8] as [number, number], alto: 6 };
    expect(textoMedidasEdificio(m)).toBe("12 × 8 m de planta y 6 m de alto");
    expect(textoMedidasMaqueta(m, 50)).toBe("24 × 16 cm de planta y 12 cm de alto");
    expect(textoMedidasMaqueta(m, 100)).toBe("12 × 8 cm de planta y 6 cm de alto");
  });
});

describe("unidad que dedujo el backend", () => {
  it("lee el aviso de escalado del backend", () => {
    expect(unidadDetectada([])).toBe("metros");
    expect(unidadDetectada(["OBJ escalado x0.01 (heurística de unidades a metros)."])).toBe("centimetros");
    expect(unidadDetectada(["otro", "OBJ escalado x0.001 (heurística de unidades a metros)."])).toBe("milimetros");
    expect(unidadDetectada(["OBJ escalado x0.000312 (heurística de unidades a metros)."])).toBe("ajustada");
    expect(unidadDetectada(undefined)).toBe("metros");
  });
});

describe("medida de control (E2)", () => {
  it("avisa si el edificio da absurdo o la unidad no se reconoció", () => {
    expect(medidaSospechosa({ planta: [38.8, 39], alto: 20 }, "metros")).toBe(false);
    expect(medidaSospechosa({ planta: [0.04, 0.03], alto: 0.02 }, "metros")).toBe(true); // 4 cm
    expect(medidaSospechosa({ planta: [3000, 2000], alto: 10 }, "metros")).toBe(true); // 3 km
    expect(medidaSospechosa({ planta: [20, 12], alto: 8 }, "ajustada")).toBe(true);
  });

  it("coma decimal en los números", () => {
    const m = { planta: [38.84, 12.5] as [number, number], alto: 7.26 };
    expect(textoMedidasEdificio(m)).toBe("38,8 × 12,5 m de planta y 7,3 m de alto");
    expect(textoMedidasMaqueta(m, 100)).toBe("38,8 × 12,5 cm de planta y 7,3 cm de alto");
  });
});
