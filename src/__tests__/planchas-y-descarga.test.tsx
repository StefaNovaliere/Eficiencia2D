// Tercera prueba de uso (27/12), Planchas y Descarga: B1, B2, B6, C7, E1 a E6 y E9.
// Todo sobre las pantallas enteras, con el reporte pasado por el parser de verdad.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ThemeProvider } from "@/context/ThemeContext";
import { leerRanurasQueFallan } from "@/core/ranuras-que-fallan";
import NestingPage from "@/app/nesting/page";
import PaymentPage from "@/app/payment/page";
import ContenidoDescarga from "@/components/ContenidoDescarga";
import ProbetaCard from "@/components/ProbetaCard";
import type { NestingPreviewData } from "@/core/pipeline";
import type { NestingPanel, NestingResult } from "@/core/sheet-nester";
import { usePago } from "@/core/pago";
import { parseAberturasCerradas, parseVerificacion } from "@/core/verificacion";
import * as api from "@/services/api";
import { useUIStore } from "@/stores/uiStore";
import { AvisoFinal } from "@/components/NestingPreview";
import { comoSeUne, textoComoSeUne } from "@/core/como-se-une";
import { pendientesDelTrabajo, recortarLista } from "@/core/planchas-corte";
import { leerSacadas, piezasSacadas, recordarCodigos } from "@/core/piezas-sacadas";
import { parseApiError } from "@/services/api-errors";
import techoHundido from "./fixtures/nesting-techo-hundido-100.json";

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
const FALTA = {
  veredicto: "revisar",
  faltantes: [{ id: 4, tipo: "superficie_descartada", grupos: [40], etiqueta: "Losa", area_m2_edificio: 86, texto: "Losa: 86 m²" }],
  lo_que_falta: [{ id: 0, tipo: "piso", entero: true, titulo: "Falta un piso o un techo: 86 m²", que_hacer: "Tocá «Cortarla».", faltantes: [4], accion: null }],
  problemas: [
    { id: 7, tipo: "tira_fragil", estado: "revisar", quien: "decidir", titulo: "A3: una tira de 0,7 mm puede romperse", piezas: ["A3"], grupos: [3], acciones: [] },
  ],
};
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

const planchas = () => render(<ThemeProvider><NestingPage /></ThemeProvider>);
const generar = async () => {
  await waitFor(() => expect(useUIStore.getState().flowNav.canNext).not.toBe(false));
  const { act } = await import("@testing-library/react");
  act(() => useUIStore.getState().flowNav.onNext!());
  return screen.getByRole("dialog", { name: "Antes de generar" });
};
const eliminarA20 = () => {
  const lista = screen.getByText(/Cambios en las planchas/).closest("section")!;
  fireEvent.click(within(lista).getByText(/A20/, { selector: "b" }).closest("button")!);
  fireEvent.click(screen.getByRole("button", { name: /Eliminar la pieza A20/ }));
};

describe("Planchas: lo importante a la vista", () => {
  it("C7: la frase de la revisión se ve sin tocar nada, con el enlace para volver", () => {
    proyecto.actual.nestingData = trabajo(FALTA);
    planchas();
    const v = screen.getByTestId("veredicto-planchas");
    expect(v.textContent).toContain("Falta un piso o un techo: no la cortes todavía");
    fireEvent.click(within(v).getByRole("button", { name: "Ver en la revisión" }));
    expect(push).toHaveBeenCalledWith("/review?assembly=1");
  });

  it("E5: la ayuda no se abre sola; con el dedo no habla de rueda ni de teclas", () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: /coarse/.test(q), addEventListener() {}, removeEventListener() {} }));
    planchas();
    expect(screen.queryByText("Cómo leer esta pantalla")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Qué es cada cosa" }));
    const texto = screen.getByRole("note").textContent!;
    expect(texto).toMatch(/con un dedo/);
    expect(texto).not.toMatch(/rueda|Shift|Supr|tecla|clic/);
    vi.stubGlobal("matchMedia", undefined);
  });

  it("E1: con poco uso dice los porcentajes y ofrece las dos salidas; no promete ahorros", async () => {
    planchas();
    expect(screen.getByText("¿Qué plancha usa tu taller?")).toBeTruthy();
    const a = screen.getByTestId("poco-uso");
    expect(a.textContent).toContain("Paredes 18 % · Pisos 15 % · Escaleras 2 %");
    expect(a.textContent).not.toMatch(/ahorr/);
    fireEvent.click(within(a).getByRole("button", { name: "Usar plancha de 60 × 40 cm" }));
    expect(proyecto.actual.setSheetConfig).toHaveBeenCalledWith(expect.objectContaining({ widthM: 0.6, heightM: 0.4 }));
    await waitFor(() => screen.getByTestId("poco-uso"));
    fireEvent.click(within(screen.getByTestId("poco-uso")).getByRole("button", { name: /Juntar paredes y pisos/ }));
    expect(proyecto.actual.setCombineSheets).toHaveBeenCalledWith(true);
    await waitFor(() => screen.getByTestId("poco-uso"));
    fireEvent.click(screen.getByRole("button", { name: "Dejarlas así" }));
    expect(screen.queryByTestId("poco-uso")).toBeNull();
  });

  it("E1: con la mitad usada, o sin nada para ofrecer, no molesta", () => {
    const n = trabajo();
    proyecto.actual.nestingData = { ...n, wallNesting: plancha([pieza("A1", "wall", 1)], 0.85), floorNesting: plancha([], 0), escalerasNesting: null };
    planchas();
    expect(screen.queryByTestId("poco-uso")).toBeNull();
    cleanup();
    // Una sola plancha poco usada, con una pieza que no entra en ninguna más chica.
    proyecto.actual.nestingData = { ...n, wallNesting: plancha([pieza("A1", "wall", 1, 0.95, 0.1)], 0.2), floorNesting: plancha([], 0), escalerasNesting: null };
    planchas();
    expect(screen.queryByTestId("poco-uso")).toBeNull();
  });

  it("E4: dice para qué sirve la probeta, antes que el resto del panel", () => {
    planchas();
    const panel = screen.getByRole("complementary", { name: "Detalle de las planchas" });
    const p = within(panel).getByTestId("probeta");
    expect(p.textContent).toContain("te dice si las ranuras entran justas");
    expect(p.compareDocumentPosition(screen.getByText("Datos para el taller")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe("el control antes de generar", () => {
  it("B1, B6: el veredicto y todos los renglones de «Primero, esto»", async () => {
    proyecto.actual.nestingData = trabajo(FALTA);
    planchas();
    const d = await generar();
    expect(within(d).getByText("Antes de generar, mirá esto")).toBeTruthy();
    expect(d.textContent).toContain("Falta un piso o un techo: no la cortes todavía");
    const filas = within(d).getAllByTestId("renglon-importante").map((x) => x.textContent);
    expect(filas).toHaveLength(2);
    expect(filas[0]).toContain("Falta un piso o un techo: 86 m²");
    expect(filas[1]).toContain("A3: una tira de 0,7 mm puede romperse");
    expect(d.textContent).toContain("Las 3 piezas entran en las planchas");
  });

  it("E6: «Volver a revisar» va a la revisión; «Seguir en planchas» sólo cierra", async () => {
    planchas();
    let d = await generar();
    fireEvent.click(within(d).getByRole("button", { name: "Seguir en planchas" }));
    expect(screen.queryByRole("dialog", { name: "Antes de generar" })).toBeNull();
    expect(push).not.toHaveBeenCalled();
    d = await generar();
    fireEvent.click(within(d).getByRole("button", { name: "Volver a revisar" }));
    expect(push).toHaveBeenCalledWith("/review?assembly=1");
  });

  it("todo bien: lo dice; sin control de armado: no lo dice", async () => {
    planchas();
    expect((await generar()).textContent).toContain("Todo listo para generar");
    cleanup();
    proyecto.actual.nestingData = trabajo(null);
    planchas();
    const d = await generar();
    expect(d.textContent).not.toContain("Todo listo para generar");
    expect(d.textContent).toContain("No pudimos comprobar si la maqueta arma");
  });

  it("B2, E9: una pieza eliminada y una línea a marcar se nombran, con el mismo código al ir y volver de la Descarga", async () => {
    proyecto.actual.nestingData = trabajo({}, true);
    const { unmount } = planchas();
    eliminarA20();
    expect(setSavedOverrides).toHaveBeenCalledWith([{ groupId: 20, newCategory: "discard" }]);
    // El servidor vuelve a acomodar sin la pieza; otra tiene una línea marcada.
    const nuevo = trabajo({});
    nuevo.floorNesting = plancha([pieza("B1", "floor", 30, 0.3, 0.2, true)], 0.15);
    nuevo.wallNesting = plancha([], 0);
    proyecto.actual.nestingData = nuevo;
    unmount();

    const { unmount: irse } = render(<PaymentPage />);
    expect(screen.getByText("Tus archivos de corte")).toBeTruthy();
    expect(screen.getByTestId("cambios-a-mano").textContent).toContain("Sacaste 1 pieza en las planchas: A20. No se corta.");
    irse();

    planchas();
    expect(screen.getByRole("button", { name: "Recuperar A20" })).toBeTruthy();
    expect(document.body.textContent).not.toContain("Pared Vertical");
    const d = await generar();
    expect(d.textContent).not.toContain("Todo listo para generar");
    expect(d.textContent).toContain("Sacaste 1 pieza en las planchas: A20. No se corta.");
    expect(d.textContent).toContain("Pasaste 1 línea a marcar, en B1: el láser la dibuja, no la corta.");
  });

  it("recuperar una pieza después de pasar por la Descarga devuelve lo que se había decidido sobre ella", () => {
    proyecto.actual.nestingData = trabajo({}, true);
    proyecto.actual.savedOverrides = [{ groupId: 20, newCategory: "floor" }];
    planchas().unmount();
    const { unmount } = planchas();
    eliminarA20();
    unmount();
    planchas();
    fireEvent.click(screen.getByRole("button", { name: "Recuperar A20" }));
    expect(setSavedOverrides).toHaveBeenLastCalledWith([{ groupId: 20, newCategory: "floor" }]);
  });
});

describe("lo mismo que dice la revisión, en Planchas y en Descarga", () => {
  const TAPADA = parseAberturasCerradas({ total: 1, aberturas: 1, vanos_abiertos: true, por_causa: { dentro_del_muro: 1 }, muros: [{ grupo: 20, nombre: "Norte", cantidad: 1 }], texto: "1 abertura(s) salen cerradas" });
  const conTapada = (v: object) => ({ ...trabajo(v), aberturasCerradas: TAPADA, nestingPlacements: new Map([[20, { panelId: "A20" }]]) }) as unknown as NestingPreviewData;

  it("una ventana que sale tapada se dice en las dos, con su pared", async () => {
    proyecto.actual.nestingData = conTapada({});
    planchas();
    const d = await generar();
    expect(d.textContent).toContain("1 abertura sale cerrada sin que lo pidieras");
    expect(d.textContent).toContain("En A20 · Norte");
    expect(d.textContent).not.toContain("Todo listo para generar");
    cleanup();
    render(<PaymentPage />);
    expect(screen.getByRole("region", { name: "Antes de cortar" }).textContent).toContain("1 abertura sale cerrada sin que lo pidieras");
  });

  it("la línea de arriba no termina en dos puntos si no lista nada debajo", async () => {
    proyecto.actual.nestingData = conTapada({ veredicto: "revisar" });
    planchas();
    expect(screen.getByTestId("veredicto-planchas").textContent).toContain("Arma. Hay cosas para revisar antes de cortar: nada de esto impide armar.");
    expect((await generar()).textContent).toContain("Arma. Revisá esto antes de cortar: nada de esto impide armar.");
  });

  it("lo que se sacó se dice una sola vez, con su código", async () => {
    sessionStorage.setItem("e2d-piezas-sacadas", JSON.stringify({ proyecto: "f1", nombres: [[20, "A20"]], previos: [] }));
    proyecto.actual.savedOverrides = [{ groupId: 20, newCategory: "discard" }];
    proyecto.actual.nestingData = trabajo({ no_se_cortan: [{ id: 0, tipo: "sacadas", cantidad: 1, grupos: [20], texto: "x" }] });
    planchas();
    const t = (await generar()).textContent!;
    expect(t.match(/Sacaste 1 pieza/g)).toHaveLength(1);
    expect(t).toContain("A20");
    // No nombra botones de la revisión: no hace falta mandar a nadie allá.
    expect(t).toContain("La maqueta sale sin ella.");
    expect(t).not.toContain("En la revisión: La maqueta");
  });

  it("si el modelo no quedó guardado en el navegador, se avisa en las dos", () => {
    proyecto.actual.sinGuardar = true;
    const { unmount } = planchas();
    expect(screen.getByRole("alert").textContent).toMatch(/no se pudo guardar en el navegador/);
    unmount();
    render(<PaymentPage />);
    expect(screen.getByRole("alert").textContent).toMatch(/no se pudo guardar en el navegador/);
  });
});

describe("Descarga", () => {
  it("los mismos renglones que en Planchas, con qué hacer, y el instructivo antes que los textos", async () => {
    proyecto.actual.nestingData = trabajo(FALTA);
    params.actual = "generar=1";
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:x", revokeObjectURL: () => {} }));
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    vi.spyOn(api, "generateProjectFiles").mockResolvedValue({
      zip_base64: "UEsFBgAAAAAAAAAAAAAAAAAAAAAAAA==", zip_filename: "casa_planos.zip",
      generated_files: ["LEEME.txt", "casa_Paredes_corte.dxf", "casa_Pisos_corte.dxf", "casa_Escaleras_corte.dxf", "casa_Acetato_corte.dxf"],
    } as never);
    render(<PaymentPage />);
    const instructivo = await screen.findByRole("button", { name: "Ver el instructivo de armado" });
    const estado = screen.getByRole("region", { name: "Antes de cortar" });
    expect(within(estado).getAllByTestId("renglon-importante")).toHaveLength(2);
    expect(estado.textContent).toContain("Falta un piso o un techo: 86 m²");
    expect(estado.textContent).toContain("Tocá «Cortarla».");
    expect(document.body.textContent).not.toMatch(/están listas/);
    const laser = screen.getByTestId("para-cortar");
    expect(laser.textContent).toContain("casa_Escaleras_corte.dxf");
    expect(instructivo.compareDocumentPosition(laser) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  const props = { stem: "casa", combineSheets: false, pageMode: "single_page" as const, escala: 50 };
  it("E2: nombra todos los _corte.dxf del .zip, menos el acetato, que va aparte", () => {
    render(
      <ContenidoDescarga {...props} nesting={trabajo()} zipNombre="casa.zip"
        archivos={["LEEME.txt", "x/casa_Paredes_corte.dxf", "x/casa_Paredes_corte.pdf", "x/casa_Escaleras_corte.dxf", "x/casa_Escaleras_con_referencias.pdf", "x/casa_Acetato_corte.dxf"]} />,
    );
    const nombres = [...screen.getByTestId("para-cortar").querySelectorAll("code")].map((c) => c.textContent);
    expect(nombres).toEqual(["casa_Paredes_corte.dxf", "casa_Escaleras_corte.dxf"]);
    expect(screen.getByText("Acetato (opcional):")).toBeTruthy();
    expect(screen.getByText("casa_Escaleras_con_referencias")).toBeTruthy();
  });

  it("E2, E3: antes de generar, un archivo por tipo de plancha; y los metros, al lado", () => {
    render(<ContenidoDescarga {...props} nesting={trabajo()} />);
    const t = screen.getByTestId("para-cortar").textContent!;
    expect(t).toContain("estos 3 archivos");
    expect(t).toContain("casa_Escaleras_corte.dxf");
    expect(t).toMatch(/Los DXF están en metros.*mil veces más chico.*importalo en metros o escalalo por 1000/);
  });
});

describe("E4: la probeta se lee sin bajarla y no promete lo que no hay", () => {
  it("«Cómo se usa» muestra los pasos, sin descarga, y dice que la medida no se carga acá", async () => {
    vi.spyOn(api, "fetchProbeta").mockResolvedValue({
      generatedFiles: [], zipBase64: "", zipFilename: "probeta.zip",
      instrucciones: { espesorNominalMm: 3, anchosMm: [], pasos: ["Cortá la probeta."], lectura: "Si la muesca que entra justa no es la de 3.1, van a quedar duros o flojos." },
    });
    const bajar = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    render(<ProbetaCard enPlanchas />);
    fireEvent.click(screen.getByRole("button", { name: "Cómo se usa" }));
    const t = (await screen.findByTestId("instrucciones-probeta")).textContent!;
    expect(t).toContain("Cortá la probeta.");
    expect(t).toContain("la de 3,1,");
    expect(t).toContain("Hoy esa medida no se puede cambiar acá.");
    expect(bajar).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Ocultar cómo se usa" }));
    expect(screen.queryByTestId("instrucciones-probeta")).toBeNull();
  });
});

// Segunda pasada (28/12): A1, A2, C1, C2, C3 y la pared que saca la persona.
const conRanura = (n: NestingPreviewData, operacion: "cortar" | "omitir" | null = "cortar"): NestingPreviewData => {
  for (const r of [n.wallNesting, n.floorNesting]) for (const sh of r.sheets) for (const p of sh.panels) for (const e of p.panel.edges) e.joint = false;
  if (operacion) Object.assign(n.wallNesting.sheets[0].panels[0].panel.edges[0], { joint: true, operacion });
  return n;
};
const avisoFinal = (p: ReturnType<typeof pendientesDelTrabajo>) =>
  render(<AvisoFinal pendientes={p} resumen="Láser" pago={false} onCerrar={vi.fn()} onRevisar={vi.fn()} onSeguir={vi.fn()} />);

describe("A2: los botones del cartel se ven siempre", () => {
  it.each([3, 12, 200])("con %i renglones", (n) => {
    const nudos = Array.from({ length: n }, (_, i) => ({
      id: i, titulo: `A${i} · B1: se pisan`, estado: "revisar", quien: "decidir", piezas: [`A${i}`, "B1"], grupos: [i, 999], tipos: ["choque"], uniones: [], acciones: [], peor_mm: 1,
    }));
    const { container } = avisoFinal(pendientesDelTrabajo(trabajo({ veredicto: "revisar", nudos }), []));
    const d = screen.getByRole("dialog", { name: "Antes de generar" });
    // Fuera de Planchas: adentro, la barra de abajo le quedaba encima.
    expect(container.contains(d)).toBe(false);
    expect(d.parentElement!.parentElement).toBe(document.body);
    // Se desplaza la lista y sólo la lista; los botones no están adentro ni se achican.
    const lista = within(d).getByTestId("lista-antes-de-generar");
    const botones = within(d).getByTestId("botones-antes-de-generar");
    expect(lista.className).toMatch(/min-h-0.*overflow-y-auto/);
    expect(d.querySelectorAll(".overflow-y-auto")).toHaveLength(1);
    expect(lista.contains(botones)).toBe(false);
    for (const x of d.children) if (x !== lista) expect(x.className).toContain("shrink-0");
    expect(within(botones).getByRole("button", { name: "Generar los archivos" })).toBeTruthy();
  });

  it("195 nombres no van enteros: los primeros y «y N más»", () => {
    const grupos = Array.from({ length: 195 }, (_, i) => i + 100);
    const nombres = new Map(grupos.map((g) => [g, `A${g}`]));
    const sacadas = piezasSacadas(grupos.map((groupId) => ({ groupId, newCategory: "discard" as const })), [], { nombres, previos: new Map() });
    const enElReporte = trabajo({ no_se_cortan: [{ id: 0, tipo: "sacadas", cantidad: 195, grupos, texto: "x" }] });
    for (const n of [trabajo(), enElReporte]) {
      cleanup();
      avisoFinal(pendientesDelTrabajo(n, sacadas));
      const t = screen.getByTestId("lista-antes-de-generar").textContent!;
      expect(t).toContain("Sacaste 195 piezas");
      expect(t).toContain("A111 y 183 más");
      expect(t).not.toContain("A150");
    }
    expect(recortarLista("Entre ellas, 14 piezas: 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13 y 14")).toBe("Entre ellas, 14 piezas: 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12 y 2 más");
    expect(recortarLista("Sin lista, una frase: nada más")).toBe("Sin lista, una frase: nada más");
  });

  it("debajo de «no la cortes todavía», generar no es el botón más fuerte", () => {
    avisoFinal(pendientesDelTrabajo(trabajo(FALTA), []));
    expect(screen.getByRole("button", { name: "Generar igual" }).className).not.toContain("btn-primary");
    expect(screen.getByRole("button", { name: "Volver a revisar" }).className).toContain("btn-primary");
    cleanup();
    avisoFinal(pendientesDelTrabajo(trabajo(), []));
    expect(screen.getByRole("button", { name: "Generar los archivos" }).className).toContain("btn-primary");
  });
});

describe("A1: el servidor no pudo generar", () => {
  const MOTIVO = "Error en generación: El archivo de corte tiene 4 extremo(s) de línea suelto(s): un contorno no cierra (por ejemplo en 312.4, 119.5 mm).";
  const falla = async (cuerpo: object) => {
    params.actual = "generar=1";
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(api, "generateProjectFiles").mockImplementation(() => parseApiError(new Response(JSON.stringify(cuerpo), { status: 500 }), "x"));
    render(<PaymentPage />);
    return screen.findByRole("alert", { name: "No se generó nada" });
  };

  it("lo dice, con las piezas y qué hacer, y no ofrece archivos que no hay", async () => {
    const a = await falla({ detail: MOTIVO, code: "contorno_abierto", piezas: ["A1", "A2"], que_hacer: "Probá sin cortar las escaleras." });
    expect(screen.getByRole("heading", { name: "No se generaron los archivos" })).toBeTruthy();
    expect(a.textContent).toContain("las piezas A1 y A2");
    expect(a.textContent).toContain("Probá sin cortar las escaleras.");
    expect(a.textContent).toContain(MOTIVO);
    expect(screen.queryByTestId("para-cortar")).toBeNull();
    expect(document.body.textContent).not.toMatch(/Para el láser|_corte/);
    const nav = useUIStore.getState().flowNav;
    expect(nav.nextLabel).toBe("Descargar .zip");
    expect(nav.canNext).toBe(false);
    expect(within(a).queryByRole("button", { name: "Probar de nuevo" })).toBeNull();
    fireEvent.click(within(a).getByRole("button", { name: "Volver a planchas" }));
    expect(push).toHaveBeenLastCalledWith("/nesting");
    fireEvent.click(within(a).getByRole("button", { name: "Volver a la revisión" }));
    expect(push).toHaveBeenLastCalledWith("/review?assembly=1");
  });

  it("recuerda qué ranuras son, para marcarlas en Planchas", async () => {
    await falla({ detail: MOTIVO, code: "contorno_abierto", piezas: ["A1"], que_hacer: "x", elementos: [{ pieza: "A1", elemento: "ranura@1,1" }, { mal: 1 }] });
    expect(leerRanurasQueFallan("f1")).toEqual([{ pieza: "A1", elemento: "ranura@1,1" }]);
    expect(leerRanurasQueFallan("otro")).toEqual([]);
    cleanup();
    // Otro error, sin ranuras: no queda el aviso viejo.
    await falla({ detail: MOTIVO });
    expect(leerRanurasQueFallan("f1")).toEqual([]);
  });

  it("si el servidor manda sólo el texto, anda igual y se puede probar de nuevo", async () => {
    const a = await falla({ detail: MOTIVO });
    expect(a.textContent).toContain(MOTIVO);
    expect(a.textContent).not.toMatch(/El problema está en/);
    fireEvent.click(within(a).getByRole("button", { name: "Probar de nuevo" }));
    await waitFor(() => expect(api.generateProjectFiles).toHaveBeenCalledTimes(2));
  });
});

describe("C1: se pega o lleva ranuras", () => {
  it("cuenta las piezas con ranura que se corta, como el LEEME", () => {
    const u = comoSeUne({ wallNesting: techoHundido.wall_nesting, floorNesting: techoHundido.floor_nesting } as never)!;
    expect(u.cortan.length).toBeGreaterThan(0);
    expect(textoComoSeUne(u)).toMatch(/^\d+ piezas? llevan? ranura \(.*\): ahí entra la pieza vecina\. El resto se pega\.$/);
    expect(textoComoSeUne({ cortan: [], sinCortar: ["A3"] })).toContain("elegiste no cortar ranuras de A3");
  });

  it("sin ranuras lo dicen Planchas y Descarga, y la probeta no insiste", () => {
    proyecto.actual.nestingData = conRanura(trabajo(), null);
    planchas();
    expect(screen.getByTestId("como-se-une").textContent).toContain("Cómo se une: la maqueta se pega. Ninguna pieza lleva ranuras");
    expect(screen.getByTestId("probeta").textContent).toContain("Tu maqueta se pega, sin ranuras: la probeta no hace falta.");
    cleanup();
    render(<PaymentPage />);
    expect(screen.getByTestId("como-se-une").textContent).toContain("la maqueta se pega");
    expect(screen.getByTestId("probeta").textContent).not.toMatch(/qué ranura|Antes del primer corte/);
    expect(within(screen.getByTestId("probeta")).getByRole("button", { name: "Descargar probeta" }).className).not.toContain("md:hidden");
    expect(useUIStore.getState().flowNav.secondaryLabel).toBeUndefined();
  });

  it("con ranuras nombra las piezas; sin el dato no afirma nada", () => {
    proyecto.actual.nestingData = conRanura(trabajo());
    planchas();
    expect(screen.getByTestId("como-se-une").textContent).toContain("1 pieza lleva ranura (A20)");
    expect(screen.getByTestId("probeta").textContent).toContain("si las ranuras entran justas");
    cleanup();
    proyecto.actual.nestingData = trabajo();
    planchas();
    expect(screen.queryByTestId("como-se-une")).toBeNull();
    expect(screen.getByTestId("probeta").textContent).not.toContain("no hace falta");
  });
});

it("C3: la probeta dice «de nuevo» sólo si se bajó", async () => {
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:x", revokeObjectURL: () => {} }));
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  vi.spyOn(api, "fetchProbeta").mockResolvedValue({
    generatedFiles: [], zipBase64: "", zipFilename: "p.zip", instrucciones: { espesorNominalMm: 3, anchosMm: [], pasos: ["Cortá."], lectura: "" },
  });
  render(<ProbetaCard />);
  fireEvent.click(screen.getByRole("button", { name: "Cómo se usa" }));
  await screen.findByTestId("instrucciones-probeta");
  fireEvent.click(screen.getByRole("button", { name: "Descargar probeta" }));
  await screen.findByRole("button", { name: "Descargar de nuevo" });
});

describe("C2: lo sacado, con el código que se vio", () => {
  const sacar = (grupo: number) => {
    proyecto.actual.savedOverrides = [{ groupId: grupo, newCategory: "discard" }];
    proyecto.actual.nestingData = trabajo({ no_se_cortan: [{ id: 0, tipo: "sacadas", cantidad: 1, grupos: [grupo], texto: "x" }] });
  };

  it("la que sacó en la pregunta de la revisión se llama A42 en las tres pantallas", async () => {
    localStorage.setItem("e2d-cortar:f1", JSON.stringify({ cortar: "", sacadas: [{ grupo: 20, nombre: "A42" }] }));
    sacar(20);
    planchas();
    expect(screen.getByRole("button", { name: "Recuperar A42" })).toBeTruthy();
    expect((await generar()).textContent).toContain("Sacaste 1 pieza: no se corta");
    expect(screen.getByRole("dialog").textContent).toContain("A42");
    cleanup();
    render(<PaymentPage />);
    expect(screen.getByRole("region", { name: "Antes de cortar" }).textContent).toContain("A42");
  });

  it("sin código, «una parte del modelo» y nunca el nombre de adentro; recuperarla y deshacer no lo vuelve un código", async () => {
    sacar(20);
    planchas();
    expect(screen.getByRole("button", { name: "Recuperar una parte del modelo (pared)" })).toBeTruthy();
    const d = await generar();
    expect(d.textContent).toContain("Sacaste 1 parte del modelo: no se corta");
    expect(document.body.textContent).not.toContain("Pared Vertical");
  });

  it("los códigos vistos en la revisión sirven para lo que se saque después", () => {
    recordarCodigos("f1", reporte({ piezas: { A7: { grupo: 20 }, A8: { grupo: 21 } } }));
    recordarCodigos("f1", reporte({ piezas: { A7: { grupo: 21 } } }));
    expect([...leerSacadas("f1").vistos!]).toEqual([[20, "A7"], [21, "A7"]]);
    expect(leerSacadas("otro").vistos!.size).toBe(0);
  });
});

describe("la pared que saca la persona", () => {
  /** `casa_dos_plantas` a 1:50 sin A4: faltan las dos caras que cubría, con otros grupos del modelo. */
  const SIN_ELLA = {
    veredicto: "revisar",
    faltantes: [214, 215].map((g, id) => ({ id, tipo: "pieza_incompleta", grupo: g, grupos: [g], etiqueta: "x", area_m2_edificio: 3.08, texto: "x" })),
    lo_que_falta: [0, 1].map((i) => ({
      id: i, tipo: "pared", entero: false, titulo: "A una pared le faltan 3,1 m²", faltantes: [i], accion: null,
      que_hacer: "Tocá «Ver» para ubicarla. Si no es a propósito, revisá esa parte en tu modelo 3D y volvé a subirlo.",
    })),
  };

  it("dice que la sacó, ofrece recuperarla y no manda a corregir el modelo; en la Descarga también", async () => {
    proyecto.actual.nestingData = trabajo({}, true);
    const nuevo = trabajo(SIN_ELLA);
    nuevo.wallNesting = plancha([], 0);
    vi.mocked(api.fetchNestingPreview).mockResolvedValue(nuevo);
    const { rerender } = planchas();
    eliminarA20();
    await waitFor(() => expect(JSON.parse(sessionStorage.getItem("e2d-piezas-sacadas")!).faltan).toEqual([[20, ["214", "215"]]]));
    proyecto.actual = { ...proyecto.actual, nestingData: nuevo };
    rerender(<ThemeProvider><NestingPage /></ThemeProvider>);
    expect((await screen.findByTestId("falta-por-lo-que-sacaste")).textContent).toContain("A20");
    expect(screen.getByTestId("falta-porque-la-sacaste").textContent).toContain("La sacaste vos: A20.");
    const d = await generar();
    expect(within(d).getByTestId("falta-por-sacar").textContent).toContain("La sacaste vos: A20.");
    expect(d.textContent).not.toContain("volvé a subirlo");
    // El veredicto del servidor no se toca.
    expect(d.textContent).toContain("Falta parte de una pared: no la cortes todavía");
    fireEvent.click(within(d).getByRole("button", { name: "Recuperar A20" }));
    expect(setSavedOverrides).toHaveBeenLastCalledWith([]);
    await waitFor(() => expect(JSON.parse(sessionStorage.getItem("e2d-piezas-sacadas")!).faltan).toEqual([]));
  });

  it("lo que ya faltaba antes sigue mandando a mirar el modelo", () => {
    const sacadas = piezasSacadas([{ groupId: 20, newCategory: "discard" }], [], { nombres: new Map([[20, "A20"]]), previos: new Map(), faltan: new Map([[20, ["214"]]]) });
    const p = pendientesDelTrabajo(trabajo(SIN_ELLA), sacadas);
    expect(p.faltaPorSacar).toBeNull();
    avisoFinal(p);
    const t = screen.getByTestId("lista-antes-de-generar").textContent!;
    expect(t).toContain("Una parte falta por eso");
    expect(t).toContain("volvé a subirlo");
  });
});

it("en el celular, «A mano» entra a lo ancho en «Opciones»; «Editar» no promete mover piezas", () => {
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: /max-width: 767px/.test(q), addEventListener() {}, removeEventListener() {} }));
  planchas();
  fireEvent.click(screen.getByRole("button", { name: /Opciones/ }));
  const boton = screen.getByRole("radio", { name: /A mano/ });
  expect(boton.className).toMatch(/min-w-0 flex-1 whitespace-normal/);
  expect(boton.parentElement!.className).toContain("w-full");
  fireEvent.click(screen.getByRole("button", { name: "Editar planchas" }));
  expect(screen.getByRole("radio", { name: "Mover la vista" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Qué es cada cosa" }));
  expect(screen.getByRole("note").textContent).toContain("Las piezas no se cambian de lugar a mano");
  vi.stubGlobal("matchMedia", undefined);
});
