import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import VerificacionPanel, { explicacionVeredicto } from "@/components/VerificacionPanel";
import {
  claveAvisoModelo,
  claveHueco,
  focoDe,
  gruposDeClave,
  mismaSeleccion,
  parseVerificacion,
} from "@/core/verificacion";
import separaciones from "./fixtures/verificacion-err-casa-separaciones-100.json";
import edificio from "./fixtures/verificacion-err-edificio-5p-100-avisos.json";

// ENTREGA_FRONT §6.15 / CONTRATO §2.10 con reportes reales de
// modelos_independientes/Err_* a 1:100.

afterEach(cleanup);

const sep = parseVerificacion(separaciones)!;
const edi = parseVerificacion(edificio)!;

describe("§6.15 avisos del modelo", () => {
  it("lee los avisos, el titular y los contadores", () => {
    expect(sep.veredicto).toBe("no_arma");
    expect(sep.avisosDelModeloTexto).toBe("El modelo 3D trae 2 cosas para mirar.");
    expect(sep.resumen.avisosDelModelo).toBe(2);
    expect(sep.resumen.avisosDelModeloImpiden).toBe(1);
    const [techo, muro] = sep.avisosDelModelo;
    expect(techo).toMatchObject({ id: 0, tipo: "no_apoya", gravedad: "impide", estado: "no_arma", medidaM: 0.25 });
    expect(techo.titulo).toBe("Losa_Techo_PB no apoya sobre los muros: queda 25 cm arriba");
    expect(techo.problemas).toEqual([0]);
    expect(techo.huecos.length).toBeGreaterThan(0);
    expect(techo.grupos.length).toBeGreaterThan(0);
    expect(muro).toMatchObject({ tipo: "no_llega", gravedad: "aviso" });

    expect(edi.veredicto).toBe("revisar");
    expect(edi.resumen.avisosDelModelo).toBe(5);
    expect(edi.resumen.avisosDelModeloImpiden).toBe(0);
    expect(edi.avisosDelModelo.find((a) => a.tipo === "superpuestos" && a.id === 2)?.volumenM3).toBeCloseTo(0.0734, 3);
  });

  it("el veredicto lo explica el modelo", () => {
    expect(explicacionVeredicto(edi)).toBe("La maqueta arma, pero el modelo 3D trae 5 cosas para mirar.");
    expect(explicacionVeredicto(sep)).toBe(
      "El modelo 3D trae un error que impide armar: Losa_Techo_PB no apoya sobre los muros: queda 25 cm arriba.",
    );
  });

  it("lo que explica un aviso trae el vínculo", () => {
    expect(sep.problemas.find((p) => p.id === 0)?.avisoDelModelo).toBe(0);
    expect(sep.huecos.every((h) => h.avisoDelModelo != null)).toBe(true);
    expect(sep.huecos.find((h) => h.avisoDelModelo === 1)).toBeTruthy();
  });

  it("al tocar: cámara en el punto, todos los grupos; los lugares se recorren", () => {
    const techo = sep.avisosDelModelo[0];
    const foco = focoDe(sep, claveAvisoModelo(0))!;
    expect(foco).toMatchObject({ punto: techo.punto, gruposModelo: techo.grupos, tono: "aviso_modelo" });
    expect(gruposDeClave(sep, claveAvisoModelo(0))).toEqual(techo.grupos);
    expect(mismaSeleccion(sep, "m", techo.grupos)).toBe(claveAvisoModelo(0));

    const conLugares = parseVerificacion({
      ...edificio,
      avisos_del_modelo: [
        {
          id: 7, tipo: "abierto", gravedad: "aviso", grupos: [1, 2], punto: { x: 0, y: 0, z: 0 },
          lugares: [{ x: 1, y: 0, z: 0 }, { x: 2, y: 0, z: 0 }, { x: 3, y: 0, z: 0 }],
          titulo: "Columna abierta", texto: "Le faltan caras.",
        },
        { id: 8, tipo: "algo_nuevo", gravedad: "aviso", titulo: "Algo nuevo", texto: "Que no conocemos." },
      ],
    })!;
    expect(focoDe(conLugares, claveAvisoModelo(7, 2))?.punto).toEqual({ x: 3, y: 0, z: 0 });

    const onSeleccionar = vi.fn();
    render(<VerificacionPanel verificacion={conLugares} seleccion={claveAvisoModelo(7)} onSeleccionar={onSeleccionar} />);
    expect(screen.getByText(/Se repite en 3 lugares/)).toBeTruthy();
    fireEvent.click(screen.getByText("2"));
    expect(onSeleccionar).toHaveBeenCalledWith(claveAvisoModelo(7, 1));
    // Un tipo desconocido se muestra igual.
    expect(screen.getByText("Algo nuevo")).toBeTruthy();
  });

  it("el bloque va arriba, con la marca de gravedad, y el hueco enlaza al aviso", () => {
    const onSeleccionar = vi.fn();
    const hueco = sep.huecos[0];
    render(<VerificacionPanel verificacion={sep} seleccion={claveHueco(hueco.id)} onSeleccionar={onSeleccionar} />);
    const bloque = screen.getByLabelText("Errores del modelo 3D");
    // Son más de 5 avisos: el grupo viene plegado y lo grave, arriba con qué hacer (§6.39).
    fireEvent.click(screen.getByText(/El modelo 3D trae estos errores/));
    expect(bloque.textContent).toMatch(/El modelo 3D trae estos errores/);
    expect(bloque.textContent).toMatch(/Impide armar/);
    // Lo que sólo es para mirar va con los avisos menores, no abajo de «errores».
    expect(bloque.textContent).not.toMatch(/Para mirar/);
    const todo = document.body.textContent ?? "";
    expect(todo.indexOf("El modelo 3D trae estos errores")).toBeLessThan(todo.indexOf(hueco.piezas[0]));

    const vinculos = screen.getAllByText("Losa_Techo_PB no apoya sobre los muros: queda 25 cm arriba");
    fireEvent.click(vinculos[vinculos.length - 1]);
    expect(onSeleccionar).toHaveBeenCalledWith(claveAvisoModelo(0));
  });

  it("sin avisos: listas vacías y contadores en 0", () => {
    const v = parseVerificacion({ veredicto: "listo", resumen: {}, nudos: [], problemas: [], uniones: [] })!;
    expect(v.avisosDelModelo).toEqual([]);
    expect(v.avisosDelModeloTexto).toBeNull();
    expect(v.resumen.avisosDelModelo).toBe(0);
    expect(v.resumen.avisosDelModeloImpiden).toBe(0);
  });
});

describe("avisos sin comprobar (§2.10, 26/12)", () => {
  it("van aparte, sin decir que el modelo tiene un error", () => {
    const aviso = (id: number, comprobado: boolean, titulo: string) => ({
      id, tipo: "abierto", gravedad: "aviso", estado: "revisar", comprobado, objetos: [], grupos: [1], piezas: ["A1"],
      punto: { x: 0, y: 0, z: 0 }, titulo, texto: `${titulo}.`,
    });
    const v = parseVerificacion({
      ...(separaciones as object),
      avisos_del_modelo: [aviso(0, true, "A Muro_1 le falta una cara"), aviso(1, false, "Puede que a Muro_2 le falte una cara")],
      avisos_del_modelo_texto: "El modelo 3D trae una cosa para mirar.",
    })!;
    render(<VerificacionPanel verificacion={v} seleccion={null} />);
    fireEvent.click(screen.getByText(/^Detalles de tu modelo/));
    fireEvent.click(screen.getByText(/^Para mirar en tu modelo/));
    expect(screen.queryByLabelText("Errores del modelo 3D")).toBeNull();
    const errores = screen.getByLabelText("Detalles del modelo 3D");
    const dudas = screen.getByLabelText("Para mirar en tu modelo");
    expect(errores.textContent).toContain("Muro_1");
    expect(errores.textContent).not.toContain("Muro_2");
    expect(dudas.textContent).toContain("Puede que a Muro_2 le falte una cara");
    expect(dudas.textContent).not.toMatch(/error|Corregilo/);
  });
});
