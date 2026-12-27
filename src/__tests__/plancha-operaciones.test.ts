import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";

// §6.11 (editar las planchas) y §6.12 (errores del instructivo sobre la
// plancha), con respuestas reales de `/nesting-preview` del backend.

vi.mock("@/services/api-base", () => ({
  fetchWithApiFallback: vi.fn(async (path: string, init?: RequestInit) => {
    return fetch(`http://test.local${path}`, init);
  }),
  invalidateApiBaseUrl: vi.fn(),
}));

import { fetchNestingPreview, operacionesParaApi } from "@/services/api";
import {
  aPlancha,
  conOperacion,
  decisionParaGuardar,
  sinIgnoradas,
  type ElementoPieza,
} from "@/core/operaciones";
import {
  aristaTocada,
  esDelElegido,
  estiloDeTrazo,
  errorTocado,
  layoutPlanchas,
  tramosDeErrores,
  trazosDePieza,
} from "@/core/plancha-edicion";
import { erroresEnPlancha, parseVerificacion } from "@/core/verificacion";
import type { NestingResult } from "@/core/sheet-nester";

import casaSimple from "./fixtures/nesting-operaciones-casa-simple-50.json";
import techoHundido from "./fixtures/nesting-techo-hundido-100.json";

const mockFetch = vi.fn();
beforeEach(() => vi.stubGlobal("fetch", mockFetch));
afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

function jsonResponse(data: unknown) {
  return { ok: true, status: 200, statusText: "OK", json: async () => data } as unknown as Response;
}

const pedido = {
  file_id: "abc",
  axis: "Y" as const,
  min_area_m2: 1,
  merges: [],
  splits: [],
  overrides: {},
  wall_wall_decisions: {},
  marks: [],
  sheet_config: { width_m: 1, height_m: 0.6, gap_m: 0.003 },
  scale_denom: 50,
};

function piezas(r: NestingResult) {
  return r.sheets.flatMap((s) => s.panels);
}

describe("§6.11 operaciones por elemento", () => {
  it("manda las operaciones sólo si hay alguna", () => {
    expect(operacionesParaApi({})).toEqual({});
    expect(operacionesParaApi(casaSimple.pedido as never)).toEqual({ operaciones: casaSimple.pedido });
  });

  it("lee elementos, operación de cada arista y los avisos de la respuesta", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(casaSimple.respuesta));
    const r = await fetchNestingPreview({ ...pedido, ...operacionesParaApi(casaSimple.pedido as never) });
    expect(JSON.parse(mockFetch.mock.calls[0][1].body).operaciones).toEqual(casaSimple.pedido);

    const a1 = [...piezas(r.wallNesting), ...piezas(r.floorNesting)].find((p) => p.panel.id === "A1")!;
    expect(a1.panel.groupId).toBe(73);
    const abertura = a1.panel.elementos!.find((e) => e.id === "abertura@-260,150")!;
    expect(abertura.operacion).toBe("marcar");
    expect(abertura.porDefecto).toBe("cortar");
    expect(abertura.permitidas).toContain("omitir");
    const contorno = a1.panel.elementos!.find((e) => e.id === "contorno")!;
    expect(contorno.operacion).toBe("omitir");
    // Cada arista trae su elemento y su operación vigente.
    const delContorno = a1.panel.edges.filter((e) => e.elemento === "contorno");
    expect(delContorno.length).toBeGreaterThan(0);
    expect(delContorno.every((e) => e.operacion === "omitir")).toBe(true);

    expect(r.operacionesIgnoradas).toEqual([
      expect.objectContaining({ groupId: 73, elemento: "abertura@1,2", motivo: "no_existe" }),
    ]);
    expect(r.avisosDeOperaciones).toEqual([
      expect.objectContaining({ pieza: "A1", groupId: 73, elemento: "contorno", operacion: "omitir" }),
    ]);
  });

  it("guardar lo de siempre borra la decisión", () => {
    const el: ElementoPieza = {
      id: "abertura@-260,150",
      tipo: "abertura",
      operacion: "marcar",
      porDefecto: "cortar",
      permitidas: ["cortar", "marcar", "omitir"],
      aviso: null,
    };
    expect(decisionParaGuardar(el, "cortar")).toBeNull();
    expect(decisionParaGuardar(el, "omitir")).toBe("omitir");

    let ops = conOperacion({}, 73, "contorno", "omitir");
    ops = conOperacion(ops, 73, "abertura@-260,150", "marcar");
    expect(ops).toEqual({ "73": { contorno: "omitir", "abertura@-260,150": "marcar" } });
    ops = conOperacion(ops, 73, "contorno", null);
    ops = conOperacion(ops, 73, "abertura@-260,150", null);
    expect(ops).toEqual({});
  });

  it("'Quitar del proyecto' borra sólo las ignoradas", () => {
    const ops = { "73": { contorno: "omitir" as const, "abertura@1,2": "cortar" as const } };
    expect(sinIgnoradas(ops, [{ groupId: 73, elemento: "abertura@1,2" }])).toEqual({
      "73": { contorno: "omitir" },
    });
  });

  it("colores: cortar con el trazo de corte, marcar rojo, omitir gris punteado", () => {
    const colores = { corte: "#111827", pieza: "#2563eb", flex: "#111827", omitir: "#94a3b8" };
    const a = { x: 0, y: 0 };
    const t = (operacion?: "cortar" | "marcar" | "omitir") => ({
      a,
      b: a,
      arista: { a, b: a, operacion, elemento: "x" },
    });
    expect(estiloDeTrazo(t("cortar") as never, colores, false)).toMatchObject({ color: "#111827", punteado: false });
    expect(estiloDeTrazo(t("marcar") as never, colores, false)).toMatchObject({ color: "#dc2626" });
    expect(estiloDeTrazo(t("omitir") as never, colores, false)).toMatchObject({ color: "#94a3b8", punteado: true });
  });

  it("tocar una arista elige el elemento entero de esa pieza", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(casaSimple.respuesta));
    const r = await fetchNestingPreview(pedido);
    const resultado = piezas(r.wallNesting).some((p) => p.panel.id === "A1") ? r.wallNesting : r.floorNesting;
    const layout = layoutPlanchas(resultado.sheets.length, r.config, { w: 800, h: 300 }, (b) => b);
    const si = resultado.sheets.findIndex((s) => s.panels.some((p) => p.panel.id === "A1"));
    const a1 = resultado.sheets[si].panels.find((p) => p.panel.id === "A1")!;
    const trazo = trazosDePieza(a1, layout.origen(si)).find((t) => t.arista.elemento === "abertura@-260,150")!;
    const medio = { x: (trazo.a.x + trazo.b.x) / 2, y: (trazo.a.y + trazo.b.y) / 2 };

    const elegido = aristaTocada(resultado.sheets, layout, medio);
    expect(elegido).toEqual({ panelId: "A1", groupId: 73, elemento: "abertura@-260,150" });
    const resaltadas = trazosDePieza(a1, layout.origen(si)).filter((t) => esDelElegido(a1, t, elegido));
    expect(resaltadas.length).toBe(a1.panel.edges.filter((e) => e.elemento === "abertura@-260,150").length +
      (a1.panel.markSegments ?? []).filter((e) => e.elemento === "abertura@-260,150").length);
    // Lejos de todo: nada.
    expect(aristaTocada(resultado.sheets, layout, { x: -5, y: -5 })).toBeNull();
  });
});

describe("§6.12 errores del instructivo sobre la plancha", () => {
  const v = parseVerificacion(techoHundido.verificacion)!;

  it("junta los en_plancha por grupo y salta las terminaciones", () => {
    const errores = erroresEnPlancha(v);
    expect([...errores.keys()].sort((a, b) => a - b)).toEqual(expect.arrayContaining([14, 17]));
    const deA1 = errores.get(14)!;
    expect(deA1.some((e) => e.union === 9 && e.tipoDeTramo === "cara" && e.nudo === 0)).toBe(true);
    expect(errores.get(17)!.some((e) => e.union === 9 && e.tipoDeTramo === "borde")).toBe(true);
    for (const lista of errores.values()) for (const e of lista) expect(e.texto.length).toBeGreaterThan(0);
  });

  it("los tramos caen sobre las aristas de la pieza (rotada o no)", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(techoHundido));
    const r = await fetchNestingPreview({ ...pedido, scale_denom: 100 });
    const errores = erroresEnPlancha(r.verificacion);
    expect(errores.size).toBeGreaterThan(0);
    let total = 0;
    for (const resultado of [r.wallNesting, r.floorNesting]) {
      const layout = layoutPlanchas(resultado.sheets.length, r.config, { w: 800, h: 300 }, (b) => b);
      const tramos = tramosDeErrores(resultado.sheets, layout, errores);
      total += tramos.length;
      for (const t of tramos) {
        const si = resultado.sheets.findIndex((s) => s.panels.some((p) => p.panel.groupId === t.error.grupo));
        const placed = resultado.sheets[si].panels.find((p) => p.panel.groupId === t.error.grupo)!;
        const o = layout.origen(si);
        // Dentro del rectángulo de la pieza ya ubicada (con 0,1 mm de holgura).
        for (const q of [t.a, t.b]) {
          expect(q.x).toBeGreaterThanOrEqual(o.x + placed.x - 1e-4);
          expect(q.x).toBeLessThanOrEqual(o.x + placed.x + placed.effectiveW + 1e-4);
          // La plancha se mide de abajo para arriba, como en el DXF (27/12).
          const abajo = o.y + r.config.heightM - placed.y;
          expect(q.y).toBeLessThanOrEqual(abajo + 1e-4);
          expect(q.y).toBeGreaterThanOrEqual(abajo - placed.effectiveH - 1e-4);
        }
        // Y tocarlo lo encuentra.
        const medio = { x: (t.a.x + t.b.x) / 2, y: (t.a.y + t.b.y) / 2 };
        expect(errorTocado(tramos, layout.scale, medio)).not.toBeNull();
      }
    }
    expect(total).toBeGreaterThan(0);
    // A3 (17) y A4 (18) van rotadas en la plancha: hay tramos de las dos.
    const todas = [r.wallNesting, r.floorNesting].flatMap((res) => res.sheets.flatMap((s) => s.panels));
    expect(todas.find((p) => p.panel.groupId === 17)?.rotated).toBe(true);
  });

  it("aPlancha: rotada, (px,py) → (py, W−px) y se suma la ubicación", () => {
    expect(aPlancha({ x: 0.01, y: 0.02 }, { x: 1, y: 2, rotated: false }, 0.5)).toEqual({ x: 1.01, y: 2.02 });
    const r = aPlancha({ x: 0.1, y: 0.02 }, { x: 1, y: 2, rotated: true }, 0.5);
    expect(r.x).toBeCloseTo(1.02);
    expect(r.y).toBeCloseTo(2.4);
  });
});
