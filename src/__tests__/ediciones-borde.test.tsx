import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

// ENTREGA_FRONT §6.21 (contrato §7.5 y §7.6): correr un borde a mano desde la
// plancha. Respuestas reales del backend para
// modelos_independientes/Err_Casa_3_fallas a 1:50: sin editar (dos sugerencias
// `mover_borde`), con la sugerencia de A1·B1 aplicada, la misma edición pedida
// a 1:100 (`ya_no_aplica`) y una que no se puede cortar (`rechazada`).

vi.mock("@/services/api-base", () => ({
  fetchWithApiFallback: vi.fn(async (path: string, init?: RequestInit) => {
    return fetch(`http://test.local${path}`, init);
  }),
  invalidateApiBaseUrl: vi.fn(),
}));

class NoopResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal("ResizeObserver", NoopResizeObserver);

import VerificacionPanel from "@/components/VerificacionPanel";
import NestingPreview, { FichaDeBorde } from "@/components/NestingPreview";
import { ThemeProvider } from "@/context/ThemeContext";
import {
  edicionDesdePlancha,
  edicionesParaApi,
  fusionarEdiciones,
  parseEdiciones,
  sinEdicion,
  type EdicionDeBorde,
} from "@/core/ediciones-borde";
import {
  accionesDeMoverBorde,
  claveNudo,
  aberturasCerradasSinPedir,
  parseAberturasCerradas,
  parseVerificacion,
} from "@/core/verificacion";
import { bordeTocado, bordesDePieza, layoutPlanchas } from "@/core/plancha-edicion";
import { fetchNestingPreview } from "@/services/api";
import { parseSavedState, restoreProjectState } from "@/services/project-state";

import sugerencias from "./fixtures/verificacion-err-casa-3-fallas-50-edicion-sugerencias.json";
import aplicada from "./fixtures/verificacion-err-casa-3-fallas-50-edicion-aplicada.json";
import otraEscala from "./fixtures/verificacion-err-casa-3-fallas-50-edicion-otra-escala.json";
import rechazada from "./fixtures/verificacion-err-casa-3-fallas-50-edicion-rechazada.json";
import planchaSinEditar from "./fixtures/nesting-err-casa-3-fallas-50-sin-editar.json";
import planchaEditada from "./fixtures/nesting-err-casa-3-fallas-50-editada.json";
import aberturas from "./fixtures/verificacion-casa-100-aberturas-cerradas-dato.json";

const mockFetch = vi.fn();
beforeEach(() => vi.stubGlobal("fetch", mockFetch));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const jsonResponse = (data: unknown) =>
  ({ ok: true, status: 200, statusText: "OK", json: async () => data }) as unknown as Response;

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

/** La edición que trae la sugerencia de A1·B1 (unión 4), tal cual la manda el backend. */
const crudaA1 = (sugerencias.verificacion.uniones as Array<Record<string, unknown>>).find(
  (u) => u.id === 4,
)!.mover_borde as Array<{ aplicar: { ediciones_de_borde: unknown[] } }>;
const edicionA1 = parseEdiciones(crudaA1[0].aplicar.ediciones_de_borde)[0];

describe("el estado: ediciones_de_borde", () => {
  it("se lee la edición de la sugerencia, igual a la que manda el backend", () => {
    expect(edicionA1).toEqual({
      grupo: 93,
      borde: { a: { x: 0.175, y: 2.7, z: -7.5 }, b: { x: 9.425, y: 2.7, z: -7.5 } },
      mover_m: 0.073288,
      escala: 50,
    });
    expect(edicionesParaApi([])).toEqual({});
    expect(edicionesParaApi([edicionA1])).toEqual({ ediciones_de_borde: [edicionA1] });
  });

  it("una por borde: la nueva reemplaza (aunque los extremos vengan al revés) y 0 la quita", () => {
    const alReves: EdicionDeBorde = {
      ...edicionA1,
      borde: { a: edicionA1.borde.b, b: edicionA1.borde.a },
      mover_m: 0.1,
    };
    const otro: EdicionDeBorde = { ...edicionA1, grupo: 59 };
    let estado = fusionarEdiciones([edicionA1, otro], [alReves]);
    expect(estado).toHaveLength(2);
    expect(estado.find((e) => e.grupo === 93)!.mover_m).toBe(0.1);
    estado = fusionarEdiciones(estado, [{ ...edicionA1, mover_m: 0 }]);
    expect(estado).toEqual([otro]);
    expect(sinEdicion([edicionA1, otro], edicionA1)).toEqual([otro]);
  });

  it("los mm de plancha con signo se pasan a metros del modelo, sumados a lo ya corrido", () => {
    const borde = { borde: edicionA1.borde, moverM: 0 };
    expect(edicionDesdePlancha(93, borde, 1.5, 50).mover_m).toBe(0.075);
    expect(edicionDesdePlancha(93, borde, -2, 100).mover_m).toBe(-0.2);
    expect(edicionDesdePlancha(93, { ...borde, moverM: 0.073288 }, 0.5, 50)).toEqual({
      grupo: 93,
      borde: edicionA1.borde,
      mover_m: 0.098288,
      escala: 50,
    });
  });

  it("se guarda con el proyecto", () => {
    const guardado = parseSavedState({ ediciones_de_borde: [edicionA1, { grupo: "x" }] });
    expect(guardado?.ediciones_de_borde).toEqual([edicionA1]);
    expect(restoreProjectState({ ediciones_de_borde: [edicionA1] })!.edicionesDeBorde).toEqual([edicionA1]);
  });

  it("viaja en /nesting-preview", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(planchaEditada));
    await fetchNestingPreview({ ...pedido, ...edicionesParaApi([edicionA1]) });
    expect(JSON.parse(mockFetch.mock.calls[0][1].body).ediciones_de_borde).toEqual([edicionA1]);
  });
});

describe("sugerencia mover_borde en el instructivo", () => {
  const v = parseVerificacion(sugerencias.verificacion)!;

  it("llega en uniones, problemas y nudos; sólo en los dos lugares que la tienen", () => {
    expect(v.uniones.get(4)!.moverBorde).toHaveLength(1);
    expect(v.uniones.get(10)!.moverBorde).toHaveLength(1);
    expect(v.nudos.filter((n) => n.moverBorde.length > 0).map((n) => n.id)).toEqual([0, 3]);
    const [m] = v.nudos[0].moverBorde;
    expect(m.movimientos[0]).toMatchObject({ pieza: "A1", grupo: 93, contra: "B1", sentido: "afuera", moverMm: 1.47 });
    expect(m.antes).toEqual({ tipo: "luz", estado: "no_arma", medidaMm: 1.45 });
    expect(m.resultado).toEqual({ tipo: "encaja", estado: "ok", medidaMm: 0 });
  });

  it("es una acción más del lugar (sin repetirla por venir también en la unión)", () => {
    const acciones = accionesDeMoverBorde(v, v.nudos[0]);
    expect(acciones).toHaveLength(1);
    expect(acciones[0].aplicar).toEqual({ ediciones_de_borde: [edicionA1] });
  });

  it("se muestra con su etiqueta, su aviso en ámbar y antes → resultado; tocarla aplica la edición", () => {
    const onAplicar = vi.fn();
    render(<VerificacionPanel verificacion={v} seleccion={claveNudo(0)} onAplicar={onAplicar} />);
    const boton = screen.getByRole("button", { name: /Mover el borde de A1 1,5 mm hacia afuera/ });
    // E3: un decimal, como el resto del instructivo (antes "1,45").
    expect(screen.getByText("luz de 1,5 mm → encaja")).toBeTruthy();
    expect(screen.getAllByText(/A1 crece 7,3 cm de edificio/)[0].className).toMatch(/amber/);
    fireEvent.click(boton);
    expect(onAplicar.mock.calls[0][0]).toMatchObject({
      tipo: "mover_borde",
      aplicar: { ediciones_de_borde: [edicionA1] },
    });
  });
});

describe("lo hecho: verificacion.ediciones_de_borde", () => {
  it("aplicada: la pieza queda editada a mano y lo agregado va a inventado", () => {
    const v = parseVerificacion(aplicada.verificacion)!;
    expect(v.edicionesDeBorde).toHaveLength(1);
    expect(v.edicionesDeBorde[0]).toMatchObject({ estado: "aplicada", pieza: "A1", motivo: null, moverMm: 1.47 });
    expect(v.resumen.edicionesDeBorde).toBe(1);
    expect(v.resumen.edicionesDeBordeSinAplicar).toBe(0);
    expect(v.piezas.get("A1")!.editadaAMano).toBe(true);
    expect(v.piezas.get("B1")!.editadaAMano).toBe(false);
    expect(v.inventado.some((i) => i.origen === "edicion_de_borde")).toBe(true);
    // Nada de verde propio: el reporte nuevo manda.
    expect(v.veredicto).not.toBe("listo");
  });

  it("se lista con su texto y Deshacer quita esa edición", () => {
    const v = parseVerificacion(aplicada.verificacion)!;
    const onQuitarEdicion = vi.fn();
    render(<VerificacionPanel verificacion={v} onQuitarEdicion={onQuitarEdicion} />);
    const fila = screen.getByText(v.edicionesDeBorde[0].texto).closest("li")!;
    fireEvent.click(within(fila).getByRole("button", { name: "Deshacer" }));
    expect(onQuitarEdicion).toHaveBeenCalledWith({ grupo: 93, borde: edicionA1.borde });
  });

  it("ya_no_aplica (otra escala) y rechazada quedan en ámbar con su texto, para quitarlas", () => {
    const otra = parseVerificacion(otraEscala.verificacion)!;
    expect(otra.edicionesDeBorde[0]).toMatchObject({ estado: "ya_no_aplica", motivo: "otra_escala" });
    expect(otra.resumen.edicionesDeBordeSinAplicar).toBe(1);
    const mala = parseVerificacion(rechazada.verificacion)!;
    expect(mala.edicionesDeBorde[0]).toMatchObject({ estado: "rechazada", motivo: "contorno_se_cruza" });

    render(<VerificacionPanel verificacion={mala} onQuitarEdicion={vi.fn()} />);
    // También arriba, en «Primero, esto»: la persona cree que la corrigió.
    expect(within(screen.getByTestId("lo-importante")).getByText("1 corrección tuya no se aplicó")).toBeTruthy();
    const fila = screen.getAllByText(mala.edicionesDeBorde[0].texto).map((e) => e.closest("li")!).find((li) => within(li).queryByRole("button", { name: "Quitar" }))!;
    expect(fila.className).toMatch(/amber/);
    expect(within(fila).getByRole("button", { name: "Quitar" })).toBeTruthy();
  });
});

describe("la plancha: panel.bordes", () => {
  it("cada pieza trae sus bordes; uno corrido trae lo ya movido", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(planchaSinEditar));
    const r = await fetchNestingPreview(pedido);
    const a1 = r.wallNesting.sheets.flatMap((s) => s.panels).find((p) => p.panel.groupId === 93)!;
    expect(a1.panel.bordes!.length).toBe(20);
    expect(a1.panel.bordes!.every((b) => b.editable && b.moverM === 0)).toBe(true);

    mockFetch.mockResolvedValueOnce(jsonResponse(planchaEditada));
    const r2 = await fetchNestingPreview(pedido);
    const a1b = r2.wallNesting.sheets.flatMap((s) => s.panels).find((p) => p.panel.groupId === 93)!;
    const movido = a1b.panel.bordes!.find((b) => b.moverM !== 0)!;
    expect(movido.moverM).toBe(0.073288);
    expect(movido.borde).toEqual(edicionA1.borde);
  });

  it("tocar un borde (pieza girada) lo elige con el identificador para mandar", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(planchaSinEditar));
    const r = await fetchNestingPreview(pedido);
    const sheets = r.wallNesting.sheets;
    const si = sheets.findIndex((s) => s.panels.some((p) => p.panel.groupId === 93));
    const layout = layoutPlanchas(sheets.length, r.config, { w: 1600, h: 600 }, (b) => b);
    const a1 = sheets[si].panels.find((p) => p.panel.groupId === 93)!;
    expect(a1.rotated).toBe(true);
    const objetivo = bordesDePieza(a1, layout.origen(si)).find((b) =>
      b.borde.borde.a.y === 2.7 && b.borde.borde.b.y === 2.7,
    )!;
    const medio = { x: (objetivo.a.x + objetivo.b.x) / 2, y: (objetivo.a.y + objetivo.b.y) / 2 };
    const elegido = bordeTocado(sheets, layout, medio)!;
    expect(elegido).toMatchObject({ panelId: "A1", groupId: 93 });
    expect(elegido.borde.borde).toEqual(edicionA1.borde);
  });

  it("la ficha pide los mm y arma la edición; un borde con ranura no se puede correr", () => {
    const borde = {
      a: { x: 0.185, y: 0.054 },
      b: { x: 0, y: 0.054 },
      borde: edicionA1.borde,
      moverM: 0,
      hueco: false,
      editable: true,
    };
    const onCorrer = vi.fn();
    const props = {
      escala: 50,
      ocupado: false,
      onCerrar: vi.fn(),
      onMm: vi.fn(),
      onCorrer,
    };
    const { rerender } = render(
      <FichaDeBorde elegido={{ panelId: "A1", groupId: 93, indice: 0, borde }} mmTexto="1,5" {...props} />,
    );
    expect(screen.getByText("Borde de 185 mm")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Correr el borde" }));
    expect(onCorrer).toHaveBeenCalledWith(1.5);

    rerender(
      <FichaDeBorde
        elegido={{ panelId: "A1", groupId: 93, indice: 0, borde: { ...borde, editable: false } }}
        mmTexto=""
        {...props}
      />,
    );
    expect(screen.getByText(/abre una ranura de encastre/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Correr el borde" })).toBeNull();
  });

  it("la ficha de un error de la plancha ofrece la sugerencia y la manda al estado", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(planchaSinEditar));
    const nesting = await fetchNestingPreview(pedido);
    const onEditarBorde = vi.fn();
    render(
      <ThemeProvider>
        <NestingPreview
          nesting={nesting}
          onConfirm={vi.fn()}
          onBack={vi.fn()}
          sheetConfig={nesting.config}
          onSheetConfigChange={vi.fn()}
          scaleDenom={50}
          onScaleChange={vi.fn()}
          paper="A4"
          onPaperChange={vi.fn()}
          pageMode="single_page"
          onPageModeChange={vi.fn()}
          combineSheets={false}
          onCombineSheetsChange={vi.fn()}
          onEditarBorde={onEditarBorde}
        />
      </ThemeProvider>,
    );
    fireEvent.click(screen.getAllByRole("button", { name: /^A1:/ })[0]);
    fireEvent.click(screen.getByRole("button", { name: /Mover el borde de A1 1,5 mm/ }));
    expect(onEditarBorde).toHaveBeenCalledWith([edicionA1]);
  });
});

describe("aberturas_cerradas como dato (§7.6)", () => {
  it("con las aberturas cerradas trae el total, la causa y los muros", () => {
    const a = parseAberturasCerradas(aberturas.False.aberturas_cerradas)!;
    expect(a.total).toBe(12);
    expect(a.vanosAbiertos).toBe(false);
    expect(a.porCausa).toEqual({ se_pidio_cerrar: 12 });
    expect(a.muros).toHaveLength(4);
    expect(aberturas.False.warnings).toContain(a.texto);
  });

  it("§7.7: cuenta aberturas (vanos), no grupos; las pedidas no cuentan como sin pedir", () => {
    const base = { total: 11, vanos_abiertos: true, por_causa: { dentro_del_muro: 11 }, muros: [], texto: "" };
    const a = parseAberturasCerradas({ ...base, aberturas: 7 })!;
    expect(a.aberturas).toBe(7);
    expect(aberturasCerradasSinPedir(a)).toBe(7);
    const pedidas = parseAberturasCerradas({ ...base, aberturas: 7, vanos_abiertos: false, por_causa: { se_pidio_cerrar: 11 } })!;
    expect(aberturasCerradasSinPedir(pedidas)).toBe(0);
    // Backend anterior (sin `aberturas`): los grupos menos los pedidos.
    const viejo = parseAberturasCerradas(base)!;
    expect(viejo.aberturas).toBeNull();
    expect(aberturasCerradasSinPedir(viejo)).toBe(11);
  });

  it("abiertas: null (ninguna); un backend anterior: undefined", () => {
    expect(parseAberturasCerradas(aberturas.None.aberturas_cerradas)).toBeNull();
    expect(parseAberturasCerradas(undefined)).toBeUndefined();
  });
});
