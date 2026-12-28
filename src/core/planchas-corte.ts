// ============================================================================
// Pantalla de planchas: cómo se va a cortar, de qué tamaño es la plancha,
// qué piezas no entran y qué queda pendiente antes de generar.
//
// Puro: sin React. Lo usan `NestingPreview` y la pantalla de descarga.
//
// Lo que cambia de verdad cada modo (backend, `review_generate.py`):
//  - Láser (`page_mode: "single_page"`): la plancha es la de `sheet_config`
//    (el tamaño que elige el usuario). El PDF trae todas las planchas de cada
//    tipo en una sola página, a tamaño real.
//  - A mano (`"one_per_sheet"`): la plancha es la hoja de papel elegida menos
//    el margen de impresión; el PDF trae una hoja por plancha, para imprimirla
//    a tamaño real y pegarla sobre el cartón.
// En los dos modos los DXF son los mismos y las ranuras y encastres se calculan
// para el mismo espesor de placa (el que informa la verificación).
// ============================================================================

import { agruparAvisos } from "./avisos-agrupados";
import { loImportante, type DatosDeAlLado, type FilaImportante } from "./lo-importante";
import type { NestingPreviewData } from "./pipeline";
import { faltantesSinDecir } from "./cuentas-del-reporte";
import { claveDeFaltante, esNombreInterno, type PiezaSacada } from "./piezas-sacadas";
import { cambiosDeOperacion, type CambioDeOperacion } from "./plancha-edicion";
import { nombreMaterial } from "./placa";
import { veredictoUnico, type NivelVeredicto } from "./revision-resumen";
import type { PdfPageMode } from "@/context/ProjectContext";
import type { NestingPanel, NestingResult, SheetConfig } from "./sheet-nester";
import { esAvisoAberturasCerradas, gruposDeClave, type Verificacion } from "./verificacion";

/** Modo por defecto de un proyecto nuevo: el producto es para corte láser. */
export const MODO_POR_DEFECTO: PdfPageMode = "single_page";

/**
 * Espesor de placa para el que se calcula todo, si todavía no llegó la
 * verificación. Es el que usa el backend si no se le dice otro (§7.11).
 */
export const ESPESOR_PLACA_MM = 3;

export function esLaser(modo: PdfPageMode): boolean {
  return modo === "single_page";
}

/** El espesor que informa el backend, o el fijo del backend si no vino. */
export function espesorMm(v: Verificacion | null | undefined): number {
  return v && v.espesorPlacaMm > 0 ? v.espesorPlacaMm : ESPESOR_PLACA_MM;
}

const fmt = (n: number) => n.toLocaleString("es-AR", { maximumFractionDigits: 1 });

/** "MDF de 3 mm" / "Cartón gris de 1 mm": sale del espesor, se corte como se corte. */
export function textoMaterial(espesor: number): string {
  return `${nombreMaterial(espesor)} de ${fmt(espesor)} mm`;
}

export const MODOS_DE_CORTE: Array<{
  valor: PdfPageMode;
  titulo: string;
  detalle: (espesor: number) => string;
}> = [
  {
    valor: "single_page",
    // E5: no es "todo en una plancha": salen tantas placas como hagan falta.
    titulo: "Láser · planchas grandes",
    detalle: (e) =>
      `Las piezas se acomodan en planchas del tamaño que elijas. Mandás los DXF de corte al láser. Ranuras y encastres calculados para placa de ${fmt(e)} mm.`,
  },
  {
    valor: "one_per_sheet",
    titulo: "A mano · hojas A4",
    detalle: (e) =>
      `Cada plancha es una hoja de papel (menos el margen): imprimís cada hoja a tamaño real, la pegás sobre la placa y cortás. Ranuras y encastres calculados para placa de ${fmt(e)} mm.`,
  },
];

/** Tamaños de plancha comunes para láser, en metros (ancho × alto). */
export const TAMANOS_COMUNES: Array<{ widthM: number; heightM: number }> = [
  { widthM: 0.6, heightM: 0.4 },
  { widthM: 0.9, heightM: 0.6 },
  { widthM: 1.0, heightM: 0.6 },
  { widthM: 1.2, heightM: 0.9 },
];

/** Índice en `TAMANOS_COMUNES` del tamaño de la plancha, o -1 si es otro. */
export function tamanoComun(c: Pick<SheetConfig, "widthM" | "heightM">): number {
  return TAMANOS_COMUNES.findIndex(
    (t) => Math.abs(t.widthM - c.widthM) < 1e-6 && Math.abs(t.heightM - c.heightM) < 1e-6,
  );
}

/** "100 × 60 cm". */
export function textoTamano(c: Pick<SheetConfig, "widthM" | "heightM">): string {
  return `${fmt(c.widthM * 100)} × ${fmt(c.heightM * 100)} cm`;
}

/** Tolerancia del nesting del backend (`sheet_nester.EPS`). */
const EPS_NESTING = 0.0005;

/**
 * ¿Entra la pieza entera en una plancha vacía? Misma cuenta que el backend
 * (`nest_panels`): derecha o girada 90°. Las medidas de la pieza ya vienen a
 * escala de plancha.
 */
export function entraEnPlancha(
  p: Pick<NestingPanel, "widthM" | "heightM">,
  c: Pick<SheetConfig, "widthM" | "heightM" | "margenM">,
): boolean {
  // Área útil: la plancha menos el margen de cada borde (`margen_m`; sin el dato, 0).
  const m = margenDe(c);
  const w = c.widthM - 2 * m;
  const h = c.heightM - 2 * m;
  const derecha = p.widthM <= w + EPS_NESTING && p.heightM <= h + EPS_NESTING;
  const girada = p.heightM <= w + EPS_NESTING && p.widthM <= h + EPS_NESTING;
  return derecha || girada;
}

/** El margen de la plancha en metros: `margenM` si vino y es válido; si no, 0. */
export function margenDe(c: { margenM?: number | null } | null | undefined): number {
  const m = c?.margenM;
  return typeof m === "number" && Number.isFinite(m) && m > 0 ? m : 0;
}

/**
 * La plancha común más chica en la que entran TODAS estas piezas, o `null`.
 * `margenM`: el de la plancha actual (el mismo para cualquier tamaño en el mismo modo).
 */
export function planchaComunParaQueEntren(
  piezas: Array<Pick<NestingPanel, "widthM" | "heightM">>,
  margenM = 0,
): { widthM: number; heightM: number } | null {
  if (piezas.length === 0) return null;
  const porArea = [...TAMANOS_COMUNES].sort((a, b) => a.widthM * a.heightM - b.widthM * b.heightM);
  return porArea.find((t) => piezas.every((p) => entraEnPlancha(p, { ...t, margenM }))) ?? null;
}

/** Una pieza que no entra en la plancha y por eso no sale en los archivos. */
export interface PiezaAfuera {
  id: string;
  categoria: "wall" | "floor" | "escalera";
  widthM: number;
  heightM: number;
}

/** Las planchas de un trabajo: paredes, pisos y, si hay, escaleras (§7.16). */
interface Planchas {
  wallNesting: NestingResult;
  floorNesting: NestingResult;
  escalerasNesting?: NestingResult | null;
}

/** Todos los resultados, en el orden en que se muestran y se cortan. */
export function resultadosDePlanchas(n: Planchas): NestingResult[] {
  return [n.wallNesting, n.floorNesting, ...(n.escalerasNesting ? [n.escalerasNesting] : [])];
}

export function piezasAfuera(n: Planchas): PiezaAfuera[] {
  return resultadosDePlanchas(n).flatMap((r) =>
    r.unplaced.map((p) => ({
      id: p.id,
      categoria: p.category,
      widthM: p.widthM,
      heightM: p.heightM,
    })),
  );
}

/** "A3, B1 y B2". */
export function listaDeNombres(ids: string[]): string {
  if (ids.length <= 1) return ids.join("");
  return `${ids.slice(0, -1).join(", ")} y ${ids[ids.length - 1]}`;
}

/** Cuántos nombres se leen en una lista; el resto se cuenta. */
export const NOMBRES_MAX = 12;

/** "A3, B1 y B2"; con muchos, los primeros y "y 183 más". */
export function listaCorta(ids: string[], tope = NOMBRES_MAX): string {
  return ids.length <= tope ? listaDeNombres(ids) : `${ids.slice(0, tope).join(", ")} y ${ids.length - tope} más`;
}

/**
 * Un texto ya armado que termina en una lista de nombres ("Entre ellas, 40 piezas: A1, A2, …"):
 * con muchos, los primeros y "y N más". Un texto que no es una lista queda igual.
 */
export function recortarLista(t: string, tope = NOMBRES_MAX): string {
  const desde = t.lastIndexOf(": ") + 1;
  // El último " y " separa la última cosa: sin eso, el «N más» daba uno de menos.
  const cosas = t.slice(desde).trim().replace(/ y ([^,]*?)$/, ", $1").split(", ");
  if (cosas.length <= tope || cosas.some((x) => x.length > 60)) return t;
  return `${desde > 0 ? `${t.slice(0, desde)} ` : ""}${listaCorta(cosas, tope)}`;
}

/** "la más grande mide 120 × 70 cm": el recuadro de la pieza afuera de mayor lado. */
export function piezaMasGrande(piezas: PiezaAfuera[]): PiezaAfuera | null {
  let mejor: PiezaAfuera | null = null;
  for (const p of piezas) {
    if (!mejor || Math.max(p.widthM, p.heightM) > Math.max(mejor.widthM, mejor.heightM)) mejor = p;
  }
  return mejor;
}

/** Cuántas planchas salen, por tipo. Con planchas combinadas todo viaja en paredes. */
export function planchasPorTipo(
  n: Planchas,
  combinadas: boolean,
): { total: number; paredes: number; pisos: number; escaleras: number; combinadas: boolean } {
  const paredes = n.wallNesting.sheets.length;
  const pisos = n.floorNesting.sheets.length;
  const escaleras = n.escalerasNesting?.sheets.length ?? 0;
  return { total: paredes + pisos + escaleras, paredes, pisos, escaleras, combinadas };
}

/** "5 planchas de 100 × 60 cm: 4 de paredes y 1 de pisos". */
export function textoPlanchas(
  cuenta: ReturnType<typeof planchasPorTipo>,
  c: Pick<SheetConfig, "widthM" | "heightM">,
): string {
  const n = (k: number) => `${k} plancha${k === 1 ? "" : "s"}`;
  const base = `${n(cuenta.total)} de ${textoTamano(c)}`;
  if (cuenta.combinadas || cuenta.total === 0) return base;
  const partes = [
    cuenta.paredes > 0 ? `${cuenta.paredes} de paredes` : null,
    cuenta.pisos > 0 ? `${cuenta.pisos} de pisos` : null,
    cuenta.escaleras > 0 ? `${cuenta.escaleras} de escaleras` : null,
  ].filter((p): p is string => p !== null);
  return partes.length > 1 ? `${base}: ${listaDeNombres(partes)}` : base;
}

/** Por debajo de esto, en promedio, se avisa que sobra mucha plancha. */
export const USO_BAJO = 0.5;

/** Las planchas salen con poco uso, y qué se puede hacer con lo que ya hay en la pantalla. */
export interface PocoUso {
  /** "Paredes 18 % · Pisos 15 %": el mismo número que figura arriba de cada plancha. */
  texto: string;
  /** La plancha común más chica (y menor que la actual) donde entra cada pieza. */
  masChica: { widthM: number; heightM: number } | null;
  /** Se pueden juntar paredes, pisos y escaleras. */
  juntar: boolean;
}

/**
 * E1: se avisa si el uso promedio de las planchas (`utilization`, lo que ya se ve en el
 * dibujo) no llega a la mitad Y hay algo para ofrecer. No estima cuántas planchas se
 * ahorran: eso se sabe recién al volver a acomodarlas.
 */
export function pocoUso(
  n: Planchas & { config: SheetConfig },
  combinadas: boolean,
  laser: boolean,
): PocoUso | null {
  const conPlanchas = resultadosDePlanchas(n)
    .map((r, i) => ({ nombre: ["Paredes", "Pisos", "Escaleras"][i], sheets: r.sheets }))
    .filter((r) => r.sheets.length > 0);
  const usos = conPlanchas.flatMap((r) => r.sheets.map((s) => s.utilization));
  if (usos.length === 0 || !usos.every(Number.isFinite)) return null;
  if (usos.reduce((a, u) => a + u, 0) / usos.length >= USO_BAJO) return null;

  const piezas = conPlanchas.flatMap((r) => r.sheets.flatMap((s) => s.panels.map((p) => p.panel)));
  const comun = laser ? planchaComunParaQueEntren(piezas, margenDe(n.config)) : null;
  const masChica = comun && comun.widthM * comun.heightM < n.config.widthM * n.config.heightM - 1e-9 ? comun : null;
  const juntar = !combinadas && conPlanchas.length > 1;
  if (!masChica && !juntar) return null;

  const pct = (u: number) => `${(u * 100).toFixed(0)} %`;
  const texto = conPlanchas
    .map((r) => `${combinadas ? "Planchas" : r.nombre} ${listaDeNombres(r.sheets.map((s) => pct(s.utilization)))}`)
    .join(" · ");
  return { texto, masChica, juntar };
}

const n1 = (n: number, uno: string, varios: string) => (n === 1 ? uno : `${n} ${varios}`);

/**
 * Lo que la persona cambió a mano y cambia lo que se corta: piezas que sacó y
 * líneas que pasó a marcar, a «no sale» o a cortar.
 */
export function cambiosAMano(sacadas: PiezaSacada[], cambios: CambioDeOperacion[]): string[] {
  const out: string[] = [];
  const noSeCorta = (n: number) => (n === 1 ? "No se corta." : "No se cortan.");
  const conCodigo = sacadas.filter((p) => p.conCodigo);
  const [aca, antes] = [true, false].map((x) => conCodigo.filter((p) => Boolean(p.enPlanchas) === x).map((p) => p.nombre));
  if (aca.length > 0) {
    out.push(`Sacaste ${n1(aca.length, "1 pieza", "piezas")} en las planchas: ${listaCorta(aca)}. ${noSeCorta(aca.length)}`);
  }
  if (antes.length > 0) out.push(`Sacaste ${n1(antes.length, "1 pieza", "piezas")}: ${listaCorta(antes)}. ${noSeCorta(antes.length)}`);
  // Sin código no se muestra el nombre de adentro («Pared Vertical - Sur #919»): nadie lo reconoce.
  const partes = sacadas.length - conCodigo.length;
  if (partes > 0) out.push(`Sacaste ${n1(partes, "1 parte del modelo", "partes del modelo")}. ${noSeCorta(partes)}`);
  const en = (cs: CambioDeOperacion[]) => listaCorta([...new Set(cs.map((c) => c.pieza))]);
  const pegadas = cambios.filter((c) => c.elemento.tipo === "contorno" && c.operacion !== "cortar");
  if (pegadas.length > 0) {
    const ps = [...new Set(pegadas.map((c) => c.pieza))];
    out.push(
      ps.length === 1
        ? `El contorno de ${ps[0]} no se corta: la pieza queda pegada a la plancha.`
        : `Los contornos de ${listaCorta(ps)} no se cortan: esas piezas quedan pegadas a la plancha.`,
    );
  }
  const lineas = cambios.filter((c) => !pegadas.includes(c));
  const de = (op: CambioDeOperacion["operacion"]) => lineas.filter((c) => c.operacion === op);
  const [marcar, omitir, cortar] = [de("marcar"), de("omitir"), de("cortar")];
  if (marcar.length > 0) {
    out.push(`Pasaste ${n1(marcar.length, "1 línea", "líneas")} a marcar, en ${en(marcar)}: el láser ${marcar.length === 1 ? "la dibuja, no la corta" : "las dibuja, no las corta"}.`);
  }
  if (omitir.length > 0) {
    out.push(`Pasaste ${n1(omitir.length, "1 línea", "líneas")} a «no sale», en ${en(omitir)}: no ${omitir.length === 1 ? "va" : "van"} en los archivos.`);
  }
  if (cortar.length > 0) out.push(`Pasaste ${n1(cortar.length, "1 línea", "líneas")} a cortar, en ${en(cortar)}.`);
  return out;
}

/** Lo que falta en la maqueta porque la persona lo sacó, y no por un error del modelo. */
export interface PorSacar {
  piezas: PiezaSacada[];
  /** `false`: el renglón junta varias cosas y sólo algunas faltan por eso. */
  todo: boolean;
}

/** Lo que queda pendiente antes de generar: lo dicen igual el aviso final y la Descarga. */
export interface Pendientes {
  /** `undefined`: backend sin verificación. `null`: no se pudo verificar. */
  veredicto: Verificacion["veredicto"] | null | undefined;
  /** La frase de la revisión (`veredictoUnico`), sin cambiarle nada. */
  frase: string;
  /** La misma, para donde los renglones no van justo debajo: no termina en dos puntos. */
  fraseSola: string;
  nivel: NivelVeredicto | "sin_medir";
  /** Los renglones de «Primero, esto», todos. `grupos`: el lugar para abrir, si es uno solo. */
  importantes: Array<FilaImportante & { grupos: number[] | null; porSacar?: PorSacar }>;
  /** Todo lo grande que falta («Falta una pared: no la cortes todavía») falta por esto que sacó la persona. */
  faltaPorSacar: PiezaSacada[] | null;
  /** Lo que la persona cambió a mano (`cambiosAMano`). */
  aMano: string[];
  unionesNoArma: number;
  unionesRevisar: number;
  avisosDelModelo: number;
  /** §7.22: los pisos y paredes grandes que no van en ninguna plancha. */
  falta: string[];
  afuera: PiezaAfuera[];
  /** Piezas ubicadas en las planchas. */
  ubicadas: number;
  /** Los encuentros que no arman o quedan para revisar, cada uno para abrirlo. */
  encuentros: Array<{ titulo: string; estado: string; grupos: number[] }>;
  /** Hay algo que el usuario tiene que saber antes de generar. */
  hayAlgo: boolean;
}

export function pendientesParaGenerar(
  v: Verificacion | null | undefined,
  afuera: PiezaAfuera[],
  ubicadas = 0,
  aMano: string[] = [],
  alLado: DatosDeAlLado = {},
): Pendientes {
  const veredicto = v === undefined ? undefined : v === null ? null : v.veredicto;
  const unico = v ? veredictoUnico(v, alLado) : null;
  const importantes = (v ? loImportante(v, alLado) : []).map((f) => ({
    ...f,
    grupos: v && f.lugares.length === 1 ? gruposDeClave(v, f.lugares[0]) : null,
  }));
  return {
    veredicto,
    frase: unico?.frase ?? "No pudimos comprobar si la maqueta arma",
    fraseSola: unico?.fraseSola ?? "No pudimos comprobar si la maqueta arma",
    nivel: unico?.nivel ?? "sin_medir",
    importantes,
    faltaPorSacar: null,
    aMano,
    unionesNoArma: v?.resumen.unionesNoArma ?? 0,
    unionesRevisar: v?.resumen.unionesRevisar ?? 0,
    avisosDelModelo: agruparAvisos(v?.avisosDelModelo ?? []).length,
    falta: (v?.loQueFalta ?? []).map((x) => conComaDecimal(x.titulo)),
    afuera,
    ubicadas,
    encuentros: (v?.nudos ?? [])
      .filter((n) => n.estado === "no_arma" || n.estado === "revisar")
      .map((n) => ({ titulo: conComaDecimal(n.titulo), estado: n.estado, grupos: n.grupos })),
    hayAlgo: unico?.nivel !== "arma" || importantes.length > 0 || afuera.length > 0 || aMano.length > 0,
  };
}

/** Los pendientes de un trabajo ya acomodado en planchas. */
export function pendientesDelTrabajo(
  n: (Planchas & Partial<Pick<NestingPreviewData, "verificacion" | "aberturasCerradas" | "warnings" | "absorbedGroups" | "nestingPlacements">>) | null | undefined,
  sacadas: PiezaSacada[],
): Pendientes {
  if (!n) return pendientesParaGenerar(undefined, [], 0, cambiosAMano(sacadas, []));
  const sheets = resultadosDePlanchas(n).flatMap((r) => r.sheets);
  const porGrupo = new Map(sacadas.map((p) => [p.grupo, p]));
  // B5: las ventanas que salen tapadas no vienen en el reporte, sino al lado.
  const alLado: DatosDeAlLado = {
    aberturasCerradas: n.aberturasCerradas && {
      ...n.aberturasCerradas,
      muros: n.aberturasCerradas.muros.map((m) => (esNombreInterno(m.nombre) ? { ...m, nombre: "" } : m)),
    },
    textoAberturas: n.aberturasCerradas === undefined ? n.warnings?.find(esAvisoAberturasCerradas) : null,
    piezaDeGrupo: (g) => n.nestingPlacements?.get(n.absorbedGroups?.get(g) ?? g)?.panelId,
    codigoDeSacada: (g) => (porGrupo.get(g)?.conCodigo ? porGrupo.get(g)!.nombre : null),
  };
  // Lo sacado que ya es un renglón de «Primero, esto» (con su nombre) no se dice otra vez.
  const yaDichas = new Set(n.verificacion?.noSeCortan.filter((x) => x.tipo === "sacadas").flatMap((x) => x.grupos) ?? []);
  const p = pendientesParaGenerar(
    n.verificacion,
    piezasAfuera(n),
    sheets.reduce((k, sh) => k + sh.panels.length, 0),
    cambiosAMano(sacadas.filter((p) => !yaDichas.has(p.grupo)), cambiosDeOperacion(sheets)),
    alLado,
  );
  return n.verificacion ? conLoQueSaco(p, n.verificacion, sacadas) : p;
}

/** De lo que falta, qué falta desde que la persona sacó una pieza: se dice, en vez de mandarla a corregir el modelo. */
function conLoQueSaco(p: Pendientes, v: Verificacion, sacadas: PiezaSacada[]): Pendientes {
  const porId = new Map(v.faltantes.map((f) => [f.id, claveDeFaltante(f)]));
  const de = (ids: number[]) => {
    const claves = ids.map((id) => porId.get(id));
    return sacadas.filter((x) => x.faltan?.some((k) => claves.includes(k)));
  };
  const juntar = (cosas: number[][]): PorSacar | undefined => {
    const suyas = cosas.map(de);
    const piezas = sacadas.filter((x) => suyas.some((xs) => xs.includes(x)));
    return piezas.length > 0 ? { piezas, todo: suyas.every((xs) => xs.length > 0) } : undefined;
  };
  const grandes = juntar(v.loQueFalta.map((x) => x.faltantes));
  return {
    ...p,
    faltaPorSacar: grandes?.todo ? grandes.piezas : null,
    importantes: p.importantes.map((f) => {
      const porSacar =
        f.tipo === "piso" || f.tipo === "pared"
          ? juntar(v.loQueFalta.filter((x) => x.tipo === f.tipo).map((x) => x.faltantes))
          : f.tipo === "parte"
            ? juntar(faltantesSinDecir(v).map((x) => [x.id]))
            : undefined;
      return porSacar ? { ...f, porSacar } : f;
    }),
  };
}

/** Lo que hay que mandar a cortar y lo que es para armar, por nombre de archivo. */
export interface ArchivosDeCorte {
  corte: string[];
  /** Sin extensión: vienen en DXF y PDF. */
  referencias: string[];
  hayAcetato: boolean;
}

/**
 * E2: los archivos de verdad (`generated_files`), si ya se generó; si no, uno por cada
 * tipo de plancha que hay. El acetato es opcional y va aparte.
 */
export function archivosDeCorte(
  stem: string,
  archivos: string[],
  n: (Planchas & { acetato?: unknown[] | null }) | null,
  combinadas: boolean,
  ext: "dxf" | "pdf",
): ArchivosDeCorte {
  const nombres = [...new Set(archivos.map((a) => a.split(/[\\/]/).pop() ?? a))];
  const esAcetato = (a: string) => /_Acetato_(corte|con_referencias)\.\w+$/i.test(a);
  const corte = nombres.filter((a) => a.toLowerCase().endsWith(`_corte.${ext}`));
  if (corte.length > 0) {
    return {
      corte: corte.filter((a) => !esAcetato(a)),
      referencias: [
        ...new Set(
          nombres
            .filter((a) => /_con_referencias\.(dxf|pdf)$/i.test(a) && !esAcetato(a))
            .map((a) => a.replace(/\.\w+$/, "")),
        ),
      ],
      hayAcetato: corte.some(esAcetato),
    };
  }
  const escaleras = (n?.escalerasNesting?.sheets.length ?? 0) > 0 ? ["Escaleras"] : [];
  const tipos = combinadas
    ? ["Piezas", ...escaleras]
    : [
        ...(!n || n.wallNesting.sheets.length > 0 ? ["Paredes"] : []),
        ...(!n || n.floorNesting.sheets.length > 0 ? ["Pisos"] : []),
        ...escaleras,
      ];
  return {
    corte: tipos.map((t) => `${stem}_${t}_corte.${ext}`),
    referencias: tipos.map((t) => `${stem}_${t}_con_referencias`),
    hayAcetato: (n?.acetato?.length ?? 0) > 0,
  };
}

/**
 * La pieza más chica frente al espesor de la placa: el único criterio que ya
 * usa la verificación (una pieza más fina que la placa queda "para revisar").
 */
export function textoPiezaMasChica(mm: number, espesor: number): { texto: string; mirar: boolean } {
  return mm < espesor
    ? { texto: `más fina que la placa de ${fmt(espesor)} mm: mirala antes de cortar`, mirar: true }
    : { texto: `más ancha que la placa de ${fmt(espesor)} mm: se corta`, mirar: false };
}

/**
 * E3: coma decimal en los textos que llegan del backend con punto ("(1.3 mm)").
 * Sólo toca números seguidos de una unidad, para no cambiar otra cosa.
 */
export function conComaDecimal(t: string): string {
  return t.replace(/(\d)\.(\d+)(?=\s*(mm|cm|m)\b)/g, "$1,$2");
}
