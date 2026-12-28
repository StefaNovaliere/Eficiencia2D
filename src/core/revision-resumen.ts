// ============================================================================
// Cómo se le cuenta el reporte a quien revisa (pantalla "Revisar y armar").
//
// Todo sale del reporte del backend (`verificacion`): acá no se mide ni se
// decide si algo encaja. Se ordena lo que llegó para que la pantalla diga UNA
// cosa arriba y que cada grupo de abajo no la contradiga.
// ============================================================================

import { agruparAvisos, medidasDelGrupo } from "./avisos-agrupados";
import {
  problemasSinNudo,
  type AvisoDelModelo,
  type Verificacion,
} from "./verificacion";
import {
  avisoGrave,
  avisoImpide,
  avisosMenores,
  faltantesSinDecir,
  huecosSinRepetir,
  lugaresNoArma,
  pedazosYaListados,
} from "./cuentas-del-reporte";
import { loImportante, type DatosDeAlLado } from "./lo-importante";

export { avisoImpide, huecosSinRepetir, lugaresNoArma, pedazosYaListados };

const nf = (n: number, dec = 1) => n.toLocaleString("es-AR", { maximumFractionDigits: dec });

// ---------------------------------------------------------------------------
// Un solo veredicto
// ---------------------------------------------------------------------------

/** `arma`: se puede cortar; `mirar`: arma, con cosas listadas para mirar; `no_arma`. */
export type NivelVeredicto = "arma" | "mirar" | "no_arma";

export interface VeredictoUnico {
  nivel: NivelVeredicto;
  /** La frase del encabezado. */
  frase: string;
  /** Lo listado que impide armar (lugares que no arman, errores del modelo que no arman). */
  impiden: number;
  /** Lo listado para mirar antes de cortar (no impide armar). Un piso que falta no se cuenta acá. */
  paraMirar: number;
  /** §7.22: falta un piso, un techo o una pared grande. Nunca se dice que "arma". */
  falta: boolean;
  /** Cuántos renglones trae «Primero, esto». */
  renglones: number;
  /** Lo que no está en «Primero, esto»: avisos del modelo que no impiden y de terminación. */
  menores: number;
  /** La frase para una pantalla que no pone los renglones debajo: no termina en dos puntos. */
  fraseSola: string;
}

/** "1 aviso menor" / "12 avisos menores". */
export const textoMenores = (n: number) => (n === 1 ? "1 aviso menor" : `${n} avisos menores`);

/** "falta un piso o un techo", o `null`. Con varias cosas, la que más pesa. */
export function queFalta(v: Verificacion): string | null {
  const x = v.loQueFalta[0];
  if (!x) return null;
  const que = x.tipo === "piso" ? "un piso o un techo" : "una pared";
  return x.entero ? `falta ${que}` : `falta parte de ${que}`;
}

/**
 * El encabezado de la revisión, en tres niveles, SALIENDO del veredicto del
 * backend. `alLado` son los mismos datos que se le pasan a `loImportante`. Lo único que el front agrega es no decir "podés cortar" mientras
 * haya algo listado para mirar (por ejemplo huecos chicos, que no cambian el
 * veredicto pero se listan con "revisalos antes de cortar").
 */
export function veredictoUnico(v: Verificacion, alLado: DatosDeAlLado = {}): VeredictoUnico {
  const noArman = lugaresNoArma(v);
  const avisosNoArman = agruparAvisos(v.avisosDelModelo.filter(avisoImpide));
  const impiden = noArman.length + avisosNoArman.length;
  const falta = queFalta(v);
  const filas = loImportante(v, alLado);
  const renglones = filas.length;
  const { modelo, terminacion } = avisosMenores(v);
  const menores = modelo + terminacion;
  const armar = (u: Omit<VeredictoUnico, "renglones" | "menores" | "fraseSola">, fraseSola = u.frase): VeredictoUnico => ({
    ...u,
    renglones,
    menores,
    fraseSola,
  });
  const paraMirar =
    [...v.nudos, ...problemasSinNudo(v)].filter((x) => x.estado !== "no_arma").length +
    agruparAvisos(v.avisosDelModelo.filter((a) => !avisoImpide(a))).length +
    faltantesSinDecir(v).length +
    v.inventado.length +
    v.sinMedir.length +
    huecosSinRepetir(v).length +
    v.edicionesDeBorde.filter((e) => e.estado !== "aplicada").length +
    v.curvados.length;

  const cosas = (n: number) => (n === 1 ? "1 cosa" : `${n} cosas`);
  if (v.veredicto === "no_arma") {
    // "uniones" sólo si lo que no arma son lugares donde se encuentran piezas.
    const soloUniones =
      avisosNoArman.length === 0 &&
      noArman.every((x) => "tipos" in x || ["luz", "choque", "superpuestas"].includes(x.tipo));
    const n = Math.max(impiden, 1);
    const que = soloUniones ? (n === 1 ? "1 unión" : `${n} uniones`) : cosas(n);
    return armar({
      nivel: "no_arma",
      frase: `${impiden > 0 ? `Todavía no arma: ${que} para resolver` : "Todavía no arma"}${falta ? `, y ${falta}` : ""}`,
      impiden,
      paraMirar,
      falta: falta !== null,
    });
  }
  if (falta)
    return armar({
      nivel: "mirar",
      frase: `${falta[0].toUpperCase()}${falta.slice(1)}: no la cortes todavía`,
      impiden: 0,
      paraMirar,
      falta: true,
    });
  if (v.veredicto === "revisar" || paraMirar > 0) {
    // Que diga si lo de abajo es obligatorio: los errores del modelo se corrigen; el resto se revisa.
    const corregir = agruparAvisos(v.avisosDelModelo.filter(avisoGrave)).length;
    const pedido = `Arma, pero antes corregí ${cosas(corregir)} de tu modelo`;
    // De lo que no se midió no se afirma que «no impide armar».
    const sinComprobar = filas.some((f) => f.marca === "sin_comprobar");
    const frase =
      corregir > 0
        ? `${pedido}:`
        : renglones > 0
          ? `Arma. Revisá esto antes de cortar: nada de ${sinComprobar ? "lo que medimos" : "esto"} impide armar.`
        : modelo > 0
          ? `Arma. ${menores === 1 ? "Queda" : "Quedan"} ${textoMenores(menores)} para mirar`
          : "Arma, pero hay algo para mirar antes de cortar";
    return armar(
      { nivel: "mirar", frase, impiden: 0, paraMirar, falta: false },
      corregir > 0
        ? pedido
        : renglones > 0
          ? `Arma. Hay cosas para revisar antes de cortar: nada de ${sinComprobar ? "lo que medimos" : "esto"} impide armar.`
          : frase,
    );
  }
  return armar({ nivel: "arma", frase: "Arma: podés cortar", impiden: 0, paraMirar: 0, falta: false });
}

/** Qué dice el título de un grupo: si lo de adentro impide armar o es para mirar. */
export type MarcaGrupo = "impide" | "corregir" | "falta" | "mirar" | "info";

export const TEXTO_MARCA: Record<MarcaGrupo, string> = {
  impide: "Impide armar",
  corregir: "Corregir antes de cortar",
  falta: "Falta en la maqueta",
  mirar: "Para mirar, no impide armar",
  info: "No impide armar",
};

/** La marca de un lugar: impide si no arma. */
export function marcaDeLugar(x: { estado: string }): MarcaGrupo {
  return x.estado === "no_arma" ? "impide" : "mirar";
}

/** Lo que dice el título de una sección: una etiqueta si es todo igual; si no, cuántos hay de cada una. */
export function marcasContadas(marcas: MarcaGrupo[]): Array<{ marca: MarcaGrupo; texto: string }> {
  const distintas = [...new Set(marcas)];
  if (distintas.length < 2) return distintas.map((marca) => ({ marca, texto: TEXTO_MARCA[marca] }));
  return (["impide", "corregir", "falta", "mirar", "info"] as const)
    .filter((m) => distintas.includes(m))
    .map((marca) => {
      const n = marcas.filter((m) => m === marca).length;
      const que = { impide: n === 1 ? "impide armar" : "impiden armar", corregir: "para corregir", falta: n === 1 ? "falta" : "faltan", mirar: "para mirar", info: "para saber" }[marca];
      return { marca, texto: `${n} ${que}` };
    });
}

/** B7: la etiqueta de un aviso del modelo. */
export function marcaDeAviso(a: AvisoDelModelo): MarcaGrupo {
  return avisoImpide(a) ? "impide" : avisoGrave(a) ? "corregir" : "mirar";
}


// ---------------------------------------------------------------------------
// Nombres y medidas
// ---------------------------------------------------------------------------

/**
 * "A1 · Muro_Oeste": la etiqueta de la plancha y, si el backend lo manda, el
 * nombre del objeto del modelo. Sin nombre, la etiqueta sola.
 */
export function nombreDePieza(v: Verificacion | null | undefined, etiqueta: string): string {
  const objetos = v?.piezas.get(etiqueta)?.objetos ?? [];
  if (objetos.length === 0) return etiqueta;
  const resto = objetos.length > 1 ? ` y ${objetos.length - 1} más` : "";
  return `${etiqueta} · ${objetos[0]}${resto}`;
}

/** Medida en la maqueta, a partir de metros de edificio: "18,5 cm" o "9,7 mm". */
export function medidaEnMaqueta(metrosEdificio: number, escala: number): string {
  const mm = (metrosEdificio * 1000) / Math.max(escala, 1);
  return mm >= 100 ? `${nf(mm / 10)} cm` : `${nf(mm)} mm`;
}

/** "18,5 × 5,4 cm" en la maqueta (misma unidad en las dos). */
export function tamañoEnMaqueta(anchoM: number, altoM: number, escala: number): string {
  const a = (anchoM * 1000) / Math.max(escala, 1);
  const b = (altoM * 1000) / Math.max(escala, 1);
  return Math.max(a, b) >= 100 ? `${nf(a / 10)} × ${nf(b / 10)} cm` : `${nf(a)} × ${nf(b)} mm`;
}

/** "925 × 270 cm" del edificio. */
export function tamañoEnEdificio(anchoM: number, altoM: number): string {
  return `${nf(anchoM * 100, 0)} × ${nf(altoM * 100, 0)} cm`;
}

/** "a 1:100 la placa de 3 mm equivale a 30 cm de edificio". */
export function placaEnEdificio(escala: number, espesorMm: number): string {
  return `la placa de ${nf(espesorMm)} mm equivale a ${nf((espesorMm * escala) / 10)} cm de edificio`;
}

// ---------------------------------------------------------------------------
// Textos largos: una frase corta y el resto detrás de "ver detalle"
// ---------------------------------------------------------------------------

/** Separador estable entre lo que pasa y la lista de objetos (CONTRATO §7.7). */
export const SEPARADOR_DETALLE = "\nDetalle: ";

/**
 * Parte un aviso en una frase corta y el detalle. Si el texto trae
 * `SEPARADOR_DETALLE`, se parte ahí. Si no (backend anterior), no depende del texto exacto:
 * corta en el primer fin de oración (". "), o si la primera oración es muy
 * larga, antes de la primera lista (";" o ":"). Lo cortado con "…" por el
 * backend va entero al detalle.
 */
export function fraseCorta(texto: string, largo = 140): { corta: string; detalle: string | null } {
  const t = comaDecimal(texto).trim();
  // §7.7: el backend separa la lista larga con un separador estable. Con él,
  // se parte ahí (sin adivinar), aunque la primera parte sea larga.
  const sep = t.indexOf(SEPARADOR_DETALLE);
  if (sep >= 0) {
    const detalle = t.slice(sep + SEPARADOR_DETALLE.length).trim();
    return { corta: t.slice(0, sep).trim(), detalle: detalle || null };
  }
  if (t.length <= largo) return { corta: t, detalle: null };
  const fin = t.search(/[.!?](\s|$)/);
  let corte = fin >= 0 && fin + 1 <= largo * 1.6 ? fin + 1 : -1;
  if (corte < 0) {
    const lista = t.slice(0, largo * 1.6).search(/[;:](\s)/);
    corte = lista > 30 ? lista + 1 : largo;
  }
  const corta = t.slice(0, corte).trim().replace(/[;:,]$/, ".");
  const detalle = t.slice(corte).trim();
  return { corta: corte < t.length && !/[.!?]$/.test(corta) ? `${corta}…` : corta, detalle: detalle || null };
}

// ---------------------------------------------------------------------------
// Lista de correcciones para el programa de 3D
// ---------------------------------------------------------------------------

/** La medida de un aviso, en cm de edificio o en grados. */
function medidaDeAviso(a: AvisoDelModelo): string | null {
  const partes: string[] = [];
  if (a.medidaM != null && a.medidaM > 0) partes.push(`${nf(a.medidaM * 100)} cm`);
  if (a.medidaGrados != null && a.medidaGrados > 0) partes.push(`${nf(a.medidaGrados, 2)}°`);
  if (a.sobresaleM != null && a.sobresaleM > 0) partes.push(`sobresale ${nf(a.sobresaleM * 100)} cm`);
  return partes.length > 0 ? partes.join(" · ") : null;
}

/** Un lugar (nudo o problema) con sus piezas y nombres, para la lista. */
function lugarEnTexto(v: Verificacion, x: { titulo: string; piezas: string[]; peorMm: number; peorCmEdificio: number }) {
  const piezas = x.piezas.map((p) => nombreDePieza(v, p)).join(", ");
  const medida =
    x.peorCmEdificio > 0
      ? `${nf(x.peorCmEdificio)} cm de edificio (${nf(x.peorMm)} mm en la maqueta)`
      : null;
  return `${x.titulo}${medida ? ` — ${medida}` : ""}${piezas ? `. Piezas: ${piezas}` : ""}`;
}

/** Hay algo que corregir en el modelo 3D: para mostrar o no el botón de la lista. */
export function hayCorrecciones(v: Verificacion | null | undefined): boolean {
  if (!v) return false;
  return (
    v.avisosDelModelo.length > 0 ||
    [...v.nudos, ...problemasSinNudo(v)].some((x) => x.quien === "modelo") ||
    huecosSinRepetir(v).length > 0 ||
    v.faltantes.length > 0
  );
}

/**
 * La lista de lo que hay que corregir en el programa de 3D, en texto plano
 * (para descargar como .txt): objeto, problema, medida y lugar.
 */
export function listaDeCorrecciones(v: Verificacion, archivo = ""): string {
  const L: string[] = [];
  L.push(`Correcciones para hacer en el modelo 3D${archivo ? ` — ${archivo}` : ""}`);
  L.push(
    `Maqueta a escala 1:${nf(v.escala, 0)} (${placaEnEdificio(v.escala, v.espesorPlacaMm || 3)}).`,
  );
  L.push("Las medidas son del edificio (las del modelo 3D), salvo que diga \"en la maqueta\".");
  L.push("");

  const lugares = [...v.nudos, ...problemasSinNudo(v)];
  const explicados = new Set<string>();
  let k = 0;

  if (v.loQueFalta.length > 0) {
    L.push("LO MÁS GRANDE QUE FALTA EN LA MAQUETA");
    for (const x of v.loQueFalta) {
      k += 1;
      L.push(`${k}. ${x.titulo}`);
    }
    L.push("");
  }

  if (v.avisosDelModelo.length > 0) {
    L.push("ERRORES DEL MODELO 3D");
    for (const g of agruparAvisos(v.avisosDelModelo)) {
      const a = g.peor;
      const varios = g.avisos.length > 1;
      k += 1;
      L.push(`${k}. ${g.titulo}${avisoImpide(a) ? "  [IMPIDE ARMAR]" : ""}`);
      if (a.objetos.length > 0) L.push(`   Objeto(s) del modelo: ${a.objetos.join(", ")}`);
      const medida = varios ? medidasDelGrupo(g) : medidaDeAviso(a);
      if (medida) L.push(`   ${varios ? "Medidas" : "Medida"}: ${medida}`);
      if (a.texto && a.texto !== a.titulo) L.push(`   Qué pasa${varios ? " (en el más grande)" : ""}: ${a.texto}`);
      if (varios) L.push("   Dónde: en la app, abrí este aviso y tocá los números: cada uno te lleva a un lugar en el 3D.");
      // Lo que ese defecto explica en la maqueta, para ubicarlo.
      const afectados = lugares.filter((x) =>
        g.avisos.some((b) => x.avisoDelModelo === b.id || ("tipos" in x ? b.nudos : b.problemas).includes(x.id)),
      );
      for (const x of afectados) {
        explicados.add(`${"tipos" in x ? "n" : "p"}:${x.id}`);
        L.push(`   En la maqueta: ${lugarEnTexto(v, x)}`);
      }
      L.push("");
    }
  }

  const delModelo = lugares.filter(
    (x) => x.quien === "modelo" && !explicados.has(`${"tipos" in x ? "n" : "p"}:${x.id}`),
  );
  if (delModelo.length > 0) {
    L.push("UNIONES PARA CORREGIR EN EL MODELO");
    for (const x of delModelo) {
      k += 1;
      L.push(`${k}. ${lugarEnTexto(v, x)}`);
      if (x.quienTexto) L.push(`   Qué pasa: ${x.quienTexto}`);
    }
    L.push("");
  }

  const huecos = huecosSinRepetir(v).filter((h) => h.avisoDelModelo == null);
  if (huecos.length > 0) {
    L.push("HUECOS QUE QUEDAN EN LA MAQUETA (si no son a propósito)");
    for (const h of huecos) {
      k += 1;
      L.push(`${k}. ${h.texto}`);
      const piezas = h.piezas.map((p) => nombreDePieza(v, p)).join(", ");
      if (piezas) L.push(`   Piezas: ${piezas}`);
    }
    L.push("");
  }

  if (v.faltantes.length > 0) {
    L.push("PARTES DEL MODELO QUE NO QUEDAN EN NINGUNA PIEZA");
    for (const f of v.faltantes) {
      k += 1;
      L.push(`${k}. ${f.texto || f.etiqueta}${f.areaM2Edificio > 0 ? ` (${nf(f.areaM2Edificio)} m²)` : ""}`);
      if (f.causa) L.push(`   Causa: ${f.causa}`);
    }
    L.push("");
  }

  const motor = lugares.filter((x) => x.quien === "motor" && x.estado === "no_arma");
  if (motor.length > 0) {
    L.push(
      `Además hay ${motor.length === 1 ? "1 unión" : `${motor.length} uniones`} que el programa no pudo resolver: ahí el modelo está bien y no hay que corregirlo.`,
    );
    L.push("");
  }
  if (k === 0) L.push("No hay nada para corregir en el modelo 3D.");
  return comaDecimal(L.join("\n"));
}

/**
 * E3: el backend nuevo (§7.7) ya manda los textos con coma decimal; uno anterior
 * (el del servidor, mientras no se actualice) manda punto ("1.3 mm"). Se
 * convierte sólo un número seguido de una unidad, así un nombre de objeto
 * ("Muro_1.5", "Box.001") no cambia. Con el backend nuevo no hace nada.
 */
export function comaDecimal(texto: string): string {
  return texto.replace(/(\d)\.(\d+)(?=\s?(?:mm|cm|m²|m|°|%)(?![A-Za-z0-9_]))/g, "$1,$2");
}

/**
 * B8: la línea que explica un reporte recalculado a otra escala:
 * "Recalculado a 1:100: la placa de 3 mm equivale a 30 cm de edificio: antes
 * 4 uniones no armaban, ahora ninguna."
 */
export function textoEscalaRecalculada(
  escala: number,
  espesorMm: number,
  noArmabanAntes: number | null,
  noArmanAhora: number,
): string {
  const cambio =
    noArmabanAntes == null || noArmabanAntes === noArmanAhora
      ? ""
      : `: antes ${noArmabanAntes === 1 ? "1 unión no armaba" : `${noArmabanAntes} uniones no armaban`}, ahora ${
          noArmanAhora === 0 ? "ninguna" : `${noArmanAhora}`
        }`;
  return `Recalculado a 1:${nf(escala, 0)}: ${placaEnEdificio(escala, espesorMm)}${cambio}.`;
}

/**
 * A5: el mismo lugar después de una acción, con otra medida. `null` si no se
 * puede comparar o la medida es la misma (a la décima de mm que se muestra).
 */
export function cambioDeMedida(
  antesMm: number | null | undefined,
  despues: { peorMm: number } | null,
): { antes: number; despues: number; empeoro: boolean } | null {
  if (antesMm == null || !despues) return null;
  if (Math.abs(despues.peorMm - antesMm) < 0.05) return null;
  return { antes: antesMm, despues: despues.peorMm, empeoro: despues.peorMm > antesMm };
}

// ---------------------------------------------------------------------------
// Hoja de impresión del instructivo (A8)
// ---------------------------------------------------------------------------

/** Un renglón de "lo que hay que revisar" en la hoja impresa. */
export interface RenglonParaRevisar {
  texto: string;
  impide: boolean;
}

/**
 * Lo que la hoja impresa lista para revisar, en el orden de la pantalla:
 * errores del modelo, lugares que no arman o para mirar, huecos, partes que
 * faltan y material agregado. Sale tal cual del reporte.
 */
export function paraRevisarEnTexto(v: Verificacion): RenglonParaRevisar[] {
  // §7.22: lo grande que falta, primero; no se repite más abajo.
  const out: RenglonParaRevisar[] = v.loQueFalta.map((x) => ({ texto: x.titulo, impide: false }));
  for (const x of v.sinMedir) out.push({ texto: x.texto || `No pudimos revisar ${x.parte}`, impide: false });
  for (const g of agruparAvisos(v.avisosDelModelo)) {
    const medida = g.avisos.length > 1 ? null : medidaDeAviso(g.peor);
    out.push({ texto: `${g.titulo}${medida ? ` (${medida})` : ""}`, impide: avisoImpide(g.peor) });
  }
  for (const x of [...v.nudos, ...problemasSinNudo(v)]) {
    if (x.estado === "ok") continue;
    out.push({ texto: lugarEnTexto(v, x), impide: x.estado === "no_arma" });
  }
  for (const h of huecosSinRepetir(v)) out.push({ texto: h.texto, impide: false });
  for (const f of faltantesSinDecir(v)) out.push({ texto: f.texto || f.etiqueta, impide: false });
  // Lo que no va a estar en la caja de piezas: quien arma con la hoja en la mano lo tiene que saber.
  for (const x of v.noSeCortan) if (x.tipo !== "acetato") out.push({ texto: x.texto, impide: false });
  for (const i of v.inventado) out.push({ texto: i.texto, impide: false });
  for (const c of v.curvados) out.push({ texto: c.texto || `${c.pieza}: pieza curvada, sin evaluar`, impide: false });
  return out.map((r) => ({ ...r, texto: comaDecimal(r.texto) }));
}

/**
 * A6: qué dice "Volver a verificar" al terminar. Compara el resumen de antes y
 * el de después; no mide nada.
 */
export function textoActualizado(
  antes: { unionesNoArma: number; nudos: number } | null,
  despues: { unionesNoArma: number; nudos: number } | null,
): string {
  if (!antes || !despues) return "Actualizado";
  if (antes.unionesNoArma === despues.unionesNoArma && antes.nudos === despues.nudos) {
    return "Actualizado · sin cambios";
  }
  if (antes.unionesNoArma !== despues.unionesNoArma) {
    const u = (n: number) => (n === 1 ? "1 unión no arma" : `${n} uniones no arman`);
    return `Actualizado · cambió: antes ${u(antes.unionesNoArma)}, ahora ${u(despues.unionesNoArma)}`;
  }
  const l = (n: number) => (n === 1 ? "1 lugar" : `${n} lugares`);
  return `Actualizado · cambió: antes ${l(antes.nudos)} para mirar, ahora ${l(despues.nudos)}`;
}
