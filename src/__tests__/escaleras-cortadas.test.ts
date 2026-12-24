import { describe, expect, it } from "vitest";
import { claseDeEtiqueta, conPasosDeEscaleras, nombreDeEscalera, type EscaleraCortada } from "@/core/escaleras";
import { parseNestingPlacements, parsePlacementsDeEscaleras } from "@/core/final-pieces";
import { piezasAfuera, planchasPorTipo, textoPlanchas } from "@/core/planchas-corte";
import { parseVerificacion, claveEscalera, estadoBaseDePieza, focoDe } from "@/core/verificacion";
import { buildAssemblyGuideFromTopology } from "@/core/assembly-guide-build";
import { opcionesDeArmado, topologySignature } from "@/services/api";
import { parseSavedState, restoreProjectState } from "@/services/project-state";

const E1: EscaleraCortada = {
  id: "E1", peldanos: 2, zancas: 2, descansos: 0, desdeM: 0, hastaM: 3, punto: null, grupos: [7],
  piezas: ["E1-1", "E1-2", "E1-Z1a", "E1-Z1b"], ajustes: [], texto: "t", pasos: ["Pegá las zancas.", "Pegá los peldaños."],
};
const pl = (id: string, normal: number[]) => ({
  panel_id: id, category: "escalera", origin: [0, 0, 0], u_axis: [1, 0, 0], v_axis: normal[1] ? [0, 0, 1] : [0, 1, 0],
  normal, width_m: 1, height_m: 0.3, thickness_m: 0.1, area_m2: 0.3,
});

describe("escaleras cortadas (§7.16)", () => {
  it("lee la clase por la etiqueta y no confunde un muro", () => {
    expect(["E1-3", "E1-Z1a", "E12-D1", "B3", "E1"].map(claseDeEtiqueta)).toEqual(["peldano", "zanca", "descanso", null, null]);
    expect(nombreDeEscalera("E1-2", [E1])).toBe("Escalera E1, 2 peldaños");
    expect(nombreDeEscalera("B1", [E1])).toBeNull();
  });

  it("sus piezas van con ids negativos y entran a la guía sin contarse como muros ni pisos", () => {
    const raw = { "E1-1": pl("E1-1", [0, 1, 0]), "E1-Z1a": pl("E1-Z1a", [0, 0, 1]) };
    expect(parseNestingPlacements(raw).size).toBe(0);
    const set = parsePlacementsDeEscaleras(raw);
    expect([...set.keys()]).toEqual([-1, -2]);
    const guia = buildAssemblyGuideFromTopology({ groups: [], faces: [] } as never, { setDeCorte: set });
    expect(guia.panels.map((p) => p.category)).toEqual(["floor", "wall"]);
    expect(guia.totals).toEqual({ wall_count: 0, floor_count: 0, total_panels: 2 });
    expect(guia.elevations.escaleras.panel_ids).toEqual(["E1-1", "E1-Z1a"]);
  });

  it("se arman al final, por tandas: zancas y después peldaños", () => {
    const pasos = conPasosDeEscaleras(
      [{ title: "Muro B1", description: "", panel_ids: ["B1"] }, { title: "Pieza E1-1", description: "", panel_ids: ["E1-1"] }],
      [E1],
    );
    expect(pasos.map((p) => p.panel_ids)).toEqual([["B1"], ["E1-Z1a", "E1-Z1b"], ["E1-1", "E1-2"]]);
    expect(pasos[1].description).toBe("Pegá las zancas.");
  });

  it("van antes del piso que las tapa: después no entra la mano", () => {
    const paso = (id: string) => ({ title: id, description: "", panel_ids: [id] });
    const altura: Record<string, number> = { B1: 0, B2: 2.9, B3: 5.8 };
    const pasos = conPasosDeEscaleras(["B1", "A1", "B2", "A2", "B3"].map(paso), [E1], (id) => altura[id] ?? null);
    expect(pasos.map((p) => p.panel_ids[0])).toEqual(["B1", "A1", "E1-Z1a", "E1-1", "B2", "A2", "B3"]);
  });

  it("el reporte las trae, se eligen enteras y no salen en gris de sin comprobar", () => {
    const v = parseVerificacion({
      version: 1, veredicto: "listo", resumen: {}, piezas: {}, uniones: [], problemas: [],
      escaleras: [{ id: "E1", peldanos: 2, piezas: E1.piezas, pasos: E1.pasos, ajustes: [], grupos: [7], texto: "t" }],
    })!;
    expect(v.escaleras[0].peldanos).toBe(2);
    expect(focoDe(v, claveEscalera("E1"))?.piezas).toEqual(E1.piezas);
    expect(estadoBaseDePieza(v, "E1-1")).toBe("ok");
    expect(estadoBaseDePieza(v, "Z9")).toBeNull();
    expect(parseVerificacion({ version: 1, veredicto: "listo", resumen: {}, piezas: {}, uniones: [], problemas: [] })!.escaleras).toEqual([]);
  });

  it("sus planchas y las que no entran se cuentan", () => {
    const r = (n: number, unplaced: unknown[] = []) => ({ sheets: Array(n).fill({ panels: [] }), unplaced });
    const n = { wallNesting: r(2), floorNesting: r(1), escalerasNesting: r(1, [{ id: "E1-1", category: "escalera", widthM: 1, heightM: 1 }]) } as never;
    expect(planchasPorTipo(n, false)).toMatchObject({ total: 4, escaleras: 1 });
    expect(textoPlanchas(planchasPorTipo(n, false), { widthM: 1, heightM: 0.6 } as never)).toContain("2 de paredes, 1 de pisos y 1 de escaleras");
    expect(piezasAfuera(n).map((p) => p.id)).toEqual(["E1-1"]);
  });

  it("apagadas viajan en el pedido, cambian la firma y se guardan", () => {
    expect(opcionesDeArmado(true, {}, 3, true)).toEqual({});
    expect(opcionesDeArmado(true, {}, 3, false)).toEqual({ cortar_escaleras: false });
    const base = { overrides: {}, scaleDenom: 50, wallWallDecisions: {}, placaMm: 3 as const };
    expect(topologySignature({ ...base, cortarEscaleras: false })).not.toBe(topologySignature(base));
    expect(parseSavedState({ cortar_escaleras: false })?.cortar_escaleras).toBe(false);
    expect(restoreProjectState({ cortar_escaleras: false })?.cortarEscaleras).toBe(false);
    expect(restoreProjectState({})?.cortarEscaleras ?? true).toBe(true);
  });
});
