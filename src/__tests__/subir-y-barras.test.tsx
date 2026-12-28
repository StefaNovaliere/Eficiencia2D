/**
 * Pantalla Subir, barra de abajo y barra de pasos después de la segunda pasada de la prueba de uso
 * (28/12): puntos A5, B4 y D1 a D8 de la lista. jsdom no mide: del celular se mira que el texto tenga
 * su línea y que la barra crezca, no los píxeles.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";

const push = vi.fn();
let pathname = "/home";
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), usePathname: () => pathname }));
vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ token: null, isAuthenticated: false, isLoadingAuth: false }) }));
vi.mock("@/context/SettingsContext", () => ({ useSettings: () => ({ settings: null, updateSettings: vi.fn() }) }));
vi.mock("@/components/SavedProjectsPicker", () => ({ default: () => null }));

const uploadModelFile = vi.fn();
const uploadDemoObj = vi.fn();
const confirmarUnidad = vi.fn();
vi.mock("@/services/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/services/api")>()),
  uploadModelFile: (...a: unknown[]) => uploadModelFile(...a),
  uploadDemoObj: (...a: unknown[]) => uploadDemoObj(...a),
  confirmarUnidad: (...a: unknown[]) => confirmarUnidad(...a),
}));

type Ctx = Record<string, unknown>;
let ctx: Ctx;
vi.mock("@/context/ProjectContext", () => ({ useProjectContext: () => ctx }));

import UploadForm from "@/components/UploadForm";
import AppHomePage from "@/app/home/page";
import FlowBottomBar from "@/components/shell/FlowBottomBar";
import CabeceraFlujo from "@/components/shell/CabeceraFlujo";
import StepIndicator from "@/components/StepIndicator";
import { CameraNavigationProvider } from "@/context/CameraNavigationContext";
import { MAQUETA_DIMINUTA_CM, MAQUETA_ENORME_CM, avisoMedidaMaqueta } from "@/core/medidas-modelo";
import { parseVerificacion } from "@/core/verificacion";
import { RevisarArchivoError } from "@/services/api";
import { useUIStore } from "@/stores/uiStore";

const UNIDAD = { unidad: "cm", dudosa: false, elegida: false, largoM: 12, opciones: [{ unidad: "cm", nombre: "centímetros", largoM: 12 }] };
const ELEGIDA = { ...UNIDAD, elegida: true };
const modelo = (unidad: object | undefined = UNIDAD, k = 1) => ({
  faces: [{ vertices: [{ x: 0, y: 0, z: 0 }, { x: 12 * k, y: 6 * k, z: 8 * k }], normal: { x: 0, y: 1, z: 0 }, innerLoops: [] }],
  appliedAxis: "Y", groups: [], warnings: [], preSplitFaceCount: 1, stem: "casa", unidad,
});
const respuesta = (topology: object = modelo()) => ({ file_id: "f2", preview_obj: "", topology });
const TERRENO = new RevisarArchivoError([{ id: "muy_grande", titulo: "¿Quedó el terreno?", texto: "…" }]);

/** El proyecto de mentira, con estado de verdad. */
function Proyecto({ cargado, escala = 100, children }: { cargado?: object; escala?: number; children?: React.ReactNode }) {
  const [e, setE] = useState<Ctx>({
    file: null, scale: escala, placaMm: 3, phase1Result: cargado ?? null, fileId: cargado ? "f1" : null, projectFileName: cargado ? "vieja.obj" : null,
  });
  const poner = (k: string) => (v: unknown) => setE((x) => ({ ...x, [k]: v }));
  ctx = {
    ...e, nestingData: null, isLoadingSession: false, applyRestoredState: vi.fn(), setPreviewObj: vi.fn(),
    setFile: poner("file"), setScale: poner("scale"), setPlacaMm: poner("placaMm"), setPhase1Result: poner("phase1Result"),
    setFileId: poner("fileId"), setProjectFileName: poner("projectFileName"),
    resetProject: () => setE({ file: null, scale: 100, placaMm: 3, phase1Result: null, fileId: null, projectFileName: null }),
  };
  return <CameraNavigationProvider>{children ?? <UploadForm />}<FlowBottomBar /></CameraNavigationProvider>;
}
const elegir = (nombre = "nueva.obj") =>
  act(async () => void fireEvent.change(document.getElementById("file-input")!, { target: { files: [new File(["v 0 0 0"], nombre)] } }));
const boton = (name: string | RegExp) => screen.getByRole("button", { name });
/** El buscador de archivos del navegador: `click()` sobre el campo. */
const buscador = () => vi.spyOn(document.getElementById("file-input") as HTMLInputElement, "click").mockImplementation(() => {});

const matchMediaDeAntes = window.matchMedia;
const pantalla = (px: number) => {
  window.matchMedia = ((q: string) => {
    const [, lado, n] = /\((min|max)-width: (\d+)px\)/.exec(q) ?? [];
    return { matches: lado === "min" ? px >= +n : lado === "max" ? px <= +n : false, addEventListener() {}, removeEventListener() {} };
  }) as never;
};
let traidos: Element[] = [];
const scrollDeAntes = Element.prototype.scrollIntoView;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  pathname = "/home";
  traidos = [];
  Element.prototype.scrollIntoView = function () { traidos.push(this); };
  for (const f of [push, uploadModelFile, uploadDemoObj, confirmarUnidad]) f.mockReset();
  useUIStore.setState({ flowNav: {}, instructivoOpen: false });
  pantalla(1280);
});
afterEach(() => {
  cleanup();
  window.matchMedia = matchMediaDeAntes;
  Element.prototype.scrollIntoView = scrollDeAntes;
  vi.unstubAllGlobals();
});

describe("A5: qué falta para seguir, en el celular", () => {
  const alto = () => document.documentElement.style.getPropertyValue("--flow-bar-h");
  it.each([["celular", 390, true], ["computadora", 1280, false]])("%s", (_n, px, crece) => {
    pantalla(px);
    useUIStore.setState({ flowNav: { onNext: () => {}, canNext: false, hint: "Esperá a que termine la revisión" } });
    render(<Proyecto><i /></Proyecto>);
    const texto = screen.getByTestId("falta-para-seguir");
    expect(texto).toHaveTextContent("Esperá a que termine la revisión");
    // Línea propia, de lado a lado y arriba; la barra crece y las pantallas, que usan la variable, le hacen lugar.
    for (const c of ["max-md:absolute", "max-md:inset-x-0", "max-md:top-0", "max-md:max-w-none"]) expect(texto).toHaveClass(c);
    expect(alto().includes("2.25rem")).toBe(crece);
    act(() => useUIStore.setState({ flowNav: { onNext: () => {} } }));
    expect(alto()).not.toContain("2.25rem");
  });
});

describe("D1: «Subir otro archivo»", () => {
  it("abre el buscador, y la zona de soltar no muestra el archivo viejo", async () => {
    uploadModelFile.mockResolvedValue(respuesta(modelo(ELEGIDA)));
    render(<Proyecto />);
    await elegir("vieja.obj");
    const abrir = buscador();
    fireEvent.click(boton(/Subir otro archivo/));
    expect(abrir).toHaveBeenCalledTimes(1);
    const zona = document.querySelector(".border-dashed")!;
    expect(zona).not.toHaveTextContent("vieja.obj");
    fireEvent.click(within(zona as HTMLElement).getByRole("button", { name: "Buscar archivo .obj" }));
    expect(abrir).toHaveBeenCalledTimes(2);
    // Cancelar no toca nada.
    expect(ctx.phase1Result).not.toBeNull();
    await elegir("nueva.obj");
    expect((uploadModelFile.mock.calls[1][0] as File).name).toBe("nueva.obj");
    expect(screen.getByTestId("proyecto-cargado")).toHaveTextContent("nueva.obj");
  });
});

describe("D3: la pregunta por la medida aparece sola", () => {
  it("al elegir el archivo, con espera, a la vista y con el foco; no salta a la revisión", async () => {
    let llega = (_: unknown) => {};
    uploadModelFile.mockReturnValue(new Promise((r) => (llega = r)));
    render(<Proyecto />);
    await elegir();
    expect(screen.getByRole("status")).toHaveTextContent("Subiendo y procesando tu modelo");
    expect(screen.getByRole("status")).toHaveTextContent("nueva.obj");
    expect(uploadModelFile.mock.calls[0].slice(3)).toEqual([true, null]);
    await act(async () => llega(respuesta()));
    const pregunta = screen.getByTestId("tamano-del-edificio");
    expect(pregunta).toHaveFocus();
    expect(traidos.some((e) => e.contains(pregunta))).toBe(true);
    confirmarUnidad.mockResolvedValue(ELEGIDA);
    await act(async () => void fireEvent.click(boton(/^12 m/)));
    expect(push).not.toHaveBeenCalled();
    fireEvent.click(boton("Continuar"));
    expect(push).toHaveBeenCalledWith("/review");
  });

  it("con un servidor que no pregunta la medida tampoco salta sola", async () => {
    uploadModelFile.mockResolvedValue(respuesta({ ...modelo(), unidad: undefined }));
    render(<Proyecto />);
    await elegir();
    expect(push).not.toHaveBeenCalled();
    expect(boton("Continuar")).toBeEnabled();
  });

  it("si falla, queda el archivo y «Continuar» reintenta", async () => {
    uploadModelFile.mockRejectedValueOnce(new Error("No se pudo conectar al servidor.")).mockResolvedValueOnce(respuesta());
    render(<Proyecto />);
    await elegir();
    expect(screen.getByRole("alert")).toHaveTextContent("No se pudo conectar");
    await act(async () => void fireEvent.click(boton("Continuar")));
    expect(screen.getByTestId("tamano-del-edificio")).toBeInTheDocument();
  });
});

describe("D5: los avisos del archivo", () => {
  it("salen solos, con «Elegir otro archivo» al lado de «Seguir con este archivo»", async () => {
    uploadModelFile.mockRejectedValueOnce(TERRENO).mockResolvedValueOnce(respuesta());
    render(<Proyecto />);
    await elegir();
    const caja = screen.getByTestId("avisos-de-subida");
    expect(caja).toHaveFocus();
    const abrir = buscador();
    fireEvent.click(within(caja).getByRole("button", { name: "Elegir otro archivo" }));
    expect(abrir).toHaveBeenCalled();
    await act(async () => void fireEvent.click(within(caja).getByRole("button", { name: "Seguir con este archivo" })));
    expect(uploadModelFile.mock.calls[1].slice(3)).toEqual([false, null]);
  });
});

describe("D2: una medida disparatada", () => {
  const m = (largo: number, alto: number) => ({ planta: [largo, 1] as [number, number], alto });
  it("avisa por encima y por debajo de los topes, y nada en el medio", () => {
    expect(avisoMedidaMaqueta(m(472.4, 279.5), 100)).toBe("¿Seguro? Así la maqueta mediría 4,7 m de largo. Fijate la medida del edificio o la escala.");
    expect(avisoMedidaMaqueta(m(2, 1), 100)).toContain("2 cm de largo");
    expect(avisoMedidaMaqueta(m(0.05, 0.4), 100)).toContain("4 mm de alto");
    for (const cm of [MAQUETA_DIMINUTA_CM, 20, MAQUETA_ENORME_CM]) expect(avisoMedidaMaqueta(m(cm, 1), 100)).toBeNull();
  });
  it("se ve junto a la medida, no traba, y se va al cambiar la escala", () => {
    render(<Proyecto cargado={modelo(ELEGIDA, 10)} escala={50} />);
    expect(within(screen.getByTestId("medida-confirmada")).getByTestId("maqueta-disparatada")).toHaveTextContent("2,4 m de largo");
    expect(boton("Continuar")).toBeEnabled();
    fireEvent.click(boton("1:100"));
    expect(screen.queryByTestId("maqueta-disparatada")).toBeNull();
  });
});

describe("D7", () => {
  const linea = () => screen.queryByText(/Dejamos lo que habías elegido/);
  beforeEach(() => {
    uploadModelFile.mockResolvedValue(respuesta());
    uploadDemoObj.mockResolvedValue(respuesta(modelo(ELEGIDA)));
    confirmarUnidad.mockResolvedValue(ELEGIDA);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, text: async () => "v 0 0 0" }));
  });
  const conElEjemplo = async () => {
    const { unmount } = render(<Proyecto />);
    await act(async () => void fireEvent.click(screen.getAllByRole("button", { name: /Casa chica/ })[0]));
    unmount();
    render(<Proyecto cargado={modelo(ELEGIDA)} escala={50} />);
  };
  it("no dice «lo que habías elegido» si el 1:50 lo puso el ejemplo, tampoco con el archivo siguiente", async () => {
    await conElEjemplo();
    await elegir();
    expect(ctx.scale).toBe(50);
    expect(linea()).toBeNull();
    await elegir("otra_mas.obj");
    expect(linea()).toBeNull();
  });
  it("si la persona tocó la escala, sí", async () => {
    await conElEjemplo();
    fireEvent.click(boton("1:50"));
    await elegir();
    expect(linea()).toHaveTextContent("1:50 y MDF 3 mm");
  });
  it("la ayuda de exportar se abre después de la escala y el material, y en el celular se trae a la vista", () => {
    pantalla(390);
    render(<Proyecto />);
    fireEvent.click(boton(/¿Cómo exporto/));
    const ayuda = screen.getByTestId("guia-abierta");
    const caja = ayuda.closest(".contents")!;
    // `contents` + `order-last`: el último de la columna. Desde 1024 px, panel fijo sobre el dibujo.
    expect(caja.parentElement).toHaveClass("flex", "flex-col");
    expect(caja.className).toContain("[&_[data-testid=guia-abierta]]:order-last");
    expect(caja.className).toContain("lg:[&_[data-testid=guia-abierta]]:fixed");
    expect(traidos).toContain(ayuda);
  });
  it("la casa dibujada dice «Ejemplo»", () => {
    render(<Proyecto><AppHomePage /></Proyecto>);
    expect(document.querySelector('img[src="/images/maqueta.svg"]')!.closest("figure")).toHaveTextContent("Ejemplo");
  });
});

describe("D8: la barra de pasos", () => {
  const setNestingData = vi.fn();
  const enPaso = (ruta: string, nestingData: object | null = {}) => {
    pathname = ruta;
    ctx = { nestingData, setNestingData };
    return render(<CabeceraFlujo />);
  };
  beforeEach(() => setNestingData.mockReset());

  it("el paso de al lado hace lo mismo que «Volver»; los que siguen no se tocan y dicen qué falta", () => {
    const onBack = vi.fn();
    useUIStore.setState({ flowNav: { onBack } });
    enPaso("/review");
    expect(screen.getAllByRole("button")).toHaveLength(1);
    fireEvent.click(boton("Volver a Subir"));
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(push).not.toHaveBeenCalled();
    const planchas = screen.getByText("Planchas").closest("li")!;
    expect(planchas).toHaveAttribute("title", expect.stringContaining("terminá la revisión"));
    expect(planchas).toHaveClass("cursor-default");
  });

  it("dos pasos atrás: va directo y descarta las planchas recién al salir, como «Volver» dos veces", () => {
    const onBack = vi.fn();
    useUIStore.setState({ flowNav: { onBack } });
    const { rerender } = enPaso("/payment");
    fireEvent.click(boton("Volver a Revisar y armar"));
    expect(push).toHaveBeenCalledWith("/review");
    expect(onBack).not.toHaveBeenCalled();
    expect(setNestingData).not.toHaveBeenCalled();
    pathname = "/review";
    rerender(<CabeceraFlujo />);
    expect(setNestingData).toHaveBeenCalledWith(null);
  });

  it("sin «Volver» en la barra, o guardando, no se toca; sin planchas armadas no ofrece volver a ellas", () => {
    for (const flowNav of [{}, { onBack: () => {}, backBusy: true }, { onBack: () => {}, nextBusy: true }]) {
      useUIStore.setState({ flowNav });
      enPaso("/payment");
      expect(screen.queryByRole("button")).toBeNull();
      cleanup();
    }
    useUIStore.setState({ flowNav: { onBack: () => {} } });
    enPaso("/payment", null);
    expect(screen.queryByRole("button", { name: "Volver a Planchas" })).toBeNull();
    expect(boton("Volver a Revisar y armar")).toBeInTheDocument();
  });

  it("en Subir ninguno se toca", () => {
    render(<StepIndicator current="upload" />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("Descarga").closest("li")).toHaveAttribute("title");
  });
});

describe("B4: «Continuar a planchas» no brilla si todavía no se corta", () => {
  const nudo = { id: 0, titulo: "A1 con A2", estado: "no_arma", tipos: ["luz"], piezas: ["A1", "A2"], peor_mm: 2, donde_3d: [0, 0, 0], quien: "motor", problemas: [] };
  const QUE_FALTA = [{ tipo: "pared", entero: false, titulo: "Falta parte de una pared", que_hacer: "", faltantes: [0], accion: null }];
  const enRevision = (crudo: object) => {
    pathname = "/review";
    const onNext = vi.fn();
    useUIStore.setState({ instructivoOpen: true, flowNav: { onNext, nextLabel: "Continuar", nextLabelResto: "a planchas" } });
    const verificacion = parseVerificacion({ veredicto: "listo", escala: 100, espesor_placa_mm: 3, nudos: [], problemas: [], resumen: {}, ...crudo } as never);
    expect(verificacion).not.toBeNull();
    ctx = { phase1Result: null, instructivoData: { verificacion } };
    render(<CameraNavigationProvider><FlowBottomBar /></CameraNavigationProvider>);
    return { b: boton(/^Continuar/), onNext };
  };
  it.each([
    ["no arma", { veredicto: "no_arma", nudos: [nudo] }, "Todavía no arma"],
    ["falta parte de una pared", { veredicto: "revisar", lo_que_falta: QUE_FALTA }, "Falta parte de una pared: no la cortes todavía"],
  ])("%s: anda, sin brillo y con el motivo", (_n, crudo, motivo) => {
    const { b, onNext } = enRevision(crudo);
    expect(b).not.toHaveClass("e2d-btn-neon");
    expect(b).toBeEnabled();
    expect(b).toHaveAccessibleDescription(motivo);
    fireEvent.click(b);
    expect(onNext).toHaveBeenCalled();
  });
  it("si arma, brilla y no dice nada", () => {
    const { b } = enRevision({});
    expect(b).toHaveClass("e2d-btn-neon");
    expect(screen.queryByTestId("motivo-sin-brillo")).toBeNull();
  });
});
