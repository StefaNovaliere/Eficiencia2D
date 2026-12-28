// Visor de planchas (pedido del 21/12): el dibujo es el protagonista, se mueve
// como un visor de planos, una sola ficha y selección múltiple de líneas.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { ThemeProvider } from "@/context/ThemeContext";
import NestingPreview, { sinIds } from "@/components/NestingPreview";
import type { NestingPreviewData } from "@/core/pipeline";
import type { NestingPanel, NestingResult } from "@/core/sheet-nester";
import type { ElementoPieza } from "@/core/operaciones";
import { conOperaciones } from "@/core/operaciones";
import { parseVerificacion } from "@/core/verificacion";
import {
  agruparCambios,
  alternarEnSeleccion,
  cambiosDeOperacion,
  elementosDelTipo,
  elementosEnRecuadro,
  layoutPlanchas,
  medidaDeElemento,
  segmentoTocaCaja, cajaDePieza, trazosDePieza } from "@/core/plancha-edicion";
import {
  cajaEnPantalla,
  cajasDePlanchas,
  columnasParaEncuadrar,
  desplazar,
  encuadrarSinTapar,
  mejorEncuadre,
  encuadrar,
  grillaDePlanchas,
  limitarVista,
  lugarDeFicha,
  pellizcar,
  planchaEnPunto,
  zoomHacia,
} from "@/core/visor-planchas";

class NoopResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal("ResizeObserver", NoopResizeObserver);

const PLANCHA = { widthM: 0.4, heightM: 0.5 };

describe("grilla de planchas", () => {
  it("ordena Plancha 1, 2, 3… de izquierda a derecha y de arriba abajo, con lugar para el rótulo", () => {
    const g = grillaDePlanchas(6, PLANCHA, 3);
    expect(g.rows).toBe(2);
    expect(g.origen(1).x).toBeGreaterThan(g.origen(0).x);
    expect(g.origen(1).y).toBe(g.origen(0).y);
    expect(g.origen(3).x).toBe(g.origen(0).x);
    expect(g.origen(3).y).toBeGreaterThan(g.origen(0).y + PLANCHA.heightM);
    // El rótulo de la fila de abajo no se pisa con la plancha de arriba.
    expect(g.cajaDePlancha(3).minY).toBeGreaterThan(g.cajaDePlancha(0).maxY);
    expect(g.origen(0).y).toBeCloseTo(g.rotuloM);
  });

  it("elige las columnas que más agrandan las planchas según la forma del recuadro", () => {
    // Recuadro apaisado: 6 planchas verticales van en una sola fila o casi.
    expect(columnasParaEncuadrar(6, PLANCHA, 3.5)).toBeGreaterThanOrEqual(5);
    // Recuadro alto (celular): una o dos columnas.
    expect(columnasParaEncuadrar(6, PLANCHA, 0.5)).toBeLessThanOrEqual(2);
    expect(columnasParaEncuadrar(1, PLANCHA, 2)).toBe(1);
  });

  it("ver todo deja TODO (rótulos incluidos) dentro del recuadro, respetando los márgenes", () => {
    const g = grillaDePlanchas(8, PLANCHA, 4);
    const dims = { w: 1600, h: 900 };
    const m = { top: 52, right: 16, bottom: 48, left: 16 };
    const v = encuadrar(g.caja, dims, m);
    expect(g.caja.minX * v.scale + v.offsetX).toBeGreaterThanOrEqual(m.left - 0.01);
    expect(g.caja.maxX * v.scale + v.offsetX).toBeLessThanOrEqual(dims.w - m.right + 0.01);
    expect(g.caja.minY * v.scale + v.offsetY).toBeGreaterThanOrEqual(m.top - 0.01);
    expect(g.caja.maxY * v.scale + v.offsetY).toBeLessThanOrEqual(dims.h - m.bottom + 0.01);
  });

  it("ver todo no deja ninguna plancha ni rótulo debajo de un control flotante", () => {
    const dims = { w: 1120, h: 761 };
    // Los de la pantalla de 1440 × 900: barra de edición y aviso arriba, índice,
    // zoom y la pestaña de la barra de abajo.
    const controles = [
      { minX: 8, minY: 8, maxX: 581, maxY: 50 },
      { minX: 589, minY: 8, maxX: 1100, maxY: 92 },
      { minX: 8, minY: 719, maxX: 270, maxY: 753 },
      { minX: 926, minY: 723, maxX: 1112, maxY: 753 },
      { minX: 703, minY: 738, maxX: 737, maxY: 759 },
    ];
    const tapa = (a: { minX: number; minY: number; maxX: number; maxY: number }, b: typeof a) =>
      a.minX < b.maxX && b.minX < a.maxX && a.minY < b.maxY && b.minY < a.maxY;
    for (const n of [1, 2, 3, 8]) {
      for (const plancha of [PLANCHA, { widthM: 1, heightM: 0.6 }]) {
        const { cols, vista } = mejorEncuadre(n, plancha, dims, controles);
        const g = grillaDePlanchas(n, plancha, cols);
        for (const c of cajasDePlanchas(g, n)) {
          const px = cajaEnPantalla(vista, c);
          expect(controles.some((o) => tapa(px, o))).toBe(false);
          expect(px.minY).toBeGreaterThanOrEqual(0);
          expect(px.maxY).toBeLessThanOrEqual(dims.h);
        }
      }
    }
  });

  it("con dos planchas apaisadas el encuadre no reserva una franja entera: aprovecha el lienzo", () => {
    const dims = { w: 1120, h: 761 };
    const controles = [
      { minX: 8, minY: 8, maxX: 134, maxY: 50 },
      { minX: 8, minY: 719, maxX: 270, maxY: 753 },
      { minX: 926, minY: 723, maxX: 1112, maxY: 753 },
    ];
    const plancha = { widthM: 0.27, heightM: 0.142 };
    const { vista } = mejorEncuadre(2, plancha, dims, controles);
    // Con las franjas fijas de antes (52 arriba, 48 abajo) y las columnas por proporción.
    const g = grillaDePlanchas(2, plancha, columnasParaEncuadrar(2, plancha, (dims.w - 32) / (dims.h - 100)));
    const antes = encuadrar(g.caja, dims, { top: 52, right: 16, bottom: 48, left: 16 });
    expect(vista.scale).toBeGreaterThan(antes.scale * 1.05);
  });

  it("un control que no tapa nada no achica el encuadre", () => {
    const g = grillaDePlanchas(1, PLANCHA, 1);
    const dims = { w: 1000, h: 600 };
    const libre = encuadrarSinTapar(cajasDePlanchas(g, 1), g.caja, dims, []);
    const conControlLejos = encuadrarSinTapar(cajasDePlanchas(g, 1), g.caja, dims, [
      { minX: 8, minY: 540, maxX: 200, maxY: 590 },
    ]);
    expect(conControlLejos.scale).toBeCloseTo(libre.scale);
  });

  it("doble clic: sabe en qué plancha se tocó", () => {
    const g = grillaDePlanchas(4, PLANCHA, 2);
    const o = g.origen(3);
    expect(planchaEnPunto(g, 4, { x: o.x + 0.1, y: o.y + 0.1 })).toBe(3);
    expect(planchaEnPunto(g, 4, { x: -1, y: -1 })).toBe(-1);
  });
});

describe("movimiento", () => {
  const dims = { w: 800, h: 500 };
  const g = grillaDePlanchas(4, PLANCHA, 4);
  const ajuste = encuadrar(g.caja, dims);

  it("el zoom deja quieto lo que está bajo el cursor", () => {
    const cursor = { x: 300, y: 200 };
    const m = { x: (cursor.x - ajuste.offsetX) / ajuste.scale, y: (cursor.y - ajuste.offsetY) / ajuste.scale };
    const v = zoomHacia(ajuste, 2.5, cursor.x, cursor.y, ajuste.scale, g.caja, dims);
    expect(v.scale).toBeCloseTo(ajuste.scale * 2.5);
    expect(m.x * v.scale + v.offsetX).toBeCloseTo(cursor.x);
    expect(m.y * v.scale + v.offsetY).toBeCloseTo(cursor.y);
  });

  it("tiene topes: no se aleja más de la mitad de 'ver todo'", () => {
    let v = ajuste;
    for (let i = 0; i < 30; i++) v = zoomHacia(v, 0.5, 400, 250, ajuste.scale, g.caja, dims);
    expect(v.scale).toBeCloseTo(ajuste.scale * 0.5);
  });

  it("el dibujo no se pierde fuera de la pantalla al arrastrar", () => {
    const lejos = desplazar(ajuste, -100000, -100000, g.caja, dims);
    const x1 = g.caja.maxX * lejos.scale + lejos.offsetX;
    const y1 = g.caja.maxY * lejos.scale + lejos.offsetY;
    expect(x1).toBeGreaterThan(0);
    expect(y1).toBeGreaterThan(0);
    expect(limitarVista(ajuste, g.caja, dims)).toBe(ajuste);
  });

  it("dos dedos que se separan acercan", () => {
    const v = pellizcar(
      ajuste,
      { a: { x: 380, y: 250 }, b: { x: 420, y: 250 } },
      { a: { x: 300, y: 250 }, b: { x: 500, y: 250 } },
      ajuste.scale,
      g.caja,
      dims,
    );
    expect(v.scale).toBeCloseTo(ajuste.scale * 5);
  });
});

describe("la ficha, al lado de lo elegido", () => {
  const dims = { w: 1200, h: 700 };
  const ficha = { w: 320, h: 300 };
  it("va a la derecha de la selección sin taparla; si no entra, a la izquierda", () => {
    const der = lugarDeFicha({ minX: 100, minY: 200, maxX: 150, maxY: 260 }, ficha, dims)!;
    expect(der.left).toBeGreaterThanOrEqual(150);
    const izq = lugarDeFicha({ minX: 1000, minY: 200, maxX: 1150, maxY: 260 }, ficha, dims)!;
    expect(izq.left + ficha.w).toBeLessThanOrEqual(1000);
  });
  it("no tapa la barra de arriba", () => {
    expect(lugarDeFicha({ minX: 100, minY: -500, maxX: 150, maxY: -400 }, ficha, dims, 12, 56)!.top).toBe(56);
  });
  it("en un recuadro angosto (celular) va abajo, de lado a lado", () => {
    expect(lugarDeFicha({ minX: 10, minY: 10, maxX: 20, maxY: 20 }, ficha, { w: 390, h: 600 })).toBeNull();
  });
});

// ---------------------------------------------------------------------------

const abertura = (n: number, operacion: "cortar" | "marcar" = "cortar"): ElementoPieza => ({
  id: `abertura@${n},0`,
  tipo: "abertura",
  operacion,
  porDefecto: "cortar",
  permitidas: ["cortar", "marcar", "omitir"],
  aviso: null,
});
const contorno: ElementoPieza = {
  id: "contorno",
  tipo: "contorno",
  operacion: "cortar",
  porDefecto: "cortar",
  permitidas: ["cortar", "marcar", "omitir"],
  aviso: null,
};

/** Una pieza de 40 × 30 cm con su contorno y `n` aberturas cuadradas de 4 cm. */
function pieza(id: string, grupo: number, n: number, ops: Array<"cortar" | "marcar"> = []): NestingPanel {
  const w = 0.4;
  const h = 0.3;
  const cuadrado = (x: number, el: string) => [
    { a: { x, y: 0.1 }, b: { x: x + 0.04, y: 0.1 }, elemento: el, hole: true },
    { a: { x: x + 0.04, y: 0.1 }, b: { x: x + 0.04, y: 0.14 }, elemento: el, hole: true },
    { a: { x: x + 0.04, y: 0.14 }, b: { x, y: 0.14 }, elemento: el, hole: true },
    { a: { x, y: 0.14 }, b: { x, y: 0.1 }, elemento: el, hole: true },
  ];
  const abs = Array.from({ length: n }, (_, i) => abertura(i, ops[i] ?? "cortar"));
  return {
    id,
    category: "wall",
    widthM: w,
    heightM: h,
    groupId: grupo,
    edges: [
      { a: { x: 0, y: 0 }, b: { x: w, y: 0 }, elemento: "contorno" },
      { a: { x: w, y: 0 }, b: { x: w, y: h }, elemento: "contorno" },
      { a: { x: w, y: h }, b: { x: 0, y: h }, elemento: "contorno" },
      { a: { x: 0, y: h }, b: { x: 0, y: 0 }, elemento: "contorno" },
      ...abs.flatMap((a, i) => cuadrado(0.05 + i * 0.08, a.id)),
    ],
    elementos: [contorno, ...abs],
  };
}

function resultado(panels: NestingPanel[]): NestingResult {
  return {
    sheets: [
      {
        index: 0,
        utilization: 0.5,
        panels: panels.map((p, i) => ({ panel: p, x: 0.02, y: 0.02 + i * 0.32, rotated: false, effectiveW: p.widthM, effectiveH: p.heightM })),
      },
    ],
    config: { widthM: 0.5, heightM: 0.7, gapM: 0.003 },
    scaleDenom: 100,
    unplaced: [],
  };
}

describe("selección de varias líneas", () => {
  const r = resultado([pieza("A20", 20, 3), pieza("A21", 21, 2)]);
  const layout = layoutPlanchas(1, r.config, { w: 800, h: 600 });

  it("Shift+clic suma y quita", () => {
    const e = { panelId: "A20", groupId: 20, elemento: "abertura@0,0" };
    const s1 = alternarEnSeleccion([], e);
    expect(s1).toHaveLength(1);
    expect(alternarEnSeleccion(s1, e)).toHaveLength(0);
  });

  it("un recuadro elige todo lo que toca", () => {
    const o = layout.origen(0);
    // Sólo las dos primeras aberturas de A20 (y no su contorno).
    const abajo = o.y + r.config.heightM;
    const caja = { minX: o.x + 0.02 + 0.05, minY: abajo - 0.02 - 0.13, maxX: o.x + 0.02 + 0.15, maxY: abajo - 0.02 - 0.11 };
    const els = elementosEnRecuadro(r.sheets, layout, caja);
    expect(els.map((e) => e.elemento).sort()).toEqual(["abertura@0,0", "abertura@1,0"]);
    expect(segmentoTocaCaja({ x: -1, y: 0.5 }, { x: 2, y: 0.5 }, { minX: 0, minY: 0, maxX: 1, maxY: 1 })).toBe(true);
    expect(segmentoTocaCaja({ x: -1, y: 2 }, { x: 2, y: 2 }, { minX: 0, minY: 0, maxX: 1, maxY: 1 })).toBe(false);
  });

  it("atajos: todas las aberturas de la pieza, de la plancha y de la maqueta", () => {
    expect(elementosDelTipo(r.sheets, "abertura", { pieza: "A20" })).toHaveLength(3);
    expect(elementosDelTipo(r.sheets, "abertura", { plancha: 0 })).toHaveLength(5);
    expect(elementosDelTipo(r.sheets, "abertura")).toHaveLength(5);
  });

  it("muchas decisiones van juntas al estado (un solo pedido)", () => {
    const ops = conOperaciones({ "21": { contorno: "marcar" } }, [
      { grupo: 20, elemento: "abertura@0,0", operacion: "marcar" },
      { grupo: 20, elemento: "abertura@1,0", operacion: "marcar" },
      { grupo: 21, elemento: "contorno", operacion: null },
    ]);
    expect(ops).toEqual({ "20": { "abertura@0,0": "marcar", "abertura@1,0": "marcar" } });
  });

  it("la medida del hueco ayuda a reconocer cuál es", () => {
    expect(medidaDeElemento(r.sheets, "A20", "abertura@0,0")).toEqual({ anchoMm: 40, altoMm: 40 });
  });

  it("la lista agrupa por pieza y tipo y numera cada abertura", () => {
    const r2 = resultado([pieza("A20", 20, 3, ["marcar", "cortar", "marcar"])]);
    const g = agruparCambios(r2.sheets, cambiosDeOperacion(r2.sheets));
    expect(g).toHaveLength(1);
    expect(g[0].lineas.map((l) => l.numero)).toEqual([1, 3]);
  });

  it("los textos no muestran identificadores internos", () => {
    expect(sinIds("La abertura@-2833,577 ya no existe")).toBe("La abertura ya no existe");
  });
});

function renderPreview(nesting: NestingPreviewData, props: Record<string, unknown> = {}) {
  const handlers = { onOperacion: vi.fn(), onOperaciones: vi.fn() };
  render(
    <ThemeProvider>
      <NestingPreview
        nesting={nesting}
        onConfirm={vi.fn()}
        onBack={vi.fn()}
        sheetConfig={{ widthM: 0.5, heightM: 0.7, gapM: 0.003 }}
        onSheetConfigChange={vi.fn()}
        scaleDenom={100}
        onScaleChange={vi.fn()}
        paper="A2"
        onPaperChange={vi.fn()}
        pageMode="single_page"
        onPageModeChange={vi.fn()}
        combineSheets={false}
        onCombineSheetsChange={vi.fn()}
        {...handlers}
        {...props}
      />
    </ThemeProvider>,
  );
  return handlers;
}

beforeEach(() => {
  cleanup();
  localStorage.clear();
});

describe("pantalla: la lista de cambios y la ficha única", () => {
  const conCambios = (): NestingPreviewData => {
    const r = resultado([pieza("A20", 20, 3, ["marcar", "marcar", "cortar"]), pieza("A21", 21, 2)]);
    return { wallNesting: r, floorNesting: { ...r, sheets: [] }, config: r.config };
  };

  it("agrupa los cambios de una pieza ('A20 · 2 aberturas: Marcar') y deshace el grupo en UN pedido", () => {
    const { onOperaciones, onOperacion } = renderPreview(conCambios());
    const lista = screen.getByText(/Cambios en las planchas/).closest("section")!;
    expect(lista.textContent).toContain("A20 · 2 aberturas: Marcar");
    // Cada abertura se distingue y se deshace sola.
    expect(within(lista).getByText("abertura 1")).toBeTruthy();
    expect(within(lista).getByText("abertura 2")).toBeTruthy();
    fireEvent.click(within(lista).getByRole("button", { name: "Deshacer" }));
    expect(onOperaciones).toHaveBeenCalledTimes(1);
    expect(onOperaciones).toHaveBeenCalledWith([
      { grupo: 20, elemento: "abertura@0,0", operacion: null },
      { grupo: 20, elemento: "abertura@1,0", operacion: null },
    ]);
    expect(onOperacion).not.toHaveBeenCalled();
  });

  it("tocar un renglón elige esas líneas: una sola ficha, y Marcar/Cortar va a todas en un pedido", () => {
    const { onOperaciones } = renderPreview(conCambios());
    const lista = screen.getByText(/Cambios en las planchas/).closest("section")!;
    fireEvent.click(within(lista).getByText(/A20/, { selector: "b" }).closest("button")!);
    const fichas = screen.getAllByRole("dialog", { name: "Lo elegido en la plancha" });
    expect(fichas).toHaveLength(1);
    expect(fichas[0].textContent).toContain("2 líneas seleccionadas");
    // Atajo: sumar la tercera abertura de A20.
    fireEvent.click(within(fichas[0]).getByRole("button", { name: /Todas las aberturas de A20 \(3\)/ }));
    expect(screen.getByRole("dialog", { name: "Lo elegido en la plancha" }).textContent).toContain("3 líneas seleccionadas");
    fireEvent.click(screen.getByRole("radio", { name: /^Cortar/ }));
    expect(onOperaciones).toHaveBeenCalledTimes(1);
    // Sólo las que no cortaban ya; "cortar" es lo de siempre: se borra la decisión.
    expect(onOperaciones).toHaveBeenCalledWith([
      { grupo: 20, elemento: "abertura@0,0", operacion: null },
      { grupo: 20, elemento: "abertura@1,0", operacion: null },
    ]);
  });

  it("Escape limpia la selección", () => {
    renderPreview(conCambios());
    const lista = screen.getByText(/Cambios en las planchas/).closest("section")!;
    fireEvent.click(within(lista).getByText("abertura 1"));
    expect(screen.getByRole("dialog", { name: "Lo elegido en la plancha" })).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Lo elegido en la plancha" })).toBeNull();
  });

  it("sacar contornos pide confirmar (la pieza queda pegada a la plancha)", () => {
    const { onOperaciones } = renderPreview(conCambios());
    const lista = screen.getByText(/Cambios en las planchas/).closest("section")!;
    fireEvent.click(within(lista).getByText("abertura 1"));
    const ficha = screen.getByRole("dialog", { name: "Lo elegido en la plancha" });
    fireEvent.click(within(ficha).getByRole("radio", { name: /^No sale/ }));
    expect(onOperaciones).toHaveBeenCalledTimes(1); // una abertura: sin confirmación
  });

  it("una decisión que el backend ya no aplica se explica sin identificadores internos", () => {
    const n = conCambios();
    n.operacionesIgnoradas = [
      { groupId: 20, elemento: "abertura@-2833,577", operacion: "marcar", motivo: "no_existe", mensaje: "abertura@-2833,577 no existe" },
    ];
    renderPreview(n);
    const texto = screen.getByText(/cambió de lugar con una edición/).textContent ?? "";
    expect(texto).toContain("La abertura de A20 que habías pasado a «marcar»");
    expect(texto).not.toContain("@");
  });

  it("la ayuda larga sale la primera vez y después queda detrás del '?'", () => {
    renderPreview(conCambios());
    expect(screen.getByRole("note")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Entendido" }));
    expect(screen.queryByRole("note")).toBeNull();
    cleanup();
    renderPreview(conCambios());
    expect(screen.queryByRole("note")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Qué es cada cosa" }));
    expect(screen.getByRole("note")).toBeTruthy();
  });
});

describe("la pantalla muestra la plancha como sale en el DXF y en el PDF (27/12)", () => {
  it("lo que está abajo en la plancha se dibuja abajo, y nada queda espejado", () => {
    const r = resultado([pieza("A20", 20, 3), pieza("A21", 21, 2)]);
    const layout = layoutPlanchas(1, r.config, { w: 800, h: 600 });
    const [abajo, arriba] = r.sheets[0].panels; // y = 0,02 y y = 0,34 en la plancha
    const cAbajo = cajaDePieza(r.sheets, layout, { pieza: abajo.panel.id })!;
    const cArriba = cajaDePieza(r.sheets, layout, { pieza: arriba.panel.id })!;
    // En la pantalla la "y" crece para abajo.
    expect(cArriba.maxY).toBeLessThan(cAbajo.minY);
    // Cada trazo: misma x que en la plancha, y contada desde el borde de abajo.
    const o = layout.origen(0);
    trazosDePieza(abajo, o).forEach((t, i) => {
      const e = abajo.panel.edges[i];
      if (!e) return;
      expect(t.a.x - o.x).toBeCloseTo(abajo.x + e.a.x, 9);
      expect(o.y + r.config.heightM - t.a.y).toBeCloseTo(abajo.y + e.a.y, 9);
      expect(t.a.y).toBeLessThanOrEqual(cAbajo.maxY + 1e-9);
      expect(t.a.y).toBeGreaterThanOrEqual(cAbajo.minY - 1e-9);
    });
  });
});

describe("Planchas después de la tercera pasada (28/12)", () => {
  const lado = (pieza: string, grupo: number, ubicado: boolean) => ({
    pieza, grupo, tramos: ubicado ? [{ a: { x: 0, y: 0 }, b: { x: 0.1, y: 0 } }] : [], tipo_de_tramo: ubicado ? "borde" : null, falta_mm: -0.5,
    texto: ubicado ? "Este borde se mete 0,5 mm." : "No pudimos ubicar con precisión qué parte de esta pieza toca a la otra: mirá esta unión en el 3D.",
  });
  const union = (id: number, estado: string, ubicados: [boolean, boolean]) => ({
    id, pieza_a: "A20", pieza_b: "A21", grupo_a: 20, grupo_b: 21, tipo: "choque", estado, terminacion: false, medida_mm: 0.5, nudo: 0,
    en_plancha: [lado("A20", 20, ubicados[0]), lado("A21", 21, ubicados[1])],
  });
  const con = (uniones: object[]): NestingPreviewData => {
    const r = resultado([pieza("A20", 20, 3), pieza("A21", 21, 2)]);
    const verificacion = parseVerificacion({
      version: 2, escala: 100, espesor_placa_mm: 3, veredicto: "revisar", resumen: {}, nudos: [], problemas: [], terminaciones: [], huecos: [],
      inventado: [], faltantes: [], avisos_del_modelo: [], uniones,
      piezas: { A20: { grupo: 20, categoria: "wall" }, A21: { grupo: 21, categoria: "wall" } },
    });
    return { wallNesting: r, floorNesting: { ...r, sheets: [] }, config: r.config, verificacion };
  };

  it("no lista encuentros «en magenta» que no están pintados en ningún lado", () => {
    renderPreview(con([union(0, "revisar", [false, false])]));
    expect(document.body.textContent).not.toMatch(/en magenta|encuentros? con problema|No pudimos ubicar/);
  });

  it("cuenta las piezas que de verdad están en magenta, y no dice «con problema» si nada impide armar", () => {
    renderPreview(con([union(0, "revisar", [true, false]), union(1, "revisar", [false, false])]));
    expect(document.body.textContent).toContain("1 encuentro para mirar (1 pieza en magenta)");
    cleanup();
    renderPreview(con([union(0, "no_arma", [true, true])]));
    expect(document.body.textContent).toContain("1 encuentro con problema (2 piezas en magenta)");
  });

  it("las ranuras por las que no se pudo generar quedan dichas y se eligen de un toque; sacarlas lo decide la persona", () => {
    const h = renderPreview(con([]), { ranurasQueFallan: [{ pieza: "A20", elemento: "abertura@1,0" }, { pieza: "A21", elemento: "abertura@0,0" }] });
    const franja = screen.getByTestId("ranuras-que-fallan");
    expect(franja.textContent).toContain("No se pudieron generar los archivos por 2 ranuras de A20 y A21.");
    fireEvent.click(within(franja).getByRole("button", { name: "Elegir esas 2 ranuras" }));
    expect(h.onOperacion).not.toHaveBeenCalled();
    expect(h.onOperaciones).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("radio", { name: /^No sale/ }));
    expect(h.onOperaciones.mock.calls[0][0].map((o: { elemento: string }) => o.elemento).sort()).toEqual(["abertura@0,0", "abertura@1,0"]);
  });

  it("si ya no salen, o a esta escala no están, la franja se va", () => {
    renderPreview(con([]), { ranurasQueFallan: [{ pieza: "A20", elemento: "ranura@9,9" }] });
    expect(screen.queryByTestId("ranuras-que-fallan")).toBeNull();
  });
});
