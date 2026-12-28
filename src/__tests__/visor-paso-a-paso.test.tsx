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
import { buildAssemblyPieces } from "@/core/assembly-sequence";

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
    expect(screen.getByText("Así queda armada")).toBeTruthy();
    expect(screen.queryByText(/5 \/ 5/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Empezar el armado: paso 1/ }));
    expect(screen.getByText("1 / 5")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Ir al paso"), { target: { value: "4" } });
    expect(screen.getByText("4 / 5")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Ver terminada" }));
    expect(screen.getByText("Así queda armada")).toBeTruthy();
  });
});

describe("Marcas de apoyo", () => {
  /** La pared del paso 1 levantada con sus juntas, como la arma el instructivo. */
  const conJuntas = (kind?: "slot" | "surface") => {
    const esquinas = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
    const contorno = {
      groupId: 1, panelId: "A1", origin: { x: 0, y: 0, z: 0 }, uAxis: { x: 1, y: 0, z: 0 }, vAxis: { x: 0, y: 1, z: 0 },
      normal: { x: 0, y: 0, z: 1 }, widthM: 1, heightM: 1,
      outline: esquinas.map((a, i) => ({ a, b: esquinas[(i + 1) % 4] })),
    };
    const pieces = buildAssemblyPieces({ panels: piezas.map((p) => ({ ...p, centroid: p.position })) } as never, pasos as never, {
      faces: [], faceIndicesByLabel: new Map(), labelToGroupId: new Map([["A1", 1]]),
      nestingPlacementByGroupId: new Map([[1, contorno]]), normalByGroupId: new Map([[1, contorno.normal]]),
      plateJointsByGroupId: new Map([[1, [{ cutId: 1, cutterId: 2, a: { x: 0, y: 0.5, z: 0 }, b: { x: 1, y: 0.5, z: 0 }, width: 0.0031, kind }]]]),
    } as never);
    return { steps: pasos, pieces };
  };
  const boton = () => screen.queryByRole("button", { name: "Marcas de apoyo" });

  it("con sólo ranuras (lo que hoy manda el servidor, sin tipo) el botón no aparece; con apoyos, sí", () => {
    for (const [kind, esta] of [[undefined, false], ["slot", false], ["surface", true]] as const) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      render(<InteractiveAssemblyViewer {...(conJuntas(kind) as any)} />);
      expect(boton() !== null, String(kind)).toBe(esta);
      cleanup();
    }
  });
});
