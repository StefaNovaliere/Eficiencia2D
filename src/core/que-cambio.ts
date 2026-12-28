// ============================================================================
// Qué pasó después de un arreglo (lista de arreglos, C4). Compara el reporte de
// antes con el de después, entero, y arma UNA frase: la misma en la revisión y en
// Planchas. No mide nada: cuenta lo que trae cada reporte.
// ============================================================================

import { agruparAvisos } from "./avisos-agrupados";
import {
  avisoGrave,
  avisoImpide,
  avisosMenores,
  faltantesSinDecir,
  huecosSinRepetir,
  lugaresNoArma,
  pedazosYaListados,
  type Lugar,
} from "./cuentas-del-reporte";
import { contarTema, ENCUENTROS } from "./lo-importante";
import { cambioDeMedida, queFalta, veredictoUnico } from "./revision-resumen";
import { problemasSinNudo, type AberturasCerradas, type Verificacion } from "./verificacion";

export interface Segmento {
  texto: string;
  tono: "mejor" | "peor" | "neutro";
}

export interface QueCambio {
  /** `false`: el reporte nuevo no vino. */
  medido: boolean;
  /** Cambió algo del reporte. */
  cambio: boolean;
  /** Algo de lo que decide si se puede cortar quedó peor que antes. */
  empeoro: boolean;
  /** Oraciones, en el orden en que se leen; adentro, separadas por punto y coma. */
  oraciones: Segmento[][];
}

export interface OpcionesDeCambio {
  /** La persona sacó piezas: no es que ahora encajen. */
  saco?: boolean;
  /** El botón era para cortar algo que faltaba. */
  cortaba?: boolean;
  /** Los grupos del lugar tocado: si quedó igual, se dice. */
  lugar?: number[];
  /** Qué se dice si no cambió nada. */
  siNada?: string;
  /** §7.6: vienen al lado del reporte. Sin alguna de las dos, no se comparan. */
  aberturas?: { antes: AberturasCerradas | null | undefined; despues: AberturasCerradas | null | undefined };
}

export const SIN_CAMBIOS = "No cambió nada: seguí con otro arreglo o deshacelo.";
/** Un cambio pedido por la persona sí se hizo, aunque el reporte diga lo mismo. */
export const HECHO_SIN_CAMBIOS = "Hecho. El resultado del armado quedó igual que antes.";

const mm = (n: number) => n.toLocaleString("es-AR", { maximumFractionDigits: n < 1 ? 2 : 1 });
const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const suma = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
/** "1 hueco" / "3 huecos". */
const cuantos = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
const aparecio = (n: number, uno: string, varios: string) => `${n === 1 ? "apareció" : "aparecieron"} ${cuantos(n, uno, varios)}`;

const claveDeGrupos = (xs: number[]) => [...xs].sort((a, b) => a - b).join(",");
const tipoDe = (x: Lugar) => ("tipos" in x ? "" : x.tipo);
const esEncuentro = (x: Lugar) => "tipos" in x || ENCUENTROS.includes(x.tipo);
const lugares = (v: Verificacion): Lugar[] => [...v.nudos, ...problemasSinNudo(v)];
const sacadas = (v: Verificacion) =>
  suma(v.noSeCortan.filter((x) => x.tipo === "sacadas").map((x) => Math.max(x.cantidad, x.grupos.length)));
const gruposSacados = (v: Verificacion) => new Set(v.noSeCortan.filter((x) => x.tipo === "sacadas").flatMap((x) => x.grupos));

/**
 * De lo que la persona sacó entre un reporte y otro, cuántas eran piezas con su código. El reporte cuenta
 * partes del modelo, y una lama pueden ser tres.
 */
function piezasQueSalieron(antes: Verificacion, despues: Verificacion): number {
  const ya = gruposSacados(antes);
  const nuevos = new Set([...gruposSacados(despues)].filter((g) => !ya.has(g)));
  return [...antes.piezas.values()].filter((p) => nuevos.has(p.grupo)).length;
}

/** "11 piezas", si todas lo eran; si no, "195 partes del modelo (61 piezas)". */
function queSalio(n: number, piezas: number): string {
  if (piezas === n) return cuantos(n, "pieza", "piezas");
  return `${cuantos(n, "parte del modelo", "partes del modelo")}${piezas > 0 ? ` (${cuantos(piezas, "pieza", "piezas")})` : ""}`;
}

interface Cuenta {
  de: (v: Verificacion) => number;
  menos: (n: number) => string;
  mas: (n: number) => string;
  /** Más de esto es peor para cortar: se dice primero y se destaca «Deshacer». */
  pesa?: boolean;
  /** Ni mejor ni peor: algo que hay que saber. */
  neutra?: boolean;
}

/** "2 huecos menos sin …" / "aparecieron 2 huecos sin …". */
const cuenta = (de: Cuenta["de"], uno: string, varios: string, cola = "", pesa = false): Cuenta => ({
  de,
  menos: (n) => `${cuantos(n, `${uno} menos`, `${varios} menos`)}${cola}`,
  mas: (n) => `${aparecio(n, uno, varios)}${cola}`,
  pesa,
});

/** Todo lo que trae el reporte, de lo que más decide a lo que menos. Las uniones van aparte. */
const CUENTAS: Cuenta[] = [
  {
    de: (v) =>
      lugaresNoArma(v).filter((x) => !esEncuentro(x)).length +
      agruparAvisos(v.avisosDelModelo.filter(avisoImpide)).length,
    menos: (n) => cuantos(n, "cosa menos que impide armar", "cosas menos que impiden armar"),
    mas: (n) => aparecio(n, "cosa que impide armar", "cosas que impiden armar"),
    pesa: true,
  },
  {
    de: (v) => v.loQueFalta.filter((x) => x.tipo === "piso").length,
    menos: (n) => (n === 1 ? "1 piso o techo menos que falta" : `${n} pisos o techos menos que faltan`),
    mas: (n) => (n === 1 ? "ahora falta 1 piso o techo más" : `ahora faltan ${n} pisos o techos más`),
    pesa: true,
  },
  {
    de: (v) => v.loQueFalta.filter((x) => x.tipo === "pared").length,
    menos: (n) => (n === 1 ? "1 pared grande menos que falta" : `${n} paredes grandes menos que faltan`),
    mas: (n) => (n === 1 ? "ahora falta 1 pared grande más" : `ahora faltan ${n} paredes grandes más`),
    pesa: true,
  },
  cuenta((v) => faltantesSinDecir(v).length, "parte", "partes", " del modelo sin pieza", true),
  {
    de: (v) => pedazosYaListados(v).size,
    menos: (n) => cuantos(n, "pedazo de pared menos que falta", "pedazos de pared menos que faltan"),
    mas: (n) => (n === 1 ? "ahora falta 1 pedazo más de pared" : `ahora faltan ${n} pedazos más de pared`),
    pesa: true,
  },
  {
    de: (v) => contarTema(v, "en_pedazos"),
    menos: (n) => cuantos(n, "pieza menos que sale en pedazos separados", "piezas menos que salen en pedazos separados"),
    mas: (n) => (n === 1 ? "ahora 1 pieza más sale en pedazos separados" : `ahora ${n} piezas más salen en pedazos separados`),
    pesa: true,
  },
  {
    de: (v) => contarTema(v, "fragil"),
    menos: (n) => cuantos(n, "pieza menos que se puede romper", "piezas menos que se pueden romper"),
    mas: (n) => aparecio(n, "pieza que se puede romper", "piezas que se pueden romper"),
    pesa: true,
  },
  cuenta((v) => contarTema(v, "sin_comprobar"), "pieza", "piezas", " sin comprobar", true),
  {
    de: (v) => v.edicionesDeBorde.filter((e) => e.estado !== "aplicada").length + v.correccionesDeBorde.filter((c) => !c.aplicada).length,
    menos: (n) => cuantos(n, "corrección tuya menos sin aplicar", "correcciones tuyas menos sin aplicar"),
    mas: (n) => (n === 1 ? "1 corrección tuya no se aplicó" : `${n} correcciones tuyas no se aplicaron`),
    pesa: true,
  },
  cuenta((v) => huecosSinRepetir(v).length, "hueco", "huecos"),
  cuenta((v) => v.inventado.length, "pieza", "piezas", " con material que tu modelo no tiene"),
  cuenta((v) => agruparAvisos(v.avisosDelModelo.filter((a) => avisoGrave(a) && !avisoImpide(a))).length, "error", "errores", " del modelo para corregir"),
  cuenta((v) => v.sinMedir.length, "parte", "partes", " del control sin medir"),
  cuenta((v) => v.curvados.length, "pieza curvada", "piezas curvadas", " sin comprobar"),
  // Lo que no cae en ninguna otra cuenta: una ranura sin cortar, un tipo que no conocemos.
  cuenta((v) => contarTema(v, "otro"), "cosa", "cosas", " para mirar"),
  cuenta((v) => avisosMenores(v).modelo + avisosMenores(v).terminacion, "aviso menor", "avisos menores"),
  { ...cuenta((v) => v.preguntas.length, "pregunta", "preguntas", " para contestar"), neutra: true },
  {
    de: (v) => suma(v.noSeCortan.filter((x) => x.tipo !== "sacadas" && x.tipo !== "acetato").map((x) => Math.max(x.cantidad, 1))),
    menos: (n) => cuantos(n, "cosa menos queda sin cortar", "cosas menos quedan sin cortar"),
    mas: (n) => cuantos(n, "cosa más queda sin cortar", "cosas más quedan sin cortar"),
    neutra: true,
  },
];

/** Qué cosas hay, no cuántas: para no decir "no cambió nada" si se fue una y vino otra. */
function firma(v: Verificacion): string {
  return [
    v.veredicto,
    ...lugares(v).map((x) => `l${tipoDe(x)}:${x.estado}:${claveDeGrupos(x.grupos)}`),
    ...v.faltantes.map((x) => `f${claveDeGrupos(x.grupos)}`),
    ...v.huecos.map((x) => `h${claveDeGrupos(x.grupos)}`),
    ...v.inventado.map((x) => `i${x.grupo}`),
  ]
    .sort()
    .join("|");
}

/** Acá la medida es lo que queda de material: menos es peor, al revés que en un encuentro. */
const FINAS = ["tira_fragil", "pieza_fina"];

/** Los lugares que siguen en el mismo estado, con otra medida (A5). */
function cambiosDeMedida(antes: Verificacion, despues: Verificacion) {
  const porClave = (v: Verificacion) => {
    const m = new Map<string, Lugar | null>();
    for (const x of lugares(v)) {
      if (x.grupos.length === 0 || !(esEncuentro(x) || FINAS.includes(tipoDe(x)))) continue;
      const k = `${tipoDe(x)}:${x.estado}:${claveDeGrupos(x.grupos)}`;
      // Dos lugares entre las mismas piezas no se pueden emparejar sin adivinar.
      m.set(k, m.has(k) ? null : x);
    }
    return m;
  };
  const viejos = porClave(antes);
  return [...porClave(despues)].flatMap(([k, x]) => {
    const m = x && cambioDeMedida(viejos.get(k)?.peorMm, x);
    return m ? [{ piezas: x.piezas.join(" · "), antes: m.antes, despues: m.despues, peor: m.empeoro !== FINAS.includes(tipoDe(x)) }] : [];
  });
}

const deA = (a: number, b: number) => `de ${mm(a)} a ${mm(b)} mm`;

/** El veredicto, sólo si cambió, con los tres niveles que se ven arriba en la revisión. */
function cambioDeVeredicto(antes: Verificacion, despues: Verificacion, saco: boolean): Segmento | null {
  const [a, d] = [veredictoUnico(antes).nivel, veredictoUnico(despues).nivel];
  if (a === d) return null;
  const sin = saco ? ", pero sin lo que sacaste" : "";
  if (d === "no_arma") return { texto: "Dejó de armar", tono: "peor" };
  if (d === "arma") return { texto: `Ahora arma y podés cortar${sin}`, tono: "mejor" };
  const falta = queFalta(despues);
  if (a === "no_arma") {
    // §7.22: si falta un piso o una pared grande nunca se dice que arma.
    return falta ? { texto: `Las piezas ya encajan, pero ${falta}`, tono: "neutro" } : { texto: `Ahora arma${sin}`, tono: "mejor" };
  }
  return { texto: `Antes podías cortar; ahora ${falta ?? "hay algo para mirar"}`, tono: "peor" };
}

export function queCambio(
  antes: Verificacion | null | undefined,
  despues: Verificacion | null | undefined,
  { saco = false, cortaba = false, lugar = [], siNada = SIN_CAMBIOS, aberturas }: OpcionesDeCambio = {},
): QueCambio {
  const sola = (texto: string, medido = true): QueCambio => ({
    medido,
    cambio: false,
    empeoro: false,
    oraciones: [[{ texto: texto.replace(/\.$/, ""), tono: medido ? "neutro" : "peor" }]],
  });
  if (!despues) return sola("No se pudo volver a medir el armado: no sabemos si este cambio sirvió", false);
  if (!antes) return sola(`Antes no se había podido medir; ahora sí: «${veredictoUnico(despues).fraseSola}»`);

  const partes: Segmento[] = [];
  let empeoro = false;
  const poner = (texto: string, tono: Segmento["tono"], pesa = false) => {
    partes.push({ texto, tono });
    if (pesa && tono === "peor") empeoro = true;
  };

  // Las uniones. Pasar de no encajar a tener poco juego no es que algo empeoró.
  const enEstado = (v: Verificacion, no: boolean) =>
    lugares(v).filter((x) => esEncuentro(x) && x.pedazoQueFalta == null && (x.estado === "no_arma") === no).length;
  const uNo = despues.resumen.unionesNoArma - antes.resumen.unionesNoArma;
  const uJuego = despues.resumen.unionesRevisar - antes.resumen.unionesRevisar;
  // Si las uniones suman lo mismo, puede haber cambiado en cuántos lugares están.
  const no = uNo !== 0 ? uNo : enEstado(despues, true) - enEstado(antes, true);
  const [union, uniones] = uNo !== 0 ? ["unión", "uniones"] : ["lugar", "lugares"];
  const que = uNo !== 0 ? ["que no encaja", "que no encajan"] : ["donde no encajan", "donde no encajan"];
  if (no > 0) poner(aparecio(no, `${union} ${que[0]}`, `${uniones} ${que[1]}`), "peor", true);
  if (no < 0) poner(cuantos(-no, `${union} menos ${que[0]}`, `${uniones} menos ${que[1]}`), "mejor");
  const juego = uJuego !== 0 ? uJuego : uNo === 0 ? enEstado(despues, false) - enEstado(antes, false) : 0;
  const [u1, uN] = uJuego !== 0 ? ["unión", "uniones"] : ["lugar", "lugares"];
  if (juego > 0) poner(`${cuantos(juego, `${u1} más`, `${uN} más`)} con poco juego`, juego <= -no ? "neutro" : "peor", true);
  if (juego < 0) poner(`${cuantos(-juego, `${u1} menos`, `${uN} menos`)} con poco juego`, no > 0 ? "neutro" : "mejor");

  for (const c of CUENTAS) {
    const n = c.de(despues) - c.de(antes);
    if (n !== 0) poner(n < 0 ? c.menos(-n) : c.mas(n), c.neutra ? "neutro" : n < 0 ? "mejor" : "peor", c.pesa);
  }

  // Lo que falta puede achicarse o crecer sin que cambie cuántas partes son.
  const m2 = (v: Verificacion) => Math.round(suma(v.faltantes.map((f) => f.areaM2Edificio)));
  const [a2, d2] = [m2(antes), m2(despues)];
  if (a2 !== d2 && (cortaba || antes.faltantes.length === despues.faltantes.length || antes.loQueFalta.length !== despues.loQueFalta.length)) {
    poner(`lo que falta de tu modelo ${d2 < a2 ? "bajó" : "subió"} de ${a2} a ${d2} m²`, d2 < a2 ? "mejor" : "peor", true);
  }
  if (cortaba && d2 >= a2 && antes.loQueFalta.length <= despues.loQueFalta.length) poner("el programa no pudo cortar lo que faltaba", "peor", true);

  // Con otra escala u otra placa, los milímetros de antes y de después no se comparan.
  if (antes.escala === despues.escala && antes.espesorPlacaMm === despues.espesorPlacaMm) {
    const medidas = cambiosDeMedida(antes, despues);
    for (const peor of [true, false]) {
      const xs = medidas
        .filter((m) => m.peor === peor)
        .sort((a, b) => Math.abs(b.despues - b.antes) - Math.abs(a.despues - a.antes));
      if (xs.length === 0) continue;
      const x = xs[0];
      const verbo = peor ? "empeor" : "mejor";
      poner(
        xs.length === 1 ? `${x.piezas} ${verbo}ó: pasó ${deA(x.antes, x.despues)}` : `${xs.length} lugares ${verbo}aron (el que más, ${x.piezas}: ${deA(x.antes, x.despues)})`,
        peor ? "peor" : "mejor",
        true,
      );
    }
    const mayor = (v: Verificacion) => Math.max(0, ...huecosSinRepetir(v).map((h) => h.medidaMm));
    const [h0, h1] = [mayor(antes), mayor(despues)];
    if (huecosSinRepetir(antes).length === huecosSinRepetir(despues).length && Math.abs(h0 - h1) >= 0.05) {
      poner(`el hueco más grande pasó ${deA(h0, h1)}`, h1 > h0 ? "peor" : "mejor");
    }
  }

  if (aberturas && aberturas.antes !== undefined && aberturas.despues !== undefined) {
    const cerradas = (a: AberturasCerradas | null) => (a ? (a.aberturas ?? a.total) : 0);
    const n = cerradas(aberturas.despues) - cerradas(aberturas.antes);
    const como = n > 0 ? "más" : "menos";
    if (n !== 0) {
      poner(
        cuantos(Math.abs(n), `abertura ${como} sale cerrada`, `aberturas ${como} salen cerradas`),
        n > 0 && aberturas.despues?.vanosAbiertos ? "peor" : "neutro",
      );
    }
  }

  const quitadas = sacadas(despues) - sacadas(antes);
  const salieron = piezasQueSalieron(antes, despues);
  const volvieron = piezasQueSalieron(despues, antes);
  const piezas = despues.piezas.size - antes.piezas.size + salieron - volvieron;
  if (piezas !== 0 && !(saco && quitadas === 0)) {
    poner(cuantos(Math.abs(piezas), `pieza ${piezas > 0 ? "más" : "menos"} para cortar`, `piezas ${piezas > 0 ? "más" : "menos"} para cortar`), "neutro");
  }

  // Lo que hizo la persona va primero: sacar una pieza no es que ahora encaje.
  const hizo: Segmento[] = [];
  if (quitadas > 0) hizo.push({ texto: `${quitadas === 1 ? "ya no se corta" : "ya no se cortan"} ${queSalio(quitadas, salieron)}`, tono: "neutro" });
  else if (quitadas < 0) hizo.push({ texto: `${quitadas === -1 ? "vuelve a cortarse" : "vuelven a cortarse"} ${queSalio(-quitadas, volvieron)}`, tono: "neutro" });
  else if (saco) hizo.push({ texto: "ya no se corta", tono: "neutro" });

  const veredicto = cambioDeVeredicto(antes, despues, saco);
  if (veredicto?.tono === "peor") empeoro = true;
  if (!veredicto && partes.length === 0 && hizo.length === 0) {
    if (firma(antes) === firma(despues)) return sola(siNada);
    partes.push({ texto: "las cuentas son las mismas, pero cambiaron los lugares: miralos de nuevo", tono: "neutro" });
  }

  const tocado = (v: Verificacion) => (lugar.length > 0 ? v.nudos.find((n) => claveDeGrupos(n.grupos) === claveDeGrupos(lugar)) : undefined);
  const [t0, t1] = [tocado(antes), tocado(despues)];
  if (t0 && t1 && t0.estado === t1.estado && Math.abs(t0.peorMm - t1.peorMm) < 0.05) {
    partes.push({ texto: "el lugar que tocaste sigue igual", tono: "neutro" });
  }

  // Lo peor va primero, salvo que el veredicto haya mejorado: ahí sigue la buena noticia.
  const orden: Segmento["tono"][] = veredicto?.tono === "mejor" ? ["mejor", "peor", "neutro"] : ["peor", "mejor", "neutro"];
  const resto = [...hizo, ...orden.flatMap((t) => partes.filter((p) => p.tono === t))];
  if (resto.length > 0) resto[0] = { ...resto[0], texto: mayuscula(resto[0].texto) };
  return { medido: true, cambio: true, empeoro, oraciones: [veredicto ? [veredicto] : [], resto].filter((o) => o.length > 0) };
}

/** Todo junto, como se lee. */
export const fraseDeCambio = (q: QueCambio): string => q.oraciones.map((o) => `${o.map((s) => s.texto).join("; ")}.`).join(" ");
