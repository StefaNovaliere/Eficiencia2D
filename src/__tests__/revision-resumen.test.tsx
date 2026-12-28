import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import VerificacionPanel, { explicacionVeredicto, soloRendijas, TextoConDetalle } from "@/components/VerificacionPanel";
import { claveHueco, claveNudo, lugarDeGrupos, parseVerificacion, type Verificacion } from "@/core/verificacion";
import {
  comaDecimal,
  fraseCorta,
  huecosSinRepetir,
  listaDeCorrecciones,
  nombreDePieza,
  tamañoEnEdificio,
  tamañoEnMaqueta,
  veredictoUnico,
} from "@/core/revision-resumen";
import casaEntrega from "./fixtures/verificacion-casa-entrega-50.json";
import dosPlantas from "./fixtures/verificacion-casa-dos-plantas-100.json";

// Prueba de uso del 21/12 (A3, A7, B2, B3, B4, B8, B9, E1, E3). Respuesta real del
// backend: casa_entrega.obj a 1:50 (4 uniones que no arman, 3 avisos del modelo,
// 6 huecos de los cuales 4 son las mismas uniones).

afterEach(cleanup);

const entrega = () => parseVerificacion(casaEntrega)!;

describe("un solo veredicto (A3)", () => {
  it("no_arma: cuenta las uniones y aparte lo que es para mirar", () => {
    const u = veredictoUnico(entrega());
    expect(u.nivel).toBe("no_arma");
    expect(u.frase).toBe("Todavía no arma: 4 uniones para resolver");
    // 3 avisos del modelo + 2 huecos que no repiten una unión.
    expect(u.paraMirar).toBe(5);
  });

  it("listo con huecos listados no dice 'podés cortar'", () => {
    const v = parseVerificacion(dosPlantas)!;
    expect(v.veredicto).toBe("listo");
    const u = veredictoUnico(v);
    expect(u.nivel).toBe("mirar");
    expect(u.frase).toBe("Arma. Revisá esto antes de cortar: nada de esto impide armar.");
    expect(u.fraseSola).toBe("Arma. Hay cosas para revisar antes de cortar: nada de esto impide armar.");
  });

  it("§2.6: si sólo quedan rendijas a la vista, lo dice y el botón que las cierra es el principal", () => {
    const base = dosPlantas as Record<string, unknown>;
    const v = parseVerificacion({
      ...base,
      veredicto: "revisar",
      resumen: { ...(base.resumen as object), huecos_a_la_vista: 2 },
      cerrar_huecos: {
        tipo: "cerrar_huecos", etiqueta: "Cerrar los 2 huecos", texto: "", cantidad: 2,
        aplicar: { correcciones_de_borde: [{ grupo: 1, contra: 2, hasta: "tocar" }] },
      },
    })!;
    expect(soloRendijas(v)).toBe(true);
    expect(explicacionVeredicto(v)).toBe(
      "Las uniones encajan, pero quedan 2 rendijas que se van a ver en la maqueta armada. El botón de abajo cierra las que se pueden.",
    );
    render(<VerificacionPanel verificacion={v} onAplicar={vi.fn()} />);
    expect(screen.getByText("Cerrar los 2 huecos").className).toContain("btn-primary");
  });

  it("listo sin nada listado: 'Arma: podés cortar'", () => {
    const v: Verificacion = { ...parseVerificacion(dosPlantas)!, huecos: [], noSeCortan: [] };
    expect(veredictoUnico(v)).toMatchObject({ nivel: "arma", frase: "Arma: podés cortar" });
  });

  it("una escalera que no se corta se dice arriba, y no se dice que está todo el modelo", () => {
    const base = parseVerificacion(dosPlantas)!;
    const texto = "Escalera de 15 peldaños: no se corta, porque la placa de 3 mm es más gruesa que el escalón.";
    const escalera = {
      id: 9, tipo: "escalera", grupos: [1], peldanos: 15, desdeM: 0.17, hastaM: 2.62, punto: null,
      texto, cantidad: 0, puntos: [], seccionM: null, altoM: null,
    };
    const limpio: Verificacion = { ...base, huecos: [], faltantes: [], inventado: [], noSeCortan: [] };
    const { unmount } = render(<VerificacionPanel verificacion={limpio} />);
    expect(screen.getByText(/las piezas reproducen todo el modelo/)).toBeTruthy();
    unmount();
    render(<VerificacionPanel verificacion={{ ...limpio, noSeCortan: [escalera] }} />);
    expect(screen.queryByText(/reproducen todo el modelo/)).toBeNull();
    expect(screen.getByText(/salvo lo que no se corta/)).toBeTruthy();
    expect(screen.getByText("No se corta 1 escalera")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Ver cuáles" }));
    expect(screen.getByText(new RegExp(texto.slice(0, 60)))).toBeTruthy();
  });

  it("algo sin medir nunca da verde", () => {
    const v: Verificacion = {
      ...parseVerificacion(dosPlantas)!,
      huecos: [],
      sinMedir: [{ parte: "faltantes", texto: "No pudimos medir los faltantes." }],
    };
    expect(veredictoUnico(v).nivel).toBe("mirar");
  });

  it("el panel muestra la frase, los dos renglones de E1 y la marca de cada grupo", () => {
    render(<VerificacionPanel verificacion={entrega()} />);
    expect(screen.getByText("Todavía no arma: 4 uniones para resolver")).toBeTruthy();
    expect(screen.getByText(/4 uniones no arman y 20 encajan \(de 24 medidas\)/)).toBeTruthy();
    // Esta entrega trae cosas que no se cortan (§2.8): no puede decir "todo el modelo".
    expect(screen.getByText(/reproducen el modelo, salvo lo que no se corta/)).toBeTruthy();
    expect(screen.getAllByText("Impide armar").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Para mirar, no impide armar").length).toBeGreaterThan(0);
  });
});

describe("contadores (B4)", () => {
  it("un hueco que ya es una unión de la lista no se cuenta dos veces", () => {
    const v = entrega();
    expect(v.huecos).toHaveLength(6);
    const h = huecosSinRepetir(v);
    expect(h.map((x) => x.piezas.join("·"))).toEqual(["A4·B1", "A5·B1"]);
    render(<VerificacionPanel verificacion={v} seleccion={claveHueco(h[0].id)} />);
    expect(screen.getByText(/Huecos que quedan en la maqueta/).textContent).toMatch(/\(2\)/);
    expect(screen.getByText(/No se repiten acá 4 huecos que ya figuran arriba/)).toBeTruthy();
  });
});

describe("correcciones del modelo (A7, B3)", () => {
  it("la ficha dice qué objeto del modelo revisar y cuánto, en cm de edificio", () => {
    const v = entrega();
    render(<VerificacionPanel verificacion={v} seleccion={claveNudo(v.nudos[0].id)} />);
    const linea = screen.getByText(/En tu modelo 3D:/).parentElement!;
    expect(linea.textContent).toMatch(/revisá Losa_Techo: acá quedan 7,3 cm de aire entre A1 y B1/);
  });

  it("la lista para descargar trae objeto, problema, medida y lugar", () => {
    const txt = listaDeCorrecciones(entrega(), "casa_entrega.obj");
    expect(txt).toMatch(/casa_entrega\.obj/);
    expect(txt).toMatch(/Losa_Techo no es horizontal/);
    expect(txt).toMatch(/Objeto\(s\) del modelo: Losa_Techo/);
    expect(txt).toMatch(/Medida: 6 cm · 0,45°/);
    expect(txt).toMatch(/En la maqueta: A1 · B1: no llegan a tocarse \(1,5 mm\) — 7,3 cm de edificio/);
    // Los huecos que explica un aviso no se repiten aparte.
    expect(txt).not.toMatch(/HUECOS QUE QUEDAN/);
  });

  it("el botón de la lista está en el encabezado", () => {
    render(<VerificacionPanel verificacion={entrega()} />);
    expect(screen.getByRole("button", { name: /Descargar lista de correcciones/ })).toBeTruthy();
  });

  it("usa el nombre del objeto de una pieza si el backend lo manda", () => {
    const v = entrega();
    const a1 = v.piezas.get("A1")!;
    v.piezas.set("A1", { ...a1, objetos: ["Muro_Sur"] });
    expect(nombreDePieza(v, "A1")).toBe("A1 · Muro_Sur");
    expect(nombreDePieza(v, "B1")).toBe("B1");
  });
});

describe("escala en la revisión (B8)", () => {
  it("muestra la escala y la cambia por el mismo camino que una acción", () => {
    const onCambiarEscala = vi.fn();
    render(<VerificacionPanel verificacion={entrega()} onCambiarEscala={onCambiarEscala} avisoEscala="Recalculado a 1:100" />);
    const sel = screen.getByLabelText("Escala de la maqueta") as HTMLSelectElement;
    expect(sel.value).toBe("50");
    fireEvent.change(sel, { target: { value: "100" } });
    expect(onCambiarEscala).toHaveBeenCalledWith(100);
    expect(screen.getByText("Recalculado a 1:100")).toBeTruthy();
  });
});

describe("textos (B2, B9, E3)", () => {
  it("un aviso largo se parte en una frase y el detalle", () => {
    const largo =
      "A escala 1:50 la placa de 3 mm ocupa 15 cm de edificio: 18 superficie(s) paralela(s) se cortan como UNA sola pieza con su vecina. Pared Vertical - Sur #2 absorbe Pared Vertical - Norte #101; Pared Vertical - Sur #3 absorbe Pared Vertical - Norte #102…";
    const { corta, detalle } = fraseCorta(largo);
    expect(corta).toMatch(/con su vecina\.$/);
    expect(detalle).toMatch(/^Pared Vertical - Sur #2 absorbe/);
    expect(fraseCorta("Corto.").detalle).toBeNull();
  });

  it("§7.7: con el separador del backend se parte ahí, aunque la primera parte sea larga", () => {
    const primera =
      "7 elemento(s) de las aberturas (vidrios, marcos, hojas de puerta) no se cortan en MDF: la abertura queda como hueco en el muro y esos elementos van aparte, en el archivo de ACETATO. No tenés que hacer nada.";
    const { corta, detalle } = fraseCorta(`${primera}\nDetalle: Pared Vertical - Sur #2; Pared Vertical - Sur #3…`);
    expect(corta).toBe(primera);
    expect(detalle).toBe("Pared Vertical - Sur #2; Pared Vertical - Sur #3…");
    // Sin nada después del separador no hay "ver detalle".
    expect(fraseCorta("Corto.\nDetalle: ").detalle).toBeNull();
  });

  it("§7.7: en pantalla, la primera parte a la vista y la lista detrás de «ver detalle»", () => {
    render(<TextoConDetalle texto={"Se cortan juntas. No tenés que hacer nada.\nDetalle: Pared - Sur #2 junto con Pared - Norte #101"} />);
    expect(screen.getByText(/Se cortan juntas/)).toBeTruthy();
    expect(screen.queryByText(/Pared - Sur #2/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "ver detalle" }));
    expect(screen.getByText("Pared - Sur #2 junto con Pared - Norte #101")).toBeTruthy();
  });

  it("E3: coma decimal sólo en medidas (backend anterior); los nombres de objetos no cambian", () => {
    expect(comaDecimal("A1 · B1: no llegan a tocarse (1.5 mm)")).toBe("A1 · B1: no llegan a tocarse (1,5 mm)");
    expect(comaDecimal("inclinada 0.45° · 2.05 m × 12 cm")).toBe("inclinada 0,45° · 2,05 m × 12 cm");
    expect(comaDecimal("Muro_1.5 no llega a Box.001: le faltan 1,5 cm")).toBe("Muro_1.5 no llega a Box.001: le faltan 1,5 cm");
    expect(comaDecimal("Pared #201")).toBe("Pared #201");
  });

  it("la medida de la pieza en la maqueta y en el edificio", () => {
    expect(tamañoEnMaqueta(9.25, 2.7025, 50)).toBe("18,5 × 5,4 cm");
    expect(tamañoEnMaqueta(0.3, 0.2, 100)).toBe("3 × 2 mm");
    expect(tamañoEnEdificio(9.25, 2.7025)).toBe("925 × 270 cm");
  });
});

describe("después de una acción (A5, B8)", () => {
  it("la misma unión con otra medida no es 'no cambió nada'", async () => {
    const { cambioDeMedida } = await import("@/core/revision-resumen");
    expect(cambioDeMedida(1.3, { peorMm: 2.6 })).toEqual({ antes: 1.3, despues: 2.6, empeoro: true });
    expect(cambioDeMedida(1.3, { peorMm: 1.32 })).toBeNull();
    expect(cambioDeMedida(null, { peorMm: 2 })).toBeNull();
  });

  it("explica el recálculo por escala", async () => {
    const { textoEscalaRecalculada } = await import("@/core/revision-resumen");
    expect(textoEscalaRecalculada(100, 3, 4, 0)).toBe(
      "Recalculado a 1:100: la placa de 3 mm equivale a 30 cm de edificio: antes 4 uniones no armaban, ahora ninguna.",
    );
    expect(textoEscalaRecalculada(50, 3, 2, 2)).toBe(
      "Recalculado a 1:50: la placa de 3 mm equivale a 15 cm de edificio.",
    );
  });
});

describe("«Ver en 3D» desde Planchas (§6.12): qué lugar abre la revisión", () => {
  it("el nudo exacto; en otro orden, igual", () => {
    expect(lugarDeGrupos(entrega(), [93, 59])).toEqual({ clave: "n:0" });
    expect(lugarDeGrupos(entrega(), [59, 93])).toEqual({ clave: "n:0" });
  });

  it("una pieza sola (error sin nudo): elige la pieza", () => {
    expect(lugarDeGrupos(entrega(), [100])).toEqual({ pieza: "A3" });
    // Un grupo absorbido: lo resuelve quien conoce las piezas del corte.
    expect(lugarDeGrupos(entrega(), [9999], (g) => (g === 9999 ? "A7" : null))).toEqual({ pieza: "A7" });
  });

  it("nada coincide: no elige un lugar parecido", () => {
    expect(lugarDeGrupos(entrega(), [12345, 67890])).toBeNull();
    expect(lugarDeGrupos(entrega(), [])).toBeNull();
  });
});

describe("piezas curvadas (dato nuevo del backend; puede faltar)", () => {
  const CURVADO = {
    pieza: "A6",
    grupo: 60,
    metodo: "kerf",
    ranuras: 40,
    evaluado: false,
    texto:
      "A6 tiene un curvado con ranuras de flexión: el control de armado no evalúa cómo queda una pieza curvada ni si sus uniones encajan curvada; probala antes de cortar toda la maqueta.",
  };
  const conCurvado = () =>
    parseVerificacion({
      ...dosPlantas,
      veredicto: "revisar",
      curvados: [CURVADO],
      resumen: { ...(dosPlantas as any).resumen, curvados: 1 },
    })!;

  it("sin el campo, lista vacía y nada cambia", () => {
    const v = parseVerificacion(dosPlantas)!;
    expect(v.curvados).toEqual([]);
    expect(v.resumen.curvados).toBe(0);
  });

  it("se lee y cuenta en la frase del veredicto", () => {
    const v = conCurvado();
    expect(v.curvados[0]).toMatchObject({ pieza: "A6", grupo: 60, metodo: "kerf", ranuras: 40, evaluado: false });
    expect(v.resumen.curvados).toBe(1);
    const antes = veredictoUnico(parseVerificacion(dosPlantas)!).paraMirar;
    const u = veredictoUnico(v);
    expect(u.nivel).toBe("mirar");
    expect(u.paraMirar).toBe(antes + 1);
  });

  it("se muestra como grupo «Piezas curvadas · Para mirar» y tocarla elige la pieza", () => {
    const elegir = vi.fn();
    render(<VerificacionPanel verificacion={conCurvado()} onElegirPieza={elegir} />);
    const grupo = screen.getByTestId("curvados");
    expect(grupo.textContent).toMatch(/Piezas curvadas\s*\(1\)/);
    expect(grupo.textContent).toMatch(/Para mirar/);
    fireEvent.click(screen.getByRole("button", { name: /A6 tiene un curvado/ }));
    expect(elegir).toHaveBeenCalledWith("A6");
  });
});
