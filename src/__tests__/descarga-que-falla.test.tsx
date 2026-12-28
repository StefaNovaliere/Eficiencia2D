// La descarga que falla por una ranura (28/12): lo que se conservó al volver al front del 27/12.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import PaymentPage from "@/app/payment/page";
import type { NestingPreviewData } from "@/core/pipeline";
import type { NestingPanel, NestingResult } from "@/core/sheet-nester";
import { usePago } from "@/core/pago";
import { leerRanurasQueFallan } from "@/core/ranuras-que-fallan";
import { parseVerificacion } from "@/core/verificacion";
import * as api from "@/services/api";
import { parseApiError } from "@/services/api-errors";
import { useUIStore } from "@/stores/uiStore";

const { push, proyecto, params } = vi.hoisted(() => ({
  push: vi.fn(),
  proyecto: { actual: {} as Record<string, unknown> },
  params: { actual: "" },
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(params.actual),
  usePathname: () => "/nesting",
}));
vi.mock("@/context/ProjectContext", () => ({ useProjectContext: () => proyecto.actual }));
vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ token: null, isLoadingAuth: false }) }));
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

const CONFIG = { widthM: 1, heightM: 0.6, gapM: 0.003, margenM: 0.003 };

function pieza(id: string, category: "wall" | "floor" | "escalera", grupo: number, w = 0.3, h = 0.2, marcada = false): NestingPanel {
  const permitidas = ["cortar", "marcar", "omitir"] as const;
  const el = (e: string, operacion: "cortar" | "marcar") => ({ id: e, tipo: e.split("@")[0], operacion, porDefecto: "cortar" as const, permitidas: [...permitidas], aviso: null });
  return {
    id, category, widthM: w, heightM: h, groupId: grupo,
    edges: [{ a: { x: 0, y: 0 }, b: { x: w, y: 0 }, elemento: "contorno" }],
    elementos: [el("contorno", "cortar"), el("abertura@0,0", marcada ? "marcar" : "cortar")],
  };
}
const plancha = (panels: NestingPanel[], utilization: number): NestingResult => ({
  sheets: panels.length
    ? [{ index: 0, utilization, panels: panels.map((p) => ({ panel: p, x: 0.01, y: 0.01, rotated: false, effectiveW: p.widthM, effectiveH: p.heightM })) }]
    : [],
  config: CONFIG, scaleDenom: 50, unplaced: [],
});
const reporte = (extra: object = {}) =>
  parseVerificacion({
    version: 2, escala: 50, espesor_placa_mm: 3, veredicto: "listo", resumen: {}, piezas: {}, nudos: [], problemas: [],
    uniones: [], terminaciones: [], huecos: [], inventado: [], faltantes: [], avisos_del_modelo: [], ...extra,
  })!;
/** `casa_dos_plantas` a 1:50 en 100 × 60, como la vio Fran: 18 %, 15 % y 2 %. */
const trabajo = (verificacion: object | null = {}, marcada = false): NestingPreviewData => ({
  wallNesting: plancha([pieza("A20", "wall", 20, 0.3, 0.2, marcada)], 0.18),
  floorNesting: plancha([pieza("B1", "floor", 30)], 0.15),
  escalerasNesting: plancha([pieza("E1-Z1", "escalera", 50)], 0.02),
  config: CONFIG,
  verificacion: verificacion && reporte(verificacion),
});

const setSavedOverrides = vi.fn((o: unknown) => { proyecto.actual = { ...proyecto.actual, savedOverrides: o }; });
beforeEach(() => {
  cleanup();
  vi.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  params.actual = "";
  usePago.setState({ activo: false, leida: true });
  const nada = vi.fn();
  proyecto.actual = {
    nestingData: trabajo(), setNestingData: nada, fileId: "f1", projectFileName: "casa.obj",
    phase1Result: { stem: "casa", appliedAxis: "Y", groups: [{ id: 20, label: "Pared Vertical - Sur #238", category: "wall" }], faces: [] },
    scale: 50, setScale: nada, paper: "A4", setPaper: nada, pdfPageMode: "single_page", setPdfPageMode: nada,
    combineSheets: false, setCombineSheets: vi.fn(), minAreaM2: 1, sheetConfig: CONFIG, setSheetConfig: vi.fn(),
    savedOverrides: [], setSavedOverrides, savedWallWallDecisions: new Map(), savedMerges: [], savedSplits: [], savedMarks: [],
    savedUserCuts: [], savedFlex: [], savedMarkLines: [], savedRibs: [], savedColumns: [], vanosAbiertos: true, placaMm: 3,
    cortarEscaleras: true, caras: {}, operaciones: {}, setOperaciones: nada, correccionesDeBorde: [], setCorreccionesDeBorde: nada,
    edicionesDeBorde: [], setEdicionesDeBorde: nada, persistSession: vi.fn(async () => {}), isLoadingSession: false,
    resetProject: nada, setAssemblyGuideData: nada,
  };
  vi.spyOn(api, "fetchNestingPreview").mockImplementation(async () => proyecto.actual.nestingData as NestingPreviewData);
});
afterEach(() => { vi.restoreAllMocks(); });

describe("si el servidor no pudo generar por el contorno de una pieza", () => {
  const MOTIVO = "No pudimos generar los archivos: la pieza A1 salió con el contorno abierto. Es un error del programa, no de tu modelo. No se generó nada.";
  const falla = async (cuerpo: object) => {
    params.actual = "generar=1";
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(api, "generateProjectFiles").mockImplementation(() => parseApiError(new Response(JSON.stringify(cuerpo), { status: 500 }), "x"));
    render(<PaymentPage />);
    return screen.findByRole("alert");
  };
  const CUERPO = { detail: MOTIVO, code: "contorno_abierto", piezas: ["A1"], que_hacer: "Elegila y tocá «No sale».", elementos: [{ pieza: "A1", elemento: "ranura@1,1" }, { mal: 1 }] };

  it("lo dice, con qué hacer, y no ofrece archivos que no hay", async () => {
    const a = await falla(CUERPO);
    expect(screen.getByRole("heading", { name: "No se generaron los archivos" })).toBeTruthy();
    expect(a.textContent).toContain(MOTIVO);
    expect(a.textContent).toContain("Elegila y tocá «No sale».");
    expect(document.body.textContent).not.toMatch(/Tus planchas están listas|Qué trae la descarga/);
    expect(useUIStore.getState().flowNav.canNext).toBe(false);
    fireEvent.click(within(a).getByRole("button", { name: "Volver a planchas" }));
    expect(push).toHaveBeenLastCalledWith("/nesting");
  });

  it("recuerda qué ranuras son, para marcarlas en Planchas; con otro error, no queda el aviso viejo", async () => {
    await falla(CUERPO);
    expect(leerRanurasQueFallan("f1")).toEqual([{ pieza: "A1", elemento: "ranura@1,1" }]);
    expect(leerRanurasQueFallan("otro")).toEqual([]);
    cleanup();
    await falla({ detail: "Se cortó." });
    expect(leerRanurasQueFallan("f1")).toEqual([]);
    expect(useUIStore.getState().flowNav.canNext).not.toBe(false);
  });
});
