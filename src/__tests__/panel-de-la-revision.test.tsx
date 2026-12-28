// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import VerificacionPanel, { piezasQueSaca } from "@/components/VerificacionPanel";
import PreguntaCortar from "@/components/PreguntaCortar";
import { loImportante } from "@/core/lo-importante";
import { avisosMenores, huecosSinRepetir } from "@/core/cuentas-del-reporte";
import { marcasContadas, marcaDeAviso, paraRevisarEnTexto, veredictoUnico } from "@/core/revision-resumen";
import { claveHueco, claveNudo, parseAberturasCerradas, parseVerificacion, type FocoVerificacion } from "@/core/verificacion";
import pruebaApp from "./fixtures/verificacion-prueba-app-100-recortado.json";
import curva from "./fixtures/verificacion-casa-curva-100.json";
import entrega from "./fixtures/verificacion-casa-entrega-50.json";
import dosPlantas from "./fixtures/verificacion-casa-dos-plantas-100.json";
import rechazada from "./fixtures/verificacion-err-casa-3-fallas-50-edicion-rechazada.json";

// Tercera prueba de uso (LISTA_DE_ARREGLOS: B3, B4, B5, B7, C1, C2, C5, C6, D5 y F).

vi.mock("@/components/InteractiveAssemblyViewer", () => ({
  default: (p: { problemaActivo: FocoVerificacion | null; onElegirPieza: (id: string) => void; accionDePieza?: { texto: string } }) => (
    <div data-testid="visor" data-foco={p.problemaActivo?.piezas.join(",") ?? ""} data-titulo={p.problemaActivo?.titulo ?? ""}>
      <button onClick={() => p.onElegirPieza("A2")}>tocar A2 en el 3D</button>
      {p.accionDePieza && <span>al lado de la pieza: {p.accionDePieza.texto}</span>}
    </div>
  ),
}));
const proyecto = vi.hoisted(() => ({ actual: {} as Record<string, unknown> }));
vi.mock("@/context/ProjectContext", () => ({ useProjectContext: () => proyecto.actual }));
import AssemblyWindow, { type AssemblyWindowProps } from "@/components/AssemblyWindow";

afterEach(cleanup);
beforeEach(() => window.localStorage.clear());

const P0 = { x: 0, y: 0, z: 0 };
const pieza = (grupo: number, categoria = "wall") => ({ grupo, categoria, estado: "revisar", uniones: 1, problemas: 0, objetos: [`Muro_${grupo}`] });
const aviso = (id: number, extra: object = {}) => ({
  id, tipo: "embebido", gravedad: "aviso", estado: "revisar", objetos: [`FRAME_${id}`], grupos: [id], piezas: [], punto: P0,
  titulo: `FRAME_${id} queda adentro de GLASS`, texto: "Marco.", ...extra,
});
const nudo = (id: number, extra: object = {}) => ({
  id, estado: "revisar", quien: "decidir", quien_texto: "Se puede cerrar.", titulo: "A2 · B1: se pisan (0,3 mm)", tipos: ["choque"],
  piezas: ["A2", "B1"], grupos: [2, 11], punto: P0, uniones: [], problemas: [], peor_mm: 0.32, peor_cm_edificio: 3.2, ...extra,
  acciones: [
    { tipo: "acortar_borde", id: "x1", etiqueta: "Acortar A2 0,3 mm hasta la cara de B1", aplicar: { correcciones_de_borde: [{ grupo: 2, contra: 11, hasta: "no_pisar" }] } },
    { tipo: "descartar", id: "x2", etiqueta: "No cortar A2", aplicar: { overrides: { "2": "discard" } } },
    { tipo: "descartar", id: "x3", etiqueta: "No cortar B1 (resuelve las 3 de una vez)", aplicar: { overrides: { "11": "discard" } } },
  ],
});
const cerrar = {
  tipo: "cerrar_huecos", etiqueta: "Cerrar 2 huecos de una vez", texto: "Si esa separación es a propósito, no lo uses.", cantidad: 2,
  aviso: "A4 crece hasta 6 cm.", aplicar: { correcciones_de_borde: [{ grupo: 4, contra: 11, hasta: "tocar" }] },
};
const hueco = (id: number, g: number) => ({
  id, piezas: [`A${g}`, "B1"], grupos: [g, 11], medida_mm: 0.59, medida_cm_edificio: 5.9, largo_cm_edificio: 100, punto: P0, texto: "Quedan separadas.", pregunta: "¿Es a propósito?",
});
/** Como `hus_nr2`: de todo un poco, y nada en la lista de «pisos y paredes grandes». */
const crudo = (extra: object = {}) => ({
  version: 2, escala: 100, espesor_placa_mm: 3, veredicto: "revisar",
  resumen: { piezas: 5, uniones: 81, uniones_ok: 77, uniones_revisar: 4, uniones_no_arma: 0 },
  piezas: { A2: pieza(2), A4: pieza(4), A5: pieza(5), A6: pieza(6), B1: pieza(11, "floor") },
  nudos: [nudo(0)], uniones: [],
  problemas: [{ id: 0, tipo: "pieza_en_pedazos", estado: "revisar", quien: "motor", titulo: "A5 sale en 2 pedazos", piezas: ["A5"], grupos: [5], partes: 2, punto: P0 }],
  terminaciones: [{ id: 0, tipo: "sin_cubrir", estado: "ok", titulo: "A4 y B1 se tocan de canto", piezas: ["A4", "B1"], grupos: [4, 11], punto: P0 }],
  huecos: [hueco(0, 4), hueco(1, 5)], cerrar_huecos: cerrar,
  faltantes: Array.from({ length: 9 }, (_, i) => ({ id: i, tipo: "superficie_descartada", grupos: [50 + i], etiqueta: `Vertical #${i}`, area_m2_edificio: 1.35, texto: `Vertical #${i}`, punto: P0 })),
  inventado: [{ id: 0, pieza: "A4", grupo: 4, area_m2_edificio: 0.2, texto: "A4 ocupa 0,2 m² de más", punto: P0 }],
  curvados: [{ pieza: "A6", grupo: 6, metodo: "kerf", texto: "A6 va curvada." }],
  sin_medir: [{ parte: "huecos", texto: "No pudimos medir todos los huecos." }],
  correcciones_de_borde: [{ grupo: 2, contra: 11, hasta: "no_pisar", aplicada: false, pieza: "A2", pieza_contra: "B1", texto: "No se aplicó la corrección de A2." }],
  avisos_del_modelo: [...Array.from({ length: 11 }, (_, i) => aviso(i)), aviso(20, { comprobado: false, titulo: "Puede que a Muro le falte una cara" })],
  no_se_cortan: [
    ...Array.from({ length: 6 }, (_, i) => ({ id: i, tipo: "escalera", grupos: [70 + i], peldanos: 15, texto: `Escalera ${i}: no se corta, la placa es más gruesa que el escalón.`, punto: P0 })),
    { id: 6, tipo: "columnas", cantidad: 8, grupos: [80], texto: "8 columnas: van con una varilla.", punto: P0, puntos: [P0] },
    { id: 7, tipo: "acetato", cantidad: 4, grupos: [81], texto: "4 vidrios van en ACETATO.", punto: P0 },
    { id: 8, tipo: "sacadas", cantidad: 2, grupos: [90, 91], texto: "Sacaste 2 piezas: no se cortan.", punto: P0 },
  ],
  ...extra,
});
const leer = (extra: object = {}) => parseVerificacion(crudo(extra))!;
const vacio = {
  nudos: [], problemas: [], huecos: [], cerrar_huecos: null, faltantes: [], inventado: [], curvados: [], sin_medir: [], correcciones_de_borde: [], no_se_cortan: [], terminaciones: [], avisos_del_modelo: [],
};

describe("«Primero, esto» completo (B4, B5)", () => {
  it("un renglón por tema, sin tope, del que más cambia la maqueta al que menos", () => {
    const filas = loImportante(leer());
    expect(filas.map((f) => f.tipo)).toEqual([
      "sin_medir", "parte", "en_pedazos", "no_se_corta", "sacadas", "sin_aplicar", "inventado", "juego", "huecos", "curvado",
    ]);
    const titulo = (t: string) => filas.find((f) => f.tipo === t)!.titulo;
    expect(titulo("parte")).toBe("Faltan 9 partes del modelo, unos 12 m²");
    expect(titulo("no_se_corta")).toBe("No se cortan 6 escaleras y 8 columnas");
    expect(titulo("sacadas")).toBe("Sacaste 2 partes del modelo: no se cortan");
    expect(titulo("inventado")).toBe("1 pieza tiene material que tu modelo no tiene");
    expect(titulo("huecos")).toBe("Quedan 2 huecos, el más grande de 0,59 mm en la maqueta");
    expect(filas.find((f) => f.tipo === "huecos")!.accion?.etiqueta).toBe("Cerrar 2 huecos de una vez");
    // El motivo lo da el servidor; el acetato va en su archivo y no es algo que falte.
    expect(filas.find((f) => f.tipo === "no_se_corta")!.detalle).toContain("8 columnas: van con una varilla.");
    expect(JSON.stringify(filas)).not.toMatch(/ACETATO/);
  });

  it("los avisos del modelo que no impiden y los de terminación no están: son los menores", () => {
    const v = leer();
    expect(avisosMenores(v)).toEqual({ modelo: 12, terminacion: 1 });
    expect(JSON.stringify(loImportante(v))).not.toMatch(/FRAME|Puede que|de canto/);
  });

  it.each([["Prueba app", pruebaApp], ["curva", curva], ["entrega", entrega], ["dos plantas", dosPlantas], ["rechazada", rechazada.verificacion]])(
    "%s: todo lo que el reporte trae para mirar está en un renglón o entre los menores",
    (_n, x) => {
      const v = parseVerificacion(x)!;
      const lugares = new Set(loImportante(v).flatMap((f) => f.lugares));
      const citados = new Set(v.nudos.flatMap((n) => n.problemas));
      for (const n of v.nudos) expect(lugares).toContain(claveNudo(n.id));
      for (const p of v.problemas) if (!citados.has(p.id)) expect(lugares).toContain(`p:${p.id}`);
      for (const h of huecosSinRepetir(v)) expect(lugares).toContain(claveHueco(h.id));
      for (const i of v.inventado) expect(lugares).toContain(`i:${i.id}`);
      for (const f of v.faltantes) expect(lugares.has(`f:${f.id}`) || v.loQueFalta.some((q) => q.faltantes.includes(f.id))).toBe(true);
      for (const s of v.noSeCortan) if (s.tipo !== "acetato") expect(lugares).toContain(`s:${s.id}`);
    },
  );

  it("una ventana tapada sin pedirlo dice cuál es y lleva a su pared (B5)", () => {
    const aberturasCerradas = parseAberturasCerradas({
      total: 1, aberturas: 1, vanos_abiertos: true, por_causa: { dentro_del_muro: 1 }, texto: "x",
      muros: [{ grupo: 4, nombre: "Pared Vertical - Norte #924", cantidad: 1 }],
    });
    const f = loImportante(leer(vacio), { aberturasCerradas })[0];
    expect(f).toMatchObject({
      tipo: "abertura", titulo: "1 abertura sale cerrada sin que lo pidieras", lugares: ["pz:A4"],
      detalle: ["En A4 · Pared Vertical - Norte #924"],
    });
    expect(f.queHacer).toMatch(/sacá del modelo 3D lo que tiene adentro/);
    // Si las pidió cerradas, no es un aviso.
    const pedidas = parseAberturasCerradas({ total: 3, aberturas: 3, vanos_abiertos: false, por_causa: { se_pidio_cerrar: 3 }, muros: [] });
    expect(loImportante(leer(vacio), { aberturasCerradas: pedidas })).toEqual([]);
  });

  it("«Sacaste N»: son piezas sólo si todas tenían código; si no, partes del modelo", () => {
    // 61 lamas de tres partes cada una y 15 partes sueltas: decía «Sacaste 198 piezas».
    const grupos = Array.from({ length: 198 }, (_, i) => i);
    const v = leer({ ...vacio, no_se_cortan: [{ id: 0, tipo: "sacadas", cantidad: 198, grupos, texto: "Sacaste 198 piezas: no se cortan.", punto: P0 }] });
    const codigo = (g: number) => (g < 61 ? `A${g + 1}` : null);
    const f = loImportante(v, { codigoDeSacada: codigo })[0];
    expect(f.titulo).toBe("Sacaste 198 partes del modelo: no se cortan");
    expect(f.detalle).toHaveLength(1);
    expect(f.detalle![0]).toMatch(/^Entre ellas, 61 piezas: A1, A2, .* y A61$/);
    expect(f.recuperar).toHaveLength(198);
    // Ni al tocar «Ver», ni en la lista de abajo, ni en la hoja impresa.
    expect(v.noSeCortan[0].texto).toMatch(/^Sacaste 198 partes del modelo/);
    expect(loImportante(v)[0]).toMatchObject({ titulo: "Sacaste 198 partes del modelo: no se cortan", detalle: undefined });
    const dos = leer({ ...vacio, no_se_cortan: [{ id: 0, tipo: "sacadas", cantidad: 2, grupos: [5, 6], punto: P0 }] });
    expect(loImportante(dos, { codigoDeSacada: codigo })[0]).toMatchObject({ titulo: "Sacaste 2 piezas: no se cortan", detalle: ["A6 y A7"] });
    // El nombre que tiene en el modelo no es un código: no la vuelve una pieza.
    expect(loImportante(dos, { nombreEnElModelo: (g) => `Lama #${g}` })[0]).toMatchObject({
      titulo: "Sacaste 2 partes del modelo: no se cortan", detalle: ["En tu modelo: Lama #5 y Lama #6"],
    });
  });

  it("la hoja impresa también dice lo que no se corta y lo que se sacó", () => {
    const textos = paraRevisarEnTexto(leer()).map((r) => r.texto);
    expect(textos).toContain("8 columnas: van con una varilla.");
    expect(textos.join()).toContain("Sacaste 2 partes del modelo: no se cortan.");
    expect(textos.join()).not.toMatch(/ACETATO/);
  });
});

describe("la frase de arriba (C1, C2)", () => {
  it("con renglones: sin número, y los menores aparte", () => {
    const u = veredictoUnico(leer());
    expect(u).toMatchObject({ nivel: "mirar", frase: "Arma. Revisá esto antes de cortar: nada de lo que medimos impide armar.", renglones: 10, menores: 13 });
    render(<VerificacionPanel verificacion={leer()} />);
    const arriba = document.querySelector('[data-tour="armado-veredicto"]')!;
    expect(screen.getByTestId("lo-importante").textContent).toMatch(/^Primero, estoAdemás hay 13 avisos menores, más abajo\./);
    expect(arriba.textContent).not.toMatch(/podés cortar|cosas para mirar/i);
  });

  it("sólo menores: los cuenta en la frase, y nunca dice «podés cortar»", () => {
    const u = veredictoUnico(leer({ ...vacio, avisos_del_modelo: [aviso(0), aviso(1)] }));
    expect(u).toMatchObject({ nivel: "mirar", frase: "Arma. Quedan 2 avisos menores para mirar", renglones: 0, menores: 2 });
    expect(veredictoUnico(leer({ ...vacio, avisos_del_modelo: [aviso(0)] })).frase).toBe("Arma. Queda 1 aviso menor para mirar");
    // `revisar` sin motivo a la vista: tampoco se suaviza.
    expect(veredictoUnico(leer(vacio)).frase).toBe("Arma, pero hay algo para mirar antes de cortar");
  });

  it("listo y no_arma dicen lo de siempre, y lo que no se corta va igual a la vista", () => {
    const listo = leer({ ...vacio, veredicto: "listo", no_se_cortan: [{ id: 0, tipo: "escalera", grupos: [1], texto: "Escalera: no se corta." }] });
    expect(veredictoUnico(listo).frase).toBe("Arma: podés cortar");
    render(<VerificacionPanel verificacion={listo} />);
    const caja = screen.getByTestId("lo-importante");
    expect(caja.textContent).toMatch(/^Para tener en cuenta.*No se corta 1 escalera/);
    fireEvent.click(within(caja).getByRole("button", { name: "Ver cuáles" }));
    expect(caja.textContent).toMatch(/Escalera: no se corta\./);
    expect(veredictoUnico(leer({ veredicto: "no_arma", nudos: [nudo(0, { estado: "no_arma" })] })).frase).toBe("Todavía no arma: 1 unión para resolver");
  });
});

describe("sacar una pieza no es un arreglo (B3)", () => {
  const efectos = {
    listo: true, calculadas: 3, total: 3, sinSesion: false,
    efectos: new Map(["x1", "x2", "x3"].map((id) => [id, { resultado: "mejora" as const, esteLugar: "resuelto" as const, texto: `Resuelve este lugar ${id}` }])),
  };
  it("va aparte, sin verde, dice lo que hace y manda lo mismo de siempre", () => {
    const aplicar = vi.fn();
    render(<VerificacionPanel verificacion={leer()} seleccion="n:0" onAplicar={aplicar} efectos={efectos}
      datosDePieza={(e) => ({ medida: e === "B1" ? "18 × 9 cm" : "5 × 2 cm", pisoOTecho: e === "B1" })} />);
    expect(screen.getByText("Resuelve este lugar x1").className).toMatch(/text-success/);
    expect(screen.queryByText(/Resuelve este lugar x[23]/)).toBeNull();
    expect(screen.queryByText(/^No cortar/)).toBeNull();
    const aparte = within(screen.getByTestId("sacar-pieza"));
    expect(aparte.queryByText(/Acortar/)).toBeNull();
    const chica = aparte.getByRole("button", { name: "Sacar A2 de la maqueta (queda sin esa pieza)" });
    const techo = aparte.getByRole("button", { name: "Sacar B1 de la maqueta (queda sin esa pieza)" });
    expect(screen.getByTestId("sacar-pieza").innerHTML).not.toMatch(/success|btn-primary/);
    // La grande se nota más, no menos.
    expect(techo.className).toMatch(/btn-error/);
    expect(chica.className).not.toMatch(/btn-error/);
    expect(aparte.getByText("Ojo: es un piso o un techo, de 18 × 9 cm en la maqueta.")).toBeTruthy();
    fireEvent.click(chica);
    expect(aplicar.mock.calls[0][0].aplicar).toEqual({ overrides: { "2": "discard" } });
    expect(aplicar.mock.calls[0].slice(1)).toEqual([claveNudo(0), 1]);
  });

  it("reclasificar una pieza no es sacarla", () => {
    expect(piezasQueSaca({ tipo: "x", etiqueta: "", aplicar: { overrides: { "3": "floor" } } })).toBeNull();
  });
});

describe("grupos y medidas (B7, C5)", () => {
  it("la etiqueta del grupo dice lo que tiene adentro, y lo que es para mirar no va con los errores", () => {
    const v = leer({ avisos_del_modelo: [aviso(0), aviso(1, { tipo: "abierto", gravedad: "impide", titulo: "A Agrupar le faltan caras" })] });
    expect(marcasContadas(v.avisosDelModelo.map(marcaDeAviso)).map((m) => m.texto)).toEqual(["1 para corregir", "1 para mirar"]);
    render(<VerificacionPanel verificacion={v} />);
    const grupo = screen.getByLabelText("Errores del modelo 3D");
    expect(within(grupo).getAllByRole("button")[0].textContent).toMatch(/\(1\)Corregir antes de cortar/);
    expect(grupo.textContent).not.toMatch(/no impide armar/);
    // Y lo que falta de la maqueta no se rotula «no impide armar» (B4).
    expect(screen.getByText(/Partes del modelo que no quedaron/).closest("section")!.textContent).toMatch(/Falta en la maqueta/);
  });

  it("primero los milímetros de la maqueta", () => {
    render(<VerificacionPanel verificacion={leer({ avisos_del_modelo: [aviso(0, { titulo: "Muro_Oeste no llega a Muro_Sur: le faltan 1,5 cm", medida_m: 0.015 })] })} />);
    screen.getAllByRole("button", { expanded: false }).forEach((b) => fireEvent.click(b));
    expect(screen.getByText("A4 · B1: hueco de 0,59 mm en la maqueta (5,9 cm del edificio)")).toBeTruthy();
    expect(screen.queryByText(/hueco de 6 cm/)).toBeNull();
    // El título del modelo viene armado: no se toca, y la de la maqueta va al lado con el mismo peso.
    const enMaqueta = screen.getByText("1,5 cm son 0,15 mm en la maqueta");
    expect(enMaqueta.parentElement!.textContent).toMatch(/^Muro_Oeste no llega a Muro_Sur: le faltan 1,5 cm/);
    expect(enMaqueta.className).toBe("block");
  });
});

describe("«¿Las cortamos?» (D5)", () => {
  const pregunta = { id: "cortar", texto: "¿Las cortamos?", grupos: [{ id: "v", texto: "Parecen ventanas.", piezas: [{ pieza: "A2", grupo: 2 }, { pieza: "A4", grupo: 4 }] }] };
  const nada = { onCortar: vi.fn(), onSacar: vi.fn(), onRecuperar: vi.fn(), onMarcadas: vi.fn() };

  it("cada botón dice qué pasa", () => {
    render(<PreguntaCortar pregunta={pregunta} sacadas={[]} respondida={false} ocupado={false} {...nada} />);
    expect(screen.getByRole("button", { name: "Cortarlas" })).toHaveAccessibleDescription("Salen como piezas.");
    expect(screen.getByRole("button", { name: "Sacarlas" })).toHaveAccessibleDescription(/No se cortan; las piezas vecinas se vuelven a calcular/);
  });

  it("señalar un código marca esa pieza sola, con el mouse o con el teclado", () => {
    const señalar = vi.fn();
    render(<PreguntaCortar pregunta={pregunta} sacadas={[]} respondida={false} ocupado={false} {...nada} onSeñalar={señalar} />);
    const a4 = screen.getByLabelText("A4");
    fireEvent.pointerEnter(a4.closest("label")!);
    expect(señalar).toHaveBeenLastCalledWith("A4");
    fireEvent.pointerLeave(a4.closest("label")!);
    expect(señalar).toHaveBeenLastCalledWith(null);
    fireEvent.keyUp(a4, { key: "Tab" });
    expect(señalar).toHaveBeenLastCalledWith("A4");
  });

  it("después de sacarlas queda dicho cuáles", () => {
    render(<PreguntaCortar pregunta={null} sacadas={[{ grupo: 2, nombre: "A2" }, { grupo: 4, nombre: "A4" }]} respondida={false} ocupado={false} {...nada} />);
    expect(screen.getByTestId("pregunta-cortar").textContent).toMatch(/Sacaste 2 piezas: no se cortan\.A2, A4/);
  });
});

describe("la pantalla entera", () => {
  const PREGUNTAS = [{ id: "cortar", texto: "¿Las cortamos?", grupos: [{ id: "v", texto: "Parecen ventanas.", piezas: ["A5", "A6"], grupos: [5, 6] }] }];
  const nombres = ["A2", "A4", "A5", "A6", "B1"];
  const panel = (id: string) => ({
    id, category: id[0] === "B" ? "floor" : "wall", source_group_id: 0, width_m: 5, height_m: 3, area_m2: 15, centroid: P0,
    normal: id[0] === "B" ? { x: 0, y: 1, z: 0 } : { x: 0, y: 0, z: 1 }, label: id,
  });
  const data = {
    panels: nombres.map(panel), elevations: { front: { label: "Frente", panel_ids: nombres } }, steps: [], totals: { wall_count: 4, floor_count: 1, total_panels: 5 },
  };
  const phase1 = { faces: [], rawFaces: [], groups: [], joints: [], adjustments: [], wallWallJoints: [], warnings: [], preSplitFaceCount: 0, suggestedMerges: [], stem: "", appliedAxis: "Y" };
  const poner = (extra: object = {}, alLado: object = {}) => {
    proyecto.actual = {
      instructivoData: { verificacion: leer({ preguntas: PREGUNTAS, ...extra }), warnings: [], aberturasCerradas: null, ...alLado },
      scale: 100, vanosAbiertos: true, cortarEscaleras: true, caras: {}, placaMm: 3,
    };
  };
  const props = (p: Partial<AssemblyWindowProps> = {}) =>
    ({ data, loading: false, error: null, phase1, categoryOverrides: new Map(), onClose: vi.fn(), onReload: vi.fn(), ...p }) as unknown as AssemblyWindowProps;
  const siguen = (xs: Element[]) => {
    for (let i = 1; i < xs.length; i++) expect(xs[i - 1].compareDocumentPosition(xs[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  };

  it("veredicto, «Primero, esto», la pregunta y recién después los grupos; nada importante plegado", () => {
    poner();
    render(<AssemblyWindow {...props({ onSacarPiezas: vi.fn() })} />);
    siguen([
      document.querySelector("[data-veredicto]")!,
      screen.getByTestId("lo-importante"),
      screen.getByTestId("pregunta-cortar"),
      document.querySelector('[data-tour="armado-avisos"]')!,
    ]);
    // La pregunta se anuncia junto al veredicto, por si los renglones la dejan lejos.
    expect(document.querySelector('[data-tour="armado-veredicto"]')!.textContent).toMatch(/¿Las cortamos\? \(2 piezas\)/);
    const lista = screen.getByRole("button", { name: /Descargar lista de correcciones/ });
    expect(lista.className).not.toMatch(/text-\[10px\]|btn-ghost/);
    // Al pie del recuadro: arriba empujaba «Primero, esto» fuera de la pantalla.
    const recuadro = screen.getByTestId("lo-importante");
    expect(recuadro.contains(lista)).toBe(true);
    siguen([recuadro.querySelector("ol")!, lista]);
  });

  it("sin «Primero, esto», la lista de correcciones queda debajo del veredicto", () => {
    render(<VerificacionPanel verificacion={leer({ ...vacio, avisos_del_modelo: [aviso(1)] })} />);
    expect(screen.queryByTestId("lo-importante")).toBeNull();
    siguen([
      document.querySelector("[data-veredicto]")!,
      screen.getByRole("button", { name: /Descargar lista de correcciones/ }),
      document.querySelector('[data-tour="armado-avisos"]')!,
    ]);
  });

  it("la lista de piezas viene plegada con su cantidad; «Color» queda a la vista; sólo la abre la persona", async () => {
    poner();
    render(<AssemblyWindow {...props()} />);
    const boton = screen.getByRole("button", { name: "Lista de piezas (5)" });
    expect(boton).toHaveAttribute("aria-expanded", "false");
    expect(document.querySelector('aside [data-pieza="A2"]')).toBeNull();
    expect(screen.getByRole("button", { name: /Color: madera/ })).toBeTruthy();
    fireEvent.click(screen.getByText("tocar A2 en el 3D"));
    expect(boton).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(boton);
    expect(document.querySelector('aside [data-pieza="A2"]')).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(boton);
    expect(document.querySelector('aside [data-pieza="A2"]')).toBeNull();
    // «Proyecto», sin nombre, no decía nada y parecía un botón.
    expect(screen.queryByText("Proyecto")).toBeNull();
  });

  describe("B6 y E3: elegir una pieza en el 3D", () => {
    /** A2 tiene su parte del modelo (el grupo 2); los demás datos, como siempre. */
    const conGrupo = { ...phase1, groups: [{ id: 2, label: "Pared #2", category: "wall", faceIndices: [], totalArea: 15, centroid: P0, representativeNormal: { x: 0, y: 0, z: 1 } }], panelIdByGroup: { 2: "A2" } };
    const conModelo = (p: object = {}) => props({ phase1: conGrupo, ...p } as never);
    const tocarla = () => fireEvent.click(screen.getByText("tocar A2 en el 3D"));

    it("la muestra en una tarjeta debajo del veredicto, sin abrir la lista ni mover el panel", () => {
      poner();
      const bajar = vi.fn();
      Element.prototype.scrollIntoView = bajar;
      render(<AssemblyWindow {...conModelo()} />);
      const aside = document.querySelector("aside")!;
      aside.scrollTop = 0;
      tocarla();
      const tarjeta = screen.getByTestId("pieza-elegida");
      expect(tarjeta.textContent).toMatch(/A2 · Muro · 50 × 30 mm en la maqueta.*Muro_2/);
      siguen([document.querySelector("[data-veredicto]")!, tarjeta, screen.getByTestId("lo-importante")]);
      expect(screen.getByRole("button", { name: "Lista de piezas (5)" })).toHaveAttribute("aria-expanded", "false");
      expect(bajar).not.toHaveBeenCalled();
      expect(aside.scrollTop).toBe(0);
      fireEvent.click(screen.getByRole("button", { name: "Soltar la pieza" }));
      expect(screen.queryByTestId("pieza-elegida")).toBeNull();
    });

    it("«Sacarla o elegir las parecidas» pasa a Modelo con esa pieza; sin su parte en el modelo no se ofrece", () => {
      poner();
      const onVerEnModelo = vi.fn();
      render(<AssemblyWindow {...conModelo({ onVerEnModelo })} />);
      tocarla();
      fireEvent.click(screen.getByRole("button", { name: "Sacarla o elegir las parecidas" }));
      expect(onVerEnModelo).toHaveBeenCalledWith(2);
      cleanup();
      render(<AssemblyWindow {...props({ onVerEnModelo })} />);
      tocarla();
      expect(screen.getByTestId("pieza-elegida")).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Sacarla o elegir las parecidas" })).toBeNull();
    });

    it("al volver de Modelo: arriba, con el veredicto, y el edificio entero", () => {
      poner();
      const p = conModelo({ onVerEnModelo: vi.fn() });
      const { rerender } = render(<AssemblyWindow {...p} />);
      tocarla();
      expect(screen.getByTestId("visor").dataset.foco).toBe("A2");
      const aside = document.querySelector("aside")!;
      aside.scrollTop = 3478;
      rerender(<AssemblyWindow {...p} oculto />);
      rerender(<AssemblyWindow {...p} />);
      expect(aside.scrollTop).toBe(0);
      expect(screen.getByTestId("visor").dataset.foco).toBe("");
      expect(screen.queryByTestId("pieza-elegida")).toBeNull();
    });

    it("con el panel corrido, el botón va también al lado de la pieza", () => {
      poner();
      render(<AssemblyWindow {...conModelo({ onVerEnModelo: vi.fn() })} />);
      tocarla();
      expect(screen.queryByText(/al lado de la pieza/)).toBeNull();
      fireEvent.scroll(document.querySelector("aside")!, { target: { scrollTop: 900 } });
      expect(screen.getByText("al lado de la pieza: Sacarla o elegir las parecidas")).toBeTruthy();
    });
  });

  it("B5: en el celular se ve que el panel sigue, y al deslizar el veredicto queda fijo", () => {
    poner();
    render(<AssemblyWindow {...props()} />);
    const aside = document.querySelector("aside")!;
    const renglones = screen.getByTestId("lo-importante").querySelectorAll("li[data-fila]").length;
    expect(screen.getByTestId("hay-mas-abajo").textContent).toBe(`Deslizá: hay ${renglones} cosas para mirar`);
    expect(screen.queryByTestId("veredicto-fijo")).toBeNull();
    fireEvent.scroll(aside, { target: { scrollTop: 300 } });
    expect(screen.queryByTestId("hay-mas-abajo")).toBeNull();
    expect(screen.getByTestId("veredicto-fijo").textContent).toBe(veredictoUnico(leer({ preguntas: PREGUNTAS })).fraseSola);
    fireEvent.scroll(aside, { target: { scrollTop: 0 } });
    expect(screen.queryByTestId("veredicto-fijo")).toBeNull();
  });

  it("después de aplicar y de deshacer, el panel vuelve arriba con el reporte nuevo", async () => {
    poner();
    const p = props({ onAplicarAccion: vi.fn().mockResolvedValue(undefined), onDeshacerAccion: vi.fn().mockResolvedValue(true) });
    const { rerender } = render(<AssemblyWindow {...p} />);
    const aside = document.querySelector("aside")!;
    aside.scrollTop = 900;
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Cerrar 2 huecos de una vez" })));
    // Mientras recalcula no se mueve nada.
    expect(aside.scrollTop).toBe(900);
    poner({ huecos: [], cerrar_huecos: null });
    rerender(<AssemblyWindow {...p} />);
    expect(aside.scrollTop).toBe(0);
    expect(screen.getByTestId("que-cambio").textContent).toContain("2 huecos menos.");
    aside.scrollTop = 700;
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Deshacer" })));
    poner();
    rerender(<AssemblyWindow {...p} />);
    expect(aside.scrollTop).toBe(0);
    // Un reporte que llega solo (sin que la persona haya tocado nada) no la mueve.
    aside.scrollTop = 500;
    poner();
    rerender(<AssemblyWindow {...p} />);
    expect(aside.scrollTop).toBe(500);
  });

  it("lo sacado se recupera desde «Primero, esto», con el nombre que tenía", async () => {
    poner({ no_se_cortan: [] });
    const sacar = vi.fn();
    const p = props({ onSacarPiezas: sacar, proyecto: "casa", onDeshacerAccion: vi.fn().mockResolvedValue(true) });
    const { rerender } = render(<AssemblyWindow {...p} />);
    fireEvent.click(screen.getByRole("button", { name: "Sacarlas" }));
    expect(sacar).toHaveBeenLastCalledWith([5, 6], true);
    const con = { ...p, categoryOverrides: new Map([[5, "discard"], [6, "discard"]]) } as AssemblyWindowProps;
    // Todavía recalculando: ya se dice, en el mismo cartel.
    rerender(<AssemblyWindow {...con} />);
    expect(screen.getByTestId("pregunta-cortar").textContent).toMatch(/Sacaste 2 piezas.*A5, A6/);
    poner({ preguntas: [], no_se_cortan: [{ id: 0, tipo: "sacadas", cantidad: 2, grupos: [5, 6], texto: "x" }] });
    rerender(<AssemblyWindow {...con} />);
    // Dicho una sola vez.
    expect(screen.queryByTestId("pregunta-cortar")).toBeNull();
    // Contesta como los demás botones: qué cambió, con su «Deshacer» (28/12: no decía nada).
    const cartel = screen.getByTestId("que-cambio");
    expect(cartel.textContent).toContain("Sacar 2 piezas");
    expect(cartel.textContent).toMatch(/ya no se cortan 2/i);
    expect(within(cartel).getByRole("button", { name: "Deshacer" })).toBeTruthy();
    const fila = document.querySelector<HTMLElement>('[data-fila="sacadas"]')!;
    expect(fila.textContent).toMatch(/Sacaste 2 piezas: no se cortan.*A5 y A6/);
    fireEvent.click(within(fila).getByRole("button", { name: "Recuperarlas" }));
    expect(sacar).toHaveBeenLastCalledWith([5, 6], false);
  });

  it("señalar un código de la pregunta deja sólo esa pieza marcada en el 3D", async () => {
    poner();
    render(<AssemblyWindow {...props({ onSacarPiezas: vi.fn() })} />);
    const visor = screen.getByTestId("visor");
    // Al abrir se ve el edificio entero: la pregunta no enfoca nada hasta que se la toca.
    expect(visor.dataset.foco).toBe("");
    fireEvent.click(screen.getByText("¿Las cortamos?"));
    await waitFor(() => expect(visor.dataset.foco).toBe("A5,A6"));
    fireEvent.pointerEnter(screen.getByLabelText("A6").closest("label")!);
    expect(visor.dataset.foco).toBe("A6");
    fireEvent.pointerLeave(screen.getByLabelText("A6").closest("label")!);
    expect(visor.dataset.foco).toBe("A5,A6");
  });

  it("al abrir con una pregunta pendiente no hay nada enfocado; el enlace la enfoca y contestar vuelve al edificio entero", () => {
    poner();
    const p = props({ onSacarPiezas: vi.fn(), proyecto: "casa" });
    const { rerender } = render(<AssemblyWindow {...p} />);
    const visor = screen.getByTestId("visor");
    const enlace = () => screen.getByRole("button", { name: "¿Las cortamos? (2 piezas)" });
    expect(visor.dataset.foco).toBe("");
    expect(visor.dataset.titulo).toBe("");
    // Tampoco con otro reporte.
    poner();
    rerender(<AssemblyWindow {...p} />);
    expect(visor.dataset.foco).toBe("");
    fireEvent.click(enlace());
    expect(visor.dataset.foco).toBe("A5,A6");
    // Con un código desmarcado, sólo la que queda.
    fireEvent.click(screen.getByLabelText("A6"));
    expect(visor.dataset.foco).toBe("A5");
    // La pregunta manda sobre lo que estaba elegido, porque es lo último que se tocó.
    fireEvent.click(screen.getByText("tocar A2 en el 3D"));
    expect(visor.dataset.foco).toBe("A2");
    fireEvent.click(enlace());
    expect(visor.dataset.foco).toBe("A5");
    fireEvent.click(screen.getByRole("button", { name: "Cortarlas" }));
    expect(visor.dataset.foco).toBe("");
  });

  it("sacarlas también devuelve el 3D al edificio entero", () => {
    poner();
    render(<AssemblyWindow {...props({ onSacarPiezas: vi.fn(), proyecto: "casa" })} />);
    fireEvent.click(screen.getByText("¿Las cortamos?"));
    expect(screen.getByTestId("visor").dataset.foco).toBe("A5,A6");
    fireEvent.click(screen.getByRole("button", { name: "Sacarlas" }));
    expect(screen.getByTestId("visor").dataset.foco).toBe("");
  });

  it("«Ver» de una ventana tapada elige su pared; el hueco se rotula en milímetros también en el 3D", () => {
    poner({}, { aberturasCerradas: parseAberturasCerradas({ total: 1, aberturas: 1, vanos_abiertos: true, por_causa: { dentro_del_muro: 1 }, muros: [{ grupo: 4, nombre: "Norte #924", cantidad: 1 }], texto: "1 abertura(s) salen cerradas" }) });
    render(<AssemblyWindow {...props()} />);
    const ver = (tipo: string) => within(document.querySelector<HTMLElement>(`[data-fila="${tipo}"]`)!).getByRole("button", { name: /^Ver/ });
    fireEvent.click(ver("abertura"));
    expect(screen.getByTestId("visor").dataset.foco).toBe("A4");
    fireEvent.click(ver("huecos"));
    expect(screen.getByTestId("visor").dataset.titulo).toBe("A4 · B1: hueco de 0,59 mm en la maqueta (5,9 cm del edificio)");
    // Una sola vez: ya no se repite en el cartel de las aberturas.
    expect(within(document.querySelector("aside")!).getAllByText(/sale cerrada sin que lo pidieras/)).toHaveLength(1);
    // Y en la hoja que se imprime, donde antes no figuraba.
    expect(document.querySelector(".hoja-impresion")!.textContent).toMatch(/sale cerrada sin que lo pidieras/);
  });

  it("sacar una pieza no se cuenta como un lugar resuelto (B3)", async () => {
    poner();
    const p = props({ onAplicarAccion: vi.fn().mockResolvedValue(undefined), nudoInicial: [2, 11] });
    const { rerender } = render(<AssemblyWindow {...p} />);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: /^Sacar A2 de la maqueta/ })));
    poner({ nudos: [] });
    rerender(<AssemblyWindow {...p} />);
    const cartel = screen.getAllByRole("status").find((e) => /Sacar A2/.test(e.textContent ?? ""))!;
    expect(cartel.textContent).toMatch(/Ya no se corta/);
    expect(cartel.textContent).not.toMatch(/resolvió/);
  });

  it("si el servidor no pudo verificar, la ventana tapada se dice igual", () => {
    poner({}, { verificacion: null, aberturasCerradas: parseAberturasCerradas({ total: 1, aberturas: 1, vanos_abiertos: true, por_causa: {}, muros: [], texto: "1 abertura(s) salen cerradas aunque no lo pediste." }) });
    render(<AssemblyWindow {...props()} />);
    expect(screen.getByText(/1 abertura\(s\) salen cerradas/)).toBeTruthy();
  });
});
