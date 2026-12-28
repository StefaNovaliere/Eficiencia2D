import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

// El lienzo 3D no se dibuja en jsdom: sólo importa la botonera del paso a paso.
vi.mock("@react-three/fiber", () => ({
  Canvas: () => null,
  useFrame: () => {},
  useThree: () => ({}),
}));
vi.mock("@react-three/drei", () => ({ Grid: () => null, Line: () => null, OrbitControls: () => null }));

import InteractiveAssemblyViewer from "@/components/InteractiveAssemblyViewer";

afterEach(cleanup);

const pasos = Array.from({ length: 5 }, (_, i) => ({
  step: i + 1,
  title: `Paso ${i + 1} · Pieza A${i + 1}`,
  description: `Colocá la pieza A${i + 1}.`,
  panel_ids: [`A${i + 1}`],
}));
const piezas = pasos.map((s, i) => ({
  id: `A${i + 1}`,
  category: "wall",
  stepIndex: i,
  position: { x: i, y: 0, z: 0 },
  normal: { x: 0, y: 0, z: 1 },
  width_m: 1,
  height_m: 1,
  depth_m: 0.01,
}));

describe("visor de armado (B14, E7)", () => {
  it("abre con la maqueta terminada, empieza en el paso 1 y va a cualquier paso", () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    render(<InteractiveAssemblyViewer steps={pasos as any} pieces={piezas as any} />);
    expect(screen.getByText("Maqueta terminada")).toBeTruthy();
    expect(screen.queryByText(/5 \/ 5/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Empezar el armado: paso 1/ }));
    expect(screen.getByText("1 / 5")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Ir al paso"), { target: { value: "4" } });
    expect(screen.getByText("4 / 5")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Ver terminada" }));
    expect(screen.getByText("Maqueta terminada")).toBeTruthy();
  });
});
