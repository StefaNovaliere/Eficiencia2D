import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ArregloConIA from "@/components/ArregloConIA";
import { parseArregloIA } from "@/core/arreglo-ia";

afterEach(cleanup);

const APLICAR = { ediciones_de_borde: [{ grupo: 1, borde: { a: { x: 0, y: 0, z: 0 }, b: { x: 0, y: 1, z: 0 } }, mover_m: -0.02, escala: 50 }] };
const base = { id: "x", estado: "corriendo", etapa: "ia", pasos: [], gasto_usd: 0.03, tope_usd: 1, segundos: 65 };
const fin = (r: object = {}) =>
  parseArregloIA({
    ...base,
    estado: "listo",
    pasos: [{ texto: "Prueba quitar 0,5 mm a un borde de A14", nota: "Miro la puerta.", resultado: "Huecos: 1 → 0" }],
    resultado: {
      sin_ia: false, corte: null, informe: "Corrí la puerta.", veredicto_antes: "revisar", veredicto_despues: "listo",
      medidas: [{ que: "Separaciones a la vista", antes: 1, despues: 0 }], empeora: [], omitidas: [],
      accion: { tipo: "arreglo_ia", etiqueta: "Aplicar los cambios", aplicar: APLICAR }, ...r,
    },
  });

function montar(final = fin(), clave = vi.fn(() => "a")) {
  const onAplicar = vi.fn();
  const servicio = {
    clave,
    empezar: vi.fn().mockResolvedValue(parseArregloIA(base)),
    ver: vi.fn().mockResolvedValue(final),
    cancelar: vi.fn(),
  };
  const ui = render(<ArregloConIA servicio={servicio} veredicto="revisar" ocupado={false} onAplicar={onAplicar} />);
  fireEvent.click(screen.getByRole("button", { name: /Que la IA resuelva/ }));
  return { onAplicar, servicio, ...ui };
}

describe("arreglo con IA (§7.15)", () => {
  it("propone, muestra el antes y el después, y aplica sólo al apretar", async () => {
    let c = "a";
    const { onAplicar, servicio, rerender } = montar(fin(), vi.fn(() => c));
    onAplicar.mockImplementation(() => {
      c = "b";
    });
    const boton = await screen.findByRole("button", { name: "Aplicar los cambios" }, { timeout: 3000 });
    expect(screen.getByText("Separaciones a la vista")).toBeTruthy();
    expect(screen.getByText(/US\$ 0,03/)).toBeTruthy();
    expect(onAplicar).not.toHaveBeenCalled();
    fireEvent.click(boton);
    expect(onAplicar.mock.calls[0][0].aplicar.ediciones_de_borde).toEqual(APLICAR.ediciones_de_borde);
    expect(screen.getByText("Cambios aplicados")).toBeTruthy();
    // Deshacer: la maqueta vuelve a ser la del pedido y se puede aplicar otra vez.
    c = "a";
    rerender(<ArregloConIA servicio={servicio} veredicto="revisar" ocupado={false} onAplicar={onAplicar} />);
    expect(screen.queryByText("Cambios aplicados")).toBeNull();
    expect(screen.getByRole("button", { name: "Aplicar los cambios" })).toBeTruthy();
  });

  it("si la maqueta cambió mientras trabajaba, la propuesta no se puede aplicar", async () => {
    let c = "a";
    montar(fin(), vi.fn(() => c));
    await waitFor(() => expect(screen.getByText(/está trabajando/)).toBeTruthy());
    c = "b";
    await screen.findByText(/esta propuesta ya no vale/, {}, { timeout: 3000 });
    expect(screen.queryByRole("button", { name: "Aplicar los cambios" })).toBeNull();
  });

  it("dice lo que empeora y las piezas que dejan de cortarse", async () => {
    montar(fin({ empeora: ["Separaciones a la vista"], omitidas: ["A7"] }));
    await screen.findByText(/A cambio, empeora: separaciones a la vista/, {}, { timeout: 3000 });
    expect(screen.getByText(/dejan de cortarse: A7/)).toBeTruthy();
  });

  it("dice qué partes del modelo se vuelven a cortar", async () => {
    montar(fin({ recuperadas: ["Baranda_P1_Sur (0,90 × 1,00 m)"] }));
    await screen.findByText(/habían quedado afuera: Baranda_P1_Sur \(0,90 × 1,00 m\)/, {}, { timeout: 3000 });
  });

  it("si la IA no cambió nada, no se le atribuye la mejora del motor", async () => {
    montar(fin({ ia_cambio: false, veredicto_despues: "revisar" }));
    await screen.findByText(/Los cambios los encontró el motor/, {}, { timeout: 3000 });
    expect(screen.getByText(/La maqueta mejora, pero sigue/)).toBeTruthy();
    expect(screen.queryByText("Motor solo")).toBeNull();
  });

  it("si la IA cambió algo, separa lo que hizo el motor de lo que hizo ella", async () => {
    montar(fin({ ia_cambio: true, medidas: [{ que: "Separaciones a la vista", antes: 17, motor: 3, despues: 1 }] }));
    await screen.findByText("Motor solo", {}, { timeout: 3000 });
    expect(screen.getByRole("row", { name: "Separaciones a la vista 17 3 1" })).toBeTruthy();
  });

  it("sin mejora no ofrece aplicar", async () => {
    montar(fin({ accion: null }));
    await screen.findByText(/No se encontró ningún cambio/, {}, { timeout: 3000 });
    expect(screen.queryByRole("button", { name: "Aplicar los cambios" })).toBeNull();
  });
});
