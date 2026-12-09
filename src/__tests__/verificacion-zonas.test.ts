import { describe, expect, it } from "vitest";
import {
  estadoBaseDePieza,
  parseVerificacion,
  pintaPorZonas,
  zonasParaPintar,
} from "@/core/verificacion";
import { prismaDeZona } from "@/core/zonas-3d";
// Respuesta REAL del backend actual, que todavía no manda zonas.
import real from "./fixtures/verificacion-v2-demo.json";

// CONTRATO_verificacion §2.1, §2.5.1 y §10: pintar el LUGAR del problema y no
// la pieza entera. El backend con estos campos todavía no está publicado: los
// datos de acá siguen los ejemplos del contrato.

const zonaB4 = {
  pieza: "B4",
  grupo: 2701,
  normal: [0.0, 1.0, 0.0],
  poligono: [
    [528.69, 3.14, -12.3],
    [529.97, 3.14, -12.3],
    [529.97, 3.14, -12.0],
    [528.69, 3.14, -12.0],
  ],
};
const zonaA264 = {
  pieza: "A264",
  grupo: 2696,
  normal: [1.0, 0.0, 0.0],
  poligono: [
    [529.0, 3.0, -12.3],
    [529.0, 4.0, -12.3],
    [529.0, 4.0, -12.0],
  ],
};

function conZonas() {
  return {
    ...real,
    piezas: {
      // Una losa con muchas uniones y una mala: su estado propio es ok.
      B4: {
        grupo: 2701, categoria: "floor", estado: "no_arma", uniones: 76, problemas: 1,
        terminaciones: 0, estado_propio: "ok", estado_uniones: "no_arma",
        uniones_con_problema: [12],
      },
      A264: {
        grupo: 2696, categoria: "wall", estado: "no_arma", uniones: 4, problemas: 2,
        terminaciones: 0, estado_propio: "revisar", estado_uniones: "no_arma",
        uniones_con_problema: [12, 40],
      },
      A1: {
        grupo: 1, categoria: "wall", estado: "ok", uniones: 2, problemas: 0,
        terminaciones: 0, estado_propio: "ok", estado_uniones: "ok", uniones_con_problema: [],
      },
    },
    uniones: [
      {
        id: 12, pieza_a: "B4", pieza_b: "A264", grupo_a: 2701, grupo_b: 2696,
        tipo: "choque", estado: "no_arma", terminacion: false, quien: "modelo", nudo: 7,
        medida_mm: 1.2, medida_cm_edificio: 12, largo_m: 1.28,
        zonas: [zonaB4, zonaA264],
      },
      {
        id: 40, pieza_a: "A264", pieza_b: "A1", grupo_a: 2696, grupo_b: 1,
        tipo: "luz", estado: "revisar", terminacion: false, quien: "decidir", nudo: null,
        medida_mm: 0.4, medida_cm_edificio: 4, largo_m: 2,
        zonas: [{ ...zonaA264, poligono: [[530, 3, -12], [530, 4, -12], [530, 4, -11]] }],
      },
      {
        id: 41, pieza_a: "A1", pieza_b: "B4", grupo_a: 1, grupo_b: 2701,
        tipo: "encaja", estado: "ok", terminacion: false, quien: null, nudo: null, zonas: [],
      },
    ],
  };
}

describe("lectura de los campos nuevos", () => {
  const v = parseVerificacion(conZonas())!;

  it("pieza: estado propio, de sus uniones y cuáles tienen problema", () => {
    expect(v.piezas.get("A264")).toMatchObject({
      estado: "no_arma",
      estadoPropio: "revisar",
      estadoUniones: "no_arma",
      unionesConProblema: [12, 40],
    });
  });

  it("unión: su nudo y sus zonas, con los puntos [x, y, z] del contrato", () => {
    const u = v.uniones.get(12)!;
    expect(u.nudo).toBe(7);
    expect(u.zonas).toHaveLength(2);
    expect(u.zonas[0]).toEqual({
      pieza: "B4",
      grupo: 2701,
      normal: { x: 0, y: 1, z: 0 },
      poligono: [
        { x: 528.69, y: 3.14, z: -12.3 },
        { x: 529.97, y: 3.14, z: -12.3 },
        { x: 529.97, y: 3.14, z: -12.0 },
        { x: 528.69, y: 3.14, z: -12.0 },
      ],
    });
    expect(v.uniones.get(40)!.nudo).toBeNull();
  });

  it("una zona sin superficie (menos de tres puntos o sin normal) se descarta", () => {
    const raro = conZonas();
    raro.uniones[0].zonas = [
      { ...zonaB4, poligono: zonaB4.poligono.slice(0, 2) },
      { ...zonaB4, normal: null as unknown as number[] },
    ];
    expect(parseVerificacion(raro)!.uniones.get(12)!.zonas).toEqual([]);
  });

  it("un backend anterior deja los campos vacíos, sin inventar estados", () => {
    const viejo = parseVerificacion(real)!;
    for (const p of viejo.piezas.values()) {
      expect(p.estadoPropio).toBeNull();
      expect(p.estadoUniones).toBeNull();
      expect(p.unionesConProblema).toEqual([]);
    }
    for (const u of viejo.uniones.values()) expect(u.zonas).toEqual([]);
  });
});

describe("qué color lleva cada pieza (§10)", () => {
  it("con zonas, la pieza va con su estado propio: la losa no sale entera en rojo", () => {
    const v = parseVerificacion(conZonas())!;
    expect(pintaPorZonas(v)).toBe(true);
    expect(estadoBaseDePieza(v, "B4")).toBe("ok");
    expect(estadoBaseDePieza(v, "A264")).toBe("revisar");
  });

  it("sin zonas (backend anterior), la pieza entera como antes", () => {
    const v = parseVerificacion(real)!;
    expect(pintaPorZonas(v)).toBe(false);
    const [etiqueta, p] = [...v.piezas].find(([, x]) => x.estado === "no_arma")!;
    expect(estadoBaseDePieza(v, etiqueta)).toBe(p.estado);
  });

  it("una pieza que no está en la verificación no se pinta", () => {
    expect(estadoBaseDePieza(parseVerificacion(conZonas())!, "Z99")).toBeNull();
  });
});

describe("qué zonas se dibujan", () => {
  const v = parseVerificacion(conZonas())!;

  it("cada pieza lleva las zonas de sus uniones con problema que caen sobre ella, con el color de la unión", () => {
    const zs = zonasParaPintar(v);
    expect(zs.map((z) => [z.pieza, z.union, z.estado, z.nudo])).toEqual([
      ["B4", 12, "no_arma", 7],
      ["A264", 12, "no_arma", 7],
      ["A264", 40, "revisar", null],
    ]);
    // Las claves no se repiten: son las `key` de React.
    expect(new Set(zs.map((z) => z.clave)).size).toBe(zs.length);
  });

  it("sólo las de las piezas que se ven", () => {
    expect(zonasParaPintar(v, { piezas: new Set(["B4"]) }).map((z) => z.pieza)).toEqual(["B4"]);
  });

  it("con un lugar abierto, sólo las de sus uniones", () => {
    expect(zonasParaPintar(v, { uniones: new Set([40]) }).map((z) => z.union)).toEqual([40]);
  });
});

describe("prisma de una zona", () => {
  const rect = [
    { x: 0, y: 0, z: 0 },
    { x: 2, y: 0, z: 0 },
    { x: 2, y: 1, z: 0 },
    { x: 0, y: 1, z: 0 },
  ];

  it("extruye el polígono un poco más que la placa, centrado en el plano medio", () => {
    const pos = prismaDeZona(rect, { x: 0, y: 0, z: 1 }, 0.3);
    // 2 tapas × 2 triángulos + 4 costados × 2 triángulos.
    expect(pos.length / 9).toBe(12);
    const zs = pos.filter((_, i) => i % 3 === 2);
    expect(Math.max(...zs)).toBeCloseTo(0.162, 6);
    expect(Math.min(...zs)).toBeCloseTo(-0.162, 6);
    const xs = pos.filter((_, i) => i % 3 === 0);
    expect([Math.min(...xs), Math.max(...xs)]).toEqual([0, 2]);
  });

  it("funciona en un plano inclinado, con cualquier sentido de giro", () => {
    const n = { x: 0, y: Math.SQRT1_2, z: Math.SQRT1_2 };
    const inclinado = [
      { x: 0, y: 0, z: 0 },
      { x: 0, y: 1, z: -1 },
      { x: 1, y: 1, z: -1 },
      { x: 1, y: 0, z: 0 },
    ];
    expect(prismaDeZona(inclinado, n, 0.3).length / 9).toBe(12);
    expect(prismaDeZona([...inclinado].reverse(), n, 0.3).length / 9).toBe(12);
  });

  it("nada que dibujar si no hay superficie", () => {
    expect(prismaDeZona(rect.slice(0, 2), { x: 0, y: 0, z: 1 }, 0.3)).toEqual([]);
    expect(prismaDeZona(rect, { x: 0, y: 0, z: 0 }, 0.3)).toEqual([]);
    expect(prismaDeZona([rect[0], rect[0], rect[0]], { x: 0, y: 0, z: 1 }, 0.3)).toEqual([]);
  });
});
