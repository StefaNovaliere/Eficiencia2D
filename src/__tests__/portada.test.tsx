import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import casa from "../../public/recorrido/casa.json";

const montarEscena = vi.fn();
vi.mock("@/components/landing/escena", () => ({ montarEscena: (...a: unknown[]) => montarEscena(...a) }));

import LandingPage from "@/components/landing/LandingPage";
import { encendido, PASOS, puntoDelRecorrido, tomaEn, tomas } from "@/components/landing/linea-de-tiempo";
import { usePago } from "@/core/pago";
import { CASA, EJEMPLO_DE_LA_PORTADA } from "@/core/ejemplos";

const desarmar = vi.fn();
beforeEach(() => {
  desarmar.mockReset();
  montarEscena.mockReset().mockReturnValue(desarmar);
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => casa }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  usePago.setState({ activo: false });
});

describe("Portada", () => {
  it("el inicio y el botón están desde el primer instante, antes de que cargue el 3D", () => {
    render(<LandingPage />);
    expect(montarEscena).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Tu modelo 3D, hecho maqueta");
    for (const a of screen.getAllByRole("link", { name: "Subir mi modelo" })) expect(a).toHaveAttribute("href", "/home");
    expect(screen.getByRole("link", { name: "Probar con un ejemplo" })).toHaveAttribute("href", EJEMPLO_DE_LA_PORTADA);
    expect(within(screen.getByRole("banner")).getByRole("link", { name: "Ingresar" })).toHaveAttribute("href", "/login");
  });

  it("no promete una sola plancha ni explica el control con medidas (dueño, 29/12)", () => {
    const { container } = render(<LandingPage />);
    expect(container).not.toHaveTextContent(/entra todo|una plancha de|Muro_PB_Este|20 cm/i);
    expect(screen.getByRole("heading", { name: "Te avisamos si no arma" }).parentElement).toHaveTextContent(/^Te avisamos si no armaY si hay un problema en el modelo, te ofrecemos soluciones\.$/);
  });

  it("el pie dice con quién hablar, y nada de otra marca (dueño, 29/12)", () => {
    render(<LandingPage />);
    const pie = screen.getByRole("contentinfo");
    expect(pie).toHaveTextContent("Contacto - Stefano Novaliere");
    expect(pie).not.toHaveTextContent(/ideas\s?haus|hecha por/i);
  });

  it("el texto que se va se apaga, pero el último queda con sus botones a la vista", async () => {
    const { container } = render(<LandingPage />);
    await vi.waitFor(() => expect(montarEscena).toHaveBeenCalledTimes(1));
    const textos = [...container.querySelectorAll<HTMLElement>("[data-texto]")];
    for (const el of textos) el.getBoundingClientRect = () => ({ top: -400 }) as DOMRect;
    montarEscena.mock.calls[0][0].alAvanzar(8, { alto: 800, angosta: false });
    expect(textos.map((el) => Number(el.style.opacity) === 1)).toEqual([false, false, false, false, false, false, false, true]);
  });

  it("cada paso de arriba lleva a una sección que existe", () => {
    const { container } = render(<LandingPage />);
    const pasos = within(screen.getByRole("navigation", { name: "Recorrido" })).getAllByRole("link");
    expect(pasos.map((a) => a.textContent)).toEqual(PASOS.map((p) => p.nombre));
    for (const a of pasos) expect(container.querySelector(a.getAttribute("href")!)).not.toBeNull();
  });

  it("le pasa a la escena las ocho secciones y la desarma al salir", async () => {
    const { unmount } = render(<LandingPage />);
    await vi.waitFor(() => expect(montarEscena).toHaveBeenCalledTimes(1));
    expect(montarEscena.mock.calls[0][0].secciones.map((s: HTMLElement) => s.id)).toEqual(["inicio", "subir", "revisar", "arma", "planchas", "descarga", "adentro", "maqueta"]);
    unmount();
    expect(desarmar).toHaveBeenCalledTimes(1);
  });

  it("sin 3D se ve la maqueta dibujada y se lee todo igual", async () => {
    montarEscena.mockImplementation(() => { throw new Error("sin WebGL"); });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { container } = render(<LandingPage />);
    await vi.waitFor(() => expect(container.querySelector('img[src="/images/maqueta.svg"]')).not.toBeNull());
    expect(container.querySelector("canvas")).toBeNull();
    expect(screen.getAllByRole("heading")).toHaveLength(8);
  });

  it("con el cobro apagado no habla de precios; prendido, sí", () => {
    const { container } = render(<LandingPage />);
    expect(container).not.toHaveTextContent(/precio|pago/i);
    act(() => usePago.setState({ activo: true }));
    expect(screen.getByRole("link", { name: "Precios" })).toHaveAttribute("href", "#planes");
    expect(container.querySelector("#planes")).not.toBeNull();
    expect(screen.getByRole("link", { name: "Pago y descarga" })).toBeInTheDocument();
  });
});

describe("Línea de tiempo de la portada", () => {
  it("pasa de la página al punto del recorrido, sin saltos y sin salirse", () => {
    const altos = [0, 1000, 2100, 4000];
    expect([-50, 0, 500, 1000, 1550, 4000, 9999].map((y) => puntoDelRecorrido(y, altos))).toEqual([0, 0, 0.5, 1, 1.5, 3, 3]);
  });

  it("los pasos se encienden uno detrás del otro", () => {
    PASOS.slice(1).forEach((p, i) => expect(p.de).toBe(PASOS[i].a));
    expect(PASOS.map((_, i) => encendido(0, i))).toEqual([0, 0, 0, 0, 0]);
    expect(PASOS.map((_, i) => encendido(7.2, i))).toEqual([1, 1, 1, 1, 1]);
  });

  it("la cámara no pega saltos", () => {
    const lista = tomas({ x: 0, y: 5, z: 0 }, { x: 74, z: -46 });
    for (let t = 0; t < 8; t += 0.005) {
      const a = tomaEn(t, lista), b = tomaEn(t + 0.005, lista);
      a.slice(1).forEach((x, i) => expect(Math.abs(b[i + 1] - x)).toBeLessThan(3));
    }
  });
});

describe("La casa de la portada es la que se cortó", () => {
  const obj = readFileSync("public" + CASA.ruta, "utf8");

  it("sus piezas salen de objetos del ejemplo", () => {
    const objetos = new Set(obj.split("\n").filter((l) => l.startsWith("o ")).map((l) => l.slice(2).trim()));
    for (const p of casa.piezas) expect(objetos).toContain(p.obj);
  });

  it("los números que se leen son los de los datos", () => {
    const { container } = render(<LandingPage />);
    expect(casa.piezas).toHaveLength(32);
    expect(container).toHaveTextContent(`${casa.piezas.length} piezas`);
    const [lo, hi] = casa.caja;
    expect(container).toHaveTextContent(`${Math.round(hi[0] - lo[0])} × ${Math.round(hi[2] - lo[2])} cm`);
    expect(container).toHaveTextContent(`1:${casa.escala} en MDF de ${casa.placa * 10} mm`);
  });

  it("cada pieza está entera adentro de la plancha de 100 × 60", () => {
    for (const p of casa.piezas) {
      for (const [x, y] of p.partes.flat(2) as [number, number][]) {
        const [X, Y] = p.rot ? [p.x + y, p.y + p.w - x] : [p.x + x, p.y + y];
        expect(X).toBeGreaterThan(0.29);
        expect(X).toBeLessThan(99.71);
        expect(Y).toBeGreaterThan(0.29);
        expect(Y).toBeLessThan(59.71);
      }
    }
  });
});
