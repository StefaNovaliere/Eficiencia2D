import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import VerificacionPanel, { explicacionVeredicto } from "@/components/VerificacionPanel";
import { claveProblema, focoDe, parseVerificacion } from "@/core/verificacion";
import { conOperacion } from "@/core/operaciones";
import { estadoNoRecibido } from "@/services/api";
import cuatroAguas from "./fixtures/verificacion-operaciones-cuatro-aguas-50.json";

// ENTREGA_FRONT §6.13 con un reporte real: casa de cuatro aguas a 1:50 con una
// ranura en «marcar» y un contorno en «omitir».

afterEach(cleanup);

const v = parseVerificacion(cuatroAguas.verificacion)!;

describe("§6.13 ranura y contorno sin cortar", () => {
  it("lee los problemas nuevos, con elemento, operación y acciones", () => {
    expect(v.veredicto).toBe("no_arma");
    expect(v.resumen.ranurasSinCortar).toBe(1);
    expect(v.resumen.contornosSinCortar).toBe(1);

    const ranura = v.problemas.find((p) => p.tipo === "ranura_sin_cortar")!;
    expect(ranura).toMatchObject({
      estado: "no_arma",
      quien: "decidir",
      elemento: "ranura@349,242",
      operacion: "marcar",
      piezas: ["A7", "B3"],
      grupos: [189, 7],
    });
    expect(ranura.punto).not.toBeNull();
    expect(ranura.acciones[0]).toMatchObject({
      tipo: "cortar_elemento",
      aplicar: { operaciones: { "189": { "ranura@349,242": "cortar" } } },
    });

    const contorno = v.problemas.find((p) => p.tipo === "contorno_sin_cortar")!;
    expect(contorno.acciones.map((a) => a.tipo)).toEqual(["cortar_elemento", "descartar"]);
    expect(contorno.acciones[1].aplicar).toEqual({ overrides: { "4": "discard" } });
  });

  it("el veredicto explica que se eligió no cortar", () => {
    expect(explicacionVeredicto(v)).toBe(
      "En las planchas elegiste no cortar una ranura de encastre y el contorno de una pieza: así no arma.",
    );
  });

  it("sin las claves del resumen valen 0", () => {
    const sin = parseVerificacion({ veredicto: "listo", resumen: {}, problemas: [], nudos: [], uniones: [] })!;
    expect(sin.resumen.ranurasSinCortar).toBe(0);
    expect(sin.resumen.contornosSinCortar).toBe(0);
  });

  it("van en el bloque para decidir; el botón manda operaciones y resalta la pieza", () => {
    const ranura = v.problemas.find((p) => p.tipo === "ranura_sin_cortar")!;
    const foco = focoDe(v, claveProblema(ranura.id));
    expect(foco?.punto).toEqual(ranura.punto);

    const onAplicar = vi.fn();
    render(
      <VerificacionPanel
        verificacion={v}
        seleccion={claveProblema(ranura.id)}
        onAplicar={onAplicar}
      />,
    );
    expect(screen.getAllByText(/A7 no va a encastrar con B3/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByText("Volver a cortar la ranura"));
    expect(onAplicar).toHaveBeenCalled();
    const [accion] = onAplicar.mock.calls[0];
    expect(accion.aplicar.operaciones).toEqual({ "189": { "ranura@349,242": "cortar" } });
  });

  it("cortar_elemento se fusiona por elemento con las decisiones del usuario", () => {
    let ops = cuatroAguas.pedido as Record<string, Record<string, "cortar" | "marcar" | "omitir">>;
    ops = conOperacion(ops, 189, "ranura@349,242", "cortar");
    expect(ops).toEqual({ "189": { "ranura@349,242": "cortar" }, "4": { contorno: "omitir" } });
  });

  it("compara las operaciones enviadas con las recibidas", () => {
    const enviado = { overrides: {}, merges: [], wall_wall_decisions: {}, operaciones: cuatroAguas.pedido as never };
    expect(estadoNoRecibido(enviado, { recibido: { overrides: 0, merges: 0, decisiones: 0, operaciones: 2 } })).toEqual([]);
    expect(estadoNoRecibido(enviado, { recibido: { operaciones: 0 } })).toEqual(["operaciones: enviados 2, recibidos 0"]);
  });
});
