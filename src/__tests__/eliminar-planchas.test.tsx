// Eliminar piezas y líneas desde la plancha, y recuperarlas (pedido del 24/12).
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { ThemeProvider } from "@/context/ThemeContext";
import NestingPreview from "@/components/NestingPreview";
import type { NestingPreviewData } from "@/core/pipeline";
import type { NestingPanel, NestingResult } from "@/core/sheet-nester";
import type { ElementoPieza, Operacion } from "@/core/operaciones";
import type { ElegidoConDatos } from "@/core/plancha-edicion";
import { lineasEliminables, overridesConPiezas, piezasEliminadas, queEliminar } from "@/core/eliminar-planchas";

vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

const elemento = (id: string, operacion: Operacion = "cortar", permitidas: Operacion[] = ["cortar", "marcar", "omitir"]): ElementoPieza => ({
  id, tipo: id.split("@")[0], operacion, porDefecto: "cortar", permitidas, aviso: null,
});
const elegido = (pieza: string, groupId: number | null, e: ElementoPieza): ElegidoConDatos => ({
  sel: { panelId: pieza, groupId, elemento: e.id }, pieza, plancha: 0, elemento: e,
});

describe("qué se elimina", () => {
  it("con un contorno va la pieza; sus líneas no se piden aparte", () => {
    const r = queEliminar([
      elegido("A1", 1, elemento("contorno")), elegido("A1", 1, elemento("abertura@0,0")),
      elegido("A2", 2, elemento("abertura@1,0")),
    ]);
    expect(r.piezas).toEqual([{ grupo: 1, nombre: "A1" }]);
    expect(r.lineas.map((d) => d.pieza)).toEqual(["A2"]);
  });
  it("no ofrece lo que ya no sale, lo que no se puede sacar ni lo que no tiene grupo", () => {
    expect(lineasEliminables([
      elegido("A1", 1, elemento("abertura@0,0", "omitir")),
      elegido("A1", 1, elemento("flex@0,0", "cortar", ["cortar"])),
      elegido("E1", null, elemento("abertura@0,0")),
    ])).toEqual([]);
  });
});

describe("los descartes del proyecto", () => {
  const antes = [{ groupId: 1, newCategory: "wall" as const }, { groupId: 9, newCategory: "discard" as const }];
  it("eliminar y recuperar deja todo como estaba, también lo que el usuario había reclasificado", () => {
    const sin = overridesConPiezas(antes, { eliminar: [{ grupo: 1, nombre: "A1" }, { grupo: 2, nombre: "A2" }] });
    expect(sin.filter((o) => o.newCategory === "discard").map((o) => o.groupId).sort()).toEqual([1, 2, 9]);
    const otra = overridesConPiezas(sin, { restaurar: [1, 2] }, new Map([[1, antes[0]]]));
    expect([...otra].sort((a, b) => a.groupId - b.groupId)).toEqual(antes);
  });
  it("la lista trae lo que descartó el usuario, no lo que descartó el motor", () => {
    const grupos = [{ id: 1, label: "Pared 1", category: "wall" }, { id: 9, label: "Descartado 9", category: "discard" }];
    const ov = [{ groupId: 1, newCategory: "discard" as const }, { groupId: 9, newCategory: "discard" as const }];
    expect(piezasEliminadas(ov, grupos)).toEqual([{ grupo: 1, nombre: "Pared 1" }]);
    expect(piezasEliminadas(ov, grupos, new Map([[1, "A1"]]))).toEqual([{ grupo: 1, nombre: "A1" }]);
  });
});

const cuadrado = (x: number, y: number, l: number, el: string) =>
  [[0, 0, 1, 0], [1, 0, 1, 1], [1, 1, 0, 1], [0, 1, 0, 0]].map(([a, b, c, d]) => ({
    a: { x: x + a * l, y: y + b * l }, b: { x: x + c * l, y: y + d * l }, elemento: el,
  }));

function preview(props: Record<string, unknown> = {}) {
  const panel = {
    id: "A20", widthM: 0.3, heightM: 0.3, groupId: 20,
    edges: [...cuadrado(0, 0, 0.3, "contorno"), ...cuadrado(0.1, 0.1, 0.04, "abertura@0,0")],
    elementos: [elemento("contorno"), elemento("abertura@0,0", "marcar")],
  } as unknown as NestingPanel;
  const r = {
    sheets: [{ panels: [{ panel, x: 0.02, y: 0.02, rotated: false }], widthM: 0.5, heightM: 0.7 }],
    config: { widthM: 0.5, heightM: 0.7, gapM: 0.003 }, unplaced: [],
  } as unknown as NestingResult;
  const nesting = { wallNesting: r, floorNesting: { ...r, sheets: [] }, config: r.config } as NestingPreviewData;
  const onCambiarPiezas = vi.fn();
  render(
    <ThemeProvider>
      <NestingPreview
        nesting={nesting} onConfirm={vi.fn()} onBack={vi.fn()} sheetConfig={r.config} onSheetConfigChange={vi.fn()}
        scaleDenom={100} onScaleChange={vi.fn()} paper="A2" onPaperChange={vi.fn()} pageMode="single_page"
        onPageModeChange={vi.fn()} combineSheets={false} onCombineSheetsChange={vi.fn()} onOperacion={vi.fn()} onOperaciones={vi.fn()}
        onCambiarPiezas={onCambiarPiezas} {...props}
      />
    </ThemeProvider>,
  );
  return onCambiarPiezas;
}
const elegirAbertura = () => {
  const lista = screen.getByText(/Cambios en las planchas/).closest("section")!;
  fireEvent.click(within(lista).getByText(/A20/, { selector: "b" }).closest("button")!);
};

describe("la pantalla", () => {
  beforeEach(() => { cleanup(); localStorage.clear(); });

  it("la ficha ofrece eliminar la línea o la pieza entera", () => {
    const f = preview();
    elegirAbertura();
    fireEvent.click(screen.getByRole("button", { name: /Eliminar la pieza A20/ }));
    expect(f).toHaveBeenCalledTimes(1);
    expect(f).toHaveBeenCalledWith({ eliminar: [{ grupo: 20, nombre: "A20" }], operaciones: [] });
  });

  it("Supr elimina lo elegido; sin nada elegido no hace nada", () => {
    const f = preview();
    fireEvent.keyDown(window, { key: "Delete" });
    expect(f).not.toHaveBeenCalled();
    elegirAbertura();
    fireEvent.keyDown(window, { key: "Delete" });
    expect(f).toHaveBeenCalledWith({
      eliminar: [], operaciones: [{ grupo: 20, elemento: "abertura@0,0", operacion: "omitir" }],
    });
  });

  it("Retroceso escribiendo en un campo no elimina nada", () => {
    const f = preview();
    elegirAbertura();
    const campo = document.body.appendChild(document.createElement("input"));
    fireEvent.keyDown(campo, { key: "Backspace" });
    campo.remove();
    expect(f).not.toHaveBeenCalled();
  });

  it("mientras recalcula no elimina", () => {
    const f = preview({ isRecomputing: true });
    elegirAbertura();
    fireEvent.keyDown(window, { key: "Delete" });
    expect(f).not.toHaveBeenCalled();
  });

  it("lo eliminado queda en una lista y se recupera de a una o todo junto", () => {
    const f = preview({ eliminadas: [{ grupo: 5, nombre: "A5" }, { grupo: 6, nombre: "B1" }] });
    fireEvent.click(screen.getByRole("button", { name: "Recuperar A5" }));
    expect(f).toHaveBeenLastCalledWith({ restaurar: [5] });
    fireEvent.click(screen.getByRole("button", { name: "Recuperar todas" }));
    expect(f).toHaveBeenLastCalledWith({ restaurar: [5, 6] });
  });
});
