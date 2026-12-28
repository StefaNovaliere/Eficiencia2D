import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import VerificacionPanel from "@/components/VerificacionPanel";
import { claveFaltante, claveInventado, claveNoSeCorta, parseVerificacion } from "@/core/verificacion";
import curva from "./fixtures/verificacion-casa-curva-100.json";
import dosPlantas from "./fixtures/verificacion-casa-dos-plantas-100.json";
import techoHundido from "./fixtures/verificacion-techo-hundido-100.json";
import pruebaApp from "./fixtures/verificacion-prueba-app-100-recortado.json";

// ENTREGA_FRONT §6.1 a §6.5, con reportes reales del backend.

afterEach(cleanup);

/** Con más de 5 avisos los grupos vienen plegados (§6.39): se abren para mirar adentro. */
const abrirGrupos = () => screen.getAllByRole("button", { expanded: false }).forEach((b) => fireEvent.click(b));

describe("panel de verificación: lo que no es una unión", () => {
  it("muestra faltantes y piezas sin verificar, y explica el revisar sin nudos", () => {
    const v = parseVerificacion(curva)!;
    const onSeleccionar = vi.fn();
    render(<VerificacionPanel verificacion={v} onSeleccionar={onSeleccionar} />);

    // A3 / E1: una frase arriba y, aparte, qué se comparó con el modelo.
    expect(screen.getByText("Arma. Revisá esto antes de cortar: nada de lo que medimos impide armar.")).toBeTruthy();
    expect(screen.getByText(/^Faltan 8 partes del modelo, unos \d+ m²$/)).toBeTruthy();
    const abajo = within(document.querySelector<HTMLElement>('[data-tour="armado-avisos"]')!);
    expect(abajo.queryByText(/no tiene ninguna unión con otra pieza/)).toBeNull();
    abrirGrupos();
    expect(abajo.getAllByText(/no tiene ninguna unión con otra pieza/)).toHaveLength(3);

    expect(screen.getByText(/Partes del modelo que no quedaron en ninguna pieza/)).toBeTruthy();
    const muro = screen.getByText(/Muro curvo \(59 caras\)/);
    fireEvent.click(muro);
    expect(onSeleccionar).toHaveBeenCalledWith(claveFaltante(v.faltantes[0].id));
  });

  it("muestra la pieza partida y explica un no_arma sin uniones en rojo", () => {
    render(<VerificacionPanel verificacion={parseVerificacion(techoHundido)!} />);
    expect(screen.getByText(/sus propias ranuras cortan en pedazos/)).toBeTruthy();
    // Arriba, con qué hacer, y en su grupo.
    expect(screen.getAllByText(/A1 sale cortada en 2 pedazos/)).toHaveLength(2);
    expect(screen.getByText("2 pedazos")).toBeTruthy();
  });

  it("la escalera que no se corta se dice arriba; la sección va plegada y la abre", () => {
    const v = parseVerificacion(dosPlantas)!;
    const onSeleccionar = vi.fn();
    render(<VerificacionPanel verificacion={v} onSeleccionar={onSeleccionar} />);
    expect(within(screen.getByTestId("lo-importante")).getByText(/^No se corta/)).toBeTruthy();
    fireEvent.click(screen.getByText(/Objetos del modelo que no se cortan/));
    fireEvent.click(screen.getByText(/Escalera de 16 peldaños/));
    expect(onSeleccionar).toHaveBeenCalledWith(claveNoSeCorta(0));
  });

  it("en el paso de generación (sólo lo que no arma) no aparecen", () => {
    render(<VerificacionPanel verificacion={parseVerificacion(techoHundido)!} soloNoArma />);
    expect(screen.queryByText(/Partes del modelo/)).toBeNull();
    expect(screen.getByText(/A1 sale cortada/)).toBeTruthy();
  });

  it("muestra la sección de lo que agrega material, y al tocarla abre la pieza", () => {
    const onSeleccionar = vi.fn();
    render(<VerificacionPanel verificacion={parseVerificacion(curva)!} onSeleccionar={onSeleccionar} />);
    fireEvent.click(screen.getByText(/Piezas que agregan material que el modelo no tiene/));
    fireEvent.click(screen.getByText(/B1 ocupa 0.1 m²/));
    expect(onSeleccionar).toHaveBeenCalledWith(claveInventado(0));
  });

  it("los nudos motor van en su bloque, último, y un quien desconocido no se pierde", () => {
    const raw = {
      ...pruebaApp,
      nudos: pruebaApp.nudos.map((n, i) => (i === 0 ? { ...n, quien: "nuevo_valor", titulo: "Nudo raro" } : n)),
    };
    render(<VerificacionPanel verificacion={parseVerificacion(raw)!} />);
    const titulos = screen
      .getAllByRole("heading", { level: 4 })
      .map((h) => h.textContent ?? "")
      .filter((t) => /^(Para decidir|Depende de la escala|Para corregir en el modelo|No lo pudimos|Otros lugares)/.test(t));
    // La escala cuenta también sus problemas sin nudo (piezas finas).
    expect(titulos[0]).toMatch(/^Depende de la escala/);
    // La pieza sin verificar es `modelo` (contrato §2.2).
    expect(titulos[1]).toMatch(/^Para corregir en el modelo \(1\)/);
    // 4 nudos motor, uno pasado a un valor desconocido.
    expect(titulos[2]).toMatch(/^No lo pudimos resolver \(3\)/);
    expect(titulos[3]).toMatch(/^Otros lugares para mirar \(1\)/);
    expect(titulos).toHaveLength(4);
    abrirGrupos();
    expect(screen.getByText("Nudo raro")).toBeTruthy();
  });
});
