import { describe, it, expect, afterEach, vi } from "vitest";
import { act, render, screen, cleanup } from "@testing-library/react";
import {
  FRASE_DEMORA,
  FRASES_INSTRUCTIVO,
  FRASES_PLANCHAS,
  FRASES_POR_TAMANO,
  SEGUNDOS_DEMORA_LARGA,
  formatearPeso,
  formatearTranscurrido,
  fraseOrientativa,
  tamanoDelModelo,
} from "@/core/espera";
import EsperaProceso, { TextoEsperaEnLinea } from "@/components/EsperaProceso";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("tamanoDelModelo", () => {
  it("con superficies manda sobre el peso (modelos de la prueba de uso)", () => {
    expect(tamanoDelModelo({ superficies: 746, bytes: 5_000_000 })).toBe("chico"); // casa de dos plantas
    expect(tamanoDelModelo({ superficies: 9551 })).toBe("mediano"); // escuela
    expect(tamanoDelModelo({ superficies: 16306 })).toBe("grande"); // edificio de viviendas
  });

  it("sin procesar, por el peso del archivo", () => {
    expect(tamanoDelModelo({ bytes: 31_092 })).toBe("chico");
    expect(tamanoDelModelo({ bytes: 568_957 })).toBe("mediano");
    expect(tamanoDelModelo({ bytes: 1_021_447 })).toBe("grande");
  });

  it("sin datos no adivina", () => {
    expect(tamanoDelModelo(null)).toBeNull();
    expect(tamanoDelModelo({})).toBeNull();
    expect(tamanoDelModelo({ bytes: 0, superficies: 0 })).toBeNull();
  });
});

describe("fraseOrientativa", () => {
  it("según el tamaño, y avisa la demora cuando se pasa del tiempo habitual", () => {
    expect(fraseOrientativa("grande", 10)).toBe(FRASES_POR_TAMANO.grande);
    expect(fraseOrientativa("chico", 10, { chico: "propia" })).toBe("propia");
    expect(fraseOrientativa("chico", 60)).toBe(FRASE_DEMORA);
    expect(fraseOrientativa(null, 5)).toMatch(/según el modelo/);
  });

  it("no promete porcentajes", () => {
    for (const f of Object.values(FRASES_POR_TAMANO)) expect(f).not.toMatch(/%/);
  });
});

describe("formatos", () => {
  it("tiempo transcurrido", () => {
    expect(formatearTranscurrido(0)).toBe("0 s");
    expect(formatearTranscurrido(59.9)).toBe("59 s");
    expect(formatearTranscurrido(65)).toBe("1 min 05 s");
  });

  it("peso: KB por debajo de 1 MB, nunca 0.0 MB", () => {
    expect(formatearPeso(31_092)).toBe("31 KB");
    expect(formatearPeso(568_957)).toBe("569 KB");
    expect(formatearPeso(1_021_447)).toBe("1,0 MB");
    expect(formatearPeso(51_750_721)).toBe("52 MB");
    expect(formatearPeso(400)).toBe("400 B");
  });
});

describe("EsperaProceso", () => {
  it("muestra la etapa, cuenta el tiempo y cambia la frase si tarda de más", () => {
    vi.useFakeTimers();
    render(<EsperaProceso titulo="Procesando tu modelo" medida={{ bytes: 31_092 }} />);
    expect(screen.getByRole("status")).toHaveTextContent("Procesando tu modelo");
    expect(screen.getByTestId("espera-tiempo")).toHaveTextContent("0 s");
    expect(screen.getByTestId("espera-frase")).toHaveTextContent(FRASES_POR_TAMANO.chico);

    act(() => {
      vi.advanceTimersByTime(12_000);
    });
    expect(screen.getByTestId("espera-tiempo")).toHaveTextContent("12 s");

    act(() => {
      vi.advanceTimersByTime(40_000);
    });
    expect(screen.getByTestId("espera-frase")).toHaveTextContent(FRASE_DEMORA);
  });

  it("con `desde`, el cronómetro sigue desde el inicio real de la espera", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-21T12:00:30Z"));
    const desde = new Date("2026-12-21T12:00:00Z").getTime();
    render(<EsperaProceso titulo="x" desde={desde} frase="fija" />);
    expect(screen.getByTestId("espera-tiempo")).toHaveTextContent("30 s");
    expect(screen.getByTestId("espera-frase")).toHaveTextContent("fija");
  });

  it("en un botón: texto + tiempo", () => {
    vi.useFakeTimers();
    render(<TextoEsperaEnLinea texto="Armando planchas…" />);
    act(() => {
      vi.advanceTimersByTime(3_000);
    });
    expect(screen.getByText("Armando planchas…").parentElement).toHaveTextContent("3 s");
  });
});

describe("planchas e instructivo: frases con tiempos reales (segunda ronda)", () => {
  it("armar planchas de una casa chica no dice «unos segundos» (tarda ~35 s)", () => {
    const f = fraseOrientativa("chico", 10, FRASES_PLANCHAS, SEGUNDOS_DEMORA_LARGA);
    expect(f).not.toMatch(/unos segundos/);
    expect(f).toMatch(/medio minuto/);
    expect(fraseOrientativa("mediano", 10, FRASES_INSTRUCTIVO, SEGUNDOS_DEMORA_LARGA)).toMatch(
      /entre medio minuto y un par de minutos/,
    );
  });

  it("a los 50 s de una casa chica todavía no avisa demora (sí con la espera corta)", () => {
    expect(fraseOrientativa("chico", 50, FRASES_PLANCHAS, SEGUNDOS_DEMORA_LARGA)).not.toBe(FRASE_DEMORA);
    expect(fraseOrientativa("chico", 50)).toBe(FRASE_DEMORA);
    expect(fraseOrientativa("chico", 130, FRASES_PLANCHAS, SEGUNDOS_DEMORA_LARGA)).toBe(FRASE_DEMORA);
  });
});
