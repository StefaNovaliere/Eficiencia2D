import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

vi.mock("next/navigation", () => ({ usePathname: () => "/review" }));
vi.mock("@/context/ProjectContext", () => ({ useProjectContext: () => ({ phase1Result: null }) }));
vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ token: null, isAuthenticated: false, isLoadingAuth: false }) }));
vi.mock("@/context/SettingsContext", () => ({
  useSettings: () => ({ settings: null, updateSettings: vi.fn(), isLoadingSettings: false }),
}));

import FlowBottomBar from "@/components/shell/FlowBottomBar";
import BottomToolbar, { type BottomToolbarProps } from "@/components/toolbar/BottomToolbar";
import { CameraNavigationProvider } from "@/context/CameraNavigationContext";
import { COMMANDS, rankCommands } from "@/core/commands";
import { TEXTO_GIRAR_EDIFICIO } from "@/core/avisos-herramientas";
import { useUIStore } from "@/stores/uiStore";

const matchMediaDeAntes = window.matchMedia;
const tactil = (si: boolean) => {
  window.matchMedia = ((q: string) => ({
    matches: si && q.includes("coarse"),
    addEventListener() {},
    removeEventListener() {},
  })) as never;
};
beforeEach(() => tactil(false));
afterEach(() => {
  cleanup();
  window.matchMedia = matchMediaDeAntes;
});

describe("F: la barra de abajo", () => {
  const barra = (enArmado: boolean) => {
    useUIStore.setState({
      paletteOpen: false,
      instructivoOpen: enArmado,
      flowNav: {
        onBack: () => {}, backLabel: "Volver", onNext: () => {}, nextLabel: "Continuar", nextLabelResto: "a planchas",
        secondaryLabel: "Empezar el armado", onSecondary: () => {},
      },
    });
    render(<CameraNavigationProvider><FlowBottomBar /></CameraNavigationProvider>);
  };
  const navegacion = () => screen.queryByRole("button", { name: /Navegación del mouse/ });
  const buscador = () => screen.queryByRole("button", { name: "Buscar herramienta o acción" });

  it("en Armado, la navegación y el buscador están juntos detrás de «Más opciones», a un clic", () => {
    barra(true);
    for (const n of ["Volver", "Empezar el armado", /^Continuar/]) expect(screen.getByRole("button", { name: n })).toBeInTheDocument();
    expect(navegacion()).toBeNull();
    expect(buscador()).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Más opciones" }));
    expect(navegacion()).toBeInTheDocument();
    fireEvent.click(buscador()!);
    expect(useUIStore.getState().paletteOpen).toBe(true);
    expect(buscador()).toBeNull();
  });

  it("ahí también se vuelve a abrir el recorrido, aunque se haya omitido", () => {
    barra(true);
    fireEvent.click(screen.getByRole("button", { name: "Más opciones" }));
    fireEvent.click(screen.getByRole("button", { name: "Hacer el recorrido" }));
    expect(useUIStore.getState().recorrido).toEqual({ fase: "andando", alcance: "entrada" });
    useUIStore.getState().cerrarRecorrido();
  });

  it("se cierra con Escape o tocando afuera", () => {
    barra(true);
    const abrir = () => fireEvent.click(screen.getByRole("button", { name: "Más opciones" }));
    abrir();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(buscador()).toBeNull();
    abrir();
    fireEvent.pointerDown(document.body);
    expect(buscador()).toBeNull();
  });

  it("se cierra aunque lo de atrás se quede con la tecla o con el toque, y al elegir cómo se mueve la vista", () => {
    barra(true);
    const abrir = () => fireEvent.click(screen.getByRole("button", { name: "Más opciones" }));
    const frenar = (e: Event) => e.stopPropagation();
    for (const t of ["keydown", "pointerdown"]) document.body.addEventListener(t, frenar);
    abrir();
    fireEvent.keyDown(screen.getByRole("button", { name: "Más opciones" }), { key: "Escape" });
    expect(buscador()).toBeNull();
    abrir();
    fireEvent.pointerDown(document.body);
    expect(buscador()).toBeNull();
    for (const t of ["keydown", "pointerdown"]) document.body.removeEventListener(t, frenar);
    abrir();
    fireEvent.click(within(screen.getAllByRole("option")[1]).getByRole("button"));
    expect(buscador()).toBeNull();
  });

  it("en Modelo siguen sueltos en la barra", () => {
    barra(false);
    expect(screen.queryByRole("button", { name: "Más opciones" })).toBeNull();
    expect(navegacion()).toBeInTheDocument();
    expect(buscador()).toBeInTheDocument();
  });
});

describe("El menú de herramientas del modo Modelo", () => {
  const onRotateAxis = vi.fn();
  const onSelectTool = vi.fn();
  const montar = () =>
    render(
      <BottomToolbar
        {...({
          stats: { floors: 1, walls: 2, discarded: 0 }, visibleCategories: new Set(["wall"]), selectedGroupIds: new Set(),
          section: { enabled: false }, activeTool: "cursor", hiddenCount: 0, minAreaOptions: [0], minAreaM2: 0,
          formatMinAreaOption: String, angleMeasureMode: "off", measureCount: 0, cutCount: 0, measureLabelScale: 0,
          onRotateAxis, onSelectTool, onToggleVisibility: () => {}, onFrameCamera: () => {},
        } as unknown as BottomToolbarProps)}
      />,
    );
  const abrir = (n: string) => fireEvent.click(screen.getByRole("button", { name: n }));
  beforeEach(() => {
    onRotateAxis.mockClear();
    onSelectTool.mockClear();
  });

  it("D1: girar el edificio está en «Herramientas», con nombre de lo que hace, y no en «Cámara»", () => {
    montar();
    abrir("Cámara");
    expect(screen.queryByText(/Rotar eje|Girar el edificio/)).toBeNull();
    abrir("Herramientas");
    fireEvent.click(screen.getByRole("button", { name: TEXTO_GIRAR_EDIFICIO }));
    expect(onRotateAxis).toHaveBeenCalledTimes(1);
  });

  it("H3: con el dedo, al elegir una herramienta el menú se cierra; con mouse queda abierto", () => {
    for (const dedo of [true, false]) {
      tactil(dedo);
      montar();
      abrir("Herramientas");
      fireEvent.click(screen.getByRole("button", { name: /^Medir/ }));
      expect(onSelectTool).toHaveBeenLastCalledWith("measure");
      expect(screen.queryByRole("button", { name: /^Medir/ }) === null).toBe(dedo);
      cleanup();
    }
  });

  it("con el dedo, tocar afuera cierra el menú sin elegir lo de atrás; con mouse queda abierto", () => {
    for (const dedo of [true, false]) {
      tactil(dedo);
      montar();
      abrir("Capas");
      const telon = document.querySelector("[data-telon-del-menu]");
      expect(telon !== null).toBe(dedo);
      if (telon) {
        // Sigue hasta que el toque termina: si se fuera al apoyar el dedo, el clic caería en el dibujo.
        fireEvent.pointerDown(telon);
        expect(screen.queryByRole("button", { name: /Pisos/ })).not.toBeNull();
        fireEvent.click(telon);
        expect(screen.queryByRole("button", { name: /Pisos/ })).toBeNull();
        abrir("Capas");
      }
      fireEvent.pointerDown(document.body);
      expect(screen.queryByRole("button", { name: /Pisos/ }) === null).toBe(dedo);
      cleanup();
    }
  });

  it("celular acostado: los mismos grupos que parado, con el rótulo corto", () => {
    const [ancho, alto] = [window.innerWidth, window.innerHeight];
    const rotulos = (w: number, h: number) => {
      Object.assign(window, { innerWidth: w, innerHeight: h });
      montar();
      const xs = ["Capas", "Cámara", "Visualización", "Herramientas", "Configuración"].map((n) => screen.getByRole("button", { name: n }).textContent);
      cleanup();
      return xs;
    };
    const parado = rotulos(390, 844);
    expect(rotulos(844, 390)).toEqual(parado);
    expect(parado).toEqual(["Capas", "Cámara", "Vista", "Herram.", "Ajustes"]);
    Object.assign(window, { innerWidth: ancho, innerHeight: alto });
  });

  it("«Capas» queda abierto también con el dedo: ahí se prenden y apagan varias", () => {
    tactil(true);
    montar();
    abrir("Capas");
    fireEvent.click(screen.getByRole("button", { name: /Paredes/ }));
    expect(screen.getByRole("button", { name: /Pisos/ })).toBeInTheDocument();
  });

  it("H3: las letras de los atajos no se ven en pantallas táctiles", () => {
    montar();
    abrir("Herramientas");
    const teclas = [...document.querySelectorAll("kbd")];
    expect(teclas.length).toBeGreaterThan(5);
    for (const k of teclas) expect(k.className).toContain("pointer-coarse:hidden");
  });
});

describe("El buscador encuentra lo que la gente escribió", () => {
  const primero = (q: string, step: "review" | "nesting" = "review") => rankCommands(COMMANDS, q, { step, selectionCount: 0 })[0]?.id;

  it.each(["girar", "acostado", "parado", "vertical", "de punta", "eje", "rotar", "Rotar eje"])("«%s» → girar el edificio", (q) => {
    expect(primero(q)).toBe("model.rotate");
  });
  it("«recorrido», «tutorial» y «ayuda» → el recorrido, también en Planchas", () => {
    for (const q of ["recorrido", "tutorial", "ayuda"]) {
      expect(primero(q)).toBe("help.tour");
      expect(primero(q, "nesting")).toBe("help.tour.planchas");
    }
  });
  it("«parecidas» → elegir todas las parecidas", () => {
    expect(primero("parecidas")).toBe("sel.similar");
  });
});
