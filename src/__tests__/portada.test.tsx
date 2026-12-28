import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";

// Sin navegador no hay desplazamiento: se guarda lo que la portada le pide a ScrollTrigger
// y la prueba lo hace avanzar a mano.
type Opciones = { end?: string; onUpdate?: (s: { progress: number }) => void };
const creados: Opciones[] = [];
vi.mock("gsap/ScrollTrigger", () => ({
  ScrollTrigger: {
    create: (o: Opciones) => (creados.push(o), { kill: () => {} }),
    sort: () => {},
    refresh: () => {},
  },
}));
vi.mock("gsap", () => {
  const nada = () => {};
  return {
    default: {
      registerPlugin: nada,
      set: nada,
      to: nada,
      fromTo: nada,
      context: (f: () => void) => (f(), { revert: nada }),
      utils: { snap: (_p: number[], x: number) => x },
    },
  };
});
vi.mock("@/components/NeonThemeSwitch", () => ({ default: () => <span data-testid="interruptor-neon" /> }));

import LandingPage from "@/components/landing/LandingPage";
import CasaExplode from "@/components/landing/CasaExplode";
import LandingCta from "@/components/landing/LandingCta";
import { HeroIntroCargando } from "@/components/landing/HeroIntro";
import { usePago } from "@/core/pago";

beforeAll(() => {
  (SVGElement.prototype as unknown as { getBBox: () => unknown }).getBBox = () => ({ x: 0, y: 0, width: 100, height: 100 });
  window.matchMedia = ((q: string) => ({ matches: false, media: q })) as unknown as typeof window.matchMedia;
});
beforeEach(() => {
  cleanup();
  creados.length = 0;
  usePago.setState({ activo: false });
});

describe("Portada: la primera pantalla", () => {
  it.each([
    ["mientras carga", () => <HeroIntroCargando />],
    ["ya cargada", () => <CasaExplode />],
  ])("%s dice qué hace, qué hay que traer y que se prueba sin cuenta", (_n, pantalla) => {
    render(pantalla());
    const texto = screen.getByTestId("portada-inicio").textContent ?? "";
    for (const p of ["maqueta", "láser", "si arma antes de que cortes", "archivos para el láser", "modelo 3D", ".obj",
      "SketchUp Pro o Go", "Blender", "Rhino", "Revit", "Archicad", "sin cuenta"]) {
      expect(texto).toContain(p);
    }
  });

  it("tiene el botón de subir y el de probar con un ejemplo", () => {
    render(<HeroIntroCargando />);
    expect(screen.getByRole("link", { name: "Subir mi modelo" })).toHaveAttribute("href", "/home");
    expect(screen.getByRole("link", { name: "Probar con un ejemplo" })).toHaveAttribute("href", "/home?ejemplo=casa");
  });
});

describe("Portada: nada falso", () => {
  it("no promete la nube, la sincronización ni una cantidad de archivos, ni habla de precio", () => {
    const { container } = render(<><CasaExplode /><LandingCta /></>);
    const texto = container.textContent ?? "";
    expect(texto).not.toMatch(/nube|sincroniz|siempre actualizado|un clic|\d+ archivos|gratis|\$|precio/i);
    expect(texto).toContain("Con una cuenta, además, guardás tus proyectos");
  });
});

describe("Portada: el menú y el recorrido", () => {
  it("el menú queda fijo, con el botón de subir, y «Neón» no está ahí sino al pie", async () => {
    render(<LandingPage />);
    const menu = screen.getByRole("navigation");
    expect(menu.className.split(/\s+/)).toContain("fixed");
    expect(within(menu).getByRole("link", { name: "Subir mi modelo" })).toBeInTheDocument();
    expect(within(menu).getByRole("link", { name: "Ingresar" }).className).not.toContain("hidden");
    expect(within(menu).queryByTestId("interruptor-neon")).toBeNull();
    const pie = await screen.findByRole("contentinfo");
    expect(within(pie).getByTestId("interruptor-neon")).toBeInTheDocument();
  });

  it("«Cómo funciona», en el menú y en el inicio, baja una pantalla", async () => {
    window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
    render(<LandingPage />);
    await screen.findByText("Tu edificio, en 3D");
    const enlaces = screen.getAllByRole("link", { name: "Cómo funciona" });
    expect(enlaces).toHaveLength(2);
    for (const e of enlaces) {
      vi.mocked(window.scrollTo).mockClear();
      fireEvent.click(e);
      expect(window.scrollTo).toHaveBeenCalledWith({ top: window.innerHeight, behavior: "smooth" });
    }
    // Y ahí ya terminó el inicio: se ve el primer paso.
    const pin = creados.find((c) => c.end?.startsWith("+="))!;
    act(() => pin.onUpdate!({ progress: 100 / parseFloat(pin.end!.slice(2)) }));
    expect(screen.getByTestId("portada-inicio").style.visibility).toBe("hidden");
    expect(document.querySelector(".casa-explode-panel.on")).toHaveTextContent("Tu edificio, en 3D");
  });

  it("en ningún punto del recorrido la pantalla queda sin texto", () => {
    render(<CasaExplode />);
    const { onUpdate } = creados.find((c) => c.end?.startsWith("+="))!;
    const copia = document.querySelector<HTMLElement>(".casa-explode-copy")!;
    const inicio = screen.getByTestId("portada-inicio");
    const vistos = new Set<string>();
    for (let i = 0; i <= 400; i++) {
      act(() => onUpdate!({ progress: i / 400 }));
      const activo = document.querySelector(".casa-explode-panel.on h2");
      const seVe = Math.max(Number(inicio.style.opacity), activo ? Number(copia.style.opacity) : 0);
      expect(seVe, `en ${i / 4} %`).toBeGreaterThan(0.3);
      if (activo) vistos.add(activo.textContent!);
    }
    expect([...vistos]).toHaveLength(4);
  });
});
