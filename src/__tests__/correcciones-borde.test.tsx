import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import VerificacionPanel, { ordenDeAcciones } from "@/components/VerificacionPanel";
import { claveNudo, erroresEnPlancha, parseVerificacion } from "@/core/verificacion";
import {
  correccionesParaApi,
  fusionarCorrecciones,
  parseCorrecciones,
  sinCorreccion,
} from "@/core/correcciones-borde";
import { restoreProjectState } from "@/services/project-state";
import bordes from "./fixtures/verificacion-bordes-prueba-app-50.json";

// ENTREGA_FRONT §6.14 / CONTRATO §7.4 con reportes reales: Prueba app.obj a
// 1:50, antes y después de "Alargar A23 2,5 mm hasta tocar a A171".

afterEach(cleanup);

const antes = parseVerificacion(bordes.antes)!;
const despues = parseVerificacion(bordes.despues)!;

describe("§6.14 correcciones de borde", () => {
  it("lee las acciones de borde, ya simuladas, en los nudos para decidir", () => {
    const deBorde = antes.nudos.flatMap((n) =>
      n.acciones.filter((a) => a.tipo.endsWith("_borde")).map((a) => ({ n, a })),
    );
    expect(deBorde.map(({ a }) => a.etiqueta)).toEqual([
      "Alargar A23 2,5 mm hasta tocar a A171",
      "Acortar A194 0,9 mm hasta la cara de A147",
      "Acortar A196 0,9 mm hasta la cara de A138",
      "Alargar A111 1,2 mm hasta tocar a A88 (A111 agrega 6,1 cm que el modelo no tiene)",
    ]);
    for (const { n, a } of deBorde) {
      expect(n.quien).toBe("decidir");
      expect(a.verificada).toBe(true);
      expect(a.resultado?.estado).toBe("ok");
      expect(a.aplicar?.correcciones_de_borde?.length).toBe(1);
    }
    const a23 = deBorde[0].a;
    expect(a23.aplicar?.correcciones_de_borde).toEqual([{ grupo: 2429, contra: 2378, hasta: "tocar" }]);
    expect(a23.correcciones?.[0]).toMatchObject({ pieza: "A23", piezaContra: "A171", creceMm: 2.5 });
    expect(a23.aviso ?? null).toBeNull();
    expect(deBorde[3].a.aviso).toMatch(/donde el modelo 3D no tiene material/);
  });

  it("el tramo de la plancha lleva al nudo que ofrece la corrección", () => {
    const errores = [...erroresEnPlancha(antes).values()].flat();
    const nudos = new Set(errores.map((e) => e.nudo));
    for (const id of [2, 3, 4, 7]) expect(nudos.has(id)).toBe(true);
  });

  it("las de borde van primero, con el índice original", () => {
    const n = antes.nudos.find((x) => x.id === 2)!;
    const orden = ordenDeAcciones([...n.acciones].reverse());
    expect(orden[0][0].tipo).toBe("alargar_borde");
    expect(orden[0][1]).toBe(n.acciones.length - 1);
  });

  it("después: la corrección informada, el nudo cerrado y el resumen", () => {
    expect(despues.correccionesDeBorde).toEqual([
      expect.objectContaining({
        grupo: 2429,
        contra: 2378,
        aplicada: true,
        pieza: "A23",
        texto: "Alargar A23 2,5 mm hasta tocar a A171.",
        union: { tipo: "encaja", estado: "ok", medidaMm: 0 },
      }),
    ]);
    expect(despues.resumen.correccionesDeBorde).toBe(1);
    expect(antes.resumen.correccionesDeBorde).toBe(0);
    expect(despues.nudos.some((n) => n.titulo.startsWith("A23 · A171"))).toBe(false);
  });

  it("se fusiona por par y deshacer quita la entrada", () => {
    const una = fusionarCorrecciones([], [{ grupo: 1, contra: 2, hasta: "tocar" }]);
    const otra = fusionarCorrecciones(una, [{ grupo: 3, contra: 4, hasta: "no_pisar" }]);
    const reemplazo = fusionarCorrecciones(otra, [{ grupo: 1, contra: 2, hasta: "cubrir" }]);
    expect(reemplazo).toEqual([
      { grupo: 3, contra: 4, hasta: "no_pisar" },
      { grupo: 1, contra: 2, hasta: "cubrir" },
    ]);
    expect(sinCorreccion(reemplazo, { grupo: 1, contra: 2 })).toEqual([{ grupo: 3, contra: 4, hasta: "no_pisar" }]);
    expect(correccionesParaApi([])).toEqual({});
    expect(correccionesParaApi(una)).toEqual({ correcciones_de_borde: una });
    expect(parseCorrecciones([{ grupo: 1, contra: 2, hasta: "volar" }, { grupo: "x" }])).toEqual([]);
  });

  it("se restaura del proyecto", () => {
    const r = restoreProjectState({ correcciones_de_borde: bordes.pedido });
    expect(r?.correccionesDeBorde).toEqual(bordes.pedido);
  });

  it("el panel lista los bordes corregidos con Deshacer y muestra el aviso", () => {
    const onQuitar = vi.fn();
    const { unmount } = render(<VerificacionPanel verificacion={despues} onQuitarCorreccion={onQuitar} />);
    expect(screen.getByText(/Bordes corregidos/)).toBeTruthy();
    fireEvent.click(screen.getByText("Deshacer"));
    expect(onQuitar).toHaveBeenCalledWith({ grupo: 2429, contra: 2378 });
    unmount();

    render(<VerificacionPanel verificacion={antes} seleccion={claveNudo(7)} onAplicar={vi.fn()} />);
    expect(screen.getAllByText(/donde el modelo 3D no tiene material/).length).toBeGreaterThan(0);
  });

  it("§7.10: un solo botón aplica todas las correcciones comprobadas", () => {
    const pedido = [
      { grupo: 1, contra: 2, hasta: "tocar" },
      { grupo: 3, contra: 4, hasta: "no_pisar" },
    ];
    const v = parseVerificacion({
      ...bordes.antes,
      corregir_todas: {
        tipo: "corregir_todas",
        etiqueta: "Corregir los 2 encuentros de una vez",
        texto: "Se vuelve a medir toda la maqueta.",
        cantidad: 2,
        aviso: "A1 crece hasta 9,1 cm de edificio donde el modelo 3D no tiene material.",
        aplicar: { correcciones_de_borde: pedido },
      },
    })!;
    const onAplicar = vi.fn();
    render(<VerificacionPanel verificacion={v} onAplicar={onAplicar} />);
    expect(screen.getByText(/A1 crece hasta 9,1 cm/)).toBeTruthy();
    fireEvent.click(screen.getByText("Corregir los 2 encuentros de una vez"));
    expect(onAplicar.mock.calls[0][0].aplicar.correcciones_de_borde).toEqual(pedido);
  });

  it("lo que corrige todo junto va pegado al veredicto, antes de las listas", () => {
    const v = parseVerificacion({
      ...bordes.antes,
      corregir_todas: { tipo: "corregir_todas", etiqueta: "Corregir todo", cantidad: 2, aplicar: { correcciones_de_borde: [{ grupo: 1, contra: 2, hasta: "tocar" }] } },
    })!;
    const { container } = render(<VerificacionPanel verificacion={v} onAplicar={vi.fn()} arregloIA={<button>Arreglo con IA</button>} />);
    const orden = [
      container.querySelector("[data-veredicto]")!,
      screen.getByText("Corregir todo"),
      screen.getByText("Arreglo con IA"),
      container.querySelector('[data-tour="armado-avisos"]')!,
    ];
    for (let i = 1; i < orden.length; i++)
      expect(orden[i - 1].compareDocumentPosition(orden[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("§7.10: sin `corregir_todas` no aparece el botón", () => {
    expect(antes.corregirTodas).toBeNull();
    expect(antes.cerrarHuecos).toBeNull();
  });

  it("§7.13: un botón cierra los huecos, con su aviso", () => {
    const pedido = [{ grupo: 1, contra: 2, hasta: "tocar" }];
    const v = parseVerificacion({
      ...bordes.antes,
      cerrar_huecos: {
        tipo: "cerrar_huecos",
        etiqueta: "Cerrar el hueco",
        texto: "Si esa separación es a propósito, no lo uses.",
        cantidad: 1,
        aplicar: { correcciones_de_borde: pedido },
      },
    })!;
    const onAplicar = vi.fn();
    render(<VerificacionPanel verificacion={v} onAplicar={onAplicar} />);
    expect(screen.getByText(/Si no es a propósito: «Cerrar el hueco» lo tapa acá, en la maqueta\. En tu modelo: corregilo/)).toBeTruthy();
    fireEvent.click(screen.getByText("Cerrar el hueco"));
    expect(onAplicar.mock.calls[0][0].aplicar.correcciones_de_borde).toEqual(pedido);
  });
});
