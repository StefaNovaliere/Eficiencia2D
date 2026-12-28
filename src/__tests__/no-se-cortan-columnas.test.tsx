import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import VerificacionPanel from "@/components/VerificacionPanel";
import { claveNoSeCorta, focoDe, gruposDeClave, parseVerificacion } from "@/core/verificacion";
import oficinas from "./fixtures/verificacion-edificio-oficinas-100-no-se-cortan.json";
import curva from "./fixtures/verificacion-casa-curva-100-en-angulo.json";

// ENTREGA_FRONT §6.16 (columnas y parantes) y §6.17 (`en_angulo`), con
// reportes reales de modelos_independientes a 1:100.

afterEach(cleanup);

describe("§6.16 columnas y parantes en no_se_cortan", () => {
  const v = parseVerificacion(oficinas)!;
  const parantes = v.noSeCortan.find((x) => x.tipo === "parantes")!;

  it("lee cantidad, puntos, sección y alto", () => {
    expect(parantes.cantidad).toBe(104);
    expect(parantes.puntos).toHaveLength(104);
    expect(parantes.seccionM).toEqual([0.08, 0.15]);
    expect(parantes.altoM).toBe(2.95);
    expect(parantes.grupos.length).toBeGreaterThan(0);
  });

  it("se recorren de a uno con la cámara", () => {
    expect(focoDe(v, claveNoSeCorta(parantes.id, 3))?.punto).toEqual(parantes.puntos[3]);
    expect(focoDe(v, claveNoSeCorta(parantes.id))?.punto).toEqual(parantes.punto);
    expect(gruposDeClave(v, claveNoSeCorta(parantes.id, 3))).toEqual(parantes.grupos);

    const onSeleccionar = vi.fn();
    render(
      <VerificacionPanel
        verificacion={v}
        seleccion={claveNoSeCorta(parantes.id, 3)}
        onSeleccionar={onSeleccionar}
      />,
    );
    // Arriba, en «Para tener en cuenta» (el título; el motivo, con «Ver cuáles»), y en su lista.
    expect(screen.getAllByText(/104 parantes o listones/)).toHaveLength(2);
    expect(screen.getByText("4 de 104")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Siguiente"));
    expect(onSeleccionar).toHaveBeenCalledWith(claveNoSeCorta(parantes.id, 4));
  });
});

describe("§6.17 uniones en_angulo", () => {
  it("un muro curvo de facetas: terminaciones ok, la lista no se rompe", () => {
    const v = parseVerificacion(curva)!;
    const enAngulo = [...v.uniones.values()].filter((u) => u.tipo === "en_angulo");
    expect(enAngulo.length).toBeGreaterThan(0);
    expect(enAngulo.every((u) => u.estado === "ok")).toBe(true);
    expect(v.terminaciones.some((t) => t.tipo === "en_angulo")).toBe(true);
    render(<VerificacionPanel verificacion={v} />);
    expect(screen.getByText(/Avisos de terminación: no impiden armar/)).toBeTruthy();
  });
});
