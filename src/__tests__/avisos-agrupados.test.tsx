// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import VerificacionPanel from "@/components/VerificacionPanel";
import { agruparAvisos, medidasDelGrupo } from "@/core/avisos-agrupados";
import { loImportante } from "@/core/lo-importante";
import { pendientesParaGenerar } from "@/core/planchas-corte";
import { listaDeCorrecciones, paraRevisarEnTexto, veredictoUnico } from "@/core/revision-resumen";
import { claveAvisoModelo, claveNudo, parseVerificacion } from "@/core/verificacion";

afterEach(cleanup);

// Como un modelo real de un solo objeto (27/12): 100 pisadas entre "House" y "House", y caras que faltan.
const aviso = (id: number, medida_m: number, extra: object = {}) => ({
  id, tipo: "superpuestos", gravedad: "aviso", estado: "revisar", objetos: ["House"], grupos: [id], piezas: [],
  punto: { x: id, y: 0, z: 0 }, medida_m, titulo: `House y House se pisan ${String(medida_m * 100).replace(".", ",")} cm`,
  texto: `Texto de ${id}.`, ...extra,
});
const pisadas = [...Array.from({ length: 98 }, (_, k) => aviso(k, 0.04)), aviso(98, 0.401), aviso(99, 0.003)];
const abiertos = [2.91, 3.39, 0.89].map((m, k) =>
  aviso(100 + k, m, { tipo: "abierto", gravedad: "impide", titulo: "A House le faltan caras: no es un sólido cerrado" }),
);
const lugar = {
  id: 0, estado: "revisar", quien: "decidir", quien_texto: "No es un problema de encastre: las dos quedan firmes.",
  titulo: "Falta un pedazo de pared entre A44 y A56: queda una abertura de 8,4 × 22,6 mm", piezas: ["A44", "A56"], grupos: [1, 2],
  punto: { x: 0, y: 0, z: 0 }, uniones: [0], problemas: [0], acciones: [], peor_mm: 8.37, peor_cm_edificio: 83.7, pedazo_que_falta: 7,
};
const reporte = (extra: object = {}) =>
  parseVerificacion({
    version: 2, escala: 100, espesor_placa_mm: 3, veredicto: "revisar",
    resumen: { piezas: 2, piezas_ok: 0, uniones: 1, uniones_ok: 0, uniones_revisar: 1, uniones_no_arma: 0, avisos_del_modelo: 103, faltantes: 2 },
    piezas: {
      A44: { grupo: 1, categoria: "wall", estado: "revisar", uniones: 1, problemas: 1 },
      A56: { grupo: 2, categoria: "wall", estado: "revisar", uniones: 1, problemas: 1 },
    },
    nudos: [{ ...lugar, tipos: ["luz"] }],
    problemas: [{ ...lugar, tipo: "luz", detalle: "", cantidad: 1 }],
    uniones: [], terminaciones: [], huecos: [], inventado: [],
    faltantes: [7, 8].map((id) => ({ id, tipo: "pieza_incompleta", etiqueta: `Pared ${id}`, area_m2_edificio: 1.8, grupos: [id], texto: `Pared ${id}: 1,8 m².` })),
    avisos_del_modelo: [...pisadas, ...abiertos],
    avisos_del_modelo_texto: "El modelo 3D trae 2 cosas para mirar.",
    ...extra,
  })!;

describe("el mismo aviso repetido se cuenta una vez (27/12)", () => {
  it("agrupa por defecto y objetos, el más grande primero, y no pierde ninguno", () => {
    const v = reporte();
    const g = agruparAvisos(v.avisosDelModelo);
    expect(g.map((x) => x.avisos.length)).toEqual([100, 3]);
    expect(g[0].titulo).toBe("House y House se pisan 40,1 cm, y en otros 99 lugares (de 0,3 a 4 cm)");
    expect(medidasDelGrupo(g[0])).toBe("40,1 cm · 4 cm (98 veces) · 0,3 cm");
    expect(g[1].titulo).toBe("A House le faltan caras: no es un sólido cerrado, y en otros 2 lugares (de 89 a 291 cm)");
  });

  it("no junta lo distinto: otro objeto, otra gravedad, sin comprobar o sin nombre", () => {
    const xs = [
      {}, { objetos: ["Muro"] }, { gravedad: "impide" }, { estado: "no_arma" }, { comprobado: false }, { objetos: [] }, { objetos: [] },
    ].map((e, k) => aviso(k, 0.04, e));
    const v = reporte({ avisos_del_modelo: xs });
    const g = agruparAvisos(v.avisosDelModelo);
    expect(g).toHaveLength(7);
    expect(g[0].titulo).toBe(xs[0].titulo);
  });

  it("los mismos objetos en otro orden son los mismos, y suma los lugares que ya venían repetidos", () => {
    const l = [0, 1, 2].map((x) => ({ x, y: 0, z: 0 }));
    const v = reporte({ avisos_del_modelo: [aviso(0, 0.02, { objetos: ["A", "B"], lugares: l }), aviso(1, 0.01, { objetos: ["B", "A"] })] });
    const [g, ...resto] = agruparAvisos(v.avisosDelModelo);
    expect(resto).toHaveLength(0);
    expect(g.lugares).toBe(4);
    expect(g.titulo).toMatch(/, y en otros 3 lugares \(1 cm\)$/);
  });

  it("todas las pantallas dan la misma cuenta", () => {
    const v = reporte();
    // 1 lugar + 2 avisos distintos + 1 faltante (el otro es el pedazo que falta, ya contado).
    expect(veredictoUnico(v)).toMatchObject({ nivel: "mirar", frase: "Arma, pero antes corregí 1 cosa de tu modelo:", paraMirar: 4, menores: 1 });
    // Tres renglones: el pedazo de pared, la otra parte que falta y las caras abiertas. Las pisadas son lo menor.
    expect(loImportante(v).map((f) => f.tipo)).toEqual(["modelo", "parte", "pedazo"]);
    expect(pendientesParaGenerar(v, [], 2).avisosDelModelo).toBe(2);
    expect(paraRevisarEnTexto(v)).toHaveLength(4);
    const txt = listaDeCorrecciones(v, "casa.obj");
    expect(txt.match(/se pisan/g)).toHaveLength(1);
    expect(txt).toMatch(/1\. House y House se pisan 40,1 cm, y en otros 99 lugares/);
    expect(txt).toMatch(/Medidas: 40,1 cm · 4 cm \(98 veces\) · 0,3 cm/);
    expect(txt).toMatch(/Qué pasa \(en el más grande\): Texto de 98\./);
    expect(txt).toMatch(/^2\. A House le faltan caras/m);
  });

  it("en el panel es un renglón, con un número por lugar que lleva al 3D", () => {
    const elegir = vi.fn();
    const v = reporte();
    render(<VerificacionPanel verificacion={v} seleccion={claveAvisoModelo(98)} onSeleccionar={elegir} />);
    const lista = screen.getByRole("region", { name: "Detalles del modelo 3D" });
    expect(within(lista).getAllByText(/se pisan/)).toHaveLength(1);
    expect(within(lista).getByText("Texto de 98.")).toBeInTheDocument();
    const lugares = within(lista).getByTestId("lugares-del-aviso");
    expect(lugares.textContent).toMatch(/Se repite en 100 lugares, del más grande al más chico/);
    expect(within(lugares).getByRole("button", { name: "1" })).toHaveAttribute("aria-pressed", "true");
    expect(within(lugares).queryByRole("button", { name: "13" })).toBeNull();
    fireEvent.click(within(lugares).getByRole("button", { name: "2" }));
    expect(elegir).toHaveBeenLastCalledWith(claveAvisoModelo(0));
    fireEvent.click(within(lugares).getByRole("button", { name: "Ver los 100" }));
    fireEvent.click(within(lugares).getByRole("button", { name: "100" }));
    expect(elegir).toHaveBeenLastCalledWith(claveAvisoModelo(99));
  });
});

describe("falta un pedazo de pared (contrato §7.23)", () => {
  it("va entre lo primero, sin decir que no arma, y lleva al lugar", () => {
    const v = reporte();
    const fila = loImportante(v).find((f) => f.tipo === "pedazo")!;
    expect(fila.titulo).toBe(lugar.titulo);
    expect(fila.queHacer).toMatch(/quedan firmes igual/);
    expect(fila.lugares).toEqual([claveNudo(0)]);
    expect(loImportante(v).some((f) => f.tipo === "no_arma")).toBe(false);
    render(<VerificacionPanel verificacion={v} />);
    expect(screen.getByTestId("lo-importante").textContent).toMatch(/Falta un pedazo de pared entre A44 y A56/);
    expect(document.body.textContent).not.toMatch(/[Nn]o arma\b/);
  });

  const mover = {
    tipo: "mover_borde", id: "x1", etiqueta: "Mover el borde de A44 8,4 mm hacia afuera (hasta tocar a A56)", movimientos: [],
    aplicar: { ediciones_de_borde: [{ grupo: 1, borde: { a: { x: 0, y: 0, z: 0 }, b: { x: 0, y: 2, z: 0 } }, mover_m: 0.837, escala: 100 }] },
    antes: { tipo: "luz", estado: "revisar", medida_mm: 8.37 }, resultado: { tipo: "encaja", estado: "ok", medida_mm: 0 },
    aviso: "Queda una rendija de 0,9 mm entre A44 y B1, a lo largo de 10,7 mm.", verificada: true,
  };

  it("con un arreglo comprobado, el botón está ahí mismo y dice lo que deja antes de tocarlo", () => {
    const aplicar = vi.fn();
    const v = reporte({ nudos: [{ ...lugar, tipos: ["luz"], mover_borde: [mover] }] });
    render(<VerificacionPanel verificacion={v} onAplicar={aplicar} onSeleccionar={vi.fn()} />);
    const arriba = within(screen.getByTestId("lo-importante"));
    expect(arriba.getByText(/Queda una rendija de 0,9 mm entre A44 y B1/)).toBeInTheDocument();
    fireEvent.click(arriba.getByRole("button", { name: mover.etiqueta }));
    expect(aplicar.mock.calls[0][0].aplicar.ediciones_de_borde).toHaveLength(1);
    expect(aplicar.mock.calls[0][0].aplicar.ediciones_de_borde[0]).toMatchObject({ grupo: 1, mover_m: 0.837 });
  });

  it("con varios pedazos no se elige uno por la persona: se ven de a uno", () => {
    const otro = { ...lugar, id: 1, grupos: [2, 3], uniones: [1], problemas: [1], tipos: ["luz"], mover_borde: [mover], pedazo_que_falta: 8 };
    const v = reporte({ nudos: [{ ...lugar, tipos: ["luz"], mover_borde: [mover] }, otro] });
    const fila = loImportante(v).find((f) => f.tipo === "pedazo")!;
    expect(fila).toMatchObject({ titulo: "Faltan 2 pedazos de pared: quedan aberturas", accion: null });
    expect(fila.lugares).toHaveLength(2);
  });

  it("si en ese mismo lugar algo más no arma, manda el no arma", () => {
    const v = reporte({ veredicto: "no_arma", nudos: [{ ...lugar, tipos: ["luz", "choque"], estado: "no_arma" }] });
    expect(loImportante(v)[0].tipo).toBe("no_arma");
    expect(loImportante(v).some((f) => f.tipo === "pedazo")).toBe(false);
  });
});
