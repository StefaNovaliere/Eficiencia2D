import { describe, expect, it } from "vitest";
import {
  claveFaltante,
  claveInventado,
  claveNoSeCorta,
  claveProblema,
  estadoBaseDePieza,
  focoDe,
  gruposDeClave,
  mismaSeleccion,
  parseVerificacion,
  peorEstadoPieza,
  problemasSinNudo,
  titularVerificacion,
} from "@/core/verificacion";
import { explicacionVeredicto } from "@/components/VerificacionPanel";
// Reportes REALES del backend (compute_verificacion de Eficiencia2D-back, main
// 6da58af), a 1:100: dos casas de prueba y el caso `techo_un_agua_hundido_40cm`
// de modelos_raros.py.
import curva from "./fixtures/verificacion-casa-curva-100.json";
import techoHundido from "./fixtures/verificacion-techo-hundido-100.json";
// `Prueba app.obj` a 1:100, recortado: sin piezas, uniones ni dibujos de nudo.
import pruebaApp from "./fixtures/verificacion-prueba-app-100-recortado.json";
import dosPlantas from "./fixtures/verificacion-casa-dos-plantas-100.json";

// ENTREGA_FRONT §6.1 a §6.5 y CONTRATO_verificacion §2 "Estados", §2.3, §2.7, §2.8.

describe("sin_verificar (§6.3)", () => {
  const v = parseVerificacion(curva)!;

  it("se lee como un estado propio de la pieza, no como revisar ni ok", () => {
    const a27 = v.piezas.get("A25")!;
    expect(a27.estado).toBe("sin_verificar");
    expect(a27.estadoUniones).toBe("sin_verificar");
    expect(a27.estadoPropio).toBe("ok");
    expect(v.resumen.piezasSinVerificar).toBe(3);
  });

  it("nunca se pinta verde, aunque su estado propio sea ok", () => {
    for (const etiqueta of ["A12", "A25", "A27"]) {
      expect(estadoBaseDePieza(v, etiqueta, true)).toBe("sin_verificar");
      expect(estadoBaseDePieza(v, etiqueta, false)).toBe("sin_verificar");
    }
  });

  it("un estado desconocido de pieza cae en sin_verificar (gris), nunca en ok", () => {
    const raro = parseVerificacion({
      ...curva,
      piezas: { X1: { grupo: 1, categoria: "wall", estado: "algo_nuevo", uniones: 0 } },
    })!;
    expect(raro.piezas.get("X1")!.estado).toBe("sin_verificar");
  });

  it("orden de gravedad: ok < sin_verificar < revisar < no_arma", () => {
    expect(peorEstadoPieza("ok", "sin_verificar")).toBe("sin_verificar");
    expect(peorEstadoPieza("sin_verificar", "revisar")).toBe("revisar");
    expect(peorEstadoPieza("no_arma", "sin_verificar")).toBe("no_arma");
  });

  it("el titular cuenta las verificadas y aparte las sin verificar", () => {
    expect(titularVerificacion(v)).toMatch(/^29 de 32 piezas verificadas · 3 sin verificar/);
  });

  it("cada una llega como un problema sin nudo, con su acción de descartar", () => {
    const sv = problemasSinNudo(v).filter((p) => p.tipo === "sin_verificar");
    expect(sv).toHaveLength(3);
    expect(sv.every((p) => p.quien === "modelo" && p.punto !== null)).toBe(true);
    expect(sv[0].acciones.some((a) => a.tipo === "descartar" && a.aplicar?.overrides)).toBe(true);
  });
});

describe("pieza_partida (§6.4)", () => {
  const v = parseVerificacion(techoHundido)!;
  const partidas = v.problemas.filter((p) => p.tipo === "pieza_partida");

  it("llega como problema no_arma sin nudo, con la pieza partida en rojo", () => {
    expect(partidas).toHaveLength(1);
    expect(partidas[0].piezaComun).toBe("A1");
    expect(partidas[0].partes).toBe(2);
    for (const p of partidas) {
      expect(p.estado).toBe("no_arma");
      expect(p.partes).toBeGreaterThan(1);
      expect(p.piezaComun).not.toBeNull();
      expect(v.piezas.get(p.piezaComun!)!.estadoPropio).toBe("no_arma");
      expect(estadoBaseDePieza(v, p.piezaComun!, true)).toBe("no_arma");
    }
    expect(problemasSinNudo(v).filter((p) => p.tipo === "pieza_partida")).toHaveLength(1);
  });

  it("el veredicto no_arma se explica aunque no haya ninguna unión en rojo", () => {
    expect(v.veredicto).toBe("no_arma");
    expect(v.resumen.unionesNoArma).toBe(0);
    expect(explicacionVeredicto(v)).toBe("Hay una pieza que sus propias ranuras cortan en pedazos.");
  });

  it("al tocarla se ven la pieza y las que la cruzan", () => {
    const f = focoDe(v, claveProblema(partidas[0].id))!;
    expect(f.piezas).toContain(partidas[0].piezaComun);
    expect(f.piezas.length).toBeGreaterThan(1);
  });
});

describe("faltantes (§6.1, §6.2)", () => {
  const v = parseVerificacion(curva)!;

  it("lee tipo y todos los grupos", () => {
    expect(v.faltantes).toHaveLength(8);
    expect(v.faltantes.filter((f) => f.tipo === "superficie_curva")).toHaveLength(4);
    expect(v.faltantes.filter((f) => f.tipo === "superficie_descartada")).toHaveLength(1);
    expect(v.faltantes.filter((f) => f.tipo === "franja_sin_cortar")).toHaveLength(3);
    const muro = v.faltantes[0];
    expect(muro.grupos.length).toBeGreaterThan(1);
    expect(muro.grupos[0]).toBe(muro.grupo);
    expect(v.resumen.faltantes).toBe(8);
  });

  it("franja_sin_cortar (§6.7): resalta la franja y sus dos piezas", () => {
    const franja = v.faltantes.find((f) => f.tipo === "franja_sin_cortar")!;
    expect(franja.etiqueta).toBe("Entre A8 y A14");
    expect(franja.piezas).toEqual(["A14", "A8"]);
    expect(franja.anchoM).toBe(0.3);
    expect(franja.largoM).toBe(6.5);
    const f = focoDe(v, claveFaltante(franja.id))!;
    expect(f.piezas).toEqual(["A14", "A8"]);
    expect(f.gruposModelo).toEqual(franja.grupos);
    expect(f.tono).toBe("faltante");
  });

  it("al tocarlo se resaltan TODOS sus grupos del modelo", () => {
    const muro = v.faltantes[0];
    const f = focoDe(v, claveFaltante(muro.id))!;
    expect(f.gruposModelo).toEqual(muro.grupos);
    expect(f.tono).toBe("curva");
    expect(f.punto).toEqual(muro.punto);
    expect(f.piezas).toEqual([]);
    const plano = focoDe(v, claveFaltante(v.faltantes[6].id))!;
    expect(plano.tono).toBe("faltante");
  });

  it("backend anterior al 16/12: sin tipo ni grupos, se usa grupo", () => {
    const viejo = parseVerificacion({
      ...curva,
      faltantes: [{ id: 0, grupo: 189, etiqueta: "Pared #189", area_m2_edificio: 9.7, texto: "falta" }],
    })!;
    expect(viejo.faltantes[0].tipo).toBe("pieza_incompleta");
    expect(viejo.faltantes[0].grupos).toEqual([189]);
  });

  it("la selección se vuelve a encontrar en otro reporte por sus grupos", () => {
    const clave = claveFaltante(v.faltantes[2].id);
    const grupos = gruposDeClave(v, clave)!;
    const otro = parseVerificacion({ ...curva, faltantes: [...curva.faltantes].reverse() })!;
    const encontrada = mismaSeleccion(otro, "f", grupos);
    expect(focoDe(otro, encontrada)?.gruposModelo).toEqual(v.faltantes[2].grupos);
  });

  it("un listo que baja a revisar sólo por faltantes o piezas sin verificar dice por qué", () => {
    // La casa curva da "revisar" sin ningún nudo: sólo por esto.
    const v2 = parseVerificacion(curva)!;
    expect(v2.veredicto).toBe("revisar");
    expect(v2.resumen.nudos).toBe(0);
    expect(explicacionVeredicto(v2)).toBe(
      "Las uniones encajan, pero 8 partes del modelo no quedaron en ninguna pieza, 1 pieza agrega material que el modelo no tiene y 3 piezas no tienen ninguna unión medida.",
    );
  });
});

describe("no_se_cortan (§6.5)", () => {
  it("la escalera llega con sus grupos y no cambia el veredicto", () => {
    const v = parseVerificacion(dosPlantas)!;
    expect(v.veredicto).toBe("listo");
    expect(v.noSeCortan).toHaveLength(1);
    expect(v.resumen.noSeCortan).toBe(1);
    const e = v.noSeCortan[0];
    expect(e.tipo).toBe("escalera");
    expect(e.peldanos).toBe(16);
    const f = focoDe(v, claveNoSeCorta(e.id))!;
    expect(f.gruposModelo).toEqual(e.grupos);
    expect(f.tono).toBe("no_se_corta");
    expect(v.faltantes).toEqual([]);
  });

  it("backend anterior: sin las listas nuevas, vacías", () => {
    const { faltantes: _f, no_se_cortan: _n, ...viejo } = dosPlantas as Record<string, unknown>;
    const v = parseVerificacion(viejo)!;
    expect(v.faltantes).toEqual([]);
    expect(v.noSeCortan).toEqual([]);
  });
});

describe("inventado (§6.6)", () => {
  const v = parseVerificacion(curva)!;

  it("lee la lista y su cuenta", () => {
    expect(v.inventado).toHaveLength(1);
    expect(v.resumen.inventado).toBe(1);
    expect(v.inventado[0]).toMatchObject({ pieza: "B1", grupo: 1, areaM2Edificio: 0.11 });
  });

  it("al tocarlo se resalta la pieza, con la cámara en su punto", () => {
    const x = v.inventado[0];
    const f = focoDe(v, claveInventado(x.id))!;
    expect(f.piezas).toEqual(["B1"]);
    expect(f.punto).toEqual(x.punto);
    expect(f.gruposModelo).toEqual([]);
  });

  it("se vuelve a encontrar en otro reporte por su grupo", () => {
    const grupos = gruposDeClave(v, claveInventado(0))!;
    expect(grupos).toEqual([1]);
    const otro = parseVerificacion({ ...curva, inventado: [{ ...curva.inventado[0], id: 7, pieza: "B9" }] })!;
    expect(mismaSeleccion(otro, "i", grupos)).toBe(claveInventado(7));
  });
});

describe("quien: motor y valores desconocidos (§6.9)", () => {
  const v = parseVerificacion(pruebaApp)!;

  it("lee los nudos motor y su cuenta, sin convertirlos en modelo", () => {
    expect(v.resumen.nudosPorQuien).toMatchObject({ decidir: 0, escala: 3, modelo: 0, motor: 4 });
    const motor = v.nudos.filter((n) => n.quien === "motor");
    expect(motor).toHaveLength(4);
    expect(motor.every((n) => n.quienTexto.startsWith("No pudimos resolver"))).toBe(true);
    // No se ofrece corregir el modelo.
    expect(motor.flatMap((n) => n.acciones).some((a) => a.tipo === "revisar_modelo")).toBe(false);
  });

  it("un valor de quien que el front no conoce se conserva", () => {
    const raro = parseVerificacion({
      ...pruebaApp,
      nudos: pruebaApp.nudos.map((n, i) => (i === 0 ? { ...n, quien: "nuevo_valor" } : n)),
    })!;
    expect(raro.nudos[0].quien).toBe("nuevo_valor");
  });

  it("un nudo sin quien va al motor, no al modelo", () => {
    const { quien: _q, ...sinQuien } = pruebaApp.nudos[0];
    const raro = parseVerificacion({ ...pruebaApp, nudos: [sinQuien] })!;
    expect(raro.nudos[0].quien).toBe("motor");
  });
});
