import fs from "node:fs";
import { describe, it, expect, beforeEach } from "vitest";
import {
  computeTooltipPosition,
  hasSeenReviewTour,
  markReviewTourSeen,
  anclaVisible,
  PASOS_DEL_RECORRIDO,
  pasosDelRecorrido,
  siguientePantalla,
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

describe("persistencia de primera visita", () => {
  beforeEach(() => localStorage.removeItem(REVIEW_TOUR_SEEN_KEY));

  it("no visto → visto tras marcar", () => {
    expect(hasSeenReviewTour()).toBe(false);
    markReviewTourSeen();
    expect(hasSeenReviewTour()).toBe(true);
    expect(localStorage.getItem(REVIEW_TOUR_SEEN_KEY)).toBe("1");
  });
});

describe("pasos del recorrido", () => {
  it("cada ancla y acompañante existe en el código", () => {
    const fuentes = fs
      .readdirSync("src/components", { recursive: true, encoding: "utf8" })
      .filter((f) => f.endsWith(".tsx") && !f.includes("tour/"))
      .map((f) => fs.readFileSync(`src/components/${f}`, "utf8"))
      .join("\n");
    // Las solapas de la barra arman el suyo con el id del grupo.
    const hay = (a: string) =>
      new RegExp(`data-tour=[^>\\n]*"${a}"`).test(fuentes) ||
      (a.startsWith("toolbar-") && fuentes.includes(`id: "${a.slice(8)}"`));
    const anclas = PASOS_DEL_RECORRIDO.flatMap((p) => [p.target, ...(p.companions ?? [])]);
    expect(anclas.filter((a) => !hay(a))).toEqual([]);
  });

  it("las pantallas van en orden y sin volver atrás", () => {
    const orden = PASOS_DEL_RECORRIDO.map((p) => p.pantalla).filter((p, i, l) => p !== l[i - 1]);
    expect(orden).toEqual(["armado", "modelo", "planchas"]);
  });

  it("en un modelo propio no entra planchas; en pantalla angosta no van los pasos sin lugar", () => {
    expect(pasosDelRecorrido("revision", true).some((p) => p.pantalla === "planchas")).toBe(false);
    expect(pasosDelRecorrido("completo", false).some((p) => p.soloAncha)).toBe(false);
    expect(pasosDelRecorrido("completo", true)).toHaveLength(PASOS_DEL_RECORRIDO.length);
  });

  it("saltar lleva al primer paso de la pantalla que sigue", () => {
    const pasos = PASOS_DEL_RECORRIDO;
    expect(pasos[siguientePantalla(pasos, 0)!].id).toBe("modelo");
    expect(siguientePantalla(pasos, pasos.length - 1)).toBeNull();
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
