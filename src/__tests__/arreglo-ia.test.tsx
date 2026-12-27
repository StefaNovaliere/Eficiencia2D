import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ArregloConIA from "@/components/ArregloConIA";
import { arregloGuardado, ArregloPerdidoError, IAOcupadaError, parseArregloIA } from "@/core/arreglo-ia";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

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

describe("revisar el modelo (§7.15, paso 1)", () => {
  const CAMBIOS = [
    { id: "D7", que: "cortar", nombre: "Baranda_Sur", medida: "0,90 × 4,40 m", motivo: "Es la baranda del balcón.", overrides: { "7": "wall" } },
    { id: "A3", que: "no_cortar", nombre: null, medida: "0,60 × 0,80 m", motivo: "Es un mueble.", overrides: { "3": "discard" } },
    { id: "A9", que: "piso", nombre: null, medida: "2,00 × 3,00 m", motivo: null, overrides: { "9": "floor" } },
  ];
  const revision = (r: object = {}) =>
    parseArregloIA({
      ...base, paso: "modelo", estado: "listo",
      resultado: {
        sin_ia: false, corte: null, informe: "Faltaba la baranda.", veredicto_antes: "listo", veredicto_despues: "revisar",
        medidas: [{ que: "Uniones para revisar", antes: 0, despues: 2 }], empeora: ["Uniones para revisar"], omitidas: ["A3"],
        cambios: CAMBIOS,
        accion: { tipo: "revision_ia", etiqueta: "Aplicar los cambios", aplicar: { overrides: { "7": "wall", "3": "discard", "9": "floor" } } }, ...r,
      },
    });
  const abrir = (final = revision(), veredicto: "listo" | "revisar" = "listo") => {
    const onAplicar = vi.fn();
    const servicio = { clave: () => "a", empezar: vi.fn().mockResolvedValue(parseArregloIA(base)), ver: vi.fn().mockResolvedValue(final), cancelar: vi.fn() };
    render(<ArregloConIA servicio={servicio} veredicto={veredicto} ocupado={false} onAplicar={onAplicar} />);
    return { onAplicar, servicio };
  };

  it("se ofrece también en una maqueta lista; resolver lo que queda, no", () => {
    abrir();
    expect(screen.getByRole("button", { name: /revise el modelo/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /resuelva lo que queda/ })).toBeNull();
    cleanup();
    abrir(revision(), "revisar");
    expect(screen.getAllByRole("button")).toHaveLength(2);
  });

  it("aplica sólo lo que se dejó marcado", async () => {
    const { onAplicar, servicio } = abrir();
    fireEvent.click(screen.getByRole("button", { name: /revise el modelo/ }));
    const casillas = await screen.findAllByRole("checkbox", {}, { timeout: 3000 });
    expect(servicio.empezar).toHaveBeenCalledWith(undefined, "modelo");
    expect(screen.getByText("Es la baranda del balcón.")).toBeTruthy();
    expect(screen.getByText(/uniones para revisar, de 0 a 2.*se resuelve después/)).toBeTruthy();
    fireEvent.click(casillas[1]);
    fireEvent.click(screen.getByRole("button", { name: "Aplicar lo marcado (2)" }));
    expect(onAplicar.mock.calls[0][0].aplicar).toEqual({ overrides: { "7": "wall", "9": "floor" } });
  });

  const EDICION = { grupo: 4, borde: { a: { x: 0, y: 6.1, z: 0 }, b: { x: 16, y: 6.1, z: 0 } }, mover_m: 0.77, escala: 100 };
  const COMPLETAR = { id: "A4", que: "completar", nombre: null, medida: "recupera 12,3 m²", motivo: "Sigue por encima del techo.", overrides: {}, ediciones_de_borde: [EDICION] };

  it("una pared que salió corta se completa con la medida que puso el motor (27/12)", async () => {
    const { onAplicar } = abrir(
      revision({ cambios: [CAMBIOS[0], COMPLETAR], accion: { tipo: "revision_ia", etiqueta: "Aplicar los cambios", aplicar: { overrides: { "7": "wall" }, ediciones_de_borde: [EDICION] } } }),
    );
    fireEvent.click(screen.getByRole("button", { name: /revise el modelo/ }));
    await screen.findByText("Completar hasta donde llega tu modelo:", {}, { timeout: 3000 });
    fireEvent.click(screen.getAllByRole("checkbox")[0]);
    fireEvent.click(screen.getByRole("button", { name: "Aplicar lo marcado (1)" }));
    expect(onAplicar.mock.calls[0][0].aplicar).toEqual({ ediciones_de_borde: [EDICION] });
  });

  it("el instructivo en pocas frases: cada una muestra sus avisos y se dice cuántos quedaron sin nombrar", async () => {
    abrir(
      revision({
        resumen: [
          { texto: "A dos paredes les falta la parte de arriba.", avisos: ["A3: faltan 19 m²", "A4: faltan 19 m²"], se_resuelven: 2 },
          { texto: "Hay una puerta suelta.", avisos: ["A7 no tiene ninguna unión"], se_resuelven: 0 },
        ],
        sin_resumir: 3,
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: /revise el modelo/ }));
    await screen.findByText("A dos paredes les falta la parte de arriba.", {}, { timeout: 3000 });
    expect(screen.getByText("2 avisos; con todos los cambios de abajo, resuelto")).toBeTruthy();
    expect(screen.getByText("1 aviso")).toBeTruthy();
    expect(screen.getByText("A4: faltan 19 m²")).toBeTruthy();
    expect(screen.getByText(/3 avisos que estas frases no nombran/)).toBeTruthy();
  });

  it("lo que mejora no se mezcla con lo que queda para los encastres", async () => {
    abrir(
      revision({
        medidas: [
          { que: "Uniones que no arman", antes: 2, despues: 3 },
          { que: "Partes del modelo que faltan", antes: 23, despues: 16 },
        ],
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: /revise el modelo/ }));
    expect((await screen.findByText(/mejora:/, {}, { timeout: 3000 })).textContent).toBe("Con todo esto, según el motor, mejora: partes del modelo que faltan, de 23 a 16.");
    expect(screen.getByText(/a cambio aumenta/).textContent).toMatch(/uniones que no arman, de 2 a 3\. Eso se resuelve después/);
  });

  it("con un servidor que no manda frases no aparece el recuadro", async () => {
    abrir();
    fireEvent.click(screen.getByRole("button", { name: /revise el modelo/ }));
    await screen.findAllByRole("checkbox", {}, { timeout: 3000 });
    expect(screen.queryByText(/en pocas palabras/)).toBeNull();
  });

  it("sin nada marcado no se puede aplicar", async () => {
    abrir();
    fireEvent.click(screen.getByRole("button", { name: /revise el modelo/ }));
    for (const c of await screen.findAllByRole("checkbox", {}, { timeout: 3000 })) fireEvent.click(c);
    expect((screen.getByRole("button", { name: "Aplicar lo marcado (0)" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("si el modelo está bien leído, lo dice y no ofrece aplicar", async () => {
    abrir(revision({ cambios: [], accion: null, medidas: [], empeora: [], veredicto_despues: "listo" }));
    fireEvent.click(screen.getByRole("button", { name: /revise el modelo/ }));
    await screen.findByText(/no encontró nada para cambiar/, {}, { timeout: 3000 });
    expect(screen.queryByRole("button", { name: /Aplicar/ })).toBeNull();
  });
});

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

describe("al recargar, sin nadie mirando y con otra persona usándola (26/12)", () => {
  const servicio = (r: object = {}) => ({
    proyecto: "archivo-1",
    clave: () => "a",
    empezar: vi.fn().mockResolvedValue(parseArregloIA(base)),
    ver: vi.fn().mockResolvedValue(parseArregloIA(base)),
    cancelar: vi.fn(),
    ...r,
  });
  const montarla = (s: ReturnType<typeof servicio>) => render(<ArregloConIA servicio={s} veredicto="revisar" ocupado={false} onAplicar={vi.fn()} />);

  it("se retoma: sigue el mismo, y no se empieza otro", async () => {
    const antes = servicio();
    montarla(antes);
    fireEvent.click(screen.getByRole("button", { name: /Que la IA resuelva/ }));
    await screen.findByText("La IA está trabajando");
    cleanup();
    const despues = servicio({ ver: vi.fn().mockResolvedValue(fin()) });
    montarla(despues);
    expect(await screen.findByRole("button", { name: "Aplicar los cambios" })).toBeTruthy();
    expect(despues.ver).toHaveBeenCalledWith("x");
    expect(despues.empezar).not.toHaveBeenCalled();
    expect(screen.queryByText(/ya no vale/)).toBeNull();
    // Descartado, no vuelve a aparecer.
    fireEvent.click(screen.getByRole("button", { name: "Descartar" }));
    expect(arregloGuardado("archivo-1")).toBeNull();
  });

  it("si la maqueta cambió mientras tanto, lo dice; y con otro archivo no aparece", async () => {
    montarla(servicio());
    fireEvent.click(screen.getByRole("button", { name: /Que la IA resuelva/ }));
    await screen.findByText("La IA está trabajando");
    cleanup();
    montarla(servicio({ clave: () => "otra", ver: vi.fn().mockResolvedValue(fin()) }));
    expect(await screen.findByText(/ya no vale/)).toBeTruthy();
    cleanup();
    const otro = servicio({ proyecto: "archivo-2" });
    montarla(otro);
    expect(screen.getByRole("button", { name: /revise el modelo/ })).toBeTruthy();
    expect(otro.ver).not.toHaveBeenCalled();
  });

  it("si el servidor ya no lo tiene, se olvida y se puede empezar otro", async () => {
    montarla(servicio());
    fireEvent.click(screen.getByRole("button", { name: /Que la IA resuelva/ }));
    await screen.findByText("La IA está trabajando");
    cleanup();
    montarla(servicio({ ver: vi.fn().mockRejectedValue(new ArregloPerdidoError("no está")) }));
    await waitFor(() => expect(arregloGuardado("archivo-1")).toBeNull());
    expect(screen.getByRole("button", { name: /revise el modelo/ })).toBeTruthy();
  });

  it("si se canceló sola, dice por qué", async () => {
    montarla(servicio({ empezar: vi.fn().mockResolvedValue(parseArregloIA({ ...base, estado: "cancelado", motivo: "nadie_mira" })) }));
    fireEvent.click(screen.getByRole("button", { name: /Que la IA resuelva/ }));
    expect(await screen.findByText(/pasaron 5 minutos sin que nadie la mirara/)).toBeTruthy();
  });

  it("con otra persona usándola se avisa, y no como un error", async () => {
    montarla(servicio({ empezar: vi.fn().mockRejectedValue(new IAOcupadaError()) }));
    fireEvent.click(screen.getByRole("button", { name: /Que la IA resuelva/ }));
    expect((await screen.findByRole("status")).textContent).toBe("Hay otro arreglo en curso, probá en unos minutos.");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("button", { name: /Que la IA resuelva/ })).toBeTruthy();
  });
});
