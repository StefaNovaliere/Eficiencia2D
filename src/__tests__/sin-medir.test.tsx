import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import VerificacionPanel, { explicacionVeredicto } from "@/components/VerificacionPanel";
import { parseVerificacion } from "@/core/verificacion";
import casa from "./fixtures/verificacion-casa-independiente-100.json";

// ENTREGA_FRONT §6.18 / CONTRATO §2.11. El corpus hoy no produce `sin_medir`:
// se agrega a un reporte real "listo" (modelos_independientes/Casa a 1:100),
// con el texto del ejemplo del contrato.

afterEach(cleanup);

const texto =
  "No pudimos medir si alguna pieza agrega material que el modelo no tiene: revisalo antes de cortar.";

describe("§6.18 sin_medir", () => {
  it("sin la clave, nada cambia", () => {
    const v = parseVerificacion(casa)!;
    expect(v.veredicto).toBe("listo");
    expect(v.sinMedir).toEqual([]);
    expect(v.resumen.sinMedir).toBe(0);
  });

  it("con algo sin medir: arriba en amarillo, nunca listo, y la parte no dice 0", () => {
    const v = parseVerificacion({
      ...casa,
      veredicto: "revisar",
      resumen: { ...casa.resumen, sin_medir: 1 },
      sin_medir: [{ parte: "inventado", texto }],
    })!;
    expect(v.sinMedir).toEqual([{ parte: "inventado", texto }]);
    expect(v.resumen.sinMedir).toBe(1);
    expect(explicacionVeredicto(v)).toMatch(/no pudimos medir/);

    render(<VerificacionPanel verificacion={v} />);
    // C1: un renglón de «Primero, esto», una sola vez.
    const bloque = screen.getByTestId("lo-importante");
    expect(bloque.textContent).toContain(texto);
    expect(screen.queryByText("Todas las uniones encajan.")).toBeNull();
  });

  it("aunque llegue listo, con algo sin medir pasa a revisar", () => {
    const v = parseVerificacion({ ...casa, sin_medir: [{ parte: "huecos", texto: "No pudimos medir los huecos." }] })!;
    expect(v.veredicto).toBe("revisar");
  });

  it("una sección con su parte sin medir lo dice, no sólo el número", () => {
    const v = parseVerificacion({
      ...casa,
      veredicto: "revisar",
      inventado: [{ id: 0, pieza: "A1", grupo: 1, texto: "A1 agrega material." }],
      sin_medir: [{ parte: "inventado", texto }],
    })!;
    render(<VerificacionPanel verificacion={v} />);
    expect(screen.getByText(/1, el resto no se pudo revisar/)).toBeTruthy();
  });
});
