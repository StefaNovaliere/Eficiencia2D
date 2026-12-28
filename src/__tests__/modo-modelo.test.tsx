import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useEffect } from "react";

// La pantalla de revisión de verdad; los dos visores 3D y el panel de Armado, no.
vi.mock("next/dynamic", () => ({
  default: (f: () => unknown) =>
    String(f).includes("AssemblyWindow") ? (p: { projectName?: string; onVerEnModelo: (g: number) => void }) => (
          <i data-testid="armado" onClick={() => p.onVerEnModelo(6)}>{p.projectName}</i>
        ) : () => null,
}));
vi.mock("react-resizable-panels", () => {
  const Caja = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>;
  return { Panel: Caja, Group: Caja, Separator: () => null };
});
vi.mock("next/navigation", () => ({ usePathname: () => "/review", useRouter: () => ({}) }));
vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({ token: null, isAuthenticated: false, isLoadingAuth: false }),
}));
vi.mock("@/context/SettingsContext", () => ({
  useSettings: () => ({ settings: null, updateSettings: vi.fn(), isLoadingSettings: false }),
}));

import ReviewScreen from "@/components/ReviewScreen";
import FlowBottomBar from "@/components/shell/FlowBottomBar";
import { ProjectProvider, useProjectContext } from "@/context/ProjectContext";
import { CameraNavigationProvider } from "@/context/CameraNavigationContext";
import { useUIStore } from "@/stores/uiStore";
import type { Phase1Result } from "@/core/pipeline";
import type { GeometryGroup } from "@/core/group-classifier";
import { parseVerificacion } from "@/core/verificacion";

/** Una tira vertical de `ancho` × `alto`, girada `grados` en planta. */
function tira(i: number, ancho: number, alto: number, grados = 0) {
  const [c, s] = [Math.cos((grados * Math.PI) / 180), Math.sin((grados * Math.PI) / 180)];
  const p = (u: number, y: number) => ({ x: i * 2 + u * c, y, z: u * s });
  return {
    vertices: [p(0, 0), p(ancho, 0), p(ancho, alto), p(0, alto)],
    normal: { x: -s, y: 0, z: c },
    innerLoops: [],
  };
}
const caras = [
  ...Array.from({ length: 5 }, (_, i) => tira(i, 0.75, 10.45, i * 90)),
  tira(5, 0.75, 6.8),
  tira(6, 8, 3),
  tira(7, 0.75, 10.45), // igual a las primeras, pero ya venía descartada
];
const grupos = caras.map((f, i) => ({
  id: i + 1,
  label: `Pared #${i + 1}`,
  category: i === 7 ? "discard" : "wall",
  faceIndices: [i],
  totalArea: i === 6 ? 24 : i === 5 ? 5.1 : 7.84,
  centroid: f.vertices[0],
  orientation: `Vertical ${i % 4}`,
  representativeNormal: f.normal,
})) as unknown as GeometryGroup[];
const phase1 = {
  faces: caras, rawFaces: [], appliedAxis: "Y", groups: grupos, joints: [], adjustments: [], wallWallJoints: [],
  stem: "casa", warnings: [], preSplitFaceCount: 8, suggestedMerges: [],
} as unknown as Phase1Result;

const reporte = (veredicto = "no_arma") =>
  parseVerificacion({
    veredicto,
    escala: 100,
    resumen: { uniones: 4, uniones_ok: 3, uniones_revisar: 0, uniones_no_arma: 1 },
    nudos: [], problemas: [], uniones: [], piezas: [],
  });

let ctx: ReturnType<typeof useProjectContext>;
let responder: () => void = () => {};
let fallar: () => void = () => {};
const onConfirm = vi.fn();
const onRotateAxis = vi.fn();

function Pantalla({ previo, eje }: { previo?: boolean; eje?: boolean }) {
  ctx = useProjectContext();
  const listo = !previo || ctx.instructivoData !== null;
  useEffect(() => {
    if (previo) ctx.setInstructivoData({ verificacion: reporte("listo") } as never);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!listo) return null;
  return (
    <>
      <ReviewScreen
        phase1={phase1}
        merges={[]}
        onConfirm={onConfirm}
        onCancel={() => {}}
        onRotateAxis={onRotateAxis}
        preguntarEje={eje}
        onEjeConfirmado={() => {}}
        onAddMerge={() => {}}
        onRemoveMerge={() => {}}
        onReplaceMerges={() => {}}
        onAddSplit={() => {}}
        minAreaM2={1}
        onMinAreaChange={() => {}}
        pinTools={false}
        onPinToolsChange={() => {}}
        onPrintScaleChange={() => {}}
        onRequestAssemblyPreview={() =>
          new Promise((si, no) => {
            responder = () => {
              ctx.setInstructivoData({ verificacion: reporte() } as never);
              si({ panels: [], elevations: {}, totals: {} } as never);
            };
            fallar = () => no(new Error("se cortó"));
          })
        }
      />
      <FlowBottomBar />
    </>
  );
}

async function abrir(props: { previo?: boolean; eje?: boolean } = {}) {
  await act(async () => {
    render(
      <CameraNavigationProvider>
        <ProjectProvider>
          <Pantalla {...props} />
        </ProjectProvider>
      </CameraNavigationProvider>,
    );
  });
}
const en = (f: () => void) => act(async () => f());
const tocar = (nombre: string | RegExp) => en(() => void fireEvent.click(screen.getByRole("button", { name: nombre })));
const aModelo = () => en(() => void fireEvent.click(screen.getAllByRole("tab", { name: "Modelo" })[0]));
const seguir = () => screen.getByRole("button", { name: /^Continuar/ });
const pista = () => screen.queryByTestId("falta-para-seguir");
const veredicto = () => screen.getByTestId("veredicto-en-modelo");

/** Abre la lista de capas y elige una pieza, como quien la toca en el dibujo. */
async function elegir(nombre: string) {
  if (screen.queryByRole("button", { name: "Expandir capas" })) await tocar("Expandir capas");
  await en(() => void fireEvent.click(screen.getByText(nombre, { selector: "span.truncate" })));
}
const elegidas = () => useUIStore.getState().selectionCount;

beforeEach(() => {
  HTMLElement.prototype.scrollIntoView = () => {};
  localStorage.clear();
  sessionStorage.clear();
  onConfirm.mockClear();
  onRotateAxis.mockClear();
  useUIStore.setState({ intent: null, flowNav: {}, recorrido: null, armadoEnCurso: null });
});
afterEach(cleanup);

it("el Armado recibe el nombre del archivo; sin él, el del modelo", async () => {
  await abrir();
  expect(screen.getByTestId("armado")).toHaveTextContent(/^casa$/);
  await en(() => ctx.setProjectFileName("mi_casa.obj"));
  expect(screen.getByTestId("armado")).toHaveTextContent(/^mi_casa\.obj$/);
});

describe("D3: «Continuar a planchas» espera a la primera revisión", () => {
  it("apagado y con el motivo a la vista mientras calcula; prendido al terminar", async () => {
    await abrir();
    expect(seguir()).toBeDisabled();
    expect(pista()).toHaveTextContent("Esperá a que termine la revisión");
    // El buscador tampoco la saltea.
    await en(() => useUIStore.getState().flowNext());
    expect(onConfirm).not.toHaveBeenCalled();
    await en(() => responder());
    expect(seguir()).toBeEnabled();
    expect(pista()).toBeNull();
    // El freno de siempre, si no arma.
    await en(() => void fireEvent.click(seguir()));
    expect(screen.getByText("La maqueta todavía no arma")).toBeInTheDocument();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("si no se pudo calcular, no deja a nadie encerrado", async () => {
    await abrir();
    await en(() => fallar());
    expect(seguir()).toBeEnabled();
  });

  it("al volver con la revisión ya hecha, prendido desde el principio", async () => {
    await abrir({ previo: true });
    expect(seguir()).toBeEnabled();
  });

  it("con la pregunta por la vertical sin contestar, tocarlo la señala", async () => {
    await abrir({ eje: true });
    await en(() => void fireEvent.click(seguir()));
    expect(screen.getByRole("alert")).toHaveTextContent("Contestá esto para seguir");
  });
});

describe("C7: el veredicto, también en el modo Modelo", () => {
  it("dice lo mismo que Armado, y si algo cambió no repite el de antes", async () => {
    await abrir();
    await aModelo();
    expect(veredicto()).toHaveTextContent("Calculando si la maqueta arma…");
    await en(() => responder());
    expect(veredicto()).toHaveTextContent("Todavía no arma");
    await elegir("Pared #7");
    await tocar("Sacar de la maqueta");
    expect(veredicto()).not.toHaveTextContent("Todavía no arma");
    expect(veredicto()).toHaveTextContent("Cambió algo desde la última revisión");
    await tocar("Recuperar");
    expect(veredicto()).toHaveTextContent("Todavía no arma");
    await tocar("Ver en Armado");
    expect(useUIStore.getState().instructivoOpen).toBe(true);
  });
});

describe("«Elegir todas las parecidas»", () => {
  it("elige sin sacar nada; después se sacan y se recuperan todas de una vez", async () => {
    await abrir({ previo: true });
    await aModelo();
    await elegir("Pared #1");
    await tocar("Elegir las 5 de la misma medida");
    expect(screen.getByText("5 piezas elegidas")).toBeInTheDocument();
    expect(ctx.savedOverrides).toEqual([]);

    await tocar("Sacar de la maqueta (5)");
    expect(ctx.savedOverrides.map((o) => o.groupId).sort()).toEqual([1, 2, 3, 4, 5]);
    expect(new Set(ctx.savedOverrides.map((o) => o.newCategory))).toEqual(new Set(["discard"]));
    expect(elegidas()).toBe(5);

    await tocar("Recuperar (5)");
    expect(ctx.savedOverrides).toEqual([]);
  });

  it("sin parecidas no aparece, y no cuenta las ocultas", async () => {
    await abrir({ previo: true });
    await aModelo();
    await elegir("Pared #7");
    expect(screen.queryByRole("button", { name: /misma medida/ })).toBeNull();
    await en(() => void fireEvent.click(screen.getAllByTitle("Ocultar en el visor 3D")[1]));
    await elegir("Pared #1");
    expect(screen.getByRole("button", { name: "Elegir las 4 de la misma medida" })).toBeInTheDocument();
  });

  it("lo que ya venía descartado se puede cortar como pared o como piso", async () => {
    await abrir({ previo: true });
    await aModelo();
    await elegir("Pared #8");
    expect(within(screen.getByRole("group", { name: "Qué hacer con lo elegido" })).getAllByRole("button")).toHaveLength(2);
    await tocar("Cortar como pared");
    expect(ctx.savedOverrides).toEqual([{ groupId: 8, newCategory: "wall" }]);
  });

  it("C6: la superficie va con coma", async () => {
    await abrir({ previo: true });
    await aModelo();
    await elegir("Pared #1");
    expect(screen.getByRole("heading", { name: "Pared #1" }).parentElement!.textContent).toBe("Pared #1Pared · 7,8 m²");
  });

  it("E3: desde Armado se llega con esa pieza elegida, aunque estuviera oculta", async () => {
    await abrir({ previo: true });
    await aModelo();
    await tocar("Expandir capas");
    await en(() => void fireEvent.click(screen.getAllByTitle("Ocultar en el visor 3D")[5]));
    expect(screen.getByText("Ocultos")).toBeInTheDocument();
    await tocar("Ver en Armado");
    await en(() => void fireEvent.click(screen.getByTestId("armado")));
    expect(useUIStore.getState().instructivoOpen).toBe(false);
    expect(screen.getByRole("heading", { name: "Pared #6" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sacar de la maqueta" })).toBeInTheDocument();
    expect(screen.queryByText("Ocultos")).toBeNull();
  });

  it("también desde el buscador", async () => {
    await abrir({ previo: true });
    await aModelo();
    await elegir("Pared #1");
    await en(() => useUIStore.getState().emitIntent("similares"));
    expect(elegidas()).toBe(5);
  });
});

describe("D1: girar el edificio desde el buscador", () => {
  it("lo gira, muestra el modelo y dice que lo sacado a mano volvió", async () => {
    await abrir({ previo: true });
    await en(() => ctx.setSavedOverrides([{ groupId: 1, newCategory: "discard" }] as never));
    await en(() => useUIStore.getState().emitIntent("rotate"));
    expect(onRotateAxis).toHaveBeenCalledTimes(1);
    expect(useUIStore.getState().instructivoOpen).toBe(false);
    expect(screen.getByText(/volvieron a como venían/)).toBeInTheDocument();
  });
});

describe("H3: celular en vertical", () => {
  const [ancho, alto, mm] = [window.innerWidth, window.innerHeight, window.matchMedia];
  beforeEach(() => {
    Object.assign(window, { innerWidth: 390, innerHeight: 844 });
    window.matchMedia = ((q: string) => ({ matches: q.includes("coarse"), addEventListener() {}, removeEventListener() {} })) as never;
  });
  afterEach(() => {
    Object.assign(window, { innerWidth: ancho, innerHeight: alto });
    window.matchMedia = mm;
  });

  it("el aviso de girar no tapa las solapas ni el veredicto, y se recuerda", async () => {
    await abrir({ previo: true });
    await en(() => responder());
    expect(screen.queryByText("Girá el celular")).toBeNull();
    await aModelo();
    const aviso = screen.getByRole("dialog", { name: /Girá el celular/ });
    const dibujo = document.querySelector('[data-tour="viewer-3d"]')!;
    expect(dibujo.contains(aviso)).toBe(true);
    expect(dibujo.contains(screen.getByRole("tab", { name: "Armado" }))).toBe(false);
    expect(dibujo.contains(veredicto())).toBe(false);
    await tocar("Seguir en vertical");
    cleanup();
    sessionStorage.clear();
    await abrir({ previo: true });
    await aModelo();
    expect(screen.queryByText("Girá el celular")).toBeNull();
  });

  it("la hoja de la pieza arranca baja, con qué es y los dos botones, y se puede subir", async () => {
    await abrir({ previo: true });
    await aModelo();
    await en(() => void fireEvent.click(screen.getByTestId("armado")));
    const hoja = screen.getByTestId("hoja-inferior");
    expect(hoja.style.height).toBe("");
    expect(within(hoja).getByRole("heading", { name: "Pared #6" })).toBeInTheDocument();
    expect(within(hoja).getByRole("button", { name: "Sacar de la maqueta" })).toBeInTheDocument();
    expect(within(hoja).queryByText("Notas")).toBeNull();
    await tocar("Ver más");
    expect(hoja.style.height).toBe("50%");
    expect(within(hoja).getByText("Notas")).toBeInTheDocument();
    await tocar("Ver menos");
    expect(within(hoja).queryByText("Notas")).toBeNull();
  });

  it("la pregunta por la vertical queda a la vista", async () => {
    await abrir({ eje: true });
    expect(screen.getByTestId("esta-parado")).toBeInTheDocument();
    expect(screen.queryByText("Girá el celular")).toBeNull();
  });
});
