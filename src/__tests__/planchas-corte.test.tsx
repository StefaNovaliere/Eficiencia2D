// Pantalla de planchas, aviso final y descarga (prueba de uso del 21/12:
// A1, A2, A8, A9, B12, E4, E5, E6). Sin backend: piezas armadas a mano.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ThemeProvider } from "@/context/ThemeContext";
import NestingPreview, { AvisoFinal } from "@/components/NestingPreview";
import ContenidoDescarga from "@/components/ContenidoDescarga";
import StepIndicator from "@/components/StepIndicator";
import type { NestingPreviewData } from "@/core/pipeline";
import type { NestingPanel, NestingResult } from "@/core/sheet-nester";
import type { ElementoPieza } from "@/core/operaciones";
import {
  MODO_POR_DEFECTO,
  entraEnPlancha,
  pendientesParaGenerar,
  planchaComunParaQueEntren,
  planchasPorTipo,
  tamanoComun,
  textoPiezaMasChica,
  textoPlanchas,
} from "@/core/planchas-corte";
import {
  TOQUE_PX,
  aristaTocada,
  cambiosDeOperacion,
  erroresPorEncuentro,
  layoutPlanchas,
  resultadoDeCambio,
} from "@/core/plancha-edicion";
import { parseVerificacion, type ErrorEnPlancha } from "@/core/verificacion";

class NoopResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal("ResizeObserver", NoopResizeObserver);

function pieza(id: string, category: "wall" | "floor", w = 0.4, h = 0.3, extra: Partial<NestingPanel> = {}): NestingPanel {
  return {
    id,
    category,
    widthM: w,
    heightM: h,
    edges: [
      { a: { x: 0, y: 0 }, b: { x: w, y: 0 }, elemento: "contorno" },
      { a: { x: w, y: 0 }, b: { x: w, y: h }, elemento: "contorno" },
    ],
    ...extra,
  };
}

function resultado(panels: NestingPanel[], unplaced: NestingPanel[] = []): NestingResult {
  return {
    sheets: panels.length
      ? [
          {
            index: 0,
            utilization: 0.5,
            panels: panels.map((p, i) => ({
              panel: p,
              x: 0.05 + i * 0.45,
              y: 0.05,
              rotated: false,
              effectiveW: p.widthM,
              effectiveH: p.heightM,
            })),
          },
        ]
      : [],
    config: { widthM: 1, heightM: 0.6, gapM: 0.003 },
    scaleDenom: 50,
    unplaced,
  };
}

function renderPreview(nesting: NestingPreviewData, props: Partial<Parameters<typeof NestingPreview>[0]> = {}) {
  const handlers = {
    onConfirm: vi.fn(),
    onSheetConfigChange: vi.fn(),
    onPageModeChange: vi.fn(),
    onScaleChange: vi.fn(),
    onOperacion: vi.fn(),
  };
  const utils = render(
    <ThemeProvider>
      <NestingPreview
        nesting={nesting}
        onBack={vi.fn()}
        sheetConfig={{ widthM: 1, heightM: 0.6, gapM: 0.003 }}
        scaleDenom={50}
        paper="A4"
        onPaperChange={vi.fn()}
        pageMode="single_page"
        combineSheets={false}
        onCombineSheetsChange={vi.fn()}
        {...handlers}
        {...props}
      />
    </ThemeProvider>,
  );
  return { ...utils, ...handlers };
}

beforeEach(() => {
  cleanup();
  localStorage.clear();
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("A1: cómo se corta y de qué tamaño es la plancha", () => {
  it("un proyecto nuevo arranca en láser (antes: cartón A4)", () => {
    expect(MODO_POR_DEFECTO).toBe("single_page");
  });

  it("muestra la pregunta, el material y el espesor, y cuántas planchas salen de cada tipo", () => {
    const n: NestingPreviewData = {
      wallNesting: resultado([pieza("A1", "wall"), pieza("A2", "wall")]),
      floorNesting: resultado([pieza("B1", "floor")]),
      config: { widthM: 1, heightM: 0.6, gapM: 0.003 },
    };
    const { onPageModeChange } = renderPreview(n);
    expect(screen.getByText("¿Cómo vas a cortar?")).toBeTruthy();
    const resumen = screen.getByTestId("resumen-material").textContent ?? "";
    expect(resumen).toContain("MDF de 3 mm");
    expect(resumen).toContain("2 planchas de 100 × 60 cm: 1 de paredes y 1 de pisos");
    // E5: el modo láser no promete "todo en una plancha".
    expect(screen.queryByText(/todo en una plancha/)).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: /A mano · hojas A4/ }));
    expect(onPageModeChange).toHaveBeenCalledWith("one_per_sheet");
  });

  it("el tamaño se elige entre comunes y 'otro tamaño' en cm, con ancho y alto", () => {
    const n: NestingPreviewData = {
      wallNesting: resultado([pieza("A1", "wall")]),
      floorNesting: resultado([]),
      config: { widthM: 1, heightM: 0.6, gapM: 0.003 },
    };
    const { onSheetConfigChange } = renderPreview(n);
    const sel = screen.getByLabelText("Tamaño de plancha") as HTMLSelectElement;
    expect(sel.value).toBe(String(tamanoComun({ widthM: 1, heightM: 0.6 })));
    fireEvent.change(sel, { target: { value: "3" } });
    expect(onSheetConfigChange).toHaveBeenCalledWith({ widthM: 1.2, heightM: 0.9, gapM: 0.003 });
    fireEvent.change(sel, { target: { value: "otro" } });
    fireEvent.change(screen.getByLabelText("Ancho de la plancha en cm"), { target: { value: "80" } });
    fireEvent.change(screen.getByLabelText("Alto de la plancha en cm"), { target: { value: "50" } });
    fireEvent.click(screen.getByRole("button", { name: "Aplicar" }));
    expect(onSheetConfigChange).toHaveBeenLastCalledWith({ widthM: 0.8, heightM: 0.5, gapM: 0.003 });
  });

  it("cuenta planchas por tipo; combinadas, una sola cuenta", () => {
    const n = { wallNesting: resultado([pieza("A1", "wall")]), floorNesting: resultado([pieza("B1", "floor")]) };
    expect(textoPlanchas(planchasPorTipo(n, false), { widthM: 0.9, heightM: 0.6 })).toBe(
      "2 planchas de 90 × 60 cm: 1 de paredes y 1 de pisos",
    );
    expect(textoPlanchas(planchasPorTipo(n, true), { widthM: 0.9, heightM: 0.6 })).toBe("2 planchas de 90 × 60 cm");
  });
});

describe("A2: piezas que no entran en la plancha", () => {
  it("misma cuenta que el backend: derecha o girada", () => {
    expect(entraEnPlancha({ widthM: 0.5, heightM: 0.9 }, { widthM: 1, heightM: 0.6 })).toBe(true);
    expect(entraEnPlancha({ widthM: 0.752, heightM: 0.756 }, { widthM: 1, heightM: 0.6 })).toBe(false);
  });

  it("sugiere la plancha común más chica donde entran todas (los pisos de la escuela a 1:50)", () => {
    expect(planchaComunParaQueEntren([{ widthM: 0.752, heightM: 0.756 }])).toEqual({ widthM: 1.2, heightM: 0.9 });
    expect(planchaComunParaQueEntren([{ widthM: 0.7, heightM: 0.5 }])).toEqual({ widthM: 0.9, heightM: 0.6 });
    expect(planchaComunParaQueEntren([{ widthM: 1.5, heightM: 1 }])).toBeNull();
  });

  it("las nombra, ofrece primero agrandar la plancha y la sección de pisos no desaparece", () => {
    const pisos = ["B1", "B2"].map((id) => pieza(id, "floor", 0.752, 0.756));
    const n: NestingPreviewData = {
      wallNesting: resultado([pieza("A1", "wall")]),
      floorNesting: { ...resultado([], pisos), sheets: [] },
      config: { widthM: 1, heightM: 0.6, gapM: 0.003 },
    };
    const { onSheetConfigChange } = renderPreview(n);
    const alerta = screen.getByRole("alert").textContent ?? "";
    expect(alerta).toContain("2 piezas no entran");
    expect(alerta).toContain("B1 y B2");
    expect(alerta).toContain("no van a salir en los archivos");
    expect(screen.getByText(/Ninguna pieza entra en la plancha/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Usar plancha de 120 × 90 cm" }));
    expect(onSheetConfigChange).toHaveBeenCalledWith({ widthM: 1.2, heightM: 0.9, gapM: 0.003 });
  });
});

describe("A9: un solo aviso final", () => {
  const afuera = [{ id: "B1", categoria: "floor" as const, widthM: 1, heightM: 1 }];
  const reporte = (extra: object = {}) =>
    parseVerificacion({
      version: 2, escala: 50, espesor_placa_mm: 3, veredicto: "listo", resumen: {}, piezas: {}, nudos: [], problemas: [],
      uniones: [], terminaciones: [], huecos: [], inventado: [], faltantes: [], avisos_del_modelo: [], ...extra,
    })!;
  const lugar = (id: number) => ({
    id, estado: "no_arma", tipos: ["luz"], titulo: `A${id} · B${id}: no llegan a tocarse (1.3 mm)`, piezas: [`A${id}`, `B${id}`],
    grupos: [id, id + 10], uniones: [], problemas: [], acciones: [],
  });
  const noArma = reporte({
    veredicto: "no_arma",
    resumen: { uniones_no_arma: 2 },
    nudos: [lugar(1), lugar(2)],
    avisos_del_modelo: [{ id: 0, tipo: "superpuestos", estado: "revisar", titulo: "Se pisan", objetos: [], lugares: [] }],
  });

  it("nombra lo pendiente con su enlace; sin pago no habla de pago", () => {
    const onAbrir = vi.fn();
    const onSeguir = vi.fn();
    render(
      <AvisoFinal
        pendientes={pendientesParaGenerar(noArma, afuera)}
        resumen="Láser"
        pago={false}
        onCerrar={vi.fn()}
        onRevisar={onAbrir}
        onSeguir={onSeguir}
      />,
    );
    const texto = screen.getByRole("dialog").textContent ?? "";
    expect(texto).toContain("Todavía no arma: 2 uniones para resolver");
    expect(texto).toContain("A1 · B1: no llegan a tocarse (1,3 mm)");
    expect(texto).toContain("A2 · B2: no llegan a tocarse (1,3 mm)");
    expect(texto).toContain("no va a salir en los archivos");
    expect(texto.toLowerCase()).not.toMatch(/pag(o|ar)/);
    fireEvent.click(screen.getAllByRole("button", { name: "Ver en la revisión" })[0]);
    expect(onAbrir).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Generar igual" }));
    expect(onSeguir).toHaveBeenCalled();
  });

  it("si lo pendiente no es una unión, no dice \"0 uniones\"", () => {
    render(
      <AvisoFinal
        pendientes={pendientesParaGenerar(reporte({ veredicto: "revisar" }), [])}
        resumen="Láser"
        pago={false}
        onCerrar={vi.fn()}
        onRevisar={vi.fn()}
        onSeguir={vi.fn()}
      />,
    );
    const texto = screen.getByRole("dialog").textContent ?? "";
    expect(texto).toContain("pero hay algo para mirar");
    expect(texto).not.toContain("0 uniones");
  });

  it("con pago, el precio se ve antes del botón", () => {
    render(
      <AvisoFinal
        pendientes={pendientesParaGenerar(reporte(), [])}
        resumen="Láser"
        pago
        onCerrar={vi.fn()}
        onRevisar={vi.fn()}
        onSeguir={vi.fn()}
      />,
    );
    expect(screen.getByText("Todo listo para generar")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Continuar al pago · \$30\.000 ARS/ })).toBeTruthy();
  });

  it("el paso final se llama Descarga con el pago desactivado", () => {
    render(<StepIndicator current="payment" />);
    expect(screen.getByText("Descarga")).toBeTruthy();
    expect(screen.queryByText("Pago")).toBeNull();
  });
});

describe("A8: qué trae la descarga", () => {
  it("dice qué archivo va al láser, cuál es para armar y los colores", () => {
    render(
      <ContenidoDescarga
        stem="casa"
        combineSheets={false}
        pageMode="single_page"
        escala={50}
        nesting={{
          wallNesting: resultado([pieza("A1", "wall")]),
          floorNesting: resultado([pieza("B1", "floor")]),
          config: { widthM: 1, heightM: 0.6, gapM: 0.003 },
          acetato: [7],
        }}
        zipNombre="casa_planos.zip"
      />,
    );
    expect(screen.getByText("Para el láser:")).toBeTruthy();
    expect(screen.getByText("casa_Paredes_corte.dxf")).toBeTruthy();
    expect(screen.getByText("casa_Pisos_con_referencias")).toBeTruthy();
    expect(screen.getByText("Acetato (opcional):")).toBeTruthy();
    expect(screen.getByText("casa_planos.zip")).toBeTruthy();
    expect(screen.getByText("MDF de 3 mm").parentElement!.textContent).toContain("escala 1:50");
  });

  it("§7.7: menciona el LEEME.txt y, ya generado, lista los archivos del .zip", () => {
    const props = {
      stem: "casa",
      combineSheets: false,
      pageMode: "single_page" as const,
      escala: 50,
      nesting: null,
    };
    const { rerender } = render(<ContenidoDescarga {...props} />);
    expect(screen.getByText("LEEME.txt").parentElement!.textContent).toMatch(/qué archivo va al láser/);
    expect(screen.queryByTestId("archivos-zip")).toBeNull();
    rerender(
      <ContenidoDescarga {...props} zipNombre="casa.zip" archivos={["LEEME.txt", "salida/casa_Paredes_corte.dxf"]} />,
    );
    const lista = screen.getByTestId("archivos-zip");
    expect(lista.textContent).toContain("LEEME.txt");
    expect(lista.textContent).toContain("casa_Paredes_corte.dxf");
    expect(lista.textContent).not.toContain("salida/");
  });
});

describe("B12: editar planchas", () => {
  it("el área de toque no depende del zoom y alcanza sin acercarse", () => {
    const r = resultado([pieza("A1", "wall")]);
    const layout = layoutPlanchas(1, r.config, { w: 800, h: 300 });
    const o = layout.origen(0);
    const pl = r.sheets[0].panels[0];
    // Un toque a 10 px de la línea de abajo de la pieza (la plancha se mide para arriba, 27/12).
    const punto = { x: o.x + pl.x + 0.2, y: o.y + r.config.heightM - pl.y + 10 / layout.scale };
    expect(TOQUE_PX).toBeGreaterThan(10);
    expect(aristaTocada(r.sheets, layout, punto)?.panelId).toBe("A1");
  });

  it("antes y después, con la misma cuenta que el instructivo", () => {
    const antes = { resumen: { nudos: 2, unionesNoArma: 2 }, piezas: new Map() };
    const despues = { resumen: { nudos: 1, unionesNoArma: 1 }, piezas: new Map([["A1", { grupo: 4, estado: "ok" }]]) };
    expect(resultadoDeCambio(antes, despues, 4)).toEqual({ resueltos: 1, nuevos: 0, estadoPieza: "ok", medido: true });
    expect(resultadoDeCambio(antes, null, 4).medido).toBe(false);
  });

  it("si la maqueta deja de estar lista sin que falle ningún encuentro, lo dice", () => {
    const con = (veredicto: "listo" | "revisar") => ({ veredicto, resumen: { nudos: 0, unionesNoArma: 0 }, piezas: new Map() });
    expect(resultadoDeCambio(con("listo"), con("revisar"), 4)).toMatchObject({
      resueltos: 0, nuevos: 0, veredicto: { antes: "listo", despues: "revisar" },
    });
    expect(resultadoDeCambio(con("listo"), con("listo"), 4).veredicto).toBeUndefined();
  });

  it("los cambios de cortar / marcar se listan y se deshacen por renglón", () => {
    const contorno: ElementoPieza = {
      id: "contorno",
      tipo: "contorno",
      operacion: "marcar",
      porDefecto: "cortar",
      permitidas: ["cortar", "marcar", "omitir"],
      aviso: null,
    };
    const a1 = pieza("A1", "wall", 0.4, 0.3, { groupId: 4, elementos: [contorno] });
    const n: NestingPreviewData = {
      wallNesting: resultado([a1]),
      floorNesting: resultado([]),
      config: { widthM: 1, heightM: 0.6, gapM: 0.003 },
    };
    expect(cambiosDeOperacion(n.wallNesting.sheets)).toHaveLength(1);
    const { onOperacion } = renderPreview(n);
    const fila = screen.getByText(/Cambios en las planchas/).closest("section")!;
    expect(fila.textContent).toContain("A1 · Contorno: Marcar");
    fireEvent.click(screen.getByRole("button", { name: "Deshacer" }));
    expect(onOperacion).toHaveBeenCalledWith(4, "contorno", null);
    // Mientras se recalcula, se dice qué se está haciendo.
    expect(screen.getByRole("status").textContent).toContain("volviendo a acomodar las planchas");
  });

  it("la pieza más chica se compara con el espesor de la placa", () => {
    expect(textoPiezaMasChica(2, 3).mirar).toBe(true);
    expect(textoPiezaMasChica(9.7, 3).mirar).toBe(false);
  });
});

describe("E4: errores de la plancha por encuentro", () => {
  it("los dos lados de una unión son un solo encuentro", () => {
    const e = (union: number, pieza: string): ErrorEnPlancha => ({
      clave: `${union}:${pieza}`,
      union,
      nudo: union,
      estado: "no_arma",
      pieza,
      grupo: 0,
      tramos: [],
      tipoDeTramo: null,
      faltaMm: 1.3,
      texto: "",
    });
    const enc = erroresPorEncuentro([e(1, "A34"), e(1, "A88"), e(2, "A88"), e(2, "B3")]);
    expect(enc).toHaveLength(2);
    expect(enc[0].lados.map((x) => x.pieza)).toEqual(["A34", "A88"]);
  });
});

describe("E3: coma decimal", () => {
  it("cambia el punto por coma sólo en medidas", async () => {
    const { conComaDecimal } = await import("@/core/planchas-corte");
    expect(conComaDecimal("A34 · A88: no llegan a tocarse (1.3 mm)")).toBe("A34 · A88: no llegan a tocarse (1,3 mm)");
    expect(conComaDecimal("versión 2.1 del modelo")).toBe("versión 2.1 del modelo");
  });
});
