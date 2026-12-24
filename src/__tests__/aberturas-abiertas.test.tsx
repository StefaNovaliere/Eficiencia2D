import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import VerificacionPanel from "@/components/VerificacionPanel";
import {
  claveNoSeCorta,
  esAvisoAberturasCerradas,
  focoDe,
  gruposDeClave,
  parseAcetato,
  parseVerificacion,
} from "@/core/verificacion";
import { buildRecomputePayload, opcionesDeArmado, topologySignature, type RecomputeBase } from "@/services/api";
import { restoreProjectState } from "@/services/project-state";
import abiertas from "./fixtures/verificacion-casa-100-aberturas-abiertas.json";
import cerradas from "./fixtures/verificacion-casa-100-aberturas-cerradas.json";

// ENTREGA_FRONT §6.20 (contrato §7.1, §0.4 y §2.8): las aberturas salen
// abiertas por defecto. Respuestas reales de /verificacion para
// modelos_independientes/Casa a 1:100, sin el campo y con `vanos_abiertos: false`.

afterEach(cleanup);

describe("qué se manda", () => {
  const base: RecomputeBase = {
    fileId: "f",
    originalFilename: "modelo.obj",
    axis: "Y",
    minAreaM2: 1,
    merges: [],
    splits: [],
    overrides: {},
    scaleDenom: 100,
    wallWallDecisions: {},
    placaMm: 3,
  };

  it("abiertas (por defecto): ningún pedido lleva el campo", () => {
    expect(opcionesDeArmado(true, {}, 3, true)).toEqual({});
    expect(buildRecomputePayload({ ...base, vanosAbiertos: true })).not.toHaveProperty("vanos_abiertos");
    expect(buildRecomputePayload(base)).not.toHaveProperty("vanos_abiertos");
  });

  it("\"Cerrar las aberturas\": false a todos, /recompute incluido", () => {
    expect(opcionesDeArmado(false, {}, 3, true)).toEqual({ vanos_abiertos: false });
    expect(buildRecomputePayload({ ...base, vanosAbiertos: false }).vanos_abiertos).toBe(false);
  });

  it("cerrarlas cambia las piezas: el visor vuelve a pedir la topología", () => {
    const firma = { overrides: {}, scaleDenom: 100, wallWallDecisions: {}, placaMm: 3 as const };
    expect(topologySignature({ ...firma, vanosAbiertos: true })).toBe(topologySignature(firma));
    expect(topologySignature({ ...firma, vanosAbiertos: false })).not.toBe(topologySignature(firma));
  });
});

describe("proyectos guardados", () => {
  it("un valor explícito se respeta", () => {
    expect(restoreProjectState({ vanos_abiertos: true })!.vanosAbiertos).toBe(true);
    expect(restoreProjectState({ vanos_abiertos: false })!.vanosAbiertos).toBe(false);
  });

  it("uno viejo sin el campo conserva su aspecto: cerradas", () => {
    expect(restoreProjectState({ scale_denom: 100 })!.vanosAbiertos).toBe(false);
  });
});

describe("abiertas: lo del vano va en acetato", () => {
  const v = parseVerificacion(abiertas.verificacion)!;
  const acetato = v.noSeCortan.find((x) => x.tipo === "acetato")!;

  it("llega la lista de grupos y una entrada acetato en no_se_cortan", () => {
    expect(parseAcetato(abiertas.acetato)).toHaveLength(12);
    expect(acetato.cantidad).toBe(6);
    expect(acetato.puntos).toHaveLength(6);
    expect(acetato.grupos.length).toBeGreaterThan(0);
    expect(acetato.seccionM).toBeNull();
    expect(acetato.altoM).toBeNull();
    expect(v.veredicto).toBe("listo");
  });

  it("no hay aviso de aberturas cerradas", () => {
    expect(abiertas.warnings.some(esAvisoAberturasCerradas)).toBe(false);
  });

  it("se muestra con su texto y al tocarla se resaltan sus grupos", () => {
    expect(gruposDeClave(v, claveNoSeCorta(acetato.id))).toEqual(acetato.grupos);
    expect(focoDe(v, claveNoSeCorta(acetato.id, 2))?.punto).toEqual(acetato.puntos[2]);

    const onSeleccionar = vi.fn();
    render(<VerificacionPanel verificacion={v} onSeleccionar={onSeleccionar} />);
    fireEvent.click(screen.getByText(/Objetos del modelo que no se cortan/));
    const fila = screen.getByText(acetato.texto);
    expect(acetato.texto).toMatch(/ACETATO/);
    fireEvent.click(fila);
    expect(onSeleccionar).toHaveBeenCalledWith(claveNoSeCorta(acetato.id));
  });
});

describe("cerradas: el aviso de §0.4", () => {
  it("sin acetato y con el aviso, que se reconoce", () => {
    const v = parseVerificacion(cerradas.verificacion)!;
    expect(v.noSeCortan.some((x) => x.tipo === "acetato")).toBe(false);
    expect(parseAcetato(cerradas.acetato)).toEqual([]);
    expect(cerradas.warnings.filter(esAvisoAberturasCerradas)).toHaveLength(1);
  });

  it("también la variante que sale aun con las aberturas abiertas", () => {
    expect(
      esAvisoAberturasCerradas(
        "5 abertura(s) salen CERRADAS aunque las aberturas van abiertas: el modelo tiene algo dentro del vano (…) que ocupa la misma placa que el muro",
      ),
    ).toBe(true);
  });
});
