import {
  accionesDeMoverBorde,
  claveAvisoModelo,
  claveFaltante,
  claveNudo,
  claveProblema,
  problemasSinNudo,
  type AccionProblema,
  type Verificacion,
} from "@/core/verificacion";
import { agruparAvisos } from "@/core/avisos-agrupados";
import { avisoImpide, lugaresNoArma } from "@/core/revision-resumen";

/** Un renglón de los pocos que importan: qué pasa, qué hacer y dónde está. */
export interface FilaImportante {
  tipo: "piso" | "pared" | "no_arma" | "pedazo" | "modelo" | "sin_comprobar" | "fragil";
  titulo: string;
  queHacer: string;
  /** Claves de selección: "Ver" las recorre en el 3D. Vacío: no tiene un lugar. */
  lugares: string[];
  accion: AccionProblema | null;
}

export const MAX_IMPORTANTES = 5;

const FRAGILES = ["pieza_partida", "pieza_en_pedazos", "tira_fragil", "pieza_fina"];

const COMO_CORREGIR: Record<string, string> = {
  sin_espesor: "En tu programa 3D, dale espesor a esa superficie y volvé a subir el modelo.",
  abierto: "En tu programa 3D, cerrá la cara que falta y volvé a subir el modelo.",
};

/**
 * Lo primero que se lee: hasta cinco renglones, uno por tema, del que más cambia la maqueta
 * al que menos. Lo demás no se borra: queda plegado abajo, con su cantidad.
 */
export function loImportante(v: Verificacion): FilaImportante[] {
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

  const noArman = lugaresNoArma(v);
  if (noArman.length > 0) {
    const conBotones = noArman.some((x) => accionesDeMoverBorde(v, x).length > 0 || x.acciones.some((a) => a.aplicar));
    filas.push({
      tipo: "no_arma",
      titulo: noArman.length === 1 ? noArman[0].titulo : `${noArman.length} lugares donde las piezas no encajan`,
      queHacer: v.corregirTodas
        ? `Tocá «${v.corregirTodas.accion.etiqueta}», acá abajo. Lo que quede, de a uno con «Ver».`
        : conBotones
          ? "Tocá «Ver»: en cada lugar hay botones para probar, y volvemos a medir."
          : noArman.every((x) => x.quien === "modelo")
            ? "Corregilo en tu modelo 3D: con «Ver» te mostramos dónde y cuánto."
            : "Probá una escala más grande o una placa más fina, acá arriba.",
      lugares: noArman.map((x) => ("tipos" in x ? claveNudo(x.id) : claveProblema(x.id))),
      accion: null,
    });
  }

  // §7.23: no es un encastre que falla. Va con lo primero igual: se va a ver.
  const pedazos = [...v.nudos, ...problemasSinNudo(v)].filter((x) => x.pedazoQueFalta != null && x.estado !== "no_arma");
  if (pedazos.length > 0) {
    // Con uno solo y un arreglo ya comprobado, el botón va acá mismo. Lo que deja (una rendija) se dice antes de tocarlo.
    const arreglo = pedazos.length === 1 ? (accionesDeMoverBorde(v, pedazos[0])[0] ?? null) : null;
    filas.push({
      tipo: "pedazo",
      titulo: pedazos.length === 1 ? pedazos[0].titulo : `Faltan ${pedazos.length} pedazos de pared: quedan aberturas`,
      queHacer: arreglo
        ? `Las piezas quedan firmes igual. Para cerrarla, tocá el botón: ya lo comprobamos.${arreglo.aviso ? ` ${arreglo.aviso}` : ""}`
        : "Las piezas quedan firmes igual. Con «Ver» te mostramos dónde es y cómo cerrarla.",
      lugares: pedazos.map((x) => ("tipos" in x ? claveNudo(x.id) : claveProblema(x.id))),
      accion: arreglo,
    });
  }

  const graves = v.avisosDelModelo.filter((a) => a.comprobado && (a.gravedad === "impide" || avisoImpide(a)));
  if (graves.length > 0) {
    const distintos = agruparAvisos(graves);
    filas.push({
      tipo: "modelo",
      titulo: distintos.length === 1 ? distintos[0].titulo : `Tu modelo trae ${distintos.length} errores para corregir. El primero: ${distintos[0].titulo}`,
      queHacer: COMO_CORREGIR[graves[0].tipo] ?? "Corregilo en tu programa 3D y volvé a subirlo: con «Ver» te mostramos dónde y cuánto.",
      lugares: graves.map((a) => claveAvisoModelo(a.id)),
      accion: null,
    });
  }

  const sueltos = problemasSinNudo(v);
  const sinVerificar = sueltos.filter((p) => p.tipo === "sin_verificar");
  if (sinVerificar.length > 0) {
    filas.push({
      tipo: "sin_comprobar",
      titulo: sinVerificar.length === 1 ? sinVerificar[0].titulo : `${sinVerificar.length} piezas no las pudimos comprobar`,
      queHacer: "Fijate con «Ver» si tocan bien con sus vecinas, y no las cortes sin probarlas antes en cartón.",
      lugares: sinVerificar.map((p) => claveProblema(p.id)),
      accion: null,
    });
  }

  const fragiles = sueltos.filter((p) => FRAGILES.includes(p.tipo) && p.estado !== "no_arma");
  if (fragiles.length > 0) {
    filas.push({
      tipo: "fragil",
      titulo: fragiles.length === 1 ? fragiles[0].titulo : `${fragiles.length} piezas se pueden romper al cortarlas`,
      queHacer: "Probá una escala más grande, o sacá esa parte fina y hacela aparte con una varilla. Con «Ver» te mostramos cuál es.",
      lugares: fragiles.map((p) => claveProblema(p.id)),
      accion: null,
    });
  }

  return filas.slice(0, MAX_IMPORTANTES);
}
