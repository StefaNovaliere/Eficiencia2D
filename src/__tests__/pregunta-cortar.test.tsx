import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import PreguntaCortar from "@/components/PreguntaCortar";
import { focoDePiezas, parseVerificacion } from "@/core/verificacion";
import { useRespuestaCortar } from "@/core/use-respuesta-cortar";
import casa from "./fixtures/verificacion-casa-independiente-100.json";

afterEach(cleanup);
beforeEach(() => window.localStorage.clear());

const PREGUNTAS = [
  {
    id: "cortar",
    texto: "¿Las cortamos?",
    grupos: [
      { id: "ventanas", texto: "Estas piezas parecen ventanas o marcos.", piezas: ["A17", "A20"], grupos: [31, 44] },
      { id: "finas", texto: "Estas tiras son más finas que la placa a esta escala.", piezas: ["A9"], grupos: [7] },
    ],
  },
];
const pregunta = () => parseVerificacion({ ...(casa as object), preguntas: PREGUNTAS })!.preguntas[0];

function montar(extra: Partial<React.ComponentProps<typeof PreguntaCortar>> = {}) {
  const f = { onCortar: vi.fn(), onSacar: vi.fn(), onRecuperar: vi.fn(), onMarcadas: vi.fn() };
  render(<PreguntaCortar pregunta={pregunta()} sacadas={[]} respondida={false} ocupado={false} {...f} {...extra} />);
  return f;
}

describe("¿Las cortamos? (contrato §7.19)", () => {
  it("un solo cartel con los dos grupos, todas marcadas y resaltadas", () => {
    const f = montar();
    expect(screen.getAllByTestId("pregunta-cortar")).toHaveLength(1);
    expect(f.onMarcadas).toHaveBeenLastCalledWith(["A17", "A20", "A9"]);
    expect(screen.getByText(/Si no contestás, se cortan/)).toBeTruthy();
  });

  it("se puede desmarcar una: esa no se saca", () => {
    const f = montar();
    fireEvent.click(screen.getByLabelText("A20"));
    expect(f.onMarcadas).toHaveBeenLastCalledWith(["A17", "A9"]);
    fireEvent.click(screen.getByRole("button", { name: "Sacar 2" }));
    expect(f.onSacar).toHaveBeenCalledWith([31, 7]);
  });

  it("«Cortarlas» no saca nada, y después queda en una línea para cambiar", () => {
    const f = montar();
    fireEvent.click(screen.getByRole("button", { name: "Cortarlas" }));
    expect(f.onCortar).toHaveBeenCalledTimes(1);
    expect(f.onSacar).not.toHaveBeenCalled();
    cleanup();
    montar({ respondida: true });
    expect(screen.queryByRole("button", { name: "Sacarlas" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Cambiar" }));
    expect(screen.getByRole("button", { name: "Sacarlas" })).toBeTruthy();
  });

  it("las sacadas se recuperan, aunque ya no haya nada que preguntar", () => {
    const f = montar({ pregunta: null, sacadas: [{ grupo: 31, nombre: "A17" }] });
    fireEvent.click(screen.getByRole("button", { name: "Recuperarla" }));
    expect(f.onRecuperar).toHaveBeenCalledWith([31]);
  });

  it("un reporte sin preguntas (o de un backend anterior) no pregunta nada", () => {
    expect(parseVerificacion(casa)!.preguntas).toEqual([]);
    const { container } = render(
      <PreguntaCortar pregunta={null} sacadas={[]} respondida={false} ocupado={false} onCortar={() => {}} onSacar={() => {}} onRecuperar={() => {}} onMarcadas={() => {}} />,
    );
    expect(container.firstChild).toBeNull();
    expect(focoDePiezas("q:cortar", "x", [])).toBeNull();
  });

  it("la respuesta se recuerda por archivo", () => {
    const h = renderHook(({ p }) => useRespuestaCortar(p), { initialProps: { p: "a" } });
    act(() => h.result.current.guardar({ cortar: "7,31" }));
    h.rerender({ p: "b" });
    expect(h.result.current.respuesta.cortar).toBe("");
    h.rerender({ p: "a" });
    expect(h.result.current.respuesta.cortar).toBe("7,31");
  });
});
