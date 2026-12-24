import { describe, expect, it } from "vitest";
import {
  esAvisoAberturasCerradas,
  fusionarCaras,
  parseAcetato,
  parseVerificacion,
} from "@/core/verificacion";
import { opcionesDeArmado } from "@/services/api";
import { parseSavedState, restoreProjectState } from "@/services/project-state";
import real from "./fixtures/verificacion-v2-demo.json";

// CONTRATO_verificacion §7.1 (vanos_abiertos) y §7.2 (caras, alinear_cara).

describe("acción alinear_cara (§7.2)", () => {
  const conAccion = {
    ...real,
    nudos: [
      {
        ...(real.nudos[0] as Record<string, unknown>),
        acciones: [
          {
            tipo: "alinear_cara",
            etiqueta: "Alinear A158 con su cara exterior",
            id: "4de146b23e32",
            aplicar: { caras: { "2378": "exterior" } },
          },
          // Un valor que no es una cara no se manda al backend.
          { tipo: "alinear_cara", etiqueta: "Rara", id: "x", aplicar: { caras: { "1": "arriba" } } },
        ],
      },
    ],
  };

  it("se lee con su mapa de caras tal cual", () => {
    const [ok, rara] = parseVerificacion(conAccion)!.nudos[0].acciones;
    expect(ok).toMatchObject({ tipo: "alinear_cara", aplicar: { caras: { "2378": "exterior" } } });
    expect(rara.aplicar).toBeNull();
  });

  it("se fusiona con las caras del proyecto: la entrada nueva de un grupo reemplaza a la anterior", () => {
    expect(fusionarCaras({ 2378: "interior", 5: "exterior" }, { "2378": "exterior" })).toEqual({
      2378: "exterior",
      5: "exterior",
    });
  });

  it("null quita la entrada: la placa vuelve al medio", () => {
    expect(fusionarCaras({ 2378: "exterior", 5: "interior" }, { "2378": null })).toEqual({ 5: "interior" });
  });

  it("no toca el mapa original (Deshacer lo restaura)", () => {
    const antes = { 2378: "exterior" as const };
    fusionarCaras(antes, { "2378": null });
    expect(antes).toEqual({ 2378: "exterior" });
  });
});

describe("qué va en el pedido", () => {
  it("aberturas abiertas (por defecto, §6.20) y sin caras: nada, el pedido es el de siempre", () => {
    expect(opcionesDeArmado(true, {}, 3, true)).toEqual({});
  });

  it("sólo lo que cambia algo: cerrar las aberturas manda false", () => {
    expect(opcionesDeArmado(false, {}, 3, true)).toEqual({ vanos_abiertos: false });
    expect(opcionesDeArmado(true, { 2378: "exterior" }, 3, true)).toEqual({ caras: { 2378: "exterior" } });
  });
});

describe("acetato (§7.1)", () => {
  it("la lista de grupos sale de la respuesta, no del texto del aviso", () => {
    // Respuesta real de /verificacion con vanos_abiertos (demo.obj, 1:100).
    expect(parseAcetato([188, 189, 190, 192, 211])).toEqual([188, 189, 190, 192, 211]);
    expect(parseAcetato([])).toEqual([]);
  });

  it("un backend que no la manda no inventa nada", () => {
    expect(parseAcetato(undefined)).toBeUndefined();
    expect(parseAcetato("188")).toBeUndefined();
    expect(parseAcetato([188, "x", 1.5])).toEqual([188]);
  });

  it("el aviso de ventanas cerradas sigue reconociéndose (§0.4)", () => {
    expect(
      esAvisoAberturasCerradas(
        "5 abertura(s) salen CERRADAS: el modelo tiene algo dentro del vano (vidrios, carpinterías, paños)",
      ),
    ).toBe(true);
  });
});

describe("se guardan con el proyecto", () => {
  it("se leen del estado guardado", () => {
    expect(
      parseSavedState({ vanos_abiertos: true, caras: { "2378": "exterior", "9": "arriba" } }),
    ).toEqual({ vanos_abiertos: true, caras: { "2378": "exterior" } });
  });

  it("y se restauran con ids numéricos", () => {
    expect(restoreProjectState({ vanos_abiertos: false, caras: { "2378": "interior" } })).toMatchObject({
      vanosAbiertos: false,
      caras: { 2378: "interior" },
    });
  });

  it("un proyecto guardado antes sin el campo se abre con las aberturas cerradas (§6.20)", () => {
    const r = restoreProjectState({ scale_denom: 100 })!;
    expect(r.vanosAbiertos).toBe(false);
    expect(r.caras).toBeUndefined();
  });
});
