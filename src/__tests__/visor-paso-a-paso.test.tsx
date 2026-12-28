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
import { parseVerificacion } from "@/core/verificacion";
import { getColoresDeArmado } from "@/theme/viewer-palettes";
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

describe("La leyenda de los colores", () => {
  const reporte = (estados: Record<string, string>) =>
    parseVerificacion({
      veredicto: "revisar", escala: 100, resumen: {}, nudos: [], problemas: [], uniones: [],
      piezas: Object.fromEntries(Object.entries(estados).map(([id, estado], i) => [id, { grupo: i + 1, categoria: "wall", estado, uniones: 1, problemas: 0 }])),
    });
  const encajan = { A1: "ok", A2: "ok", A3: "ok", A4: "ok", A5: "ok" };
  const poner = (estados: Record<string, string>, p: object = {}) => {
    cleanup();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    render(<InteractiveAssemblyViewer {...({ steps: pasos, pieces: piezas, verificacion: reporte(estados), ...p } as any)} />);
    return [...document.querySelectorAll('[data-testid="leyenda-colores"] li')].map((li) => li.textContent);
  };

  it("dice qué es cada color que se ve, y nada si no hay ninguno", () => {
    expect(poner(encajan)).toEqual([]);
    expect(poner({ ...encajan, A2: "revisar" })).toEqual(["para mirar"]);
    const cuadrado = document.querySelector<HTMLElement>('[data-testid="leyenda-colores"] li span')!;
    const esperado = document.createElement("i");
    esperado.style.backgroundColor = getColoresDeArmado(null).revisar;
    expect(cuadrado.style.backgroundColor).toBe(esperado.style.backgroundColor);
    expect(poner({ ...encajan, A2: "revisar", A3: "no_arma" })).toEqual(["no arma", "para mirar"]);
    expect(poner({ ...encajan, A2: "revisar" }, { colorPorEstado: true })).toEqual(["para mirar", "encaja"]);
  });

  it("con una pieza elegida, sólo su color: las demás quedan sin color", () => {
    const foco = (id: string) => ({ clave: `pz:${id}`, titulo: id, piezas: [id], punto: null, uniones: [], soloEstas: false, gruposModelo: [], tono: null });
    const estados = { ...encajan, A2: "revisar" };
    expect(poner(estados, { problemaActivo: foco("A1") })).toEqual([]);
    expect(poner(estados, { problemaActivo: foco("A2") })).toEqual(["para mirar"]);
  });

  it("lo que falta en la maqueta tiene su color y su nombre", () => {
    const falta = { clave: "f:0", titulo: "Falta", piezas: [], punto: null, uniones: [], soloEstas: false, gruposModelo: [9], tono: "faltante" };
    expect(poner(encajan, { problemaActivo: falta, partesDelModelo: [{ id: 9, positions: [0, 0, 0, 1, 0, 0, 1, 1, 0] }] })).toEqual(["falta en la maqueta"]);
  });

  it("armando de a una, dice cuál es la de este paso y avisa que está en marcha", () => {
    const aviso = vi.fn();
    poner(encajan, { onPasoAPaso: aviso });
    expect(aviso).toHaveBeenLastCalledWith(false);
    fireEvent.click(screen.getByRole("button", { name: /Empezar el armado: paso 1/ }));
    expect(aviso).toHaveBeenLastCalledWith(true);
    expect(screen.getByTestId("leyenda-colores").textContent).toBe("la pieza de este paso");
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
