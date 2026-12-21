import { describe, expect, it } from "vitest";
import { colorDePieza, getColoresDeArmado } from "@/theme/viewer-palettes";

describe("color de las piezas en el armado", () => {
  for (const tema of ["neon", "light"] as const) {
    const c = getColoresDeArmado(tema);
    it(`${tema}: por estado, lo que encaja va en verde y no en madera`, () => {
      expect(colorDePieza(c, "ok", true)).toBe(c.ok);
    });
    it(`${tema}: en MDF sólo lo que encaja queda en madera`, () => {
      expect(colorDePieza(c, "ok", false)).toBeNull();
      for (const e of ["revisar", "no_arma", "sin_verificar"] as const) {
        expect(colorDePieza(c, e, false)).toBe(c[e]);
      }
    });
    it(`${tema}: lo que nadie comprobó nunca pasa por bueno`, () => {
      expect(colorDePieza(c, null, false)).toBe(c.sin_verificar);
      expect(colorDePieza(c, null, true)).toBe(c.sin_verificar);
    });
  }
});
