import fs from "node:fs";
import { describe, it, expect, beforeEach } from "vitest";
import {
  computeTooltipPosition,
  anclaDelPaso,
  anclaVisible,
  marcarRecorridoVisto,
  PASOS,
  pasosDelRecorrido,
  recorridoDeLaPantalla,
  yaVioElRecorrido,
  REVIEW_TOUR_SEEN_KEY,
  unionRects,
} from "@/core/guided-tour";

const VIEWPORT = { width: 1280, height: 720 };
const CARD = { width: 300, height: 170 };

describe("computeTooltipPosition", () => {
  const target = { left: 500, top: 300, width: 200, height: 100 };

  it("ubica abajo del ancla con placement bottom", () => {
    const pos = computeTooltipPosition(target, CARD, VIEWPORT, "bottom");
    expect(pos.placement).toBe("bottom");
    expect(pos.top).toBeGreaterThan(target.top + target.height);
    // Centrada horizontalmente sobre el ancla.
    expect(pos.left).toBeCloseTo(500 + 100 - 150, 5);
  });

  it("voltea al lado opuesto cuando no entra", () => {
    // Ancla pegada al fondo: bottom no entra → top.
    const low = { left: 500, top: 640, width: 200, height: 60 };
    const pos = computeTooltipPosition(low, CARD, VIEWPORT, "bottom");
    expect(pos.placement).toBe("top");
    expect(pos.top + CARD.height).toBeLessThanOrEqual(low.top);
  });

  it("en celular, sin lugar al costado, va abajo o arriba del ancla", () => {
    const celular = { width: 390, height: 844 };
    const pos = computeTooltipPosition({ left: 0, top: 110, width: 390, height: 390 }, CARD, celular, "right");
    expect(pos.top).toBeGreaterThanOrEqual(500);
  });

  it("si el ancla ocupa todo, se apoya contra un borde y no en el medio", () => {
    const celular = { width: 390, height: 844 };
    const pos = computeTooltipPosition({ left: 0, top: 60, width: 390, height: 710 }, CARD, celular, "right");
    expect(pos.top).toBe(844 - 170 - 8);
  });

  it("clampa dentro del viewport", () => {
    const corner = { left: 0, top: 0, width: 40, height: 40 };
    const pos = computeTooltipPosition(corner, CARD, VIEWPORT, "left");
    expect(pos.left).toBeGreaterThanOrEqual(0);
    expect(pos.top).toBeGreaterThanOrEqual(0);
    expect(pos.left + CARD.width).toBeLessThanOrEqual(VIEWPORT.width);
    expect(pos.top + CARD.height).toBeLessThanOrEqual(VIEWPORT.height);
  });
});

describe("cada recorrido se ofrece una sola vez", () => {
  beforeEach(() => localStorage.clear());

  it("ver uno no da por visto el otro; el de entrada conserva la marca de siempre", () => {
    expect(yaVioElRecorrido("entrada")).toBe(false);
    marcarRecorridoVisto("entrada");
    expect(yaVioElRecorrido("entrada")).toBe(true);
    expect(localStorage.getItem(REVIEW_TOUR_SEEN_KEY)).toBe("1");
    expect(yaVioElRecorrido("herramientas")).toBe(false);
    expect(yaVioElRecorrido("planchas")).toBe(false);
  });
});

const TODOS = Object.values(PASOS).flat();
const fuentes = fs
  .readdirSync("src/components", { recursive: true, encoding: "utf8" })
  .filter((f) => f.endsWith(".tsx") && !f.includes("tour/"))
  .map((f) => fs.readFileSync(`src/components/${f}`, "utf8"))
  .join("\n");

describe("pasos del recorrido", () => {
  it("cada ancla y acompañante existe en el código", () => {
    // Las solapas de la barra arman el suyo con el id del grupo.
    const hay = (a: string) =>
      new RegExp(`data-(tour|testid)=[^>\\n]*"${a}"`).test(fuentes) ||
      (a.startsWith("toolbar-") && fuentes.includes(`id: "${a.slice(8)}"`));
    const anclas = TODOS.flatMap((p) => [p.target, ...(p.alternativa ? [p.alternativa] : []), ...(p.companions ?? [])]);
    expect(anclas.filter((a) => !hay(a))).toEqual([]);
  });

  it("lo que un cartel nombra entre «comillas» está escrito así en la pantalla", () => {
    const nombrados = TODOS.flatMap((p) => [...p.body.matchAll(/«([^»]+)»/g)].map((m) => m[1]));
    // «recorrido» es lo que se escribe en el buscador.
    const faltan = nombrados.filter((n) => n !== "recorrido" && !new RegExp(`[>"\\s]${n.replace("?", "\\?")}[<"\\s:,. {]`).test(fuentes));
    expect(faltan).toEqual([]);
  });

  it("el de entrada es corto, sigue el camino de quien corta y termina en lo que sigue", () => {
    expect(PASOS.entrada.map((p) => p.id)).toEqual(["veredicto", "primero-esto", "ver-en-3d", "paso-a-paso", "continuar"]);
    expect(PASOS.entrada.every((p) => p.pantalla === "armado")).toBe(true);
    const ultimo = PASOS.entrada[PASOS.entrada.length - 1];
    expect(ultimo.title).toMatch(/planchas y descarga/);
    expect(ultimo.body).toMatch(/Generar y descargar/);
    expect(TODOS.some((p) => /Eso es todo/.test(p.body))).toBe(false);
  });

  it("los del modo Modelo y los de Planchas van aparte, cada uno en su pantalla", () => {
    expect(PASOS.herramientas.every((p) => p.pantalla === "modelo")).toBe(true);
    expect(PASOS.planchas.every((p) => p.pantalla === "planchas")).toBe(true);
    expect(recorridoDeLaPantalla("/review", true)).toBe("entrada");
    expect(recorridoDeLaPantalla("/review", false)).toBe("herramientas");
    expect(recorridoDeLaPantalla("/nesting", false)).toBe("planchas");
    expect(recorridoDeLaPantalla("/payment", false)).toBeNull();
  });

  it("en pantalla angosta no van los pasos sin lugar", () => {
    expect(pasosDelRecorrido("herramientas", false).some((p) => p.soloAncha)).toBe(false);
    expect(pasosDelRecorrido("herramientas", true)).toHaveLength(PASOS.herramientas.length);
  });
});

describe("anclaVisible", () => {
  it("entre dos iguales elige la que se ve", () => {
    document.body.innerHTML = `<i data-tour="x" id="oculta"></i><i data-tour="x" id="visible"></i>`;
    expect(anclaVisible("x")).toBeNull();
    document.getElementById("visible")!.getBoundingClientRect = () => new DOMRect(0, 0, 10, 10);
    expect(anclaVisible("x")?.id).toBe("visible");
    document.body.innerHTML = "";
  });

  it("si lo del paso no está, señala su alternativa", () => {
    const paso = PASOS.entrada.find((p) => p.alternativa)!;
    document.body.innerHTML = `<i data-tour="${paso.alternativa}" id="otra"></i><i data-testid="${paso.target}" id="suya"></i>`;
    const ver = (id: string) => (document.getElementById(id)!.getBoundingClientRect = () => new DOMRect(0, 0, 10, 10));
    ver("otra");
    expect(anclaDelPaso(paso)?.id).toBe("otra");
    ver("suya");
    expect(anclaDelPaso(paso)?.id).toBe("suya");
    document.body.innerHTML = "";
  });
});

describe("unionRects", () => {
  const button = { left: 100, top: 20, width: 120, height: 40 };
  const ribbon = { left: 40, top: 70, width: 900, height: 44 };

  it("envuelve al ancla y al panel abierto", () => {
    expect(unionRects([button, ribbon])).toEqual({
      left: 40,
      top: 20,
      width: 900,
      height: 94,
    });
  });

  it("ignora rectángulos vacíos (panel cerrado)", () => {
    const empty = { left: 0, top: 0, width: 0, height: 0 };
    expect(unionRects([button, empty])).toEqual(button);
    expect(unionRects([empty])).toBeNull();
    expect(unionRects([])).toBeNull();
  });

  it("la tarjeta se ubica fuera del conjunto, no encima del panel", () => {
    const box = unionRects([button, ribbon])!;
    const pos = computeTooltipPosition(box, CARD, VIEWPORT, "bottom");
    expect(pos.top).toBeGreaterThanOrEqual(box.top + box.height);
  });
});

it("el recorrido de Planchas no promete bajar el instructivo", () => {
  const paso = pasosDelRecorrido("planchas", true).find((p) => p.id === "descargar")!;
  expect(paso.body).toContain("El instructivo no se baja");
});
