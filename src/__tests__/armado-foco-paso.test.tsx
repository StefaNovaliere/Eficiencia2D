import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

// El lienzo 3D no se dibuja en jsdom: importan los botones y los carteles.
vi.mock("@react-three/fiber", () => ({
  Canvas: () => null,
  useFrame: () => {},
  useThree: () => ({}),
}));
vi.mock("@react-three/drei", () => ({ Grid: () => null, Line: () => null, OrbitControls: () => null }));

import InteractiveAssemblyViewer from "@/components/InteractiveAssemblyViewer";
import VerificacionPanel from "@/components/VerificacionPanel";
import {
  alternarPieza,
  esClicSinArrastre,
  focoDelArmado,
  irAlPaso,
  modoVisorArmado,
  pasoDibujado,
  verTerminada,
} from "@/core/armado-vista";
import {
  claveTerminacion,
  focoDe,
  focoDePieza,
  gruposDeClave,
  mismaSeleccion,
  parseVerificacion,
  type FocoVerificacion,
} from "@/core/verificacion";
import { esTechoInclinado, stepsFromAssemblySteps } from "@/core/assembly-guide-build";
import { paraRevisarEnTexto, textoActualizado } from "@/core/revision-resumen";
import curva from "./fixtures/verificacion-casa-curva-100.json";
import entrega from "./fixtures/verificacion-casa-entrega-50.json";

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
const hueco: FocoVerificacion = {
  clave: "h:0",
  titulo: "A1 · A2: hueco de 6 cm",
  piezas: ["A1", "A2"],
  punto: { x: 0, y: 0, z: 0 },
  uniones: [],
  soloEstas: true,
  gruposModelo: [],
  tono: null,
};

function visor(props: { foco?: FocoVerificacion | null; onSalir?: () => void }) {
  return (
    <InteractiveAssemblyViewer
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      steps={pasos as any}
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      pieces={piezas as any}
      problemaActivo={props.foco ?? null}
      onSalirDelLugar={props.onSalir}
    />
  );
}

describe("armado: lugar elegido vs paso a paso (A1, A2)", () => {
  it("la lógica: un lugar pausa el paso a paso; moverse por los pasos sale del lugar", () => {
    expect(modoVisorArmado({ activo: false, paso: 0 }, false)).toBe("terminada");
    expect(modoVisorArmado({ activo: true, paso: 2 }, false)).toBe("paso");
    expect(modoVisorArmado({ activo: false, paso: 0 }, true)).toBe("lugar");
    expect(modoVisorArmado({ activo: true, paso: 2 }, true)).toBe("lugar_en_pausa");
    // Con un lugar o terminada se dibuja todo; en el paso, hasta el paso.
    expect(pasoDibujado({ activo: true, paso: 2 }, true, 5)).toBe(4);
    expect(pasoDibujado({ activo: true, paso: 2 }, false, 5)).toBe(2);
    expect(irAlPaso(7, 5, true)).toEqual({ estado: { activo: true, paso: 4 }, salirDelLugar: true });
    expect(irAlPaso(-1, 5, false)).toEqual({ estado: { activo: true, paso: 0 }, salirDelLugar: false });
    expect(verTerminada({ activo: true, paso: 3 }, true)).toEqual({
      estado: { activo: false, paso: 3 },
      salirDelLugar: true,
    });
  });

  it("con un lugar elegido, Empezar el armado sale del lugar y muestra el paso 1", () => {
    const onSalir = vi.fn();
    const { rerender } = render(visor({ foco: hueco, onSalir }));
    expect(screen.getByText("Hueco · sólo sus piezas")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Empezar el armado/ }));
    expect(onSalir).toHaveBeenCalledTimes(1);
    // El padre suelta el lugar: se ve el paso.
    rerender(visor({ foco: null, onSalir }));
    expect(screen.getByText("Paso 1 de 5")).toBeTruthy();
    expect(screen.getByText("1 / 5")).toBeTruthy();
  });

  it("elegir un lugar en el paso a paso lo deja en pausa, con Volver al paso N", () => {
    const onSalir = vi.fn();
    const { rerender } = render(visor({ foco: null, onSalir }));
    fireEvent.click(screen.getByRole("button", { name: /Empezar el armado/ }));
    fireEvent.click(screen.getByRole("button", { name: /Siguiente/ }));
    fireEvent.click(screen.getByRole("button", { name: /Siguiente/ }));
    expect(screen.getByText("3 / 5")).toBeTruthy();
    expect(onSalir).not.toHaveBeenCalled();
    rerender(visor({ foco: hueco, onSalir }));
    expect(screen.getByText("Paso a paso en pausa")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Volver al paso 3/ }));
    expect(onSalir).toHaveBeenCalledTimes(1);
    rerender(visor({ foco: null, onSalir }));
    expect(screen.getByText("Paso 3 de 5")).toBeTruthy();
  });

  it("soltar el lugar en pausa muestra la maqueta entera y deja seguir en el paso", () => {
    const onSalir = vi.fn();
    const { rerender } = render(visor({ foco: null, onSalir }));
    fireEvent.click(screen.getByRole("button", { name: /Empezar el armado/ }));
    fireEvent.click(screen.getByRole("button", { name: /Siguiente/ }));
    rerender(visor({ foco: hueco, onSalir }));
    fireEvent.click(screen.getByRole("button", { name: /Ver todo el edificio/ }));
    rerender(visor({ foco: null, onSalir }));
    expect(screen.getByText("Maqueta terminada")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Seguir en el paso 2/ }));
    expect(screen.getByText("Paso 2 de 5")).toBeTruthy();
  });

  it("✕ Ver todo el edificio, Esc y Ver terminada sueltan el lugar", () => {
    const onSalir = vi.fn();
    const { rerender } = render(visor({ foco: null, onSalir }));
    expect(screen.queryByRole("button", { name: /Ver todo el edificio/ })).toBeNull();
    rerender(visor({ foco: hueco, onSalir }));
    fireEvent.click(screen.getByRole("button", { name: /Ver todo el edificio/ }));
    expect(onSalir).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onSalir).toHaveBeenCalledTimes(2);
    // Una tecla en un campo de texto no suelta nada.
    const input = document.createElement("input");
    document.body.appendChild(input);
    fireEvent.keyDown(input, { key: "Escape" });
    expect(onSalir).toHaveBeenCalledTimes(2);
    input.remove();
  });
});

describe("armado: piezas de la lista y del visor (A3)", () => {
  it("una pieza elegida es un foco, el segundo toque la suelta y un lugar la reemplaza", () => {
    expect(alternarPieza(null, "A6")).toBe("A6");
    expect(alternarPieza("A6", "A6")).toBeNull();
    expect(alternarPieza("A6", "A1")).toBe("A1");
    const f = focoDePieza("A6")!;
    expect(f).toMatchObject({ clave: "pz:A6", piezas: ["A6"], punto: null, soloEstas: false });
    expect(focoDePieza(null)).toBeNull();
    expect(focoDelArmado(hueco, f)).toBe(hueco);
    expect(focoDelArmado(null, f)).toBe(f);
    // Un toque es un clic sólo si el puntero casi no se movió.
    expect(esClicSinArrastre(0)).toBe(true);
    expect(esClicSinArrastre(3)).toBe(true);
    expect(esClicSinArrastre(25)).toBe(false);
  });

  it("el visor muestra la pieza elegida en el cartel", () => {
    render(visor({ foco: focoDePieza("A2", "A2 · Muro · 5 × 3 cm en la maqueta"), onSalir: () => {} }));
    expect(screen.getByText("Pieza elegida")).toBeTruthy();
    expect(screen.getByText("A2 · Muro · 5 × 3 cm en la maqueta")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Ver todo el edificio/ })).toBeTruthy();
  });

  it("los avisos de terminación se tocan y llevan al lugar (sólo sus piezas)", () => {
    const v = parseVerificacion(curva)!;
    const t = v.terminaciones[0];
    expect(t.punto).not.toBeNull();
    const foco = focoDe(v, claveTerminacion(t.id))!;
    expect(foco).toMatchObject({ piezas: t.piezas, uniones: t.uniones, soloEstas: true });
    if (t.grupos.length > 0) {
      expect(gruposDeClave(v, claveTerminacion(t.id))).toEqual(t.grupos);
      expect(mismaSeleccion(v, "t", t.grupos)).toBe(claveTerminacion(t.id));
    }
    const onSeleccionar = vi.fn();
    const { rerender } = render(<VerificacionPanel verificacion={v} seleccion={null} onSeleccionar={onSeleccionar} />);
    fireEvent.click(screen.getByText(t.titulo.replace(/(\d)\.(\d)/g, "$1,$2")));
    expect(onSeleccionar).toHaveBeenLastCalledWith(claveTerminacion(t.id));
    rerender(<VerificacionPanel verificacion={v} seleccion={claveTerminacion(t.id)} onSeleccionar={onSeleccionar} />);
    fireEvent.click(screen.getByText(t.titulo.replace(/(\d)\.(\d)/g, "$1,$2")));
    expect(onSeleccionar).toHaveBeenLastCalledWith(null);
  });
});

describe("armado: orden de los techos (A5)", () => {
  it("un faldón inclinado va después de los muros de su nivel, aunque sea la pieza más grande", () => {
    expect(esTechoInclinado("wall", { y: -0.82 })).toBe(true);
    expect(esTechoInclinado("wall", { y: 0 })).toBe(false);
    expect(esTechoInclinado("floor", { y: -0.82 })).toBe(false);
    const g = (id: number, category: string, ny: number, area: number) => ({
      id,
      label: "",
      category,
      faceIndices: [],
      totalArea: area,
      centroid: { x: 0, y: 0, z: 0 },
      representativeNormal: { x: 0, y: ny, z: Math.sqrt(1 - ny * ny) },
    });
    const phase1 = {
      groups: [g(1, "floor", -1, 100), g(2, "wall", 0, 40), g(3, "wall", 0, 30), g(4, "wall", -0.82, 120)],
      panelIdByGroup: { 1: "B1", 2: "A3", 3: "A4", 4: "A1" },
      assemblySteps: [1, 2, 3, 4].map((id, i) => ({ step: i + 1, groupId: id, label: "", level: 0 })),
      joints: [
        { groupA: 2, groupB: 4 },
        { groupA: 2, groupB: 3 },
      ],
      wallWallJoints: [],
      faces: [],
      warnings: [],
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const steps = stepsFromAssemblySteps(phase1 as any, undefined, new Set(["B1", "A3", "A4", "A1"]))!;
    expect(steps.map((s) => s.panel_ids[0])).toEqual(["B1", "A3", "A4", "A1"]);
    expect(steps[3].title).toBe("Techo A1");
  });
});

describe("armado: impresión y Volver a verificar (A6, A8)", () => {
  it("la hoja lista lo que hay que revisar, con lo que impide armar marcado", () => {
    const v = parseVerificacion(entrega)!;
    const r = paraRevisarEnTexto(v);
    expect(r.length).toBeGreaterThan(0);
    expect(r.some((x) => x.impide)).toBe(v.veredicto === "no_arma");
    expect(r.every((x) => !/\d\.\d/.test(x.texto))).toBe(true);
  });

  it("Volver a verificar dice si cambió algo", () => {
    expect(textoActualizado({ unionesNoArma: 4, nudos: 6 }, { unionesNoArma: 4, nudos: 6 })).toBe(
      "Actualizado · sin cambios",
    );
    expect(textoActualizado({ unionesNoArma: 4, nudos: 6 }, { unionesNoArma: 3, nudos: 5 })).toBe(
      "Actualizado · cambió: antes 4 uniones no arman, ahora 3 uniones no arman",
    );
    expect(textoActualizado(null, null)).toBe("Actualizado");
  });
});
