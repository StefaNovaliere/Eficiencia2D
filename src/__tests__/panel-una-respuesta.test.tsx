// @vitest-environment jsdom
// Segunda pasada de la prueba de uso (28/12), sección B, D4 y D6: una sola respuesta a «¿puedo cortar?».
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import TuEdificio from "@/components/TuEdificio";
import VerificacionPanel from "@/components/VerificacionPanel";
import { avisoRecuperadas, avisoSacadas } from "@/core/avisos-herramientas";
import { loImportante } from "@/core/lo-importante";
import { fraseDeCambio, queCambio } from "@/core/que-cambio";
import { veredictoUnico } from "@/core/revision-resumen";
import { claveHueco, focoDe, parseVerificacion } from "@/core/verificacion";
import curva from "./fixtures/verificacion-casa-curva-100.json";
import dosPlantas from "./fixtures/verificacion-casa-dos-plantas-100.json";
import entrega from "./fixtures/verificacion-casa-entrega-50.json";
import cincoPisos from "./fixtures/verificacion-err-edificio-5p-100-avisos.json";
import separaciones from "./fixtures/verificacion-err-casa-separaciones-100.json";
import sinPiso from "./fixtures/verificacion-falta-un-piso-100.json";
import pruebaApp from "./fixtures/verificacion-prueba-app-100-recortado.json";

afterEach(cleanup);

const P0 = { x: 0, y: 0, z: 0 };
const aviso = (id: number, extra: object = {}) => ({
  id, tipo: "embebido", gravedad: "aviso", estado: "revisar", comprobado: true, objetos: [`FRAME_${id}`], grupos: [id], piezas: [], punto: P0,
  titulo: `FRAME_${id} queda adentro de GLASS`, texto: "Marco.", ...extra,
});
const grave = (id: number) => aviso(id, { tipo: "abierto", gravedad: "impide", titulo: `A Agrupar_${id} le faltan caras` });
const problema = (id: number, tipo: string, extra: object = {}) => ({
  id, tipo, estado: "revisar", quien: "escala", titulo: `A${id} ${tipo}`, piezas: [`A${id}`], grupos: [id], punto: P0, peor_mm: 0.5, acciones: [], ...extra,
});
const hueco = (id: number, g: number, extra: object = {}) => ({
  id, piezas: [`A${g}`, "B1"], grupos: [g, 11], medida_mm: 0.6, medida_cm_edificio: 6, largo_cm_edificio: 90, punto: P0, texto: "Quedan separadas.",
  pregunta: "¿Tienen que encontrarse? Si es un error del modelo, corregilo en el modelo: en la maqueta queda ese hueco.", ...extra,
});
const CERRAR = { tipo: "cerrar_huecos", etiqueta: "Cerrar 2 huecos de una vez", texto: "Lo simulamos.", cantidad: 2, aplicar: { correcciones_de_borde: [{ grupo: 4, contra: 11, hasta: "tocar" }] } };
const crudo = (extra: object = {}) => ({
  version: 2, escala: 100, espesor_placa_mm: 3, veredicto: "revisar", resumen: { uniones: 20, uniones_ok: 20 },
  piezas: { A4: { grupo: 4, categoria: "wall" }, B1: { grupo: 11, categoria: "floor" } },
  nudos: [], problemas: [], uniones: [], terminaciones: [], huecos: [], inventado: [], faltantes: [], avisos_del_modelo: [], ...extra,
});
const leer = (extra: object = {}) => parseVerificacion(crudo(extra))!;
const REALES: Array<[string, unknown]> = [
  ["curva", curva], ["dos plantas", dosPlantas], ["entrega", entrega], ["cinco pisos", cincoPisos], ["separaciones", separaciones], ["sin piso", sinPiso], ["Prueba app", pruebaApp],
];
const deReal = (x: unknown) => parseVerificacion((x as { verificacion?: unknown }).verificacion ?? x)!;
const abrirTodo = () => screen.queryAllByRole("button", { expanded: false }).forEach((b) => fireEvent.click(b));

describe("B1: el encabezado dice si lo de abajo es obligatorio", () => {
  it("nada para corregir: se dice que no impide armar, sin decir «podés cortar»", () => {
    const u = veredictoUnico(leer({ huecos: [hueco(0, 4)] }));
    expect(u.frase).toBe("Arma. Revisá esto antes de cortar: nada de esto impide armar.");
    expect(JSON.stringify(u)).not.toMatch(/podés cortar/);
  });

  it("con errores del modelo: cuántos, y van primero", () => {
    const v = leer({ avisos_del_modelo: [aviso(0), grave(1), grave(2)], huecos: [hueco(0, 4)], faltantes: [{ id: 0, tipo: "recorte_a_mano", grupos: [9], etiqueta: "M", area_m2_edificio: 2, texto: "f", punto: P0 }] });
    expect(veredictoUnico(v)).toMatchObject({ nivel: "mirar", frase: "Arma, pero antes corregí 2 cosas de tu modelo:", fraseSola: "Arma, pero antes corregí 2 cosas de tu modelo" });
    const filas = loImportante(v);
    expect(filas.map((f) => [f.tipo, f.marca])).toEqual([["modelo", "corregir"], ["parte", "no_impide"], ["huecos", "no_impide"]]);
    // Los dos se nombran en el renglón, no sólo el primero.
    expect(filas[0].detalle).toEqual(["A Agrupar_1 le faltan caras", "A Agrupar_2 le faltan caras"]);
  });

  it("de lo que no se pudo medir no se afirma que «no impide armar»", () => {
    const v = leer({ sin_medir: [{ parte: "huecos", texto: "No pudimos medir los huecos." }], huecos: [hueco(0, 4)] });
    expect(veredictoUnico(v).frase).toBe("Arma. Revisá esto antes de cortar: nada de lo que medimos impide armar.");
    expect(loImportante(v).map((f) => f.marca)).toEqual(["sin_comprobar", "no_impide"]);
  });

  it.each(REALES)("%s: cada renglón lleva su marca a la vista, y ninguna contradice al encabezado", (_n, x) => {
    const v = deReal(x);
    render(<VerificacionPanel verificacion={v} />);
    const filas = [...document.querySelectorAll("[data-fila]")];
    expect(filas.length).toBe(loImportante(v).length);
    for (const f of filas) expect(f.querySelector("[data-marca]")?.textContent).toBeTruthy();
    const marcas = loImportante(v).map((f) => f.marca);
    const frase = document.querySelector("[data-veredicto]")!.textContent!;
    if (/nada de/.test(frase)) expect(marcas.some((m) => m === "impide" || m === "corregir")).toBe(false);
    if (v.loQueFalta.length > 0) expect(marcas).not.toContain("no_impide");
  });

  it("como «vale»: 1 para corregir y 7 para mirar no van juntos bajo «Corregir antes de cortar»", () => {
    render(<VerificacionPanel verificacion={leer({ avisos_del_modelo: [grave(0), ...[1, 2, 3, 4, 5, 6, 7].map((i) => aviso(i))] })} />);
    expect(screen.getByLabelText("Errores del modelo 3D").textContent).toMatch(/\(1\)Corregir antes de cortar/);
    expect(screen.getByLabelText("Detalles del modelo 3D").textContent).toMatch(/\(7\)Para mirar, no impide armar/);
  });

  it("una sección con lugares de las dos clases dice cuántos de cada una", () => {
    const v = leer({ veredicto: "no_arma", problemas: [problema(1, "choque", { estado: "no_arma" }), problema(2, "luz"), problema(3, "luz")] });
    render(<VerificacionPanel verificacion={v} />);
    const titulo = screen.getByText("Depende de la escala").closest("h4")!;
    expect(titulo.textContent).toBe("Depende de la escala (3)1 no encaja, 2 con poco juego1 impide armar2 para mirar");
  });
});

describe("B2: los números cierran", () => {
  it.each(REALES)("%s: «N avisos menores» es lo que se cuenta en las secciones que hay debajo de ese título", (_n, x) => {
    const v = deReal(x);
    render(<VerificacionPanel verificacion={v} />);
    const { menores } = veredictoUnico(v);
    const caja = screen.queryByTestId("avisos-menores");
    if (menores === 0) return void expect(caja).toBeNull();
    const arriba = screen.queryByText(/^Además hay/);
    if (arriba) expect(arriba.textContent).toMatch(new RegExp(`^Además hay ${menores} avisos? menor`));
    const n = [...caja!.querySelectorAll("h4, summary")].reduce((t, h) => t + Number(/\((\d+)/.exec(h.textContent!)![1]), 0);
    expect(n).toBe(menores);
    // Y son los que se ven al abrirlas.
    abrirTodo();
    expect(caja!.querySelectorAll("section > ul > li, details > ul > li")).toHaveLength(menores);
  });

  it.each(REALES)("%s: lo que cuentan las secciones de abajo, tema por tema, es lo que dice cada renglón", (_n, x) => {
    const v = deReal(x);
    render(<VerificacionPanel verificacion={v} />);
    const titulos = [...document.querySelectorAll("h4")].map((h) => h.textContent!);
    const suma = (re: RegExp) => titulos.reduce((t, h) => t + Number(re.exec(h)?.[1] ?? 0), 0);
    const renglon = (tipo: string) => loImportante(v).find((f) => f.tipo === tipo)?.lugares.length ?? 0;
    expect(suma(/(\d+) se puede/)).toBe(renglon("fragil"));
    expect(suma(/(\d+) no encaja/)).toBe(renglon("no_arma"));
    expect(suma(/(\d+) con poco juego/)).toBe(renglon("juego"));
    expect(suma(/(\d+) (?:sale|salen) en pedazos/)).toBe(renglon("en_pedazos"));
  });

  it("como «nico»: 6 que se rompen repartidas en dos secciones, y el renglón las nombra a las 6", () => {
    const v = leer({ problemas: [1, 2, 3, 4, 5].map((i) => problema(i, "pieza_fina")).concat([problema(6, "tira_fragil", { quien: "decidir" }), problema(7, "pieza_en_pedazos", { quien: "decidir", titulo: "A7 sale en 2 pedazos separados", partes: 2 })]) });
    const f = loImportante(v).find((x) => x.tipo === "fragil")!;
    expect(f.titulo).toBe("6 piezas se pueden romper al cortarlas");
    expect(f.detalle).toHaveLength(6);
    render(<VerificacionPanel verificacion={v} />);
    expect(screen.getByText("Para decidir").closest("h4")!.textContent).toMatch(/\(2\)1 se puede romper, 1 sale en pedazos/);
    expect(screen.getByText("Depende de la escala").closest("h4")!.textContent).toMatch(/\(5\)5 se pueden romper/);
  });

  it("el cartel y el renglón cuentan los mismos huecos: uno que repetía una unión no es «1 hueco menos»", () => {
    const nudo = { id: 0, estado: "no_arma", quien: "motor", titulo: "x", tipos: ["choque"], piezas: ["A9", "B1"], grupos: [9, 11], punto: P0, uniones: [], problemas: [], peor_mm: 1, peor_cm_edificio: 10, acciones: [] };
    const antes = leer({ veredicto: "no_arma", nudos: [nudo], huecos: [hueco(0, 4), hueco(1, 9)], resumen: { uniones: 20, uniones_ok: 19, uniones_no_arma: 1 } });
    const despues = leer({ huecos: [hueco(0, 4)] });
    const deHuecos = (v: typeof antes) => loImportante(v).find((f) => f.tipo === "huecos")!.lugares.length;
    expect([deHuecos(antes), deHuecos(despues)]).toEqual([1, 1]);
    expect(fraseDeCambio(queCambio(antes, despues))).toBe("Ahora arma. 1 unión menos que no encaja.");
  });
});

describe("B3: una pieza en pedazos no es una pieza frágil", () => {
  const v = leer({ problemas: [problema(5, "pieza_en_pedazos", { titulo: "A5 sale en 2 pedazos separados", partes: 2 }), problema(6, "pieza_fina")] });

  it("tiene su renglón, y su «Ver» la muestra", () => {
    const filas = loImportante(v);
    expect(filas.map((f) => f.tipo)).toEqual(["en_pedazos", "fragil"]);
    expect(filas[0]).toMatchObject({ titulo: "A5 sale en 2 pedazos separados", marca: "no_impide", lugares: ["p:5"] });
    const ver = vi.fn();
    const { rerender } = render(<VerificacionPanel verificacion={v} onSeleccionar={ver} />);
    fireEvent.click(screen.getByRole("button", { name: "Ver en el 3D: A5 sale en 2 pedazos separados" }));
    expect(ver).toHaveBeenCalledWith("p:5");
    expect(focoDe(v, "p:5")?.piezas).toEqual(["A5"]);
    rerender(<VerificacionPanel verificacion={v} seleccion="p:5" onSeleccionar={ver} />);
    expect(document.querySelector("[data-ficha-abierta]")!.closest("li")!.textContent).toMatch(/A5 sale en 2 pedazos/);
  });

  it("el cartel también las cuenta aparte", () => {
    expect(fraseDeCambio(queCambio(leer({ problemas: [problema(6, "pieza_fina")] }), v))).toBe("Ahora 1 pieza más sale en pedazos separados.");
  });
});

describe("B5: que entren los títulos", () => {
  const escaleras = Array.from({ length: 6 }, (_, i) => ({ id: i, tipo: "escalera", grupos: [70 + i], peldanos: 15, texto: `Escalera ${i}: no se corta.`, punto: P0 }));

  it("lo que no se corta es una línea; con «Ver cuáles», un solo toque, están todas y el botón al 3D", () => {
    const ver = vi.fn();
    render(<VerificacionPanel verificacion={leer({ no_se_cortan: escaleras })} onSeleccionar={ver} />);
    const fila = within(document.querySelector<HTMLElement>('[data-fila="no_se_corta"]')!);
    expect(fila.getByText("No se cortan 6 escaleras")).toBeTruthy();
    expect(fila.queryByText(/Escalera 0/)).toBeNull();
    fireEvent.click(fila.getByRole("button", { name: "Ver cuáles" }));
    for (let i = 0; i < 6; i++) expect(fila.getByText(`Escalera ${i}: no se corta.`)).toBeTruthy();
    fireEvent.click(fila.getByRole("button", { name: /^Ver en el 3D/ }));
    expect(ver).toHaveBeenCalledWith("s:0");
  });

  it("«Qué hacer» en dos líneas; «más» muestra todo de una vez", () => {
    render(<VerificacionPanel verificacion={leer({ problemas: [1, 2, 3, 4, 5, 6].map((i) => problema(i, "pieza_fina")) })} />);
    const fila = within(document.querySelector<HTMLElement>('[data-fila="fragil"]')!);
    const texto = fila.getByText(/Probá una escala/);
    expect(texto).toHaveClass("line-clamp-2");
    const mas = fila.getByRole("button", { name: /^Más sobre/ });
    expect(mas).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(mas);
    expect(texto).not.toHaveClass("line-clamp-2");
    expect(fila.getAllByRole("listitem")).toHaveLength(6);
  });

  it("«más» sale sólo si hay algo cortado, medido en pantalla", () => {
    const alto = (visible: number, total: number) => {
      vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(visible);
      vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(total);
    };
    const v = leer({ problemas: [1, 2, 3, 4, 5, 6].map((i) => problema(i, "pieza_fina")) });
    const mas = () => within(document.querySelector<HTMLElement>('[data-fila="fragil"]')!).queryByRole("button", { name: /^(Más|Menos) sobre/ });
    alto(32, 32);
    render(<VerificacionPanel verificacion={v} />);
    expect(mas()).toBeNull();
    cleanup();
    alto(32, 48);
    render(<VerificacionPanel verificacion={v} />);
    fireEvent.click(mas()!);
    // Abierto ya no hay nada cortado, pero se tiene que poder volver a plegar.
    expect(mas()!.textContent).toBe("menos");
    vi.restoreAllMocks();
  });

  it("lo que hay que leer antes de tocar un botón va primero, no detrás de «más»", () => {
    render(<VerificacionPanel verificacion={leer({ huecos: [hueco(0, 4)], cerrar_huecos: { ...CERRAR, aviso: "A4 crece hasta 6 cm." } })} onAplicar={vi.fn()} />);
    const fila = document.querySelector<HTMLElement>('[data-fila="huecos"]')!;
    expect(fila.querySelector(".line-clamp-2")!.textContent).toMatch(/^Ojo: A4 crece hasta 6 cm\. Qué hacer: Si no son a propósito/);
  });

  it("el veredicto queda fijo arriba, debajo del cartel de «qué cambió» si está", () => {
    const { rerender } = render(<aside><VerificacionPanel verificacion={leer({ huecos: [hueco(0, 4)] })} /></aside>);
    const fijo = () => document.querySelector("[data-veredicto]")!.closest<HTMLElement>(".sticky")!;
    expect(fijo().style.top).toBe("0px");
    // La caja que lo contiene es la del panel entero: si no, se iría con ella.
    expect(fijo().parentElement!.contains(screen.getByTestId("lo-importante"))).toBe(true);
    const alto = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(64);
    rerender(<aside><div data-testid="que-cambio" /><VerificacionPanel verificacion={leer({ huecos: [hueco(0, 4)] })} /></aside>);
    expect(fijo().style.top).toBe("64px");
    alto.mockRestore();
  });
});

describe("B7: «piezas» son las que tienen código", () => {
  const conPiezas = (n: number, extra: object = {}) =>
    leer({ piezas: Object.fromEntries(Array.from({ length: n }, (_, i) => [`A${i + 1}`, { grupo: i, categoria: "wall" }])), ...extra });
  const sacadas = (grupos: number[]) => ({ no_se_cortan: [{ id: 0, tipo: "sacadas", cantidad: grupos.length, grupos, texto: "x" }] });
  const N = Array.from({ length: 195 }, (_, i) => i);

  it("195 partes del modelo, 61 de ellas piezas: ni «195 piezas» ni una resta inventada", () => {
    // Las piezas de antes son los grupos 0 a 60; quedan 0 después de sacar todo.
    const antes = conPiezas(61);
    const despues = leer({ piezas: {}, ...sacadas(N) });
    expect(fraseDeCambio(queCambio(antes, despues))).toBe("Ya no se cortan 195 partes del modelo (61 piezas).");
    expect(fraseDeCambio(queCambio(despues, antes))).toBe("Vuelven a cortarse 195 partes del modelo (61 piezas).");
  });

  it("si todas eran piezas, se dice «piezas»", () => {
    expect(fraseDeCambio(queCambio(conPiezas(3), leer({ piezas: { A1: { grupo: 0 } }, ...sacadas([1, 2]) })))).toBe("Ya no se cortan 2 piezas.");
  });

  it("los avisos del modo Modelo", () => {
    expect(avisoSacadas(195)).toMatch(/^195 partes del modelo salieron/);
    expect(avisoSacadas(1, 1)).toMatch(/^1 pieza salió/);
    expect(avisoRecuperadas(3, 1)).toBe("3 partes del modelo vuelven a cortarse.");
    expect(avisoRecuperadas(3, 3)).toBe("3 piezas vuelven a cortarse.");
  });
});

describe("B8: el mismo hueco, las dos salidas juntas", () => {
  it("el que cierra el botón dice qué hace cada una; el otro sigue como lo manda el servidor", () => {
    const v = leer({ huecos: [hueco(0, 4), hueco(1, 5)], cerrar_huecos: CERRAR });
    const { rerender } = render(<VerificacionPanel verificacion={v} seleccion={claveHueco(0)} />);
    const ficha = () => document.querySelector("[data-ficha-abierta]")!.textContent!;
    expect(ficha()).toContain("Acá: «Cerrar 2 huecos de una vez» lo tapa en la maqueta. En tu modelo: corregilo para que no vuelva a salir. Si es a propósito, dejalo así.");
    expect(ficha()).not.toMatch(/en la maqueta queda ese hueco/);
    rerender(<VerificacionPanel verificacion={v} seleccion={claveHueco(1)} />);
    expect(ficha()).toMatch(/en la maqueta queda ese hueco/);
    expect(ficha()).not.toMatch(/Acá:/);
  });
});

describe("B9: correcciones que no se aplicaron", () => {
  const TEXTO = "No se aplicó la corrección de la pieza: una de las dos piezas ya no está (se fusionó, se descartó o cambió la escala).";
  const v = leer({
    correcciones_de_borde: [
      { grupo: 4, contra: 11, hasta: "tocar", aplicada: true, pieza: "A4", pieza_contra: "B1", texto: "Alargar A4 1,8 mm hasta tocar a B1." },
      ...[21, 22, 23].map((g) => ({ grupo: g, contra: 11, hasta: "tocar", aplicada: false, pieza: "", pieza_contra: "", texto: TEXTO })),
    ],
  });
  const alLado = { codigoDeSacada: (g: number) => ({ 21: "A14", 22: "A15" })[g] };

  it("cada renglón nombra la pieza; si no se sabe cuál era, lo dice", () => {
    render(<VerificacionPanel verificacion={v} alLado={alLado} onQuitarCorreccion={vi.fn()} />);
    const lista = screen.getByText(/Bordes corregidos/).closest("section")!;
    expect(lista.textContent).toContain("No se aplicó la corrección de A14 contra B1: una de las dos piezas ya no está");
    expect(lista.textContent).toContain("corrección de A15 contra B1:");
    expect(lista.textContent).toContain("corrección de una pieza que ya no está contra B1:");
    expect(within(lista).getAllByRole("button", { name: "Quitar" })).toHaveLength(3);
    // Quien no conecta «Quitar las N» no muestra un botón que no hace nada.
    expect(screen.queryByRole("button", { name: /^Quitar las/ })).toBeNull();
  });

  it("«Quitar las 3» las manda juntas, una sola vez, y no toca la que sí se aplicó", () => {
    const todas = vi.fn();
    render(<VerificacionPanel verificacion={v} alLado={alLado} onQuitarSinAplicar={todas} />);
    const fila = within(document.querySelector<HTMLElement>('[data-fila="sin_aplicar"]')!);
    fireEvent.click(fila.getByRole("button", { name: "Quitar las 3" }));
    expect(todas).toHaveBeenCalledTimes(1);
    expect(todas).toHaveBeenCalledWith({ correcciones: [21, 22, 23].map((grupo) => ({ grupo, contra: 11 })), ediciones: [] });
  });
});

describe("D4: la medida después de sacar algo", () => {
  const medidas = { planta: [60, 60] as [number, number], alto: 7 };
  it("es la del archivo, y lo dice", () => {
    const { rerender } = render(<VerificacionPanel verificacion={leer()} edificio={(x) => <TuEdificio medidas={medidas}>{x}</TuEdificio>} />);
    expect(screen.getByTestId("tu-edificio").textContent).toMatch(/^Tu edificio mide 60 × 60 m de planta y 7 m de alto\./);
    const sin = leer({ no_se_cortan: [{ id: 0, tipo: "sacadas", cantidad: 1, grupos: [9], texto: "x" }] });
    rerender(<VerificacionPanel verificacion={sin} edificio={(x) => <TuEdificio medidas={medidas}>{x}</TuEdificio>} />);
    expect(screen.getByTestId("tu-edificio").textContent).toMatch(/^Tu archivo mide 60 × 60 m de planta y 7 m de alto, contando lo que sacaste\./);
  });
});
