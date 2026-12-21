import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ThemeProvider } from "@/context/ThemeContext";
import NestingPreview from "@/components/NestingPreview";
import type { NestingPreviewData } from "@/core/pipeline";
import type { NestingPanel, NestingResult } from "@/core/sheet-nester";

const BOX = 300;

// jsdom no trae ResizeObserver; el lienzo lo usa para medirse.
class NoopResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal("ResizeObserver", NoopResizeObserver);

function panel(id: string, category: "wall" | "floor"): NestingPanel {
  return {
    id,
    category,
    widthM: 0.4,
    heightM: 0.3,
    edges: [
      { a: { x: 0, y: 0 }, b: { x: 0.4, y: 0 } },
      { a: { x: 0.4, y: 0 }, b: { x: 0.4, y: 0.3 } },
    ],
  };
}

function result(ids: string[], category: "wall" | "floor"): NestingResult {
  return {
    sheets: [
      {
        index: 0,
        utilization: 0.5,
        panels: ids.map((id, i) => ({
          panel: panel(id, category),
          x: 0.1 + i * 0.5,
          y: 0.1,
          rotated: false,
          effectiveW: 0.4,
          effectiveH: 0.3,
        })),
      },
    ],
    config: { widthM: 1.2, heightM: 0.8, gapM: 0.01 },
    scaleDenom: 50,
    unplaced: [],
  };
}

const nesting: NestingPreviewData = {
  wallNesting: result(["M1", "M2"], "wall"),
  floorNesting: result(["P1"], "floor"),
  config: { widthM: 1.2, heightM: 0.8, gapM: 0.01 },
};

function renderPreview() {
  render(
    <ThemeProvider>
      <NestingPreview
        nesting={nesting}
        onConfirm={vi.fn()}
        onBack={vi.fn()}
        sheetConfig={nesting.config}
        onSheetConfigChange={vi.fn()}
        scaleDenom={50}
        onScaleChange={vi.fn()}
        paper="A4"
        onPaperChange={vi.fn()}
        pageMode="single_page"
        onPageModeChange={vi.fn()}
        combineSheets={false}
        onCombineSheetsChange={vi.fn()}
      />
    </ThemeProvider>,
  );

  // El recuadro del lienzo es el contenedor del canvas; jsdom no mide nada.
  const box = document.querySelector("canvas")!.parentElement as HTMLElement;
  box.getBoundingClientRect = () =>
    ({
      left: 0, top: 0, right: 600, bottom: BOX,
      width: 600, height: BOX, x: 0, y: 0,
      toJSON: () => ({}),
    }) as DOMRect;
  return box;
}

/** Porcentaje que muestra el control de zoom del visor. */
function zoomLabel() {
  return screen.getByTestId("zoom").textContent;
}

/** Rueda nativa: React registra `wheel` como pasivo, el componente usa el nativo. */
function wheel(box: HTMLElement, deltaY: number, at = { x: 300, y: 150 }) {
  const e = new Event("wheel", { bubbles: true, cancelable: true });
  Object.assign(e, { deltaY, deltaX: 0, deltaMode: 0, clientX: at.x, clientY: at.y });
  fireEvent(box, e); // fireEvent envuelve el despacho en act()
  return e;
}

beforeEach(() => {
  cleanup();
  localStorage.clear();
});

describe("NestingPreview — movimiento del visor de planchas", () => {
  it("paredes y pisos van en UN solo visor (una grilla), no en dos recuadros", () => {
    renderPreview();
    expect(document.querySelectorAll("canvas")).toHaveLength(1);
    expect(screen.getByLabelText("Ver paredes, plancha 1")).toBeTruthy();
    expect(screen.getByLabelText("Ver pisos, plancha 1")).toBeTruthy();
  });

  it("la ruedita hacia arriba acerca el lienzo", () => {
    const box = renderPreview();
    expect(zoomLabel()).toBe("100%");
    wheel(box, -200);
    expect(parseInt(zoomLabel()!, 10)).toBeGreaterThan(100);
  });

  it("la rueda sobre el lienzo nunca scrollea la página (ni acercando ni alejando)", () => {
    const box = renderPreview();
    expect(wheel(box, 300).defaultPrevented).toBe(true);
    expect(wheel(box, -300).defaultPrevented).toBe(true);
  });

  it("se puede alejar un poco más que 'ver todo', con un tope", () => {
    const box = renderPreview();
    for (let i = 0; i < 20; i++) wheel(box, 400);
    expect(zoomLabel()).toBe("50%");
  });

  it("el botón de ver todo y el doble clic fuera de las planchas vuelven al encuadre completo", () => {
    const box = renderPreview();
    wheel(box, -400);
    expect(zoomLabel()).not.toBe("100%");
    fireEvent.click(screen.getByLabelText("Ver todo"));
    expect(zoomLabel()).toBe("100%");
    expect(screen.getByLabelText("Ver todo")).toBeDisabled();

    wheel(box, -400);
    // Una esquina del recuadro, fuera de toda plancha.
    fireEvent.doubleClick(box, { clientX: 1, clientY: 1 });
    expect(zoomLabel()).toBe("100%");
  });

  it("la tecla 0 vuelve a ver todo; + y − hacen zoom", () => {
    renderPreview();
    fireEvent.keyDown(window, { key: "+" });
    expect(parseInt(zoomLabel()!, 10)).toBeGreaterThan(100);
    fireEvent.keyDown(window, { key: "0" });
    expect(zoomLabel()).toBe("100%");
    fireEvent.keyDown(window, { key: "-" });
    expect(parseInt(zoomLabel()!, 10)).toBeLessThan(100);
  });

  it("el índice encuadra una plancha", () => {
    renderPreview();
    fireEvent.click(screen.getByLabelText("Ver pisos, plancha 1"));
    expect(parseInt(zoomLabel()!, 10)).toBeGreaterThan(100);
  });

  it("los botones +/- también hacen zoom, para quien no usa rueda", () => {
    renderPreview();
    fireEvent.click(screen.getByLabelText("Acercar"));
    expect(parseInt(zoomLabel()!, 10)).toBeGreaterThan(100);
    fireEvent.click(screen.getByLabelText("Alejar"));
    expect(zoomLabel()).toBe("100%");
  });
});
