import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import HojaInferior, { UMBRAL_CERRAR_PX } from "@/components/HojaInferior";
import { inspectorComoHoja } from "@/core/mobile-layout";

// Celular en vertical: el panel de un componente es una hoja abajo (antes, un
// panel lateral de ~73 % del ancho dejaba el visor en una tira).

afterEach(cleanup);

describe("panel de un componente en pantallas angostas", () => {
  it("va como hoja sólo en una pantalla chica en vertical", () => {
    expect(inspectorComoHoja({ width: 390, height: 844 })).toBe(true);
    expect(inspectorComoHoja({ width: 844, height: 390 })).toBe(false);
    expect(inspectorComoHoja({ width: 1440, height: 900 })).toBe(false);
  });

  it("se cierra con el botón visible o deslizándola hacia abajo", () => {
    const cerrar = vi.fn();
    render(
      <HojaInferior titulo="Componente" onCerrar={cerrar}>
        <p>Pared - Este #108</p>
      </HojaInferior>,
    );
    expect(screen.getByText("Pared - Este #108")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cerrar el panel" }));
    expect(cerrar).toHaveBeenCalledTimes(1);
    const manija = screen.getByRole("button", { name: "Cerrar el panel" }).parentElement!.parentElement!;
    fireEvent.pointerDown(manija, { clientY: 100 });
    fireEvent.pointerUp(manija, { clientY: 100 + UMBRAL_CERRAR_PX / 2 });
    expect(cerrar).toHaveBeenCalledTimes(1);
    fireEvent.pointerDown(manija, { clientY: 100 });
    fireEvent.pointerUp(manija, { clientY: 100 + UMBRAL_CERRAR_PX + 10 });
    expect(cerrar).toHaveBeenCalledTimes(2);
  });

  it("con resumen: deslizarla la sube, la baja y recién después la cierra", () => {
    const [cerrar, subir] = [vi.fn(), vi.fn()];
    const armar = (subida: boolean) => (
      <HojaInferior titulo="Componente" onCerrar={cerrar} resumen={<p>corto</p>} subida={subida} onSubir={subir}>
        <p>entero</p>
      </HojaInferior>
    );
    const { rerender } = render(armar(false));
    const deslizar = (dy: number) => {
      const manija = screen.getByRole("button", { name: "Cerrar el panel" }).parentElement!.parentElement!;
      fireEvent.pointerDown(manija, { clientY: 300 });
      fireEvent.pointerUp(manija, { clientY: 300 + dy });
    };
    expect(screen.queryByText("entero")).toBeNull();
    deslizar(-UMBRAL_CERRAR_PX - 10);
    expect(subir).toHaveBeenLastCalledWith(true);
    rerender(armar(true));
    expect(screen.getByText("entero")).toBeTruthy();
    deslizar(UMBRAL_CERRAR_PX + 10);
    expect(subir).toHaveBeenLastCalledWith(false);
    expect(cerrar).not.toHaveBeenCalled();
    rerender(armar(false));
    deslizar(UMBRAL_CERRAR_PX + 10);
    expect(cerrar).toHaveBeenCalledTimes(1);
  });
});
