import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import ProbetaCard from "@/components/ProbetaCard";
import { claseDe, explicacionDeElemento, nombreDeElemento, parseElementos } from "@/core/operaciones";
import { agruparCambios, elementosDelTipo, pluralDeTipo } from "@/core/plancha-edicion";
import { entraEnPlancha, margenDe, planchaComunParaQueEntren } from "@/core/planchas-corte";
import type { NestingSheet } from "@/core/sheet-nester";

// Datos nuevos del backend (todavía no en el servidor compartido): el front
// tiene que andar igual sin ellos.

afterEach(cleanup);

describe("planchas: la clase de cada elemento", () => {
  const crudos = [
    { id: "contorno", tipo: "contorno", clase: "contorno", operacion: "cortar", por_defecto: "cortar", permitidas: ["cortar", "omitir"] },
    { id: "abertura@1,1", tipo: "abertura", clase: "vano", operacion: "cortar", por_defecto: "cortar", permitidas: ["cortar", "marcar", "omitir"] },
    { id: "abertura@2,2", tipo: "abertura", clase: "vano", operacion: "cortar", por_defecto: "cortar", permitidas: ["cortar", "marcar", "omitir"] },
    { id: "abertura@3,3", tipo: "abertura", clase: "hueco", operacion: "marcar", por_defecto: "cortar", permitidas: ["cortar", "marcar", "omitir"] },
    { id: "abertura@4,4", tipo: "abertura", clase: "ranura", operacion: "cortar", por_defecto: "cortar", permitidas: ["cortar", "marcar", "omitir"] },
  ];

  it("se nombra por clase; sin clase, como antes (por tipo)", () => {
    const els = parseElementos(crudos);
    expect(els.map((e) => e.clase)).toEqual(["contorno", "vano", "vano", "hueco", "ranura"]);
    expect(nombreDeElemento(els[1])).toBe("Abertura del modelo (ventana, puerta o paso)");
    expect(nombreDeElemento(els[3])).toBe("Hueco");
    expect(explicacionDeElemento(els[3])).toMatch(/No es del modelo: lo dejó el recorte o un corte tuyo/);
    expect(nombreDeElemento(els[4])).toBe("Ranura de encastre");
    const viejo = parseElementos([{ id: "abertura@1,1", tipo: "abertura", operacion: "cortar" }])[0];
    expect(viejo.clase).toBeNull();
    expect(claseDe(viejo)).toBe("abertura");
    expect(nombreDeElemento(viejo)).toBe("Abertura (ventana o puerta)");
    expect(pluralDeTipo("hueco", 2)).toBe("huecos");
  });

  it("«Todas las aberturas de…» toma sólo los vanos cuando viene la clase", () => {
    const sheets = [
      {
        index: 0,
        utilization: 0.5,
        panels: [
          {
            panel: { id: "A1", category: "wall", widthM: 0.3, heightM: 0.2, groupId: 7, edges: [], elementos: parseElementos(crudos) },
            x: 0,
            y: 0,
            rotated: false,
            effectiveW: 0.3,
            effectiveH: 0.2,
          },
        ],
      },
    ] as unknown as NestingSheet[];
    expect(elementosDelTipo(sheets, "vano", { pieza: "A1" }).map((e) => e.elemento)).toEqual([
      "abertura@1,1",
      "abertura@2,2",
    ]);
    // El hueco cambiado figura en la lista como hueco, no como abertura.
    const grupos = agruparCambios(sheets, [
      { pieza: "A1", grupo: 7, elemento: { id: "abertura@3,3", tipo: "abertura", clase: "hueco" }, operacion: "marcar", porDefecto: "cortar" },
    ]);
    expect(grupos[0].tipo).toBe("hueco");
  });
});

describe("planchas: margen de la plancha (config.margen_m)", () => {
  it("el área útil es la plancha menos dos márgenes; sin el dato, margen 0", () => {
    const pieza = { widthM: 0.598, heightM: 0.3 };
    expect(entraEnPlancha(pieza, { widthM: 0.6, heightM: 0.4 })).toBe(true);
    expect(entraEnPlancha(pieza, { widthM: 0.6, heightM: 0.4, margenM: 0.003 })).toBe(false);
    expect(margenDe({})).toBe(0);
    expect(margenDe({ margenM: 0.003 })).toBe(0.003);
  });

  it("la plancha sugerida cuenta el margen", () => {
    const pieza = { widthM: 0.598, heightM: 0.3 };
    expect(planchaComunParaQueEntren([pieza])).toEqual({ widthM: 0.6, heightM: 0.4 });
    expect(planchaComunParaQueEntren([pieza], 0.003)).toEqual({ widthM: 0.9, heightM: 0.6 });
  });
});

describe("probeta", () => {
  it("dice el tamaño nuevo, 12,6 × 8,6 cm", () => {
    render(<ProbetaCard />);
    expect(document.body.textContent).toMatch(/12,6 × 8,6 cm/);
    expect(document.body.textContent).not.toMatch(/12 × 8 cm/);
    expect(screen).toBeTruthy();
  });
});
