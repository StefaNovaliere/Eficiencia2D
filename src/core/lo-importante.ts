import {
  aberturasCerradasSinPedir,
  accionesDeMoverBorde,
  claveAvisoModelo,
  claveFaltante,
  claveHueco,
  claveInventado,
  claveNoSeCorta,
  claveNudo,
  clavePieza,
  claveProblema,
  formatoCm,
  problemasSinNudo,
  type AberturasCerradas,
  type AccionProblema,
  type HuecoVerificacion,
  type NoSeCortaVerificacion,
  type Verificacion,
} from "@/core/verificacion";
import type { CorreccionInformada } from "@/core/correcciones-borde";
import { agruparAvisos, medidaCorta, type GrupoDeAvisos } from "@/core/avisos-agrupados";
import {
  avisoGrave,
  avisoImpide,
  faltantesSinDecir,
  huecosSinRepetir,
  lugaresNoArma,
  type Lugar,
} from "@/core/cuentas-del-reporte";

/** Un renglón de los que importan: qué pasa, qué hacer y dónde está. */
export interface FilaImportante {
  tipo:
    | "piso"
    | "pared"
    | "no_arma"
    | "sin_medir"
    | "parte"
    | "pedazo"
    | "en_pedazos"
    | "abertura"
    | "no_se_corta"
    | "sacadas"
    | "modelo"
    | "sin_comprobar"
    | "fragil"
    | "sin_aplicar"
    | "inventado"
    | "juego"
    | "huecos"
    | "curvado"
    | "otro";
  titulo: string;
  queHacer: string;
  /** Claves de selección: "Ver" las recorre en el 3D. Vacío: no tiene un lugar. */
  lugares: string[];
  accion: AccionProblema | null;
  /** Lo que conviene leer con el título: cuáles son, por qué. Un renglón cada uno. */
  detalle?: string[];
  /** Los grupos que la persona sacó, para «Recuperarlas». */
  recuperar?: number[];
  /** Si hay que corregirlo o se puede seguir. La pone `loImportante` en todos los renglones. */
  marca?: MarcaDeFila;
}

/** `sin_comprobar`: no se midió, así que tampoco se dice que «no impide armar». */
export type MarcaDeFila = "impide" | "corregir" | "sin_comprobar" | "mirar" | "no_impide";

export const TEXTO_MARCA_FILA: Record<MarcaDeFila, string> = {
  impide: "Impide armar",
  corregir: "Corregir antes de cortar",
  sin_comprobar: "Sin comprobar",
  mirar: "Para mirar",
  no_impide: "No impide armar",
};

function marcaDeFila(v: Verificacion, tipo: FilaImportante["tipo"]): MarcaDeFila {
  switch (tipo) {
    case "no_arma":
      return "impide";
    case "modelo":
      return v.avisosDelModelo.some(avisoImpide) ? "impide" : "corregir";
    case "piso":
    case "pared":
      return "corregir";
    case "sin_medir":
    case "sin_comprobar":
    case "curvado":
      return "sin_comprobar";
    default:
      // §7.22: mientras falte un piso o una pared grande no se suaviza nada.
      return v.loQueFalta.length > 0 ? "mirar" : "no_impide";
  }
}

/** Lo que cambia la maqueta y no viene en la verificación, sino al lado, en la misma respuesta. */
export interface DatosDeAlLado {
  /** §7.6. Sin pasarlo, el renglón de las aberturas no sale. */
  aberturasCerradas?: AberturasCerradas | null;
  /** Un servidor anterior no manda el dato: sólo el texto del aviso. */
  textoAberturas?: string | null;
  /** La pieza de un grupo fusionado con otro (los demás salen de la verificación). */
  piezaDeGrupo?: (grupo: number) => string | null | undefined;
  /** El código ("A5") que tenía lo sacado, si era una pieza. El reporte cuenta partes del modelo: una lama pueden ser tres. */
  codigoDeSacada?: (grupo: number) => string | null | undefined;
  /** Cómo se llama en el modelo, para lo que no tiene código. */
  nombreEnElModelo?: (grupo: number) => string | null | undefined;
}

const EN_PEDAZOS = ["pieza_partida", "pieza_en_pedazos"];
const FRAGILES = ["tira_fragil", "pieza_fina"];
export const ENCUENTROS = ["choque", "luz", "superpuestas"];

/** De qué trata un lugar. Cada uno cae en un tema y sólo en uno: el renglón de arriba, la sección de abajo y «qué cambió» cuentan con esto. */
export type TemaDeLugar = "no_arma" | "pedazo" | "en_pedazos" | "sin_comprobar" | "fragil" | "juego" | "otro";

export function temaDe(x: Lugar): TemaDeLugar {
  if (x.estado === "no_arma") return "no_arma";
  if (x.pedazoQueFalta != null) return "pedazo";
  if ("tipos" in x || ENCUENTROS.includes(x.tipo)) return "juego";
  if (EN_PEDAZOS.includes(x.tipo)) return "en_pedazos";
  if (FRAGILES.includes(x.tipo)) return "fragil";
  return x.tipo === "sin_verificar" ? "sin_comprobar" : "otro";
}

const lugaresDeTema = (v: Verificacion, tema: TemaDeLugar): Lugar[] =>
  [...v.nudos, ...problemasSinNudo(v)].filter((x) => temaDe(x) === tema);
export const contarTema = (v: Verificacion, tema: TemaDeLugar) => lugaresDeTema(v, tema).length;

const NOMBRE_DE_TEMA: Record<TemaDeLugar, [string, string]> = {
  no_arma: ["no encaja", "no encajan"],
  pedazo: ["pedazo de pared que falta", "pedazos de pared que faltan"],
  en_pedazos: ["sale en pedazos", "salen en pedazos"],
  sin_comprobar: ["sin comprobar", "sin comprobar"],
  fragil: ["se puede romper", "se pueden romper"],
  juego: ["con poco juego", "con poco juego"],
  otro: ["para mirar", "para mirar"],
};

/** "5 se pueden romper, 1 sale en pedazos": lo que tiene adentro una sección, con los temas de «Primero, esto». */
export function composicion(xs: Lugar[]): string {
  const por = new Map<TemaDeLugar, number>();
  for (const x of xs) por.set(temaDe(x), (por.get(temaDe(x)) ?? 0) + 1);
  return [...por].map(([t, n]) => `${n} ${NOMBRE_DE_TEMA[t][n === 1 ? 0 : 1]}`).join(", ");
}

const COMO_CORREGIR: Record<string, string> = {
  sin_espesor: "En tu programa 3D, dale espesor a esa superficie y volvé a subir el modelo.",
  abierto: "En tu programa 3D, cerrá la cara que falta y volvé a subir el modelo.",
};

const nf = (n: number, dec = 1) => n.toLocaleString("es-AR", { maximumFractionDigits: dec });
const minuscula = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);
/** Milímetros de maqueta: con dos decimales si es menos de uno. */
const mm = (n: number) => `${nf(n, n < 1 ? 2 : 1)} mm`;
const claveDe = (x: Lugar) => ("tipos" in x ? claveNudo(x.id) : claveProblema(x.id));

/** "a, b y c". */
export function enLista(xs: string[]): string {
  return xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} y ${xs[xs.length - 1]}`;
}

/** "A12 · B1: hueco de 0,6 mm en la maqueta (5,9 cm del edificio)": primero la que decide. */
export function tituloHuecoEnMaqueta(h: HuecoVerificacion): string {
  return `${h.piezas.join(" · ")}: hueco de ${mm(h.medidaMm)} en la maqueta (${formatoCm(h.medidaCmEdificio)} cm del edificio)`;
}

/**
 * Los títulos de los avisos del modelo llegan armados y en cm del edificio: no se reescriben, se
 * dice al lado cuánto es en la maqueta. `null` si el título no nombra esa medida (en una cara que
 * falta, por ejemplo, la medida es el largo del borde y no decide nada).
 */
export function avisoEnMaqueta(g: GrupoDeAvisos, escala: number): string | null {
  const m = g.peor.medidaM;
  const corta = medidaCorta(g.peor);
  if (m == null || !(m > 0) || !(escala > 0) || !corta || !g.titulo.includes(corta)) return null;
  return `${corta} son ${mm((m * 1000) / escala)} en la maqueta`;
}

const QUE_NO_SE_CORTA: Record<string, [string, string]> = {
  escalera: ["escalera", "escaleras"],
  escalonado: ["elemento escalonado", "elementos escalonados"],
  columnas: ["columna", "columnas"],
  parantes: ["parante o listón", "parantes o listones"],
  objetos_sin_pieza: ["objeto", "objetos"],
};

const primeroDeSuTipo = (x: NoSeCortaVerificacion, i: number, xs: NoSeCortaVerificacion[]) =>
  xs.findIndex((y) => y.tipo === x.tipo) === i;

/** "No se cortan 6 escaleras y 8 columnas". */
function tituloNoSeCorta(xs: NoSeCortaVerificacion[]): string {
  const por = new Map<string, number>();
  for (const x of xs) {
    const k = x.tipo in QUE_NO_SE_CORTA ? x.tipo : "";
    por.set(k, (por.get(k) ?? 0) + Math.max(x.cantidad, 1));
  }
  const total = [...por.values()].reduce((a, b) => a + b, 0);
  const partes = [...por].map(([k, n]) => `${n} ${(QUE_NO_SE_CORTA[k] ?? ["cosa más", "cosas más"])[n === 1 ? 0 : 1]}`);
  return `${total === 1 ? "No se corta" : "No se cortan"} ${enLista(partes)}`;
}

const tituloSacadas = (n: number, sonPiezas: boolean) =>
  n === 1
    ? `Sacaste 1 ${sonPiezas ? "pieza" : "parte del modelo"}: no se corta`
    : `Sacaste ${n} ${sonPiezas ? "piezas" : "partes del modelo"}: no se cortan`;

/** La acción que arregla todo junto, con lo que hay que leer antes de tocarla. */
const loQueDice = (x: { texto: string; accion: AccionProblema }) =>
  [x.texto, x.accion.aviso ?? ""].filter((t) => t !== "");

/**
 * «Primero, esto»: UN renglón por tema, sin tope, del que más cambia la maqueta al que menos.
 * Lo que no está acá son los avisos menores (`avisosMenores`): quedan abajo, con su cantidad.
 */
export function loImportante(v: Verificacion, alLado: DatosDeAlLado = {}): FilaImportante[] {
  const filas: FilaImportante[] = [];

  for (const tipo of ["piso", "pared"] as const) {
    const xs = v.loQueFalta.filter((x) => x.tipo === tipo);
    if (xs.length === 0) continue;
    const otros = xs.length - 1;
    const que = tipo === "piso" ? (otros === 1 ? "otro piso o techo" : `otros ${otros} pisos o techos`) : otros === 1 ? "otra pared" : `otras ${otros} paredes`;
    filas.push({
      tipo,
      titulo: xs[0].titulo + (otros > 0 ? `. Y ${que} más` : ""),
      queHacer: xs[0].queHacer,
      lugares: xs.flatMap((x) => x.faltantes.slice(0, 1)).map(claveFaltante),
      accion: xs[0].accion,
    });
  }

  const pedazos = lugaresDeTema(v, "pedazo");
  const enPedazos = lugaresDeTema(v, "en_pedazos");
  const sinVerificar = lugaresDeTema(v, "sin_comprobar");
  const fragiles = lugaresDeTema(v, "fragil");
  const juego = lugaresDeTema(v, "juego");
  const otros = lugaresDeTema(v, "otro");

  const noArman = lugaresNoArma(v);
  if (noArman.length > 0) {
    const conBotones = noArman.some((x) => accionesDeMoverBorde(v, x).length > 0 || x.acciones.some((a) => a.aplicar));
    filas.push({
      tipo: "no_arma",
      titulo: noArman.length === 1 ? noArman[0].titulo : `${noArman.length} lugares donde las piezas no encajan`,
      queHacer: v.corregirTodas
        ? `Tocá «${v.corregirTodas.accion.etiqueta}». Lo que quede, de a uno con «Ver».`
        : conBotones
          ? "Tocá «Ver»: en cada lugar hay botones para probar, y volvemos a medir."
          : noArman.every((x) => x.quien === "modelo")
            ? "Corregilo en tu modelo 3D: con «Ver» te mostramos dónde y cuánto."
            : "Probá una escala más grande o una placa más fina, acá arriba.",
      lugares: noArman.map(claveDe),
      accion: v.corregirTodas?.accion ?? null,
      detalle: v.corregirTodas ? loQueDice(v.corregirTodas) : undefined,
    });
  }

  // Lo que hay que corregir en el modelo va antes que lo que sólo hay que mirar.
  const graves = v.avisosDelModelo.filter(avisoGrave);
  if (graves.length > 0) {
    const distintos = agruparAvisos(graves);
    const medida = avisoEnMaqueta(distintos[0], v.escala);
    const detalle = [medida ?? "", ...(distintos.length > 1 ? distintos.map((g) => g.titulo) : [])].filter(Boolean);
    filas.push({
      tipo: "modelo",
      titulo: distintos.length === 1 ? distintos[0].titulo : `Tu modelo trae ${distintos.length} errores para corregir. El primero: ${distintos[0].titulo}`,
      queHacer: COMO_CORREGIR[graves[0].tipo] ?? "Corregilo en tu programa 3D y volvé a subirlo: con «Ver» te mostramos dónde y cuánto.",
      lugares: graves.map((a) => claveAvisoModelo(a.id)),
      accion: null,
      detalle: detalle.length > 0 ? detalle : undefined,
    });
  }

  if (v.sinMedir.length > 0) {
    const textos = v.sinMedir.map((x) => x.texto || `No pudimos revisar ${x.parte.replace(/_/g, " ")}.`);
    filas.push({
      tipo: "sin_medir",
      titulo: textos.length === 1 ? textos[0] : `${textos.length} partes del control no las pudimos medir`,
      queHacer: "Revisá esa parte a ojo antes de cortar: ahí no podemos decir si está bien.",
      lugares: [],
      accion: null,
      detalle: textos.length === 1 ? undefined : textos,
    });
  }

  const partes = faltantesSinDecir(v);
  if (partes.length > 0) {
    const m2 = partes.reduce((t, f) => t + f.areaM2Edificio, 0);
    const curvas = partes.filter((f) => f.tipo === "superficie_curva").length;
    filas.push({
      tipo: "parte",
      titulo:
        `${partes.length === 1 ? "Falta 1 parte" : `Faltan ${partes.length} partes`} del modelo` +
        (m2 >= 0.05 ? `, unos ${nf(m2, m2 < 10 ? 1 : 0)} m²` : ""),
      queHacer:
        "La maqueta sale sin eso. Con «Ver» fijate si lo querías: si es así, corregilo en tu modelo o hacelo aparte." +
        (curvas > 0 ? " Las superficies curvas todavía no se cortan." : ""),
      lugares: partes.map((f) => claveFaltante(f.id)),
      accion: null,
    });
  }

  // §7.23: no es un encastre que falla. Va con lo primero igual: se va a ver.
  if (pedazos.length > 0) {
    // Con uno solo y un arreglo ya comprobado, el botón va acá mismo. Lo que deja (una rendija) se dice antes de tocarlo.
    const arreglo = pedazos.length === 1 ? (accionesDeMoverBorde(v, pedazos[0])[0] ?? null) : null;
    filas.push({
      tipo: "pedazo",
      titulo: pedazos.length === 1 ? pedazos[0].titulo : `Faltan ${pedazos.length} pedazos de pared: quedan aberturas`,
      queHacer: arreglo
        ? `Las piezas quedan firmes igual. Para cerrarla, tocá el botón: ya lo comprobamos.${arreglo.aviso ? ` ${arreglo.aviso}` : ""}`
        : "Las piezas quedan firmes igual. Con «Ver» te mostramos dónde es y cómo cerrarla.",
      lugares: pedazos.map(claveDe),
      accion: arreglo,
    });
  }

  if (enPedazos.length > 0) {
    filas.push({
      tipo: "en_pedazos",
      titulo: enPedazos.length === 1 ? enPedazos[0].titulo : `${enPedazos.length} piezas salen en pedazos separados`,
      queHacer: "Los pedazos se cortan sueltos: pegalos entre sí al armar, o unilos en tu modelo 3D. Con «Ver» te mostramos cuál es.",
      lugares: enPedazos.map(claveDe),
      accion: null,
      detalle: titulosSiSonVarios(enPedazos),
    });
  }

  const abertura = filaDeAberturas(v, alLado);
  if (abertura) filas.push(abertura);

  // El acetato no está acá: sale en su archivo aparte.
  const sinCortar = v.noSeCortan.filter((x) => x.tipo !== "acetato" && x.tipo !== "sacadas");
  if (sinCortar.length > 0) {
    filas.push({
      tipo: "no_se_corta",
      titulo: tituloNoSeCorta(sinCortar),
      queHacer: "Eso no va en ninguna plancha. Si lo querés en la maqueta, hacelo aparte.",
      lugares: sinCortar.map((x) => claveNoSeCorta(x.id)),
      accion: null,
      // Primero el motivo de cada clase: seis escaleras no tapan el de las columnas.
      detalle: [...sinCortar.filter(primeroDeSuTipo), ...sinCortar.filter((x, i, xs) => !primeroDeSuTipo(x, i, xs))].map((x) => x.texto).filter(Boolean),
    });
  }

  const sacadas = v.noSeCortan.filter((x) => x.tipo === "sacadas");
  if (sacadas.length > 0) {
    const grupos = sacadas.flatMap((x) => x.grupos);
    const n = Math.max(sacadas.reduce((t, x) => t + x.cantidad, 0), grupos.length, 1);
    const codigos = grupos.map((g) => alLado.codigoDeSacada?.(g)).filter((x): x is string => !!x);
    const delModelo = grupos.filter((g) => !alLado.codigoDeSacada?.(g)).map((g) => alLado.nombreEnElModelo?.(g)).filter((x): x is string => !!x);
    // Sólo son «piezas» si todas tenían su código; si no, lo único cierto es cuántas partes del modelo son.
    const sonPiezas = codigos.length === n;
    const cuales = codigos.length === 1 ? `la pieza ${codigos[0]}` : `${codigos.length} piezas: ${enLista(codigos)}`;
    const detalle = sonPiezas
      ? [enLista(codigos)]
      : [codigos.length > 0 ? `Entre ellas, ${cuales}` : "", delModelo.length > 0 ? `En tu modelo: ${enLista(delModelo)}` : ""].filter(Boolean);
    filas.push({
      tipo: "sacadas",
      titulo: tituloSacadas(n, sonPiezas),
      queHacer: n === 1 ? "La maqueta sale sin ella. La podés recuperar cuando quieras." : "La maqueta sale sin ellas. Las podés recuperar cuando quieras.",
      lugares: sacadas.map((x) => claveNoSeCorta(x.id)),
      accion: null,
      detalle: detalle.length > 0 ? detalle : undefined,
      recuperar: grupos,
    });
  }

  if (sinVerificar.length > 0) {
    filas.push({
      tipo: "sin_comprobar",
      titulo: sinVerificar.length === 1 ? sinVerificar[0].titulo : `${sinVerificar.length} piezas no las pudimos comprobar`,
      queHacer: "Fijate con «Ver» si tocan bien con sus vecinas, y no las cortes sin probarlas antes en cartón.",
      lugares: sinVerificar.map(claveDe),
      accion: null,
      detalle: titulosSiSonVarios(sinVerificar),
    });
  }

  if (fragiles.length > 0) {
    filas.push({
      tipo: "fragil",
      titulo: fragiles.length === 1 ? fragiles[0].titulo : `${fragiles.length} piezas se pueden romper al cortarlas`,
      queHacer: "Probá una escala más grande, o sacá esa parte fina y hacela aparte con una varilla. Con «Ver» te mostramos cuál es.",
      lugares: fragiles.map(claveDe),
      accion: null,
      detalle: titulosSiSonVarios(fragiles),
    });
  }

  const sinAplicar = [
    ...v.correccionesDeBorde.filter((c) => !c.aplicada).map((c) => ({ pieza: c.pieza, texto: textoDeCorreccion(v, c, alLado) })),
    ...v.edicionesDeBorde.filter((e) => e.estado !== "aplicada").map((e) => ({ pieza: e.pieza, texto: e.texto })),
  ];
  if (sinAplicar.length > 0) {
    filas.push({
      tipo: "sin_aplicar",
      titulo: sinAplicar.length === 1 ? "1 corrección tuya no se aplicó" : `${sinAplicar.length} correcciones tuyas no se aplicaron`,
      queHacer: "Las piezas se cortan sin ese cambio. Quitalas de la lista y, si todavía hace falta, volvé a hacerlas.",
      lugares: piezasConLugar(v, sinAplicar.map((x) => x.pieza)),
      accion: null,
      detalle: [...new Set(sinAplicar.map((x) => x.texto || x.pieza).filter(Boolean))],
    });
  }

  if (v.inventado.length > 0) {
    const tuyas = v.inventado.filter((x) => x.origen === "correccion_de_borde").length;
    filas.push({
      tipo: "inventado",
      titulo: v.inventado.length === 1 ? "1 pieza tiene material que tu modelo no tiene" : `${v.inventado.length} piezas tienen material que tu modelo no tiene`,
      queHacer:
        "Tapan un hueco o sobresalen: fijate con «Ver» si te sirven así." +
        (tuyas > 0 ? ` ${tuyas === v.inventado.length ? "Viene" : `En ${tuyas === 1 ? "una" : nf(tuyas, 0)} viene`} de un borde que corregiste: lo podés deshacer.` : ""),
      lugares: v.inventado.map((x) => claveInventado(x.id)),
      accion: null,
    });
  }

  const corregirJuego = noArman.length === 0 ? v.corregirTodas : null;
  if (juego.length > 0 || corregirJuego) {
    const conBotones = juego.some((x) => accionesDeMoverBorde(v, x).length > 0 || x.acciones.some((a) => a.aplicar));
    filas.push({
      tipo: "juego",
      titulo:
        juego.length === 0
          ? "Hay encuentros que se pueden corregir"
          : juego.length === 1
            ? `Encaja con poco juego: ${juego[0].titulo}`
            : `${juego.length} lugares encajan con poco juego`,
      queHacer: corregirJuego
        ? `Para que calce justo, tocá «${corregirJuego.accion.etiqueta}».`
        : conBotones
          ? "No calza justo. Con «Ver» tenés botones para corregirlo."
          : "No calza justo. Con «Ver» te mostramos dónde y cuánto.",
      lugares: juego.map(claveDe),
      accion: corregirJuego?.accion ?? null,
      detalle: corregirJuego ? loQueDice(corregirJuego) : undefined,
    });
  }

  const huecos = huecosSinRepetir(v);
  if (huecos.length > 0 || v.cerrarHuecos) {
    const mayor = huecos.reduce((m, h) => Math.max(m, h.medidaMm), 0);
    const cuantos = v.cerrarHuecos?.cantidad ?? 0;
    filas.push({
      tipo: "huecos",
      titulo:
        huecos.length === 1
          ? tituloHuecoEnMaqueta(huecos[0])
          : huecos.length > 1
            ? `Quedan ${huecos.length} huecos${mayor > 0 ? `, el más grande de ${mm(mayor)} en la maqueta` : " en la maqueta"}`
            : cuantos === 1 ? "Hay 1 hueco que se puede cerrar" : `Hay ${cuantos} huecos que se pueden cerrar`,
      queHacer: v.cerrarHuecos
        ? `Si no ${cuantos === 1 ? "es" : "son"} a propósito: «${v.cerrarHuecos.accion.etiqueta}» ${cuantos === 1 ? "lo tapa" : "los tapa"} acá, en la maqueta. ${enTuModelo(cuantos === 1)}`
        : "Puede ser a propósito (un vano, una junta). Si no, corregilo en tu modelo: con «Ver» te mostramos dónde.",
      lugares: huecos.map((h) => claveHueco(h.id)),
      accion: v.cerrarHuecos?.accion ?? null,
      detalle: v.cerrarHuecos ? loQueDice(v.cerrarHuecos) : undefined,
    });
  }

  if (v.curvados.length > 0) {
    filas.push({
      tipo: "curvado",
      titulo: v.curvados.length === 1 ? `${v.curvados[0].pieza} va curvada: no comprobamos cómo queda` : `${v.curvados.length} piezas van curvadas: no comprobamos cómo quedan`,
      queHacer: "Probalas en un recorte del mismo material antes de cortar toda la maqueta.",
      lugares: piezasConLugar(v, v.curvados.map((c) => c.pieza)),
      accion: null,
    });
  }

  if (otros.length > 0) {
    filas.push({
      tipo: "otro",
      titulo: otros.length === 1 ? otros[0].titulo : `${otros.length} cosas más para mirar`,
      queHacer: "Con «Ver» te mostramos dónde es y qué pasa.",
      lugares: otros.map(claveDe),
      accion: null,
      detalle: otros.length === 1 ? undefined : otros.map((x) => x.titulo),
    });
  }

  return filas.map((f) => ({ ...f, marca: marcaDeFila(v, f.tipo) }));
}

const titulosSiSonVarios = (xs: Lugar[]) => (xs.length > 1 ? xs.map((x) => x.titulo) : undefined);

const enTuModelo = (uno: boolean) => `En tu modelo: ${uno ? "corregilo para que no vuelva" : "corregilos para que no vuelvan"} a salir.`;

/** Un hueco que se puede cerrar acá: qué hace cada salida, para que no parezcan dos instrucciones opuestas. */
export const dosSalidas = (etiqueta: string) =>
  `Acá: «${etiqueta}» lo tapa en la maqueta. ${enTuModelo(true)}`;

/** ¿El botón que cierra huecos toca a éste? Sale de los pares de piezas que ese botón corrige. */
export function seCierraAca(v: Verificacion, h: HuecoVerificacion): boolean {
  const pares = v.cerrarHuecos?.accion.aplicar?.correcciones_de_borde ?? [];
  return pares.some((c) => h.grupos.includes(c.grupo) && h.grupos.includes(c.contra));
}

/** El código de una pieza, aunque ya no esté en la maqueta. */
function nombreDeGrupo(v: Verificacion, d: DatosDeAlLado, grupo: number, delReporte: string): string {
  return delReporte || [...v.piezas].find(([, p]) => p.grupo === grupo)?.[0] || d.codigoDeSacada?.(grupo) || d.piezaDeGrupo?.(grupo) || "";
}

/**
 * Lo que pasó con una corrección de borde, nombrando las piezas: si una ya no está, el servidor dice
 * «la corrección de la pieza», y diez renglones quedaban iguales.
 */
export function textoDeCorreccion(v: Verificacion, c: CorreccionInformada, d: DatosDeAlLado = {}): string {
  const pieza = nombreDeGrupo(v, d, c.grupo, c.pieza);
  const contra = nombreDeGrupo(v, d, c.contra, c.piezaContra);
  const par = `${pieza || "una pieza que ya no está"} contra ${contra || "una pieza que ya no está"}`;
  if (!c.texto) return par;
  if (c.aplicada || c.pieza || (!pieza && !contra)) return c.texto;
  const conNombre = c.texto.replace(/(corrección de) la pieza(?=[:.])/, `$1 ${par}`);
  return conNombre !== c.texto ? conNombre : `${par}: ${minuscula(c.texto)}`;
}

/** Una pieza que ya no está en la maqueta no se puede mostrar. */
function piezasConLugar(v: Verificacion, piezas: string[]): string[] {
  return [...new Set(piezas)].filter((p) => v.piezas.has(p)).map(clavePieza);
}

/** B5: una ventana que sale tapada sin haberlo pedido. Dice en qué pared está. */
function filaDeAberturas(v: Verificacion, d: DatosDeAlLado): FilaImportante | null {
  const a = d.aberturasCerradas;
  if (!a) {
    // Servidor anterior: sólo el texto. No se inventa cuántas ni cuáles.
    return a === undefined && d.textoAberturas
      ? {
          tipo: "abertura",
          titulo: "Hay aberturas que salen cerradas",
          queHacer: "Si las querés como hueco, sacá del modelo 3D lo que tienen adentro y volvé a subirlo.",
          lugares: [],
          accion: null,
          detalle: [d.textoAberturas.split("\nDetalle: ")[0]],
        }
      : null;
  }
  const n = aberturasCerradasSinPedir(a);
  if (n === 0) return null;
  const etiqueta = new Map([...v.piezas].map(([nombre, p]) => [p.grupo, nombre]));
  const piezaDe = (g: number) => etiqueta.get(g) ?? d.piezaDeGrupo?.(g) ?? null;
  const muros = a.muros.map((m) => {
    const pieza = piezaDe(m.grupo);
    return { pieza, texto: [pieza, m.nombre].filter(Boolean).join(" · ") };
  });
  const cuales = [...new Set(muros.map((m) => m.texto).filter(Boolean))];
  const una = n === 1;
  const comoAbrirla = [
    (a.porCausa.dentro_del_muro ?? 0) > 0 || !a.porCausa.reclasificado
      ? `sacá del modelo 3D lo que ${una ? "tiene" : "tienen"} adentro (un vidrio, un marco) y volvé a subirlo`
      : "",
    a.porCausa.reclasificado ? "si cambiaste a mano lo que hay adentro, deshacelo en «Modelo»" : "",
  ].filter(Boolean);
  return {
    tipo: "abertura",
    titulo: una ? "1 abertura sale cerrada sin que lo pidieras" : `${n} aberturas salen cerradas sin que lo pidieras`,
    queHacer: `Para que ${una ? "salga" : "salgan"} como hueco, ${comoAbrirla.join("; ")}.`,
    lugares: piezasConLugar(v, muros.map((m) => m.pieza).filter((p): p is string => p != null)),
    accion: null,
    detalle: cuales.length > 0 ? [`En ${enLista(cuales)}`] : undefined,
  };
}
