import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useEffect, useState } from "react";

// Un navegador en miniatura: la ruta decide qué pantalla se ve, con el proyecto de verdad.
const nav = vi.hoisted(() => ({
  ruta: "/review",
  ir: (_: string) => {},
  token: null as string | null,
  router: { push: (r: string) => nav.ir(r), replace: (r: string) => nav.ir(r) },
}));
vi.mock("next/navigation", () => ({
  useRouter: () => nav.router,
  usePathname: () => nav.ruta,
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({ token: nav.token, isAuthenticated: Boolean(nav.token), isLoadingAuth: false }),
}));
vi.mock("@/context/SettingsContext", () => ({
  useSettings: () => ({ settings: null, updateSettings: vi.fn(), isLoadingSettings: false }),
}));
vi.mock("@/components/SavedProjectsPicker", () => ({ default: () => null }));
vi.mock("@/hooks/useHayIA", () => ({ useHayIA: () => false }));

const patchProjectState = vi.hoisted(() => vi.fn());
vi.mock("@/services/projects", () => ({ patchProjectState, openUserProject: vi.fn() }));
const recomputeTopology = vi.hoisted(() => vi.fn());
vi.mock("@/services/api", async (original) => ({
  ...(await original<typeof import("@/services/api")>()),
  recomputeTopology,
}));

const enLaBase = vi.hoisted(() => ({ m: new Map<string, string>(), anda: true }));
vi.mock("@/core/base-del-navegador", () => {
  const si = <T,>(v: T) => (enLaBase.anda ? Promise.resolve(v) : Promise.reject(new Error("sin lugar")));
  return {
    baseDelNavegador: {
      leer: (k: string) => si(enLaBase.m.get(k) ?? null),
      guardar: (k: string, v: string) => si(enLaBase.anda && void enLaBase.m.set(k, v)),
      borrar: (k: string) => si(void enLaBase.m.delete(k)),
      claves: () => si([...enLaBase.m.keys()]),
    },
  };
});

// La revisión de verdad necesita el visor 3D: acá, lo que muestra del proyecto y sus botones.
vi.mock("@/components/ReviewScreen", () => ({
  default: function Revision(p: Record<string, any>) {
    const { savedOverrides, setSavedOverrides, scale } = useProjectContext();
    const [abierto, setAbierto] = useState(true);
    useEffect(() => p.onInstructivoAbierto(abierto), [abierto]); // eslint-disable-line react-hooks/exhaustive-deps
    return (
      <div data-testid="revision">
        <output>{JSON.stringify({ savedOverrides, scale, merges: p.merges })}</output>
        <button onClick={() => setSavedOverrides([{ groupId: 7, newCategory: "discarded" }] as never)}>Sacar</button>
        <button onClick={() => p.onMergesDeInstructivo([[1, 2]])}>Fusionar en Armado</button>
        <button onClick={() => setAbierto(false)}>Modelo</button>
        <button
          onClick={() =>
            p.onCancel({ overrides: savedOverrides, wallWallDecisions: new Map(), marks: [], userCuts: [], notes: [], markLines: [] })
          }
        >
          Volver
        </button>
      </div>
    );
  },
}));

import { ProjectProvider, useProjectContext } from "@/context/ProjectContext";
import { CameraNavigationProvider } from "@/context/CameraNavigationContext";
import UploadForm from "@/components/UploadForm";
import FlowBottomBar from "@/components/shell/FlowBottomBar";
import ReviewPage from "@/app/review/page";

const topologia = (relleno = 0) => ({
  faces: [{ vertices: [{ x: 0, y: 0, z: 0 }, { x: 12, y: 6, z: 8 }], normal: { x: 0, y: 1, z: 0 }, innerLoops: [] }],
  groups: [],
  appliedAxis: "Y",
  warnings: [],
  wallWallJoints: [],
  placementsFieles: true,
  preSplitFaceCount: 10,
  stem: "casa",
  relleno: "x".repeat(relleno),
});

let proyecto: ReturnType<typeof useProjectContext>;
function Pantalla() {
  proyecto = useProjectContext();
  const [ruta, setRuta] = useState(nav.ruta);
  nav.ir = (r) => {
    nav.ruta = r;
    setRuta(r);
  };
  return ruta === "/review" ? <ReviewPage /> : <><UploadForm /><FlowBottomBar /></>;
}
/** Cada vez que se abre es como recargar: todo lo de la memoria se perdió. */
async function abrirPagina() {
  cleanup();
  await act(async () => {
    render(<CameraNavigationProvider><ProjectProvider><Pantalla /></ProjectProvider></CameraNavigationProvider>);
  });
  await waitFor(() => expect(proyecto.isLoadingSession).toBe(false));
}
async function cargarModelo(relleno = 0) {
  nav.ruta = "/home";
  await abrirPagina();
  await act(async () => {
    proyecto.setFileId("f1");
    proyecto.setProjectFileName("casa.obj");
    proyecto.setPreviewObj("");
    proyecto.setPhase1Result(topologia(relleno) as never);
    proyecto.setScale(50);
    proyecto.setPlacaMm(2);
    nav.ir("/review");
  });
}
const tocar = (nombre: string | RegExp) =>
  act(async () => void fireEvent.click(screen.getByRole("button", { name: nombre })));
const respiro = () => act(async () => void (await new Promise((r) => setTimeout(r, 700))));
const recargar = () => {
  const e = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(e);
  return e.defaultPrevented;
};

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  enLaBase.m.clear();
  enLaBase.anda = true;
  nav.token = null;
  patchProjectState.mockReset().mockResolvedValue({});
  recomputeTopology.mockReset().mockResolvedValue(topologia());
});
afterEach(cleanup);

describe("«Volver» en Revisar y armar no borra nada (A1)", () => {
  it.each([["sin cuenta", null], ["con cuenta", "tok"]])("%s: lleva a Subir con el modelo y de ahí se sigue igual", async (_, token) => {
    nav.token = token;
    await cargarModelo();
    await tocar("Sacar");
    await act(async () => proyecto.setNestingData({} as never)); // venía de ver las planchas
    await tocar("Volver");

    expect(nav.ruta).toBe("/home");
    expect(screen.getByTestId("proyecto-cargado")).toHaveTextContent("casa.obj");
    expect(screen.getByRole("button", { name: "1:50" })).toHaveAttribute("aria-pressed", "true");
    expect(proyecto.placaMm).toBe(2);
    if (token) {
      expect(patchProjectState).toHaveBeenCalled();
      expect(patchProjectState.mock.calls[0].slice(0, 2)).toEqual(["tok", "f1"]);
      expect(patchProjectState.mock.calls[0][2]).toMatchObject({ overrides: { "7": "discarded" } });
    } else expect(patchProjectState).not.toHaveBeenCalled();

    await tocar(/Continuar/);
    expect(nav.ruta).toBe("/review");
    expect(screen.getByRole("status")).toHaveTextContent('{"groupId":7,"newCategory":"discarded"}');
    expect(screen.getByRole("status")).toHaveTextContent('"scale":50');
  });

  it("con cuenta, si no se pudo guardar avisa y no sale", async () => {
    nav.token = "tok";
    const alerta = vi.spyOn(window, "alert").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await cargarModelo();
    patchProjectState.mockRejectedValue(new Error("sin conexión"));
    await tocar("Volver");
    expect(alerta).toHaveBeenCalledWith("No se pudieron guardar los cambios: sin conexión");
    expect(nav.ruta).toBe("/review");
    expect(proyecto.phase1Result).not.toBeNull();
    patchProjectState.mockResolvedValue({});
    cleanup();
    vi.restoreAllMocks();
  });

  it("una fusión hecha en Armado llega al Modelo aunque en el medio se haya vuelto a Subir", async () => {
    await cargarModelo();
    await tocar("Fusionar en Armado");
    await tocar("Volver");
    await tocar(/Continuar/);
    expect(recomputeTopology).not.toHaveBeenCalled();
    await tocar("Modelo");
    expect(recomputeTopology.mock.calls[0][0]).toMatchObject({ merges: [[1, 2]] });
  });

  it("un recálculo que llega tarde no cae sobre el proyecto siguiente", async () => {
    let llega = (_: unknown) => {};
    recomputeTopology.mockImplementation(() => new Promise((r) => (llega = r)));
    await cargarModelo();
    await tocar("Fusionar en Armado");
    await tocar("Modelo");
    await tocar("Volver");
    await act(async () => proyecto.resetProject());
    await act(async () => llega(topologia()));
    expect(proyecto.phase1Result).toBeNull();
  });
});

describe("paredes y pisos en las mismas planchas (28/12)", () => {
  it("un proyecto nuevo arranca con todo junto; quien lo separó lo encuentra separado al recargar", async () => {
    await cargarModelo();
    expect(proyecto.combineSheets).toBe(true);
    await act(async () => proyecto.setCombineSheets(false));
    await respiro();
    recargar();
    await abrirPagina();
    expect(proyecto.combineSheets).toBe(false);
    await act(async () => proyecto.resetProject());
    expect(proyecto.combineSheets).toBe(true);
  });
});

describe("recargar no pierde el modelo sin avisar (A2)", () => {
  const GRANDE = 9_000_000;

  it("un modelo grande vuelve con sus correcciones", async () => {
    await cargarModelo(GRANDE);
    await tocar("Sacar");
    await respiro();
    expect(proyecto.sinGuardar).toBe(false);
    expect(recargar()).toBe(false);
    await abrirPagina();
    expect(screen.getByRole("status")).toHaveTextContent('"groupId":7');
    expect(proyecto).toMatchObject({ fileId: "f1", scale: 50, placaMm: 2, modeloPerdido: null });
    await act(async () => proyecto.resetProject());
    await waitFor(() => expect(enLaBase.m.size).toBe(0));
  });

  it("si no entra en ningún lado, avisa, el navegador pregunta, y al recargar no queda mudo", async () => {
    enLaBase.anda = false;
    await cargarModelo(GRANDE);
    await tocar("Sacar");
    await respiro();
    expect(proyecto.sinGuardar).toBe(true);
    expect(recargar()).toBe(true);
    expect(screen.getByTestId("sin-guardar")).toHaveTextContent("no se pudo guardar en el navegador");
    await tocar("Entendido");
    expect(screen.queryByTestId("sin-guardar")).not.toBeInTheDocument();
    expect(recargar()).toBe(true);

    await abrirPagina();
    expect(nav.ruta).toBe("/review");
    expect(screen.getByTestId("modelo-perdido")).toHaveTextContent("«casa.obj» no había quedado guardado");
    expect(sessionStorage.getItem("e2d_pending_session")).toContain('"groupId":7');
    // Las correcciones no se aplican a lo que se suba; la escala y el material sí.
    expect(proyecto).toMatchObject({ savedOverrides: [], fileId: null, scale: 50, placaMm: 2 });
    await tocar("Ir a cargar el modelo");
    expect(nav.ruta).toBe("/home");
    expect(proyecto.modeloPerdido).toEqual({ nombre: "casa.obj" });

    await act(async () => {
      proyecto.setFileId("f2");
      proyecto.setPhase1Result(topologia() as never);
    });
    expect(proyecto.modeloPerdido).toBeNull();
    await respiro();
    expect(proyecto.sinGuardar).toBe(false);
    expect(recargar()).toBe(false);
  });
});
