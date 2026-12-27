// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import VerificacionPanel from "@/components/VerificacionPanel";
import { loImportante, MAX_IMPORTANTES } from "@/core/lo-importante";
import { pendientesParaGenerar } from "@/core/planchas-corte";
import { listaDeCorrecciones, paraRevisarEnTexto, veredictoUnico } from "@/core/revision-resumen";
import { claveFaltante, focoDe, parseVerificacion } from "@/core/verificacion";
import sinPiso from "./fixtures/verificacion-falta-un-piso-100.json";
import pruebaApp from "./fixtures/verificacion-prueba-app-100-recortado.json";
import separaciones from "./fixtures/verificacion-err-casa-separaciones-100.json";
import dosPlantas from "./fixtures/verificacion-casa-dos-plantas-100.json";

// ENTREGA_FRONT §6.39, con reportes reales del backend.
afterEach(cleanup);
const leer = (x: unknown) => parseVerificacion(x)!;
const MINIMIZA = /no impiden? armar|podés cortar|^Arma\b|La maqueta arma/i;

describe("falta un piso", () => {
  it("en ningún lado se dice que arma ni que no impide armar", () => {
    const v = leer(sinPiso);
    const u = veredictoUnico(v);
    expect(u).toMatchObject({ frase: "Falta un piso o un techo: no la cortes todavía", falta: true, nivel: "mirar" });
    render(<VerificacionPanel verificacion={v} />);
    // Con todo abierto, salvo lo que de verdad no impide (escaleras aparte, huecos, terminaciones).
    const arriba = document.querySelector("[data-veredicto]")!.closest("[data-tour]")!;
    expect(arriba.textContent).not.toMatch(MINIMIZA);
    expect(screen.getByTestId("lo-importante").textContent).not.toMatch(MINIMIZA);
    const grupo = screen.getByText(/Partes del modelo que no quedaron/).closest("section")!;
    expect(grupo.textContent).toMatch(/Falta en la maqueta/);
    expect(grupo.textContent).not.toMatch(MINIMIZA);
  });

  it("va primero, dice qué hacer, lleva al lugar y se puede cortar desde ahí", () => {
    const v = leer(sinPiso);
    const [fila] = loImportante(v);
    expect(fila).toMatchObject({ tipo: "piso", titulo: "Falta un piso o un techo: 86 m², a 6,00 m de altura", lugares: [claveFaltante(0)] });
    expect(focoDe(v, fila.lugares[0])).toBeTruthy();
    const ver = vi.fn();
    const aplicar = vi.fn();
    render(<VerificacionPanel verificacion={v} onSeleccionar={ver} onAplicar={aplicar} />);
    const primera = within(within(screen.getByTestId("lo-importante")).getAllByRole("listitem")[0]);
    expect(primera.getByText(/Qué hacer:/)).toBeTruthy();
    fireEvent.click(primera.getByRole("button", { name: /^Ver en el 3D/ }));
    expect(ver).toHaveBeenCalledWith("f:0");
    fireEvent.click(primera.getByRole("button", { name: "Cortarlo" }));
    expect(aplicar.mock.calls[0][0].aplicar).toEqual({ overrides: { "3": "floor" } });
  });

  it("también en el aviso antes de generar, en lo impreso y en la lista para descargar", () => {
    const v = leer(sinPiso);
    expect(pendientesParaGenerar(v, []).falta).toEqual(["Falta un piso o un techo: 86 m², a 6,00 m de altura"]);
    expect(paraRevisarEnTexto(v)[0].texto).toMatch(/^Falta un piso o un techo/);
    expect(listaDeCorrecciones(v)).toMatch(/LO MÁS GRANDE QUE FALTA EN LA MAQUETA\n1\. Falta un piso/);
  });

  it("si además no arma, se dicen las dos cosas y el piso no se cuenta como algo menor", () => {
    const v = leer({ ...pruebaApp, faltantes: sinPiso.faltantes, lo_que_falta: sinPiso.lo_que_falta, veredicto: "no_arma" });
    const sin = leer({ ...pruebaApp, faltantes: [], veredicto: "no_arma" });
    expect(veredictoUnico(v).frase).toMatch(/^Todavía no arma.*, y falta un piso o un techo$/);
    expect(veredictoUnico(v).paraMirar).toBe(veredictoUnico(sin).paraMirar);
  });
});

describe("los pocos que importan primero, el resto plegado", () => {
  it.each([["Prueba app", pruebaApp], ["separaciones", separaciones], ["sin piso", sinPiso], ["dos plantas", dosPlantas]])(
    "%s: hasta cinco, cada uno con qué hacer y un lugar que existe",
    (_n, x) => {
      const v = leer(x);
      const filas = loImportante(v);
      expect(filas.length).toBeLessThanOrEqual(MAX_IMPORTANTES);
      for (const f of filas) {
        expect(f.titulo && f.queHacer).toBeTruthy();
        expect(f.lugares.length).toBeGreaterThan(0);
        for (const l of f.lugares) expect(focoDe(v, l), l).toBeTruthy();
      }
    },
  );

  it("no se pierde ninguno: cada grupo dice cuántos tiene y se abre", () => {
    const v = leer(pruebaApp);
    render(<VerificacionPanel verificacion={v} />);
    const suman = () => document.querySelectorAll("li button").length;
    const antes = suman();
    screen.getAllByRole("button", { expanded: false }).forEach((b) => fireEvent.click(b));
    expect(suman()).toBeGreaterThan(antes + v.nudos.length);
  });

  it("elegir uno desde arriba abre su grupo; con pocos avisos no se pliega nada", () => {
    const v = leer(pruebaApp);
    const fila = loImportante(v).find((f) => f.tipo === "no_arma")!;
    const { rerender } = render(<VerificacionPanel verificacion={v} />);
    expect(document.querySelector("[data-ficha-abierta]")).toBeNull();
    rerender(<VerificacionPanel verificacion={v} seleccion={fila.lugares[0]} />);
    expect(document.querySelector("[data-ficha-abierta]")).toBeTruthy();
    cleanup();
    const pocos = leer({ ...sinPiso, faltantes: sinPiso.faltantes, huecos: [], problemas: [], nudos: [], lo_que_falta: [] });
    render(<VerificacionPanel verificacion={pocos} />);
    expect(screen.getByText(/Partes del modelo que no quedaron/).closest("button")!.getAttribute("aria-expanded")).toBe("true");
  });
});
