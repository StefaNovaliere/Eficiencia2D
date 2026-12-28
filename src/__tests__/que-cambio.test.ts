// Tercera prueba de uso, C4: la frase de después de un arreglo, con los casos que vieron las personas.
import { describe, expect, it } from "vitest";
import { fraseDeCambio, HECHO_SIN_CAMBIOS, queCambio } from "@/core/que-cambio";
import { parseAberturasCerradas, parseVerificacion } from "@/core/verificacion";

const P0 = { x: 0, y: 0, z: 0 };
const leer = (extra: object = {}) =>
  parseVerificacion({
    version: 2, escala: 100, espesor_placa_mm: 3, veredicto: "listo", resumen: { uniones: 20, uniones_ok: 20 }, piezas: {}, nudos: [], problemas: [],
    uniones: [], terminaciones: [], huecos: [], inventado: [], faltantes: [], avisos_del_modelo: [], ...extra,
  })!;
const nudo = (id: number, extra: object = {}) => ({
  id, estado: "no_arma", quien: "motor", titulo: "x", tipos: ["choque"], piezas: [`A${id}`, "B1"], grupos: [id, 99], punto: P0, uniones: [], problemas: [], peor_mm: 1.3, peor_cm_edificio: 13, acciones: [], ...extra,
});
const hueco = (g: number, mm = 0.6) => ({ id: g, piezas: [`A${g}`, "B1"], grupos: [g, 99], medida_mm: mm, medida_cm_edificio: mm * 10, largo_cm_edificio: 90, punto: P0, texto: "h", pregunta: "?" });
const falta = (g: number, m2 = 2) => ({ id: g, tipo: "recorte_a_mano", grupos: [g], etiqueta: `M${g}`, area_m2_edificio: m2, texto: "f", punto: P0 });
const piso = { id: 0, tipo: "piso", entero: true, titulo: "Falta un piso", que_hacer: "x", faltantes: [7], accion: null };
const frase = (a: object, b: object, o = {}) => fraseDeCambio(queCambio(leer(a), leer(b), o));

describe("la frase de después de un arreglo", () => {
  it("cerrar un hueco que pasa el veredicto a verde", () => {
    expect(frase({ veredicto: "revisar", huecos: [hueco(1)] }, {})).toBe("Ahora arma y podés cortar. 1 hueco menos.");
  });

  it("corregir encuentros: de «no arma» a «arma», con otras cuentas que suben", () => {
    const antes = { veredicto: "no_arma", nudos: [nudo(1), nudo(2)], resumen: { uniones: 20, uniones_ok: 18, uniones_no_arma: 2 } };
    const despues = { veredicto: "revisar", faltantes: [falta(7)], resumen: { uniones: 20, uniones_ok: 20 } };
    expect(frase(antes, despues)).toBe("Ahora arma. 2 uniones menos que no encajan; apareció 1 parte del modelo sin pieza.");
    const conJuego = { veredicto: "revisar", nudos: [nudo(1, { estado: "revisar" }), nudo(2, { estado: "revisar" })], resumen: { uniones: 20, uniones_ok: 18, uniones_revisar: 2 } };
    const q = queCambio(leer(antes), leer(conJuego));
    expect(fraseDeCambio(q)).toBe("Ahora arma. 2 uniones menos que no encajan; 2 uniones más con poco juego.");
    expect(q.empeoro).toBe(false);
  });

  it("mover un borde que hace aparecer un faltante: lo peor va primero", () => {
    const juego = { veredicto: "revisar", nudos: [nudo(1, { estado: "revisar" })], resumen: { uniones: 20, uniones_ok: 19, uniones_revisar: 1 } };
    const q = queCambio(leer(juego), leer({ veredicto: "revisar", faltantes: [falta(7)] }));
    expect(fraseDeCambio(q)).toBe("Apareció 1 parte del modelo sin pieza; 1 unión menos con poco juego.");
    expect(q.empeoro).toBe(true);
  });

  it("sacar una pieza no se cuenta como que ahora encaja", () => {
    const antes = { veredicto: "no_arma", nudos: [nudo(1)], resumen: { uniones: 20, uniones_ok: 19, uniones_no_arma: 1 }, piezas: { A1: { grupo: 1 }, B1: { grupo: 99 } } };
    const despues = { no_se_cortan: [{ id: 0, tipo: "sacadas", cantidad: 1, grupos: [1], texto: "x" }], piezas: { B1: { grupo: 99 } } };
    expect(frase(antes, despues, { saco: true })).toBe("Ahora arma y podés cortar, pero sin lo que sacaste. Ya no se corta 1 pieza; 1 unión menos que no encaja.");
    expect(frase(despues, antes)).toBe("Dejó de armar. Vuelve a cortarse 1 pieza; apareció 1 unión que no encaja.");
  });

  it("si falta un piso nunca dice que arma", () => {
    const antes = { veredicto: "no_arma", nudos: [nudo(1)], faltantes: [falta(7, 86)], lo_que_falta: [piso], resumen: { uniones: 20, uniones_no_arma: 1 } };
    const despues = { veredicto: "revisar", faltantes: [falta(7, 86)], lo_que_falta: [piso], resumen: { uniones: 20 } };
    expect(frase(antes, despues)).toBe("Las piezas ya encajan, pero falta un piso o un techo. 1 unión menos que no encaja.");
  });

  it("cortar un piso que faltaba: cuánto bajó, o que no se pudo", () => {
    const antes = { veredicto: "revisar", faltantes: [falta(7, 86), falta(8, 11)], lo_que_falta: [piso] };
    expect(frase(antes, { veredicto: "revisar", faltantes: [falta(8, 11)] }, { cortaba: true })).toBe(
      "1 piso o techo menos que falta; lo que falta de tu modelo bajó de 97 a 11 m².",
    );
    const q = queCambio(leer(antes), leer(antes), { cortaba: true });
    expect(fraseDeCambio(q)).toBe("El programa no pudo cortar lo que faltaba.");
    expect(q.empeoro).toBe(true);
  });

  it("nada cambió, y lo que parece nada pero no lo es", () => {
    const base = { veredicto: "revisar", nudos: [nudo(1, { estado: "revisar" })], huecos: [hueco(3)] };
    expect(frase(base, base)).toBe("No cambió nada: seguí con otro arreglo o deshacelo.");
    expect(frase(base, base, { siNada: HECHO_SIN_CAMBIOS })).toBe(HECHO_SIN_CAMBIOS);
    // El mismo lugar, con otra medida.
    expect(frase(base, { ...base, nudos: [nudo(1, { estado: "revisar", peor_mm: 2.6 })] })).toBe("A1 · B1 empeoró: pasó de 1,3 a 2,6 mm.");
    expect(frase(base, { ...base, huecos: [hueco(3, 0.3)] })).toBe("El hueco más grande pasó de 0,6 a 0,3 mm.");
    // En una tira fina es al revés: menos material es peor.
    const tira = (mm: number) => ({ veredicto: "revisar", problemas: [{ id: 0, tipo: "tira_fragil", estado: "revisar", quien: "decidir", titulo: "x", piezas: ["A3"], grupos: [3], peor_mm: mm, acciones: [] }] });
    expect(frase(tira(0.7), tira(0.5))).toBe("A3 empeoró: pasó de 0,7 a 0,5 mm.");
    // Se fue uno y vino otro.
    expect(frase(base, { ...base, huecos: [hueco(4)] })).toMatch(/cambiaron los lugares/);
    // A otra escala los milímetros no se comparan.
    expect(frase(base, { ...base, escala: 50, nudos: [nudo(1, { estado: "revisar", peor_mm: 2.6 })] })).toMatch(/^No cambió nada/);
  });

  it("una pregunta nueva, el lugar tocado que sigue igual y las aberturas", () => {
    const base = { veredicto: "revisar", nudos: [nudo(1, { estado: "revisar" })] };
    const conPregunta = { ...base, preguntas: [{ id: "cortar", texto: "¿Las cortamos?", grupos: [{ id: "v", texto: "x", piezas: ["A5"], grupos: [5] }] }] };
    expect(frase(base, conPregunta, { lugar: [99, 1] })).toBe("Apareció 1 pregunta para contestar; el lugar que tocaste sigue igual.");
    const ab = (n: number, abiertos: boolean) => parseAberturasCerradas({ total: n, aberturas: n, vanos_abiertos: abiertos, por_causa: {}, muros: [], texto: "" });
    expect(frase(base, base, { aberturas: { antes: null, despues: ab(3, false) } })).toBe("3 aberturas más salen cerradas.");
  });

  it("sin reporte de antes o de después no se inventa una comparación", () => {
    expect(fraseDeCambio(queCambio(leer(), null))).toBe("No se pudo volver a medir el armado: no sabemos si este cambio sirvió.");
    expect(fraseDeCambio(queCambio(null, leer()))).toBe("Antes no se había podido medir; ahora sí: «Arma: podés cortar».");
  });
});
