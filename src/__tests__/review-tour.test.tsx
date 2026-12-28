import { afterEach, describe, it, expect, beforeEach, vi } from "vitest";
import { act, render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import Recorrido, { ESPERA_ANCLA_MS } from "@/components/tour/Recorrido";
import { CLAVE_VISTO, PASOS, type AlcanceDelRecorrido } from "@/core/guided-tour";
import { COMMANDS } from "@/core/commands";
import { FLOW_BAR_SLOT_ID } from "@/components/shell/flowBarSlot";
import { INTENCION_RECORRIDO, useUIStore } from "@/stores/uiStore";

let ruta = "/review";
vi.mock("next/navigation", () => ({ usePathname: () => ruta }));

const fetchFirstTime = vi.fn();
const completarFirstTime = vi.fn();
let mockToken: string | null = null;

vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({
    token: mockToken,
    user: null,
    isLoadingAuth: false,
    isAuthenticated: Boolean(mockToken),
    isAdmin: false,
  }),
}));

vi.mock("@/services/users", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/users")>();
  return {
    ...actual,
    fetchFirstTime: (...args: unknown[]) => fetchFirstTime(...args),
    completarFirstTime: (...args: unknown[]) => completarFirstTime(...args),
  };
});

/** Un ancla por cada paso, salvo las que se pidan sacar. */
function montarAnclas(sin: string[] = []) {
  for (const target of new Set(Object.values(PASOS).flat().map((p) => p.target))) {
    if (sin.includes(target)) continue;
    const el = document.createElement("div");
    el.dataset.tour = target;
    el.getBoundingClientRect = () => new DOMRect(10, 10, 100, 40);
    document.body.appendChild(el);
  }
}

const esperar = (ms = 200) => act(() => vi.advanceTimersByTime(ms));
const siguiente = () => {
  fireEvent.click(screen.getByRole("button", { name: "Seguir" }));
  esperar();
};
const celular = (si: boolean) => {
  window.matchMedia = ((q: string) => ({
    matches: si ? q.includes("max-width") : q.includes("min-width"),
    addEventListener() {},
    removeEventListener() {},
  })) as never;
};
const matchMediaDeAntes = window.matchMedia;

beforeEach(() => {
  cleanup();
  document.body.innerHTML = "";
  localStorage.clear();
  mockToken = null;
  fetchFirstTime.mockReset();
  completarFirstTime.mockReset();
  completarFirstTime.mockResolvedValue({});
  ruta = "/review";
  celular(false);
  useUIStore.setState({
    recorrido: null, pasoDelRecorrido: null, armadoEnCurso: false, flowNav: {}, instructivoOpen: true, intent: null,
  });
});
afterEach(() => {
  window.matchMedia = matchMediaDeAntes;
});

describe("Recorrido", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("con el ejemplo se ofrece recién cuando la maqueta está lista, y se puede omitir", () => {
    montarAnclas();
    useUIStore.setState({ armadoEnCurso: null });
    useUIStore.getState().ofrecerRecorrido();
    render(<Recorrido />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    act(() => useUIStore.setState({ armadoEnCurso: false }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Este modelo es un ejemplo");
    expect(screen.getByRole("dialog")).toHaveTextContent("Son 5 carteles cortos");
    fireEvent.click(screen.getByRole("button", { name: "Omitir" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(useUIStore.getState().recorrido).toBeNull();
    expect(localStorage.getItem(CLAVE_VISTO.entrada)).toBe("1");
  });

  it("G4: el de entrada va de punta a punta sin cambiar de pantalla ni pasar solo a planchas", () => {
    montarAnclas();
    const onNext = vi.fn();
    useUIStore.setState({ flowNav: { onNext } });
    useUIStore.getState().ofrecerRecorrido();
    render(<Recorrido />);
    fireEvent.click(screen.getByRole("button", { name: /Hacer el recorrido/ }));
    esperar();
    PASOS.entrada.forEach((p, i) => {
      expect(screen.getByText(p.title)).toBeInTheDocument();
      expect(screen.getByText(`${i + 1} de 5`)).toBeInTheDocument();
      expect(useUIStore.getState().pasoDelRecorrido).toEqual({ pantalla: "armado", efecto: p.efecto ?? null });
      if (i < PASOS.entrada.length - 1) siguiente();
    });
    fireEvent.click(screen.getByRole("button", { name: "Terminar" }));
    expect(useUIStore.getState().recorrido).toBeNull();
    expect(useUIStore.getState().pasoDelRecorrido).toBeNull();
    expect(onNext).not.toHaveBeenCalled();
  });

  it("saltea un paso si su lugar no está en pantalla, también yendo para atrás", () => {
    montarAnclas(["lo-importante", "armado-visor"]);
    useUIStore.getState().iniciarRecorrido("entrada");
    render(<Recorrido />);
    esperar();
    const saltear = () => {
      for (let i = 0; i < 2; i++) {
        esperar(ESPERA_ANCLA_MS + 200);
        esperar();
      }
    };
    siguiente();
    saltear();
    expect(screen.getByText("Armarla de a una pieza")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Anterior" }));
    saltear();
    expect(screen.getByText("¿Se puede cortar?")).toBeInTheDocument();
  });

  it("abierto desde el buscador mientras calcula, espera a la revisión en vez de saltearse los pasos", () => {
    montarAnclas();
    useUIStore.setState({ armadoEnCurso: null });
    render(<Recorrido />);
    act(() => useUIStore.getState().emitIntent("tour"));
    esperar(60_000);
    expect(screen.getByRole("status")).toHaveTextContent("Esperando a que termine la revisión");
    act(() => useUIStore.setState({ armadoEnCurso: false }));
    esperar();
    expect(screen.getByText("¿Se puede cortar?")).toBeInTheDocument();
  });

  it("si la persona se va de la pantalla, se cierra", () => {
    montarAnclas();
    useUIStore.getState().iniciarRecorrido("entrada");
    const { rerender } = render(<Recorrido />);
    esperar();
    ruta = "/nesting";
    rerender(<Recorrido />);
    expect(useUIStore.getState().recorrido).toBeNull();
  });

  it("deja la app usable: el oscurecido no captura el mouse", () => {
    montarAnclas();
    useUIStore.getState().iniciarRecorrido("entrada");
    render(<Recorrido />);
    esperar();
    expect(screen.getByRole("dialog", { name: "Recorrido guiado" }).className).toContain("pointer-events-none");
  });

  it("los comandos del buscador abren cada uno el suyo", () => {
    montarAnclas();
    render(<Recorrido />);
    const abre: Record<string, AlcanceDelRecorrido> = {
      "help.tour": "entrada",
      "help.tour.herramientas": "herramientas",
      "help.tour.planchas": "planchas",
    };
    for (const [id, alcance] of Object.entries(abre)) {
      ruta = alcance === "planchas" ? "/nesting" : "/review";
      const emitIntent = vi.fn();
      COMMANDS.find((c) => c.id === id)!.perform({ emitIntent } as never);
      expect(emitIntent).toHaveBeenCalledWith(INTENCION_RECORRIDO[alcance]);
      act(() => useUIStore.getState().emitIntent(INTENCION_RECORRIDO[alcance]));
      expect(useUIStore.getState().recorrido).toEqual({ fase: "andando", alcance });
      act(() => useUIStore.getState().cerrarRecorrido());
    }
  });
});

describe("La invitación, en la barra y con palabras", () => {
  const barra = () => {
    const slot = document.createElement("div");
    slot.id = FLOW_BAR_SLOT_ID;
    document.body.appendChild(slot);
    return slot;
  };
  const invitacion = () => screen.queryByRole("region", { name: /¿Primera vez\?/ });

  it("con un modelo propio se ofrece la primera vez y arranca", async () => {
    const slot = barra();
    render(<Recorrido />);
    const boton = await screen.findByRole("button", { name: "¿Primera vez? Hacer el recorrido" });
    expect(slot.contains(boton)).toBe(true);
    fireEvent.click(boton);
    expect(useUIStore.getState().recorrido).toEqual({ fase: "andando", alcance: "entrada" });
    expect(invitacion()).toBeNull();
  });

  it("mientras calcula no aparece: todavía no hay qué mostrar", async () => {
    barra();
    useUIStore.setState({ armadoEnCurso: null });
    render(<Recorrido />);
    expect(invitacion()).toBeNull();
    act(() => useUIStore.setState({ armadoEnCurso: false }));
    expect(invitacion()).not.toBeNull();
  });

  it("«Ahora no» la recuerda, y sólo la de esa pantalla", async () => {
    barra();
    render(<Recorrido />);
    fireEvent.click(await screen.findByRole("button", { name: "Ahora no" }));
    expect(invitacion()).toBeNull();
    cleanup();
    render(<Recorrido />);
    expect(invitacion()).toBeNull();

    // Al pasar al modo Modelo se ofrece el de las herramientas; en Planchas, el suyo.
    act(() => useUIStore.setState({ instructivoOpen: false }));
    fireEvent.click(await screen.findByRole("button", { name: /Recorrer las herramientas/ }));
    expect(useUIStore.getState().recorrido?.alcance).toBe("herramientas");
    act(() => useUIStore.getState().cerrarRecorrido());
    cleanup();
    ruta = "/nesting";
    render(<Recorrido />);
    expect(await screen.findByRole("button", { name: /Recorrer las planchas/ })).toBeInTheDocument();
  });

  it("en celular, el botón con palabras abre la oferta, que tiene su «Ahora no»", async () => {
    celular(true);
    barra();
    render(<Recorrido />);
    fireEvent.click(await screen.findByRole("button", { name: /Hacer el recorrido/ }));
    expect(screen.getByRole("dialog")).toHaveTextContent("¿Primera vez?");
    expect(screen.getByRole("dialog")).not.toHaveTextContent("ejemplo");
    fireEvent.click(screen.getByRole("button", { name: "Ahora no" }));
    expect(localStorage.getItem(CLAVE_VISTO.entrada)).toBe("1");
    expect(invitacion()).toBeNull();
  });

  it("con sesión: invita según el servidor y le avisa al cerrarla; no vuelve a preguntar", async () => {
    mockToken = "tok";
    fetchFirstTime.mockResolvedValue({ first_time: true });
    barra();
    render(<Recorrido />);
    fireEvent.click(await screen.findByRole("button", { name: "Ahora no" }));
    expect(fetchFirstTime).toHaveBeenCalledWith("tok");
    await waitFor(() => expect(completarFirstTime).toHaveBeenCalledWith("tok"));
    cleanup();
    fetchFirstTime.mockClear();
    render(<Recorrido />);
    expect(fetchFirstTime).not.toHaveBeenCalled();
  });

  it("con sesión y sin ser la primera vez, no invita; si el servidor no contesta, sí", async () => {
    mockToken = "tok";
    fetchFirstTime.mockResolvedValue({ first_time: false });
    barra();
    await act(async () => void render(<Recorrido />));
    expect(invitacion()).toBeNull();
    cleanup();
    fetchFirstTime.mockRejectedValue(new Error("sin conexión"));
    await act(async () => void render(<Recorrido />));
    expect(invitacion()).not.toBeNull();
  });
});
