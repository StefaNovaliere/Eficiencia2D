import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import RotateDevicePrompt, { CLAVE_SEGUIR_VERTICAL } from "@/components/RotateDevicePrompt";

// C1 (prueba de uso, celular): "Seguir en vertical igual" se recuerda en la sesión.
beforeEach(() => window.sessionStorage.clear());
afterEach(cleanup);

describe("aviso de girar el celular", () => {
  it("al elegir seguir en vertical no vuelve a aparecer en la sesión", () => {
    const { unmount } = render(<RotateDevicePrompt />);
    const boton = screen.getByRole("button", { name: "Seguir en vertical igual" });
    expect(boton.className).toMatch(/btn-primary/);
    fireEvent.click(boton);
    expect(screen.queryByText("Girá el celular")).toBeNull();
    expect(window.sessionStorage.getItem(CLAVE_SEGUIR_VERTICAL)).toBe("1");
    unmount();
    render(<RotateDevicePrompt />);
    expect(screen.queryByText("Girá el celular")).toBeNull();
  });
});

describe("celular: arrastrar para girar no elige una pared (C3)", () => {
  it("sólo un toque casi quieto elige", async () => {
    const { esToqueSinArrastre } = await import("@/components/ModelViewer");
    expect(esToqueSinArrastre({ x: 100, y: 100 }, { x: 104, y: 103 })).toBe(true);
    expect(esToqueSinArrastre({ x: 100, y: 100 }, { x: 160, y: 120 })).toBe(false);
    expect(esToqueSinArrastre(null, { x: 0, y: 0 })).toBe(false);
  });
});
