import { describe, it, expect, beforeEach, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

// Barra de abajo: atajo de teclado y espera del "Continuar".
let pathname = "/review";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));
vi.mock("@/components/CameraNavigationSelect", () => ({ default: () => null }));
vi.mock("@/context/ProjectContext", () => ({
  useProjectContext: () => ({ phase1Result: { faces: [], preSplitFaceCount: 16306 } }),
}));

import FlowBottomBar from "@/components/shell/FlowBottomBar";
import { FLOW_BAR_SLOT_ID } from "@/components/shell/flowBarSlot";
import { useUIStore } from "@/stores/uiStore";
import { FRASES_PLANCHAS } from "@/core/espera";
import { HeroIntroCargando, CTA_PRINCIPAL } from "@/components/landing/HeroIntro";
import StepIndicator from "@/components/StepIndicator";
import BackgroundSymbols from "@/components/BackgroundSymbols";

beforeEach(() => {
  cleanup();
  pathname = "/review";
  useUIStore.setState({ flowBarCollapsed: false, flowNav: {} });
});

describe("FlowBottomBar", () => {
  it("el atajo Ctrl K se oculta en pantallas táctiles y hay lugar para avisos", () => {
    render(<FlowBottomBar />);
    expect(screen.getByTestId("atajo-buscar").className).toContain("pointer-coarse:hidden");
    expect(document.getElementById(FLOW_BAR_SLOT_ID)).not.toBeNull();
  });

  it("B6: ocupado, dice qué hace, cuánto lleva y cuánto puede tardar", () => {
    useUIStore.setState({ flowNav: { onNext: () => {}, nextBusy: true } });
    render(<FlowBottomBar />);
    expect(screen.getByText("Armando planchas…")).toBeInTheDocument();
    const cartel = screen.getByRole("status");
    expect(cartel).toHaveTextContent("Armando las planchas");
    // Armar planchas tarda (~35 s en una casa chica): frases propias de esta espera.
    expect(cartel).toHaveTextContent(FRASES_PLANCHAS.grande);
    expect(cartel).not.toHaveTextContent("%");
  });
});

describe("Portada y pasos", () => {
  it("mientras carga la animación ya se ve el inicio con el llamado principal", () => {
    render(<HeroIntroCargando />);
    const cta = screen.getByRole("link", { name: new RegExp(CTA_PRINCIPAL) });
    expect(cta).toHaveAttribute("href", "/home");
    expect(screen.getByTestId("portada-cargando")).toBeInTheDocument();
  });

  it("el último paso no dice 'Pago' a secas", () => {
    render(<StepIndicator current="upload" />);
    expect(screen.queryByText("Pago")).not.toBeInTheDocument();
  });

  it("el fondo de /home no recibe clics ni muestra escalas", () => {
    render(<BackgroundSymbols />);
    const fondo = screen.getByTestId("fondo-decorativo");
    expect(fondo.className).toContain("pointer-events-none");
    expect(fondo).toHaveAttribute("aria-hidden", "true");
    expect(fondo.textContent).not.toMatch(/1:\d/);
  });
});
