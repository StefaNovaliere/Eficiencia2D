// @vitest-environment jsdom
// Tercera prueba de uso, C4: el cartel de después de un arreglo dice lo que pasó, igual en la revisión y en Planchas.
// Y D1/D2: «Tu edificio», a la vista y corregible.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { ThemeProvider } from "@/context/ThemeContext";
import NestingPreview from "@/components/NestingPreview";
import type { NestingPreviewData } from "@/core/pipeline";
import type { NestingPanel, NestingResult } from "@/core/sheet-nester";
import { parseVerificacion } from "@/core/verificacion";

vi.mock("@/components/InteractiveAssemblyViewer", () => ({ default: () => <div data-testid="visor" /> }));
const proyecto = vi.hoisted(() => ({ actual: {} as Record<string, unknown> }));
vi.mock("@/context/ProjectContext", () => ({ useProjectContext: () => proyecto.actual }));
import AssemblyWindow, { type AssemblyWindowProps } from "@/components/AssemblyWindow";

vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
afterEach(cleanup);
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

const P0 = { x: 0, y: 0, z: 0 };
const vacio = {
  version: 2, escala: 50, espesor_placa_mm: 3, veredicto: "listo", resumen: { uniones: 10, uniones_ok: 10 },
  piezas: { A1: { grupo: 1, categoria: "wall", estado: "ok" }, B1: { grupo: 11, categoria: "floor", estado: "ok" } },
  nudos: [], problemas: [], uniones: [], terminaciones: [], huecos: [], inventado: [], faltantes: [], avisos_del_modelo: [],
};
const leer = (extra: object = {}) => parseVerificacion({ ...vacio, ...extra })!;
const hueco = { id: 0, piezas: ["A1", "B1"], grupos: [1, 11], medida_mm: 0.6, medida_cm_edificio: 3, largo_cm_edificio: 100, punto: P0, texto: "Quedan separadas.", pregunta: "¿Es a propósito?" };
const CON_HUECO = {
  veredicto: "revisar", huecos: [hueco],
  cerrar_huecos: { tipo: "cerrar_huecos", etiqueta: "Cerrar el hueco", texto: "", cantidad: 1, aplicar: { correcciones_de_borde: [{ grupo: 1, contra: 11, hasta: "tocar" }] } },
};
const nudo = {
  id: 0, estado: "no_arma", quien: "decidir", quien_texto: "", titulo: "A1 · B1: se pisan (1,2 mm)", tipos: ["choque"], piezas: ["A1", "B1"], grupos: [1, 11],
  punto: P0, uniones: [0], problemas: [], peor_mm: 1.2, peor_cm_edificio: 6, acciones: [],
  mover_borde: [],
};
const faltante = { id: 0, tipo: "recorte_a_mano", grupos: [40], etiqueta: "Muro", area_m2_edificio: 0.3, texto: "Muro: 0,3 m²", punto: P0 };

const panel = (id: string) => ({ id, category: id[0] === "B" ? "floor" : "wall", source_group_id: 0, width_m: 5, height_m: 3, area_m2: 15, centroid: P0, normal: { x: 0, y: 0, z: 1 }, label: id });
const data = { panels: ["A1", "B1"].map(panel), elevations: { front: { label: "Frente", panel_ids: ["A1", "B1"] } }, steps: [], totals: { wall_count: 1, floor_count: 1, total_panels: 2 } };
const caja = (x: number, y: number, z: number) => [{ vertices: [P0, { x, y, z }, { x, y: 0, z: 0 }] }];
const UNIDAD = { unidad: "m", elegida: true, dudosa: false, largoM: 12, opciones: [{ unidad: "m", nombre: "metros", largoM: 12 }, { unidad: "in", nombre: "pulgadas", largoM: 0.3 }] };
const phase1 = {
  faces: caja(12, 6.5, 8), rawFaces: [], groups: [], joints: [], adjustments: [], wallWallJoints: [], warnings: [], preSplitFaceCount: 0,
  suggestedMerges: [], stem: "", appliedAxis: "Y", unidad: UNIDAD,
};
const poner = (extra: object = {}) => {
  proyecto.actual = { instructivoData: { verificacion: leer(extra), warnings: [], aberturasCerradas: null }, scale: 50, vanosAbiertos: true, cortarEscaleras: true, caras: {}, placaMm: 3 };
};
const props = (p: object = {}) =>
  ({ data, loading: false, error: null, phase1, categoryOverrides: new Map(), onClose: vi.fn(), onReload: vi.fn(), onAplicarAccion: vi.fn().mockResolvedValue(undefined), onDeshacerAccion: vi.fn().mockResolvedValue(true), ...p }) as unknown as AssemblyWindowProps;

describe("C4 en la revisión", () => {
  it("cerrar un hueco que pone la maqueta en verde: lo dice, con lo que cambió", async () => {
    poner(CON_HUECO);
    const p = props();
    const { rerender } = render(<AssemblyWindow {...p} />);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Cerrar el hueco" })));
    poner();
    rerender(<AssemblyWindow {...p} />);
    const cartel = screen.getByTestId("que-cambio");
    expect(cartel.textContent).toContain("Cerrar el hueco");
    expect(cartel.textContent).toContain("Ahora arma y podés cortar. 1 hueco menos.");
    expect(cartel.textContent).not.toMatch(/no resolvió|no apareció/);
  });

  it("si queda peor, lo dice primero y «Deshacer» está ahí", async () => {
    poner(CON_HUECO);
    const p = props();
    const { rerender } = render(<AssemblyWindow {...p} />);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Cerrar el hueco" })));
    poner({ veredicto: "no_arma", nudos: [nudo], resumen: { uniones: 10, uniones_ok: 8, uniones_no_arma: 2 } });
    rerender(<AssemblyWindow {...p} />);
    const cartel = screen.getByTestId("que-cambio");
    expect(cartel.textContent).toContain("Dejó de armar. Aparecieron 2 uniones que no encajan; 1 hueco menos.");
    fireEvent.click(within(cartel).getByRole("button", { name: "Deshacer" }));
    expect(p.onDeshacerAccion).toHaveBeenCalled();
  });
});

const CONFIG = { widthM: 1, heightM: 0.6, gapM: 0.003 };
const pieza = (id: string, category: "wall" | "floor", grupo: number): NestingPanel => ({
  id, category, widthM: 0.3, heightM: 0.2, groupId: grupo, edges: [{ a: P0, b: { x: 0.3, y: 0 }, elemento: "contorno" }],
  elementos: [{ id: "contorno", tipo: "contorno", operacion: id === "A1" ? "marcar" : "cortar", porDefecto: "cortar", permitidas: ["cortar", "marcar", "omitir"], aviso: null }],
});
const plancha = (panels: NestingPanel[]): NestingResult => ({
  sheets: [{ index: 0, utilization: 0.8, panels: panels.map((p) => ({ panel: p, x: 0.01, y: 0.01, rotated: false, effectiveW: 0.3, effectiveH: 0.2 })) }],
  config: CONFIG, scaleDenom: 50, unplaced: [],
});
const trabajo = (extra: object = {}): NestingPreviewData => ({ wallNesting: plancha([pieza("A1", "wall", 1)]), floorNesting: plancha([pieza("B1", "floor", 11)]), config: CONFIG, verificacion: leer(extra) });

describe("C4 en Planchas", () => {
  const nada = vi.fn();
  const pantalla = (nesting: NestingPreviewData, extra: object = {}) => (
    <ThemeProvider>
      <NestingPreview
        nesting={nesting} onConfirm={nada} onBack={nada} sheetConfig={CONFIG} onSheetConfigChange={nada} scaleDenom={50} onScaleChange={nada} paper="A4"
        onPaperChange={nada} pageMode="single_page" onPageModeChange={nada} combineSheets={false} onCombineSheetsChange={nada} onOperacion={nada}
        onCambiarPiezas={nada} {...extra}
      />
    </ThemeProvider>
  );

  it("sacar una pieza: dice que ya no se corta y lo que apareció, con la misma frase que la revisión", () => {
    const { rerender } = render(pantalla(trabajo(CON_HUECO)));
    const lista = screen.getByText(/Cambios en las planchas/).closest("section")!;
    const fila = within(lista).queryAllByText(/A1/, { selector: "b" })[0];
    if (fila) fireEvent.click(fila.closest("button")!);
    fireEvent.click(screen.getByRole("button", { name: /Eliminar la pieza A1/ }));
    rerender(pantalla(trabajo({ veredicto: "revisar", faltantes: [faltante], no_se_cortan: [{ id: 0, tipo: "sacadas", cantidad: 1, grupos: [1], texto: "x" }], piezas: { B1: vacio.piezas.B1 } })));
    const cartel = screen.getByTestId("que-cambio");
    expect(cartel.textContent).toContain("Ya no se corta 1 pieza; apareció 1 parte del modelo sin pieza; 1 hueco menos.");
    expect(cartel.textContent).not.toMatch(/no resolvió|no apareció/);
    expect(within(cartel).getByRole("button", { name: "Deshacer" })).toBeTruthy();
  });
});

describe("«Tu edificio» (D1 y D2)", () => {
  const abrir = (p: object = {}) => {
    poner();
    const pp = props({ onGirar: vi.fn(), onCambiarMedida: vi.fn(), ...p });
    return { p: pp, ...render(<AssemblyWindow {...pp} />) };
  };
  const linea = () => within(screen.getByTestId("tu-edificio"));

  it("dice cuánto mide, debajo del veredicto, con la escala y el material adentro", () => {
    poner();
    render(<AssemblyWindow {...props({ onGirar: vi.fn(), onCambiarMedida: vi.fn() })} />);
    const e = screen.getByTestId("tu-edificio");
    expect(e.textContent).toContain("Tu edificio mide 12 × 8 m de planta y 6,5 m de alto.");
    expect(linea().getByLabelText("Escala de la maqueta")).toBeTruthy();
    expect(linea().getByLabelText("Espesor de la placa")).toBeTruthy();
    expect(document.querySelector("[data-veredicto]")!.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(e.closest("details")).toBeNull();
  });

  it("corregirlo son dos botones con borde, al lado de la medida, con 40 px de alto para tocar", () => {
    abrir();
    for (const n of ["Cambiar la medida", "Girarlo"]) {
      const b = linea().getByRole("button", { name: n });
      expect(b).toHaveClass("btn", "btn-outline", "min-h-10", "max-sm:min-h-11");
      // En el mismo renglón que la medida.
      expect(b.closest("p, .items-center:has(> p)")!.textContent).toMatch(/^Tu edificio mide/);
    }
  });

  it("«Cambiar la medida» sale a Subir con la pregunta pedida; con un servidor que no la hace, no se ofrece", () => {
    const { p, unmount } = abrir();
    fireEvent.click(linea().getByRole("button", { name: "Cambiar la medida" }));
    expect(p.onCambiarMedida).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem("e2d-abrir-tamano")).toBe("1");
    unmount();
    abrir({ phase1: { ...phase1, unidad: undefined } });
    expect(linea().queryByRole("button", { name: /Cambiar la medida/ })).toBeNull();
  });

  it("girar avisa antes, se ve trabajando sin afirmar que arma, y dice cuando terminó", () => {
    const { p, rerender } = abrir();
    fireEvent.click(linea().getByRole("button", { name: "Girarlo" }));
    expect(p.onGirar).not.toHaveBeenCalled();
    expect(screen.getByRole("group", { name: "Girar el edificio" }).textContent).toMatch(/Se vuelve a calcular todo/);
    fireEvent.click(linea().getByRole("button", { name: "Girarlo" }));
    expect(p.onGirar).toHaveBeenCalledTimes(1);
    const girado = { ...phase1, appliedAxis: "Z", faces: caja(12, 8, 6.5) };
    const con = (x: object) => rerender(<AssemblyWindow {...({ ...p, ...x } as AssemblyWindowProps)} />);
    for (const x of [{ recalculando: true }, { phase1: girado }, { phase1: girado, loading: true }]) {
      con(x);
      expect(linea().getByRole("status").textContent).toMatch(/Girando el edificio/);
      expect(document.querySelector("[data-veredicto]")).toBeNull();
    }
    con({ phase1: girado, data: { ...data } });
    expect(screen.getByTestId("tu-edificio").textContent).toContain("8 m de alto");
    expect(linea().getByRole("status").textContent).toMatch(/Listo, lo giramos/);
    expect(document.querySelector("[data-veredicto]")).toBeTruthy();
  });

  it("si no se pudo girar, lo dice; y sin reporte la línea está igual", () => {
    const { p, rerender, unmount } = abrir();
    fireEvent.click(linea().getByRole("button", { name: /Girarlo/ }));
    fireEvent.click(linea().getByRole("button", { name: "Girarlo" }));
    rerender(<AssemblyWindow {...p} recalculando />);
    rerender(<AssemblyWindow {...p} />);
    expect(linea().getByRole("status").textContent).toMatch(/No se pudo girar/);
    unmount();
    abrir();
    proyecto.actual = { ...proyecto.actual, instructivoData: { verificacion: null, warnings: [], aberturasCerradas: null } };
    cleanup();
    render(<AssemblyWindow {...p} />);
    expect(linea().getByRole("button", { name: /Girarlo/ })).toBeTruthy();
  });
});
