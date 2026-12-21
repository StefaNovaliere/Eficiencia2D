import { afterEach, describe, expect, it } from "vitest";
import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import FlexControls from "@/components/FlexControls";
import { defaultFlexSpec, type FlexSpec } from "@/core/flex-bending";
import {
  describirCurvado,
  estadoCurvado,
  flexParaVisor,
  mismoCurvado,
  piezasConCurvado,
} from "@/core/flex-aplicar";

// H1 (prueba de herramientas): elegir un patrón de curvado ya lo guardaba en el
// proyecto (ranuras en lo que se corta) sin Aplicar ni deshacer.
afterEach(cleanup);

describe("curvado: lógica de vista previa", () => {
  const kerf = defaultFlexSpec(7, "kerf");

  it("la vista previa se dibuja pero no cuenta como aplicada", () => {
    expect(flexParaVisor([], kerf)).toEqual([kerf]);
    expect(piezasConCurvado([]).has(7)).toBe(false);
    expect(estadoCurvado([], kerf, 7).tipo).toBe("vista_previa");
    expect(estadoCurvado([], null, 7).tipo).toBe("sin_curvado");
    // La vista previa de otra pieza no afecta a ésta.
    expect(estadoCurvado([], kerf, 8).tipo).toBe("sin_curvado");
  });

  it("una vista previa igual a lo aplicado no es una vista previa", () => {
    expect(mismoCurvado(kerf, { ...kerf })).toBe(true);
    expect(estadoCurvado([kerf], { ...kerf }, 7).tipo).toBe("aplicado");
    const otra = { ...kerf, direction: "horizontal" as const };
    const e = estadoCurvado([kerf], otra, 7);
    expect(e.tipo).toBe("vista_previa");
    expect(e.tipo === "vista_previa" && e.reemplaza).toEqual(kerf);
  });

  it("describe el curvado en palabras", () => {
    expect(describirCurvado(kerf)).toBe("Kerf bending, ranuras verticales cada 3 mm");
  });
});

function Harness({ inicial = [] as FlexSpec[] }) {
  const [aplicados, setAplicados] = useState<FlexSpec[]>(inicial);
  const [draft, setDraft] = useState<FlexSpec | null>(null);
  return (
    <>
      <FlexControls
        groupId={7}
        label="Muro A1"
        applied={aplicados}
        draft={draft}
        onDraftChange={setDraft}
        onApply={(s) => setAplicados((p) => [...p.filter((x) => x.groupId !== s.groupId), s])}
        onRemove={(id) => setAplicados((p) => p.filter((x) => x.groupId !== id))}
      />
      <output data-testid="aplicados">{aplicados.length}</output>
      <output data-testid="draft">{draft ? draft.method : "-"}</output>
    </>
  );
}

describe("curvado: panel", () => {
  it("elegir un patrón sólo arma la vista previa; Aplicar lo guarda", () => {
    render(<Harness />);
    fireEvent.change(screen.getByLabelText("Patrón de flexión"), { target: { value: "kerf" } });
    expect(screen.getByTestId("aplicados").textContent).toBe("0");
    expect(screen.getByTestId("draft").textContent).toBe("kerf");
    expect(screen.getByText(/Vista previa: todavía no se aplicó/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Aplicar el curvado/ }));
    expect(screen.getByTestId("aplicados").textContent).toBe("1");
    expect(screen.getByTestId("draft").textContent).toBe("-");
    expect(screen.getByText("Esta pieza tiene curvado")).toBeTruthy();
  });

  it("descartar la vista previa no guarda nada", () => {
    render(<Harness />);
    fireEvent.change(screen.getByLabelText("Patrón de flexión"), { target: { value: "kerf" } });
    fireEvent.click(screen.getByRole("button", { name: "Descartar la vista previa" }));
    expect(screen.getByTestId("aplicados").textContent).toBe("0");
    expect(screen.getByTestId("draft").textContent).toBe("-");
  });

  it("Quitar el curvado lo saca desde el mismo panel", () => {
    render(<Harness inicial={[defaultFlexSpec(7, "kerf")]} />);
    fireEvent.click(screen.getByRole("button", { name: /Quitar el curvado/ }));
    expect(screen.getByTestId("aplicados").textContent).toBe("0");
  });

  it("dice que el control de armado no evalúa el curvado", () => {
    render(<Harness />);
    expect(screen.getByText(/El control de armado no evalúa el curvado/)).toBeTruthy();
  });
});
