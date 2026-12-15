import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import VerificacionPanel from "@/components/VerificacionPanel";
import { claveFaltante, claveNoSeCorta, parseVerificacion } from "@/core/verificacion";
import curva from "./fixtures/verificacion-casa-curva-100.json";
import dosPlantas from "./fixtures/verificacion-casa-dos-plantas-100.json";
import techoHundido from "./fixtures/verificacion-techo-hundido-100.json";

// ENTREGA_FRONT §6.1 a §6.5, con reportes reales del backend.

afterEach(cleanup);

describe("panel de verificación: lo que no es una unión", () => {
  it("muestra faltantes y piezas sin verificar, y explica el revisar sin nudos", () => {
    const v = parseVerificacion(curva)!;
    const onSeleccionar = vi.fn();
    render(<VerificacionPanel verificacion={v} onSeleccionar={onSeleccionar} />);

    expect(screen.getByText(/34 de 38 piezas verificadas · 3 sin verificar/)).toBeTruthy();
    expect(screen.getByText(/Las uniones encajan, pero 5 partes del modelo/)).toBeTruthy();
    expect(screen.getAllByText(/no tiene ninguna unión con otra pieza/)).toHaveLength(3);

    expect(screen.getByText(/Partes del modelo que no quedaron en ninguna pieza/)).toBeTruthy();
    const muro = screen.getByText(/Muro curvo \(59 caras\)/);
    fireEvent.click(muro);
    expect(onSeleccionar).toHaveBeenCalledWith(claveFaltante(v.faltantes[0].id));
  });

  it("muestra la pieza partida y explica un no_arma sin uniones en rojo", () => {
    render(<VerificacionPanel verificacion={parseVerificacion(techoHundido)!} />);
    expect(screen.getByText(/sus propias ranuras cortan en pedazos/)).toBeTruthy();
    expect(screen.getByText(/A1 sale cortada en 2 pedazos/)).toBeTruthy();
    expect(screen.getByText("2 pedazos")).toBeTruthy();
  });

  it("la sección de lo que no se corta va plegada y abre la escalera", () => {
    const v = parseVerificacion(dosPlantas)!;
    const onSeleccionar = vi.fn();
    render(<VerificacionPanel verificacion={v} onSeleccionar={onSeleccionar} />);
    expect(screen.queryByText(/Escalera de 15 peldaños/)).toBeNull();
    fireEvent.click(screen.getByText(/Objetos del modelo que no se cortan/));
    fireEvent.click(screen.getByText(/Escalera de 15 peldaños/));
    expect(onSeleccionar).toHaveBeenCalledWith(claveNoSeCorta(0));
  });

  it("en el paso de generación (sólo lo que no arma) no aparecen", () => {
    render(<VerificacionPanel verificacion={parseVerificacion(techoHundido)!} soloNoArma />);
    expect(screen.queryByText(/Partes del modelo/)).toBeNull();
    expect(screen.getByText(/A1 sale cortada/)).toBeTruthy();
  });
});
