import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createRef } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import MeasureToolOverlay, { esToqueDeMedida } from "@/components/MeasureToolOverlay";
import GroupNotesPanel from "@/components/GroupNotesPanel";
import ColumnaEditor from "@/components/ColumnaEditor";
import type { ModelViewerHandle } from "@/components/ModelViewer";
import { esSoloPrimerPunto } from "@/core/measure-preview";
import { corteCentradoEn, describirCortePendiente, puntoDentroDelCorte } from "@/core/corte-pendiente";
import {
  TEXTO_NO_SE_DIVIDE,
  avisoReclasificar,
  avisoSeleccionArea,
  instruccionHerramienta,
  type HerramientaActiva,
} from "@/core/avisos-herramientas";
import { mensajeMarcarAberturas } from "@/core/aberturas-grupo";
import { cajaDeGrupo, colocarColumna } from "@/core/columna-colocar";
import type { GeometryGroup } from "@/core/group-classifier";
import type { Face3D } from "@/core/types";
import type { GroupNote } from "@/core/group-notes";
import type { UserMeasure } from "@/core/measure-tool";

// Segunda prueba (herramientas del modo Modelo, 21/12): H2, H3, H4, H5, H6, H7, H8, H11.
afterEach(cleanup);

beforeAll(() => {
  // jsdom no trae estas APIs de puntero.
  if (!HTMLElement.prototype.setPointerCapture) {
    HTMLElement.prototype.setPointerCapture = () => {};
  }
  if (!document.elementFromPoint) {
    (document as unknown as { elementFromPoint: () => null }).elementFromPoint = () => null;
  }
  // rAF inmediato para que el borrador llegue en el mismo tick.
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
    cb(0);
    return 1;
  });
  vi.stubGlobal("cancelAnimationFrame", () => {});
});

describe("Medir (H3): dos toques, con mouse o con dedo", () => {
  it("un apretón sin mover es un toque; moverse es arrastrar", () => {
    expect(esToqueDeMedida({ x: 10, y: 10 }, { x: 13, y: 12 })).toBe(true);
    expect(esToqueDeMedida({ x: 10, y: 10 }, { x: 40, y: 10 })).toBe(false);
  });

  it("una medida sin largo es sólo el primer punto (se dibuja una cruz)", () => {
    expect(esSoloPrimerPunto({ u0: 1, v0: 1, u1: 1, v1: 1 })).toBe(true);
    expect(esSoloPrimerPunto({ u0: 1, v0: 1, u1: 2, v1: 1 })).toBe(false);
  });

  function montar() {
    const viewerRef = createRef<ModelViewerHandle | null>() as React.MutableRefObject<ModelViewerHandle | null>;
    viewerRef.current = {
      raycastMeasure: () => ({
        hitGroupId: 5,
        u: 0,
        v: 0,
        scenePoint: { x: 0, y: 0, z: 0 },
        projection: {} as never,
        surfaceNormal: { x: 0, y: 0, z: 1 },
      }),
      getDisplayPanelSize: () => null,
      snapMeasureEndpoint: (clientX: number) => ({ u: clientX / 100, v: 0 }),
    } as unknown as ModelViewerHandle;
    const commits: UserMeasure[] = [];
    const pendientes: boolean[] = [];
    render(
      <MeasureToolOverlay
        active
        shapeKind="line"
        edgeSnapEnabled={false}
        viewerRef={viewerRef}
        onDraftChange={() => {}}
        onCommitMeasure={(m) => commits.push(m)}
        onFirstPointChange={(p) => pendientes.push(p)}
      />,
    );
    return { overlay: screen.getByTestId("measure-overlay"), commits, pendientes };
  }

  it("primer toque marca el punto; el segundo toque cierra la medida (sin hover)", () => {
    const { overlay, commits, pendientes } = montar();
    fireEvent.pointerDown(overlay, { button: 0, clientX: 0, clientY: 0, pointerType: "touch" });
    fireEvent.pointerUp(overlay, { button: 0, clientX: 1, clientY: 0, pointerType: "touch" });
    expect(commits).toHaveLength(0);
    expect(pendientes).toEqual([true]);
    fireEvent.pointerDown(overlay, { button: 0, clientX: 300, clientY: 0, pointerType: "touch" });
    fireEvent.pointerUp(overlay, { button: 0, clientX: 300, clientY: 0, pointerType: "touch" });
    expect(commits).toHaveLength(1);
    expect(commits[0].u1).toBeCloseTo(3);
    expect(pendientes).toEqual([true, false]);
  });

  it("Esc con el primer punto marcado lo borra", () => {
    const { overlay, pendientes } = montar();
    fireEvent.pointerDown(overlay, { button: 0, clientX: 0, clientY: 0 });
    fireEvent.pointerUp(overlay, { button: 0, clientX: 0, clientY: 0 });
    fireEvent.keyDown(window, { key: "Escape" });
    expect(pendientes).toEqual([true, false]);
  });
});

describe("Cortes con vista previa (H2)", () => {
  it("el rectángulo queda centrado en el clic y dentro de la pieza", () => {
    expect(corteCentradoEn(5, 2, 1, 1, 10, 3)).toEqual({ u0: 4.5, v0: 1.5, u1: 5.5, v1: 2.5 });
    // Contra el borde: se corre para no salirse.
    expect(corteCentradoEn(0.1, 0.1, 1, 1, 10, 3)).toEqual({ u0: 0, v0: 0, u1: 1, v1: 1 });
  });

  it("un segundo clic adentro del recuadro lo aplica (con margen para el dedo)", () => {
    const cut = { groupId: 3, kind: "rect" as const, u0: 1, v0: 1, u1: 2, v1: 2 };
    expect(puntoDentroDelCorte(cut, 3, 1.5, 1.5)).toBe(true);
    expect(puntoDentroDelCorte(cut, 3, 2.03, 1.5)).toBe(true);
    expect(puntoDentroDelCorte(cut, 3, 3, 1.5)).toBe(false);
    expect(puntoDentroDelCorte(cut, 4, 1.5, 1.5)).toBe(false);
  });

  it("describe el corte pendiente con sus medidas", () => {
    expect(describirCortePendiente({ kind: "rect", u0: 0, v0: 0, u1: 1.2, v1: 0.9 })).toBe(
      "Rectángulo de 1,20 × 0,90 m",
    );
  });
});

describe("Línea de instrucciones de cada herramienta (H11)", () => {
  const todas: HerramientaActiva[] = ["box", "cut", "measure", "markLine", "rib", "angle"];
  it("toda herramienta activa dice qué hacer; el cursor no", () => {
    expect(instruccionHerramienta("cursor")).toBeNull();
    for (const t of todas) expect(instruccionHerramienta(t)).toMatch(/\w/);
  });
  it("Medir: dice 'Tocá dos puntos' con dedo y cambia tras el primer punto", () => {
    expect(instruccionHerramienta("measure", { tactil: true })).toMatch(/^Tocá dos puntos/);
    expect(instruccionHerramienta("measure", { medirPrimerPunto: true })).toMatch(/segundo punto/);
    expect(instruccionHerramienta("measure", { medirForma: "rect" })).toMatch(/rectángulo/);
  });
  it("Cortes: con un corte pendiente explica cómo aplicarlo", () => {
    expect(instruccionHerramienta("cut", { cortePendiente: true })).toMatch(/Aplicar el corte/);
  });
});

describe("Mensajes de resultado (H4, H5, H6)", () => {
  it("selección por área dice cuántas piezas eligió", () => {
    expect(avisoSeleccionArea(0)).toMatch(/No había piezas/);
    expect(avisoSeleccionArea(1)).toBe("1 pieza seleccionada.");
    expect(avisoSeleccionArea(7, 6)).toBe("7 piezas seleccionadas (no se tomaron 6 descartadas).");
  });
  it("reclasificar desde el buscador confirma qué pasó", () => {
    expect(avisoReclasificar(1, "se descarta{n} (no se corta{n})")).toBe(
      "1 pieza se descarta (no se corta). Ctrl+Z lo deshace.",
    );
    expect(avisoReclasificar(2, "pasa{n} a Piso")).toBe("2 piezas pasan a Piso. Ctrl+Z lo deshace.");
  });
  it("Dividir explica cuándo se puede", () => {
    expect(TEXTO_NO_SE_DIVIDE).toMatch(/Unir/);
  });
  it("Marcar aberturas dice qué hizo o por qué no hizo nada", () => {
    expect(mensajeMarcarAberturas([]).cambia).toBe(false);
    const sin = mensajeMarcarAberturas([{ nombre: "A1", aberturas: 0, yaMarcada: false }]);
    expect(sin).toEqual({ texto: "A1 no tiene aberturas (ventanas o puertas): no cambió nada.", cambia: false });
    const con = mensajeMarcarAberturas([
      { nombre: "A1", aberturas: 2, yaMarcada: false },
      { nombre: "A2", aberturas: 1, yaMarcada: false },
    ]);
    expect(con).toEqual({ texto: "3 aberturas pasan a grabarse en rojo en vez de cortarse.", cambia: true });
    const vuelta = mensajeMarcarAberturas([{ nombre: "A1", aberturas: 1, yaMarcada: true }]);
    expect(vuelta.texto).toMatch(/vuelve a cortarse/);
  });
});

function cara(pts: [number, number, number][]): Face3D {
  return {
    vertices: pts.map(([x, y, z]) => ({ x, y, z })),
    normal: { x: 0, y: 0, z: 1 },
    innerLoops: [],
  };
}
function grupo(id: number, faceIndices: number[], category: "wall" | "floor"): GeometryGroup {
  return {
    id,
    label: `G${id}`,
    category,
    faceIndices,
    totalArea: 1,
    centroid: { x: 0, y: 0, z: 0 },
    orientation: "",
    representativeNormal: { x: 0, y: category === "floor" ? 1 : 0, z: category === "floor" ? 0 : 1 },
  };
}

describe("+ Columna (H7): aparece sobre la pieza elegida", () => {
  const faces = [
    // Pared de x 10..14, y 0..3, en z = 5.
    cara([[10, 0, 5], [14, 0, 5], [14, 3, 5], [10, 3, 5]]),
    // Piso en y = 0 y otro en y = 3.
    cara([[0, 0, 0], [8, 0, 0], [8, 0, 8], [0, 0, 8]]),
    cara([[0, 3, 0], [8, 3, 0], [8, 3, 8], [0, 3, 8]]),
  ];
  const pared = grupo(1, [0], "wall");
  const piso1 = grupo(2, [1], "floor");
  const piso2 = grupo(3, [2], "floor");

  it("la caja sale de las caras de la pieza", () => {
    expect(cajaDeGrupo(faces, pared)).toEqual({ min: { x: 10, y: 0, z: 5 }, max: { x: 14, y: 3, z: 5 } });
  });
  it("en una pared: al centro, de abajo a arriba", () => {
    expect(colocarColumna(faces, pared, [piso1, piso2], 3)).toEqual({
      position: { x: 12, y: 0, z: 5 },
      heightM: 3,
    });
  });
  it("en un piso: al centro, hasta el piso de arriba", () => {
    expect(colocarColumna(faces, piso1, [piso1, piso2], 3)).toEqual({
      position: { x: 4, y: 0, z: 4 },
      heightM: 3,
    });
  });
  it("las medidas de la columna se editan", () => {
    const onSet = vi.fn();
    const onMove = vi.fn();
    render(
      <ColumnaEditor
        column={{ id: "c", position: { x: 0, y: 0, z: 0 }, heightM: 2.6, sizeM: 0.2 }}
        onMove={onMove}
        onSet={onSet}
      />,
    );
    const alto = screen.getByLabelText("Alto") as HTMLInputElement;
    fireEvent.change(alto, { target: { value: "3,1" } });
    fireEvent.blur(alto);
    expect(onSet).toHaveBeenCalledWith({ heightM: 3.1 });
    fireEvent.click(screen.getByRole("button", { name: "X+" }));
    expect(onMove).toHaveBeenCalledWith(0.1, 0);
  });
});

describe("Notas (H8): la nota de la pieza no aparece dos veces", () => {
  it("abajo van sólo las notas de otras piezas", () => {
    const notas: GroupNote[] = [
      { id: "n1", groupId: 7, componentId: 7, text: "reforzar esquina", createdAt: "2026-12-21T10:00:00Z" },
      { id: "n2", groupId: 8, componentId: 8, text: "pintar", createdAt: "2026-12-21T10:01:00Z" },
    ] as GroupNote[];
    render(
      <GroupNotesPanel
        notes={notas}
        selectedComponentId={7}
        selectedComponentLabel="A1"
        componentLabels={new Map([[7, "A1"], [8, "A2"]])}
        onChange={() => {}}
      />,
    );
    expect(screen.getAllByText("reforzar esquina")).toHaveLength(1);
    expect(screen.getByText("pintar")).toBeTruthy();
    expect(screen.getByText(/Notas de otras piezas · 1/)).toBeTruthy();
  });
});

describe("Con el dedo no se menciona Esc", () => {
  it("la línea de Medir táctil no dice Esc", () => {
    expect(instruccionHerramienta("measure", { tactil: true })).not.toMatch(/Esc/);
    expect(instruccionHerramienta("measure", {})).toMatch(/Esc para salir/);
  });
});
