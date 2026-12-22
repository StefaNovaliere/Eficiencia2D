import { afterEach, describe, it, expect, beforeEach, vi } from "vitest";
import { act, render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import ReviewTour from "@/components/tour/ReviewTour";
import Recorrido, { ESPERA_ANCLA_MS } from "@/components/tour/Recorrido";
import { PASOS_DEL_RECORRIDO, REVIEW_TOUR_SEEN_KEY } from "@/core/guided-tour";
import { FLOW_BAR_SLOT_ID } from "@/components/shell/flowBarSlot";
import { useUIStore } from "@/stores/uiStore";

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
  for (const target of new Set(PASOS_DEL_RECORRIDO.map((p) => p.target))) {
    if (sin.includes(target)) continue;
    const el = document.createElement("div");
    el.dataset.tour = target;
    el.getBoundingClientRect = () => new DOMRect(10, 10, 100, 40);
    document.body.appendChild(el);
  }
}

const esperar = (ms = 200) => act(() => vi.advanceTimersByTime(ms));
const siguiente = () => {
  fireEvent.click(screen.getByRole("button", { name: "Siguiente" }));
  esperar();
};

beforeEach(() => {
  cleanup();
  document.body.innerHTML = "";
  localStorage.clear();
  mockToken = null;
  fetchFirstTime.mockReset();
  completarFirstTime.mockReset();
  ruta = "/review";
  useUIStore.setState({ recorrido: null, pasoDelRecorrido: null, armadoEnCurso: false, flowNav: {} });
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
    fireEvent.click(screen.getByRole("button", { name: "Omitir" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(useUIStore.getState().recorrido).toBeNull();
    expect(localStorage.getItem(REVIEW_TOUR_SEEN_KEY)).toBe("1");
  });

  it("recorre todos los pasos, pide pasar a planchas una sola vez y termina", () => {
    montarAnclas();
    const onNext = vi.fn();
    useUIStore.setState({ flowNav: { onNext } });
    useUIStore.getState().ofrecerRecorrido();
    const { rerender } = render(<Recorrido />);
    fireEvent.click(screen.getByRole("button", { name: /Hacer el recorrido/ }));
    esperar();

    const enRevision = PASOS_DEL_RECORRIDO.filter((p) => p.pantalla !== "planchas");
    for (const p of enRevision) {
      expect(screen.getByText(p.title)).toBeInTheDocument();
      expect(useUIStore.getState().pasoDelRecorrido).toEqual({ pantalla: p.pantalla, efecto: p.efecto ?? null });
      siguienteOEsperar(p === enRevision[enRevision.length - 1]);
    }
    // El cálculo tarda: se dice, se puede salir y no se vuelve a pedir ni se saltean pasos.
    esperar(60_000);
    expect(screen.getByRole("status")).toHaveTextContent("Acomodando las piezas");
    expect(onNext).toHaveBeenCalledTimes(1);

    ruta = "/nesting";
    rerender(<Recorrido />);
    esperar();
    const enPlanchas = PASOS_DEL_RECORRIDO.filter((p) => p.pantalla === "planchas");
    expect(screen.queryByRole("button", { name: "Anterior" })).not.toBeInTheDocument();
    for (const p of enPlanchas.slice(0, -1)) {
      expect(screen.getByText(p.title)).toBeInTheDocument();
      siguiente();
    }
    fireEvent.click(screen.getByRole("button", { name: "Terminar" }));
    expect(useUIStore.getState().recorrido).toBeNull();
    expect(useUIStore.getState().pasoDelRecorrido).toBeNull();
  });

  it("saltea un paso si su lugar no está en pantalla, también yendo para atrás", () => {
    montarAnclas(["armado-avisos"]);
    useUIStore.getState().iniciarRecorrido("revision");
    render(<Recorrido />);
    esperar();
    siguiente();
    expect(screen.getByText("¿Se puede cortar?")).toBeInTheDocument();
    siguiente();
    esperar(ESPERA_ANCLA_MS + 200);
    esperar();
    expect(screen.getByText("Color: madera o estado")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Anterior" }));
    esperar(ESPERA_ANCLA_MS + 200);
    esperar();
    expect(screen.getByText("¿Se puede cortar?")).toBeInTheDocument();
  });

  it("en un modelo propio no pasa solo a planchas", () => {
    montarAnclas();
    const onNext = vi.fn();
    useUIStore.setState({ flowNav: { onNext } });
    useUIStore.getState().iniciarRecorrido("revision");
    render(<Recorrido />);
    esperar();
    fireEvent.click(screen.getByRole("button", { name: "Saltar a Modelo" }));
    esperar();
    expect(screen.getByText("Modelo: lo que entra a la maqueta")).toBeInTheDocument();
    expect(screen.queryByText(/Saltar a/)).not.toBeInTheDocument();
    while (screen.queryByRole("button", { name: "Siguiente" })) siguiente();
    fireEvent.click(screen.getByRole("button", { name: "Terminar" }));
    expect(onNext).not.toHaveBeenCalled();
    expect(useUIStore.getState().recorrido).toBeNull();
  });

  it("si la persona sigue por su cuenta, el recorrido la acompaña; si sale del flujo, se cierra", () => {
    montarAnclas();
    useUIStore.getState().iniciarRecorrido("completo");
    const { rerender } = render(<Recorrido />);
    esperar();
    ruta = "/nesting";
    rerender(<Recorrido />);
    esperar();
    expect(screen.getByText("Tus planchas")).toBeInTheDocument();
    ruta = "/payment";
    rerender(<Recorrido />);
    expect(useUIStore.getState().recorrido).toBeNull();
  });

  it("deja la app usable: el oscurecido no captura el mouse", () => {
    montarAnclas();
    useUIStore.getState().iniciarRecorrido("revision");
    render(<Recorrido />);
    esperar();
    expect(screen.getByRole("dialog", { name: "Recorrido guiado" }).className).toContain("pointer-events-none");
  });
});

/** El último paso antes de planchas no lleva a otro ancla sino a la espera. */
function siguienteOEsperar(ultimo: boolean) {
  fireEvent.click(screen.getByRole("button", { name: "Siguiente" }));
  if (!ultimo) esperar();
}

describe("ReviewTour (primera visita)", () => {
  it("sin sesión: invita la primera vez; 'Ahora no' marca localStorage", async () => {
    montarAnclas();
    render(<ReviewTour />);
    expect(await screen.findByText("¿Primera vez en el visor?")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Ahora no"));
    expect(localStorage.getItem(REVIEW_TOUR_SEEN_KEY)).toBe("1");
    expect(screen.queryByText("¿Primera vez en el visor?")).not.toBeInTheDocument();

    cleanup();
    render(<ReviewTour />);
    await waitFor(() => {
      expect(screen.queryByText("¿Primera vez en el visor?")).not.toBeInTheDocument();
    });
  });

  it("'Ver el tour' arranca el recorrido de la revisión", async () => {
    montarAnclas();
    render(<ReviewTour />);
    fireEvent.click(await screen.findByText("Ver el tour"));
    expect(useUIStore.getState().recorrido).toEqual({ fase: "andando", alcance: "revision" });
  });

  it("si ya fue visto, no invita pero se relanza con launchNonce", async () => {
    montarAnclas();
    localStorage.setItem(REVIEW_TOUR_SEEN_KEY, "1");
    const { rerender } = render(<ReviewTour launchNonce={0} />);
    await waitFor(() => {
      expect(screen.queryByText("¿Primera vez en el visor?")).not.toBeInTheDocument();
    });

    rerender(<ReviewTour launchNonce={1} />);
    expect(useUIStore.getState().recorrido).toEqual({ fase: "andando", alcance: "revision" });
  });

  it("con sesión: invita según first_time y completa en el backend al salir", async () => {
    mockToken = "tok";
    fetchFirstTime.mockResolvedValue({ first_time: true });
    completarFirstTime.mockResolvedValue({ first_time: false });
    montarAnclas();

    render(<><ReviewTour /><Recorrido /></>);
    expect(await screen.findByText("¿Primera vez en el visor?")).toBeInTheDocument();
    expect(fetchFirstTime).toHaveBeenCalledWith("tok");

    fireEvent.click(screen.getByText("Ver el tour"));
    expect(useUIStore.getState().recorrido).toEqual({ fase: "andando", alcance: "revision" });

    fireEvent.click(await screen.findByText("Omitir"));
    await waitFor(() => {
      expect(completarFirstTime).toHaveBeenCalledWith("tok");
    });
    expect(localStorage.getItem(REVIEW_TOUR_SEEN_KEY)).toBe("1");
  });

  it("B15: con la barra de abajo, la invitación va DENTRO de la barra (no flota sobre nada)", async () => {
    montarAnclas();
    const slot = document.createElement("div");
    slot.id = FLOW_BAR_SLOT_ID;
    document.body.appendChild(slot);

    render(<ReviewTour />);
    const ver = await screen.findByText("Ver el tour");
    expect(slot.contains(ver)).toBe(true);

    // Se cierra con la X y queda recordado.
    fireEvent.click(screen.getByRole("button", { name: "Ahora no" }));
    expect(slot.textContent).toBe("");
    expect(localStorage.getItem(REVIEW_TOUR_SEEN_KEY)).toBe("1");
  });

  it("sin barra, la tarjeta se puede cerrar con la X", async () => {
    montarAnclas();
    render(<ReviewTour />);
    await screen.findByText("¿Primera vez en el visor?");
    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    expect(screen.queryByText("¿Primera vez en el visor?")).not.toBeInTheDocument();
    expect(localStorage.getItem(REVIEW_TOUR_SEEN_KEY)).toBe("1");
  });

  it("B15: con sesión, 'Ahora no' también se recuerda (no vuelve en cada visita)", async () => {
    mockToken = "tok";
    fetchFirstTime.mockResolvedValue({ first_time: true });
    completarFirstTime.mockResolvedValue({ first_time: false });
    montarAnclas();

    render(<ReviewTour />);
    fireEvent.click(await screen.findByText("Ahora no"));
    await waitFor(() => {
      expect(completarFirstTime).toHaveBeenCalledWith("tok");
    });
    expect(localStorage.getItem(REVIEW_TOUR_SEEN_KEY)).toBe("1");

    // Otra visita: ni siquiera pregunta al backend.
    cleanup();
    fetchFirstTime.mockClear();
    render(<ReviewTour />);
    await waitFor(() => {
      expect(screen.queryByText("¿Primera vez en el visor?")).not.toBeInTheDocument();
    });
    expect(fetchFirstTime).not.toHaveBeenCalled();
  });

  it("con sesión y first_time=false no invita", async () => {
    mockToken = "tok";
    fetchFirstTime.mockResolvedValue({ first_time: false });
    montarAnclas();

    render(<ReviewTour />);
    await waitFor(() => {
      expect(fetchFirstTime).toHaveBeenCalled();
    });
    expect(screen.queryByText("¿Primera vez en el visor?")).not.toBeInTheDocument();
  });
});
