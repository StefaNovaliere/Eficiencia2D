"use client";

import { agruparAvisos } from "@/core/avisos-agrupados";
import { avisoGrave, faltantesSinDecir, gruposMenores } from "@/core/cuentas-del-reporte";
import { HayPiezasSacadas } from "@/components/TuEdificio";
import LugaresDelAviso from "@/components/LugaresDelAviso";
import { PLACAS_MM, PLACA_POR_DEFECTO, parsePlaca, type PlacaMm, nombrePlaca } from "@/core/placa";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  CircleDashed,
  Download,
  HelpCircle,
  Layers,
  Minus,
  MoveHorizontal,
  Spline,
  SquareDashed,
  Footprints,
  SquarePlus,
  Unlink,
  Scissors,
  Columns3,
  XCircle,
  Zap,
} from "lucide-react";
import {
  accionesDeMoverBorde,
  claveFaltante,
  claveHueco,
  claveInventado,
  claveAvisoModelo,
  claveTerminacion,
  partesClaveAviso,
  claveEscalera,
  claveNoSeCorta,
  claveNudo,
  clavePieza,
  claveProblema,
  formatoCm,
  problemasSinNudo,
  titularVerificacion,
  type AccionProblema,
  type EfectoAccion,
  type EfectosVerificacion,
  type EstadoVerificacion,
  type FaltanteVerificacion,
  type HuecoVerificacion,
  type NoSeCortaVerificacion,
  type NudoVerificacion,
  type ProblemaVerificacion,
  type Quien,
  type Verificacion,
} from "@/core/verificacion";
import { PRINT_SCALE_OPTIONS, formatPrintScaleRatio } from "@/core/print-scale";
import LoImportante from "@/components/LoImportante";
import DetalleNudoSvg from "@/components/DetalleNudoSvg";
import { ACCIONES_DE_BORDE, type CorreccionDeBorde } from "@/core/correcciones-borde";
import { MOTIVOS_EDICION, type EdicionDeBorde } from "@/core/ediciones-borde";
import {
  TEXTO_MARCA,
  avisoImpide,
  comaDecimal,
  fraseCorta,
  hayCorrecciones,
  huecosSinRepetir,
  listaDeCorrecciones,
  marcaDeAviso,
  marcaDeLugar,
  marcasContadas,
  nombreDePieza,
  textoMenores,
  veredictoUnico,
  type MarcaGrupo,
  type NivelVeredicto,
} from "@/core/revision-resumen";
import {
  avisoEnMaqueta,
  composicion,
  dosSalidas,
  enLista,
  loImportante,
  seCierraAca,
  textoDeCorreccion,
  tituloHuecoEnMaqueta,
  type DatosDeAlLado,
} from "@/core/lo-importante";

/**
 * Veredicto de la verificación del backend.
 *
 * v2 (CONTRATO_verificacion §8): un titular, la lista de NUDOS — lugares donde
 * algo falla — en tres bloques según quién lo arregla, una ficha por nudo con
 * su dibujo 2D, y los avisos de terminación aparte, plegados.
 * v1: la lista de problemas agrupados por causa.
 *
 * `verificacion === null` es "no se pudo verificar": gris, nunca verde.
 */

const ESTADO_TEXTO: Record<EstadoVerificacion, string> = {
  ok: "text-success",
  revisar: "text-warning",
  no_arma: "text-error",
};

const ESTADO_FONDO: Record<EstadoVerificacion, string> = {
  ok: "bg-success/5",
  revisar: "bg-warning/5",
  no_arma: "bg-error/5",
};

interface Bloque {
  /** `null`: los problemas sin `quien`. */
  quien: Quien | null;
  titulo: string;
  ayuda: string;
}

/** Los bloques conocidos, en orden (§8). `motor` va último. */
const BLOQUES: Bloque[] = [
  { quien: "decidir", titulo: "Para decidir", ayuda: "Una decisión tuya cambia el resultado." },
  {
    quien: "escala",
    titulo: "Depende de la escala",
    ayuda: "Sale de cuánto edificio ocupa la placa a esta escala.",
  },
  {
    quien: "modelo",
    titulo: "Para corregir en el modelo",
    ayuda: "Medimos el modelo 3D en ese lugar y trae el defecto: cada lugar dice cuánto.",
  },
  {
    quien: "motor",
    titulo: "No lo pudimos resolver",
    // §6.9: no es del modelo. No pedir que se corrija.
    ayuda:
      "El modelo 3D está bien acá: es el programa el que todavía no encuentra cómo encastrar estas piezas. No hace falta tocar el modelo; probá los botones de cada lugar o corregilo a mano en la plancha.",
  },
];

/**
 * Los bloques de la lista: los conocidos y, al final, uno por cada `quien`
 * que el front no conoce (§6.9). Con un mapa cerrado, un valor nuevo dejaría
 * esos nudos sin mostrarse.
 */
export function bloquesDeVerificacion(v: Verificacion): Bloque[] {
  const conocidos = new Set(BLOQUES.map((b) => b.quien));
  const otros: Array<Quien | null> = [];
  for (const q of [...v.nudos.map((n) => n.quien), ...problemasSinNudo(v).map((p) => p.quien)]) {
    if (!conocidos.has(q) && !otros.includes(q)) otros.push(q);
  }
  return [
    ...BLOQUES,
    ...otros.map((q) => ({
      quien: q,
      titulo: "Otros lugares para mirar",
      ayuda: "Cada lugar explica qué pasa.",
    })),
  ];
}

function IconoTipo({ tipo, className }: { tipo: string; className: string }) {
  switch (tipo) {
    case "choque":
      return <Zap className={className} />;
    case "luz":
      return <MoveHorizontal className={className} />;
    case "superpuestas":
      return <Layers className={className} />;
    case "pieza_fina":
    case "tira_fragil":
      return <Minus className={className} />;
    case "sin_cubrir":
      return <CircleDashed className={className} />;
    case "sin_verificar":
      return <HelpCircle className={className} />;
    case "pieza_partida":
    case "pieza_en_pedazos":
      return <Unlink className={className} />;
    case "ranura_sin_cortar":
    case "contorno_sin_cortar":
      return <Scissors className={className} />;
    case "superficie_curva":
      return <Spline className={className} />;
    case "pieza_incompleta":
    case "superficie_descartada":
    case "franja_sin_cortar":
      return <SquareDashed className={className} />;
    case "inventado":
      return <SquarePlus className={className} />;
    case "escalera":
      return <Footprints className={className} />;
    case "columnas":
    case "parantes":
      return <Columns3 className={className} />;
    default:
      return <AlertTriangle className={className} />;
  }
}

export interface VerificacionPanelProps {
  verificacion: Verificacion | null;
  /** Clave del nudo o problema abierto (`n:3`, `p:4`). */
  seleccion?: string | null;
  onSeleccionar?: (clave: string | null) => void;
  /**
   * Una acción con `aplicar`: el caller la fusiona con la revisión y re-pide.
   * `clave` e `indice` identifican el botón, para marcarlo mientras recalcula.
   * Un cambio de escala sin valor (`cambiar_escala` con `aplicar: null`, v1
   * `escala_mas_fina`) se ofrece con las dos escalas más finas y llega acá como
   * una acción con `scale_denom`: así pasa por el mismo antes/después.
   */
  onAplicar?: (accion: AccionProblema, clave: string, indice: number) => void;
  /**
   * El botón que se tocó y está recalculando (§3.1). Mientras haya uno, los
   * demás se deshabilitan y la cabecera lo dice: gris sin explicación parece
   * trabado.
   */
  enCurso?: { clave: string; indice: number } | null;
  /**
   * Efecto previsto de cada acción, por `accion.id` (§3.2): el botón dice qué
   * va a pasar antes de tocarlo. Se va completando; sin entrada, el botón
   * funciona igual.
   */
  efectos?: EfectosVerificacion | null;
  /** Sólo lo que no arma (paso de generación y 409). */
  soloNoArma?: boolean;
  /** §6.14: deshacer una corrección de borde (quita la entrada del estado y re-pide). */
  onQuitarCorreccion?: (par: Pick<CorreccionDeBorde, "grupo" | "contra">) => void;
  /** §6.21: deshacer una edición de borde a mano (quita la entrada del estado y re-pide). */
  onQuitarEdicion?: (e: Pick<EdicionDeBorde, "grupo" | "borde">) => void;
  /** «Quitar las N»: todas las que no se aplicaron, en un solo recálculo. Sin esto, el botón no sale. */
  onQuitarSinAplicar?: (sinAplicar: {
    correcciones: Array<Pick<CorreccionDeBorde, "grupo" | "contra">>;
    ediciones: Array<Pick<EdicionDeBorde, "grupo" | "borde">>;
  }) => void;
  /**
   * La lista tiene su propio scroll (por omisión). En el instructivo va en
   * `false`: la columna entera es la que se desplaza, y nada de lo que sigue
   * (carteles, lista de piezas) puede quedar encima de un botón de la lista.
   */
  scrollPropio?: boolean;
  /** El arreglo con IA, que va junto a los botones que corrigen todo. */
  arregloIA?: ReactNode;
  /** Cambiar la escala de la maqueta desde la revisión (pasa por el mismo recálculo que una acción). */
  onCambiarEscala?: (denominador: number) => void;
  /** §7.11: cambiar el espesor de la placa. */
  onCambiarPlaca?: (mm: PlacaMm) => void;
  /** Una línea que explica que el reporte se recalculó por un cambio de escala. */
  avisoEscala?: string | null;
  /** Nombre del archivo, para la lista de correcciones. */
  archivo?: string;
  /** Elegir una pieza (las piezas curvadas se tocan y la enfocan). */
  onElegirPieza?: (etiqueta: string | null) => void;
  /** La pieza elegida, para marcarla en la lista. */
  piezaElegida?: string | null;
  /** Lo que cambia la maqueta y no viene en el reporte (aberturas, nombres de lo que se sacó). */
  alLado?: DatosDeAlLado;
  /** «¿Las cortamos?»: va debajo de «Primero, esto». */
  pregunta?: ReactNode;
  /** Cuántas piezas tiene esa pregunta sin contestar: se avisa junto al veredicto. */
  piezasEnDuda?: number;
  /** Se tocó el enlace a la pregunta: el 3D muestra sus piezas. */
  onIrALaPregunta?: () => void;
  /** «Tu edificio», que envuelve la escala y el material: va debajo del veredicto. */
  edificio?: (escalaYMaterial: ReactNode) => ReactNode;
  /** Se está girando el edificio: el reporte que hay es de antes. */
  girando?: boolean;
  /** Volver a cortar lo que la persona sacó. */
  onRecuperar?: (grupos: number[]) => void;
  /** Está llegando otro reporte por algo que no es un botón de acá. */
  ocupado?: boolean;
  /** B3: cuánto mide la pieza que se ofrece sacar, y si es un piso o un techo. */
  datosDePieza?: (etiqueta: string) => { medida: string; pisoOTecho: boolean } | null;
  /** C6: con `quieto`, el panel acaba de volver arriba y no baja a la ficha abierta. */
  sinBajar?: RefObject<{ quieto: boolean }>;
}

const NIVEL_TEXTO: Record<NivelVeredicto, string> = {
  arma: "text-success",
  mirar: "text-warning",
  no_arma: "text-error",
};
const NIVEL_FONDO: Record<NivelVeredicto, string> = {
  arma: "bg-success/5",
  mirar: "bg-warning/5",
  no_arma: "bg-error/5",
};
const MARCA_CLASE: Record<MarcaGrupo, string> = {
  impide: "bg-error/15 text-error",
  corregir: "bg-warning/20 text-warning",
  falta: "bg-error/15 text-error",
  mirar: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
  info: "bg-base-300/40 text-base-content/55",
};

/** La marca del título de un grupo: dice si lo de adentro impide armar o es para mirar. */
function Marca({ marca, texto = TEXTO_MARCA[marca] }: { marca: MarcaGrupo; texto?: string }) {
  return (
    <span
      className={`ml-1.5 inline-block rounded px-1 py-px align-middle text-[11px] font-semibold normal-case tracking-normal ${MARCA_CLASE[marca]}`}
    >
      {texto}
    </span>
  );
}

/**
 * El cartel de «qué cambió» también queda pegado arriba del panel: el veredicto se pega debajo de él.
 * Es de la ventana que envuelve al panel, así que se mide.
 */
function useAltoDelCartel(raiz: RefObject<HTMLDivElement | null>): number {
  const [alto, setAlto] = useState(0);
  useEffect(() => {
    const cartel = raiz.current?.closest("aside")?.querySelector<HTMLElement>('[data-testid="que-cambio"]');
    setAlto(cartel?.offsetHeight ?? 0);
  });
  return alto;
}

/** Un texto largo: la frase corta a la vista y el resto detrás de "ver detalle". */
export function TextoConDetalle({ texto, className = "" }: { texto: string; className?: string }) {
  const [abierto, setAbierto] = useState(false);
  const { corta, detalle } = fraseCorta(texto);
  return (
    <span className={className}>
      {corta}
      {abierto && detalle && <span className="mt-0.5 block text-base-content/70">{detalle}</span>}
      {detalle && (
        <button
          type="button"
          className="ml-1 link link-hover text-[10px] text-primary/80 whitespace-nowrap"
          aria-expanded={abierto}
          onClick={(e) => {
            e.stopPropagation();
            setAbierto((v) => !v);
          }}
        >
          {abierto ? "ver menos" : "ver detalle"}
        </button>
      )}
    </span>
  );
}

/** Descarga un texto como archivo .txt. */
function descargarTexto(nombre: string, texto: string) {
  const blob = new Blob([texto], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** "luz de 1,45 mm" / "encaja": el antes y después de una sugerencia `mover_borde`. */
function textoDeUnion(u: { tipo: string; estado: string; medidaMm: number }): string {
  if (u.tipo === "encaja" || (u.estado === "ok" && u.medidaMm === 0)) return "encaja";
  const nombre = u.tipo.replace(/_/g, " ");
  return u.medidaMm
    ? `${nombre} de ${u.medidaMm.toLocaleString("es-AR", { maximumFractionDigits: 1 })} mm`
    : nombre;
}

const EFECTO_TEXTO: Record<EfectoAccion["resultado"], string> = {
  mejora: "text-success",
  igual: "text-base-content/45",
  empeora: "text-error",
  desconocido: "text-base-content/45",
};

/**
 * La línea bajo el titular. Un veredicto puede no venir de ninguna unión: un
 * `revisar` de piezas sin verificar o de partes del modelo que faltan, un
 * `no_arma` de una pieza que sus ranuras parten. La pantalla tiene que decir
 * de dónde sale.
 */
/**
 * B3: ¿esta acción saca una pieza entera? Los grupos que descarta, o `null`. No es un arreglo:
 * el lugar deja de avisar porque la pieza no está.
 */
export function piezasQueSaca(a: AccionProblema): number[] | null {
  const grupos = Object.entries(a.aplicar?.overrides ?? {})
    .filter(([, c]) => c === "discard")
    .map(([g]) => Number(g));
  return grupos.length > 0 ? grupos : null;
}

/** "Sacar A2 de la maqueta (queda sin esa pieza)". */
function etiquetaDeSacar(nombres: string[]): string {
  return `Sacar ${enLista(nombres)} de la maqueta (queda sin ${nombres.length === 1 ? "esa pieza" : "esas piezas"})`;
}

/** El texto del servidor nombra el botón como se llamaba antes. */
const conElBotonDeHoy = (texto: string) => texto.replace(/«No cortar ([^»]+)»/g, "«Sacar $1 de la maqueta»");

/** Las acciones con su índice, las de borde (§7.4) primero. */
export function ordenDeAcciones(acciones: AccionProblema[]): Array<[AccionProblema, number]> {
  const conIndice = acciones.map((a, i) => [a, i] as [AccionProblema, number]);
  return [
    ...conIndice.filter(([a]) => ACCIONES_DE_BORDE.has(a.tipo)),
    ...conIndice.filter(([a]) => !ACCIONES_DE_BORDE.has(a.tipo)),
  ];
}

/** Anterior / siguiente sobre una lista de lugares (columnas, parantes). */
function RecorrerPuntos({
  total,
  actual,
  onIr,
}: {
  total: number;
  actual: number | null;
  onIr: (k: number) => void;
}) {
  return (
    <div className="flex items-center gap-1.5 text-[10px] text-base-content/55">
      <button
        type="button"
        className="btn btn-ghost btn-xs"
        aria-label="Anterior"
        onClick={() => onIr(actual == null ? total - 1 : (actual - 1 + total) % total)}
      >
        ‹
      </button>
      <span className="tabular-nums">{actual == null ? `${total} en el modelo` : `${actual + 1} de ${total}`}</span>
      <button
        type="button"
        className="btn btn-ghost btn-xs"
        aria-label="Siguiente"
        onClick={() => onIr(actual == null ? 0 : (actual + 1) % total)}
      >
        ›
      </button>
    </div>
  );
}

/** Arma y no hay nada más para mirar que huecos a la vista (§2.6). */
export function soloRendijas(v: Verificacion): boolean {
  const r = v.resumen;
  return (
    v.veredicto === "revisar" &&
    r.huecosALaVista > 0 &&
    v.sinMedir.length + v.curvados.length + v.problemas.length + v.nudos.length === 0 &&
    r.avisosDelModelo + r.faltantes + r.inventado + r.piezasSinVerificar === 0 &&
    r.edicionesDeBordeSinAplicar === 0
  );
}

export function explicacionVeredicto(v: Verificacion): string {
  const { veredicto, resumen } = v;
  if (veredicto === "listo") return "Todas las uniones encajan.";
  const partidas = v.problemas.filter((p) => p.tipo === "pieza_partida").length;
  if (veredicto === "no_arma") {
    // §2.3: un no_arma que no sale de uniones ni de piezas partidas puede ser
    // una ranura o un contorno que el usuario dejó sin cortar en la plancha.
    const { ranurasSinCortar, contornosSinCortar } = resumen;
    const sinCortar = ranurasSinCortar + contornosSinCortar;
    if (resumen.unionesNoArma === 0 && partidas === 0 && sinCortar > 0) {
      const partes: string[] = [];
      if (ranurasSinCortar > 0)
        partes.push(ranurasSinCortar === 1 ? "una ranura de encastre" : `${ranurasSinCortar} ranuras de encastre`);
      if (contornosSinCortar > 0)
        partes.push(contornosSinCortar === 1 ? "el contorno de una pieza" : `el contorno de ${contornosSinCortar} piezas`);
      return `En las planchas elegiste no cortar ${partes.join(" y ")}: así no arma.`;
    }
    // §2.10: un techo o una losa que no apoya en el modelo 3D.
    if (resumen.unionesNoArma === 0 && partidas === 0 && sinCortar === 0 && resumen.avisosDelModeloImpiden > 0)
      return resumen.avisosDelModeloImpiden === 1
        ? `El modelo 3D trae un error que impide armar: ${
            v.avisosDelModelo.find((x) => x.gravedad === "impide")?.titulo ?? "miralo arriba"
          }.`
        : `El modelo 3D trae ${resumen.avisosDelModeloImpiden} errores que impiden armar.`;
    if (resumen.unionesNoArma > 0 || partidas === 0)
      return "Hay uniones que no arman: las piezas se pisan o no se tocan.";
    return partidas === 1
      ? "Hay una pieza que sus propias ranuras cortan en pedazos."
      : `Hay ${partidas} piezas que sus propias ranuras cortan en pedazos.`;
  }
  if (resumen.unionesRevisar > 0 || resumen.nudos > 0) return "Arma, pero hay uniones para mirar.";
  // §2.6: lo único que quita el "listo" son rendijas que se van a ver.
  if (soloRendijas(v))
    return `Las uniones encajan, pero ${
      resumen.huecosALaVista === 1 ? "queda una rendija que se va a ver" : `quedan ${resumen.huecosALaVista} rendijas que se van a ver`
    } en la maqueta armada.${v.cerrarHuecos ? " El botón de abajo cierra las que se pueden." : ""}`;
  if (v.sinMedir.length > 0 && resumen.avisosDelModelo + resumen.faltantes + resumen.inventado + resumen.piezasSinVerificar === 0)
    return "Las uniones encajan, pero hay partes del reporte que no pudimos medir.";
  const motivos: string[] = [];
  // Sin la lista (backend anterior) queda la cuenta del resumen.
  const avisosDistintos = agruparAvisos(v.avisosDelModelo).length || resumen.avisosDelModelo;
  const otros =
    resumen.faltantes + resumen.inventado + resumen.piezasSinVerificar;
  // §2.10: "La maqueta arma, pero el modelo 3D trae N cosas para mirar."
  if (resumen.avisosDelModelo > 0 && otros === 0 && v.avisosDelModeloTexto) return v.avisosDelModeloTexto;
  if (resumen.avisosDelModelo > 0)
    motivos.push(
      avisosDistintos === 1
        ? "el modelo 3D trae 1 cosa para mirar"
        : `el modelo 3D trae ${avisosDistintos} cosas para mirar`,
    );
  const { piezasSinVerificar, faltantes, inventado, huecosALaVista } = resumen;
  if (huecosALaVista > 0)
    motivos.push(huecosALaVista === 1 ? "queda 1 rendija a la vista" : `quedan ${huecosALaVista} rendijas a la vista`);
  if (faltantes > 0)
    motivos.push(
      faltantes === 1
        ? "1 parte del modelo no quedó en ninguna pieza"
        : `${faltantes} partes del modelo no quedaron en ninguna pieza`,
    );
  if (inventado > 0)
    motivos.push(
      inventado === 1
        ? "1 pieza agrega material que el modelo no tiene"
        : `${inventado} piezas agregan material que el modelo no tiene`,
    );
  if (piezasSinVerificar > 0)
    motivos.push(
      piezasSinVerificar === 1
        ? "1 pieza no tiene ninguna unión medida"
        : `${piezasSinVerificar} piezas no tienen ninguna unión medida`,
    );
  if (motivos.length === 0) return "Arma, pero hay algo para mirar.";
  const lista =
    motivos.length === 1
      ? motivos[0]
      : `${motivos.slice(0, -1).join(", ")} y ${motivos[motivos.length - 1]}`;
  return `Las uniones encajan, pero ${lista}.`;
}

/** El título de un grupo de avisos: lo abre y lo cierra, con cuántos hay y si impiden armar. */
function TituloDeGrupo({
  abierto,
  onCambiar,
  cuantos,
  marcas = [],
  ambar = false,
  detalle,
  children,
}: {
  abierto: boolean;
  onCambiar: () => void;
  cuantos: ReactNode;
  /** La de cada cosa que hay adentro: si no son todas iguales, el título dice cuántas de cada una. */
  marcas?: MarcaGrupo[];
  ambar?: boolean;
  /** Qué son, con las mismas palabras que «Primero, esto»: "5 se pueden romper, 1 sale en pedazos". */
  detalle?: string;
  children: ReactNode;
}) {
  return (
    <h4>
      <button
        type="button"
        aria-expanded={abierto}
        onClick={onCambiar}
        className={`w-full flex flex-wrap items-center gap-1 px-1 pt-1 pb-0.5 text-left text-[11px] font-semibold uppercase tracking-wider ${
          ambar ? "text-amber-600 dark:text-amber-400" : "text-base-content/65"
        }`}
      >
        <ChevronRight className={`w-3 h-3 transition-transform ${abierto ? "rotate-90" : ""}`} />
        {children} <span className="font-normal">({cuantos})</span>
        {detalle && <span className="text-xs font-medium normal-case tracking-normal">{detalle}</span>}
        {marcasContadas(marcas).map((m) => (
          <Marca key={m.marca} {...m} />
        ))}
      </button>
    </h4>
  );
}

/** Con más avisos que esto, los grupos vienen cerrados y lo importante va arriba. */
const AVISOS_A_LA_VISTA = 5;

export default function VerificacionPanel({
  verificacion,
  seleccion = null,
  onSeleccionar,
  onAplicar,
  enCurso = null,
  efectos = null,
  soloNoArma = false,
  onQuitarCorreccion,
  onQuitarEdicion,
  onQuitarSinAplicar,
  scrollPropio = true,
  arregloIA,
  onCambiarEscala,
  onCambiarPlaca,
  avisoEscala = null,
  archivo = "",
  onElegirPieza,
  piezaElegida = null,
  alLado,
  pregunta = null,
  piezasEnDuda = 0,
  onIrALaPregunta,
  edificio,
  girando = false,
  onRecuperar,
  ocupado = false,
  datosDePieza,
  sinBajar,
}: VerificacionPanelProps) {
  const aplicando = enCurso !== null;
  // Al abrir un lugar, su ficha (con los botones) se trae a la vista: abajo de
  // la lista quedaba fuera de la pantalla y parecía tapada.
  const raiz = useRef<HTMLDivElement>(null);
  const altoDelCartel = useAltoDelCartel(raiz);
  useEffect(() => {
    // Lo grande que falta tiene su botón arriba, en "Primero, esto": bajar la lista lo escondía.
    if (!seleccion || verificacion?.loQueFalta.some((x) => claveFaltante(x.faltantes[0]) === seleccion)) return;
    const t = setTimeout(() => {
      if (sinBajar?.current?.quieto) return;
      const el = raiz.current?.querySelector<HTMLElement>("[data-ficha-abierta]");
      el?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
    }, 60);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seleccion]);
  // Plegados (§2.6: en un modelo grande son ~100). Se abren solos si lo
  // seleccionado es un hueco, por ejemplo al volver a encontrarlo tras una acción.
  const [verHuecos, setVerHuecos] = useState(false);
  // §2.8: plegada al final; se abre sola si lo seleccionado es una de ellas.
  const [verNoSeCortan, setVerNoSeCortan] = useState(false);
  const [verEscaleras, setVerEscaleras] = useState(false);
  // Piezas curvadas: el control no las evalúa curvadas. Abierto si hay alguna elegida.
  const [verCurvados, setVerCurvados] = useState(true);
  /** Los avisos de terminación quedan abiertos aunque se suelte el elegido. */
  const [verTerminaciones, setVerTerminaciones] = useState(false);
  /** Los grupos que la persona abrió o cerró; los demás siguen la regla de `AVISOS_A_LA_VISTA`. */
  const [grupos, setGrupos] = useState<Record<string, boolean>>({});
  useEffect(() => {
    if (seleccion?.startsWith("t:")) setVerTerminaciones(true);
  }, [seleccion]);
  if (verificacion === null) {
    return (
      <div className="flex items-start gap-2 px-3 py-2 border-b border-base-300/30 bg-base-200/40">
        <HelpCircle className="w-3.5 h-3.5 text-base-content/50 shrink-0 mt-0.5" />
        <span className="text-xs leading-snug">
          <b className="font-medium text-base-content/70">No se pudo verificar la maqueta.</b>{" "}
          <span className="text-base-content/50">
            Las piezas se muestran, pero nadie comprobó que encajen.
          </span>
        </span>
      </div>
    );
  }

  const { veredicto } = verificacion;
  // §2.10: arriba de todo, los que hay que corregir; los demás son avisos menores y van con ellos.
  const errores = verificacion.avisosDelModelo.filter(avisoGrave);
  const menores = gruposMenores(verificacion);
  // §2.11: de una parte que no se pudo revisar nunca se dice "0" ni "nada".
  const sinMedirPartes = new Set(verificacion.sinMedir.map((x) => x.parte));
  const cuenta = (parte: string, n: number) => (!sinMedirPartes.has(parte) ? n : n > 0 ? `${n}, el resto no se pudo revisar` : "no se pudo revisar");
  const estadoTitular: EstadoVerificacion = veredicto === "listo" ? "ok" : veredicto;
  const esV2 = verificacion.version >= 2;
  const escalasMasFinas = PRINT_SCALE_OPTIONS.filter((d) => d < verificacion.escala)
    .slice(-2)
    .reverse();

  const marcaEnCurso = (
    <span className="inline-flex items-center gap-1">
      <span className="loading loading-spinner loading-xs" />
      Recalculando…
    </span>
  );

  /** El id de la única acción con efecto "mejora" entre las de un lugar, si es una sola. */
  const unicaQueMejora = (acciones: AccionProblema[]): string | null => {
    const mejoran = acciones.filter(
      (a) => a.id && !piezasQueSaca(a) && efectos?.efectos.get(a.id)?.resultado === "mejora",
    );
    return mejoran.length === 1 ? (mejoran[0].id ?? null) : null;
  };

  const accionesDe = (
    clave: string,
    acciones: AccionProblema[],
    peorCm: number,
    piezas: string[],
    avisoId: number | null = null,
    tipo = "",
  ) => {
    const orden = ordenDeAcciones(acciones);
    const sacan = orden.filter(([a]) => piezasQueSaca(a));
    return (
    <>
    <div className="flex flex-wrap items-start gap-1.5">
      {/* §6.14: las correcciones de borde primero (el índice sigue siendo el original). */}
      {orden.filter(([a]) => !piezasQueSaca(a)).map(([a, i]) => {
        const tocado = enCurso?.clave === clave && enCurso.indice === i;
        if (a.aplicar) {
          const efecto = a.id ? efectos?.efectos.get(a.id) : undefined;
          // Se está calculando: el backend prevé las acciones "para decidir",
          // pero no los cambios de escala ni alinear una cara (§7.2), que
          // cambian los planos de todo el armado.
          const previendo =
            !efecto &&
            !!a.id &&
            !!efectos &&
            !efectos.listo &&
            !a.aplicar.scale_denom &&
            !a.aplicar.caras &&
            !a.aplicar.operaciones &&
            !a.aplicar.ediciones_de_borde;
          // Si una sola acción de este lugar mejora, es la que conviene: se destaca.
          const destacar = efecto?.resultado === "mejora" && unicaQueMejora(acciones) === a.id;
          return (
            <span key={i} className="flex flex-col items-start gap-0.5 max-w-full">
              <button
                type="button"
                disabled={aplicando || !onAplicar}
                onClick={() => onAplicar?.(a, clave, i)}
                className={`btn btn-xs btn-primary h-auto min-h-6 py-1 whitespace-normal text-left leading-tight ${destacar ? "" : "btn-outline"} ${
                  // Atenuado, no deshabilitado: la decisión sigue siendo de la persona.
                  efecto?.resultado === "empeora" ? "opacity-50" : ""
                }`}
              >
                {tocado ? marcaEnCurso : a.etiqueta}
              </button>
              {a.aviso && (
                // Antes de aceptar: agrega material que el modelo no tiene.
                <span className="px-1 text-[10px] leading-tight text-amber-600 dark:text-amber-400">
                  {a.aviso}
                </span>
              )}
              {a.tipo === "mover_borde" && a.antes && a.resultado && (
                // §6.21: comprobado por el backend; el resultado real lo da el reporte nuevo.
                <span className="px-1 text-[10px] leading-tight text-base-content/55">
                  {textoDeUnion(a.antes)} → {textoDeUnion(a.resultado)}
                </span>
              )}
              {efecto?.texto ? (
                <span className={`px-1 text-[10px] leading-tight ${EFECTO_TEXTO[efecto.resultado]}`}>
                  {efecto.texto}
                </span>
              ) : previendo ? (
                <span
                  className="px-1 text-[10px] leading-tight text-base-content/35"
                  title="Calculando qué pasa si se aplica. El botón funciona igual."
                >
                  <span className="loading loading-dots loading-xs align-middle" />
                </span>
              ) : null}
            </span>
          );
        }
        if (a.tipo === "cambiar_escala" || a.tipo === "escala_mas_fina") {
          if (!onAplicar || escalasMasFinas.length === 0) return null;
          return (
            <span key={i} className="flex flex-wrap items-center gap-1">
              <span className="text-[10px] text-base-content/50">{a.etiqueta}:</span>
              {tocado ? (
                <span className="btn btn-xs btn-ghost btn-disabled">{marcaEnCurso}</span>
              ) : (
                escalasMasFinas.map((d) => (
                  <button
                    key={d}
                    type="button"
                    disabled={aplicando}
                    onClick={() =>
                      onAplicar(
                        {
                          tipo: "cambiar_escala",
                          etiqueta: `Probar a ${formatPrintScaleRatio(d)}`,
                          aplicar: { scale_denom: d },
                        },
                        clave,
                        i,
                      )
                    }
                    className="btn btn-xs btn-ghost"
                  >
                    {formatPrintScaleRatio(d)}
                  </button>
                ))
              )}
            </span>
          );
        }
        if (a.tipo === "revisar_modelo") {
          // A7: qué objeto del modelo tocar y cuánto, en cm de edificio. El
          // objeto sale del aviso del modelo que explica este lugar o, si el
          // backend lo manda, de los objetos de cada pieza.
          const aviso = avisoId != null ? verificacion.avisosDelModelo.find((x) => x.id === avisoId) : undefined;
          const objetos = aviso?.objetos.length
            ? aviso.objetos.slice(0, 1)
            : [...new Set(piezas.flatMap((k) => verificacion.piezas.get(k)?.objetos ?? []))];
          const cm = formatoCm(peorCm);
          const que =
            tipo === "luz" ? `quedan ${cm} cm de aire` : tipo === "choque" || tipo === "superpuestas" ? `se pisan ${cm} cm` : `hay ${cm} cm de diferencia`;
          return (
            <p key={i} className="w-full rounded-md bg-amber-500/10 px-2 py-1 text-[11px] leading-snug text-base-content/85">
              <b className="font-semibold">En tu modelo 3D:</b>{" "}
              {objetos.length > 0 ? (
                <>
                  revisá <b className="font-semibold">{objetos.join(" y ")}</b>
: acá {que} entre {piezas.map((k) => nombreDePieza(verificacion, k)).join(" y ")}.
                </>
              ) : (
                <>
                  entre las piezas {piezas.join(" y ")} {que}. Corregí los objetos que forman esas piezas en
                  esa zona (tocá el lugar para verlo en el 3D).
                </>
              )}
            </p>
          );
        }
        return null;
      })}
    </div>
    {sacan.length > 0 && (
      <div data-testid="sacar-pieza" className="space-y-2 border-t border-base-content/20 pt-2">
        <p className="text-xs leading-snug text-base-content/80">Esto no lo arregla: saca la pieza entera.</p>
        {sacan.map(([a, i]) => accionDeSacar(a, i, clave))}
      </div>
    )}
    </>
    );
  };

  /** B3: sin verde y con lo que hace dicho entero; un piso o un techo, en rojo. */
  const accionDeSacar = (a: AccionProblema, i: number, clave: string) => {
    const nombres = (piezasQueSaca(a) ?? []).map(
      (g) => [...verificacion.piezas].find(([, p]) => p.grupo === g)?.[0] ?? null,
    );
    // Sin saber cómo se llama la pieza queda el texto del servidor, que la nombra.
    const conNombre = nombres.every((n): n is string => n !== null);
    const etiqueta = conNombre ? etiquetaDeSacar(nombres as string[]) : a.etiqueta;
    const datos = conNombre ? (nombres as string[]).map((n) => ({ n, d: datosDePieza?.(n) ?? null })) : [];
    const grande =
      datos.some(({ n, d }) => d?.pisoOTecho || verificacion.piezas.get(n)?.categoria === "floor");
    const medida = datos.length === 1 ? datos[0].d?.medida : null;
    const efecto = a.id ? efectos?.efectos.get(a.id) : undefined;
    return (
      <div key={i} className={grande ? "rounded-md border-2 border-error bg-error/10 p-2" : ""}>
        <button
          type="button"
          disabled={aplicando || !onAplicar}
          onClick={() => onAplicar?.({ ...a, etiqueta }, clave, i)}
          className={`btn btn-sm btn-outline h-auto min-h-10 max-w-full whitespace-normal py-1.5 text-left leading-tight ${grande ? "btn-error" : ""}`}
        >
          {enCurso?.clave === clave && enCurso.indice === i ? marcaEnCurso : etiqueta}
        </button>
        {(grande || medida) && (
          <p className={`mt-1 text-xs leading-snug ${grande ? "font-semibold text-error" : "text-base-content/80"}`}>
            {grande
              ? `Ojo: es un piso o un techo${medida ? `, de ${medida} en la maqueta` : ""}.`
              : `Mide ${medida} en la maqueta.`}
          </p>
        )}
        {efecto?.resultado === "empeora" && <p className="mt-0.5 text-xs leading-snug text-error">{efecto.texto}</p>}
      </div>
    );
  };

  const fila = (
    clave: string,
    item: {
      titulo: string;
      estado: EstadoVerificacion | null;
      peorMm: number;
      peorCmEdificio: number;
      /** Reemplaza a la medida en mm: un faltante se mide en m², una pieza sin verificar no tiene. */
      medida?: string | null;
      /** Color del ícono cuando no sale del estado. */
      colorIcono?: string;
    },
    tipo: string,
    ficha: React.ReactNode,
  ) => {
    // C5: la de la maqueta es la que decide; la del edificio, al lado y más suave.
    const deMaqueta = item.medida !== undefined ? item.medida : `${item.peorMm.toLocaleString("es-AR", { maximumFractionDigits: 1 })} mm`;
    const deEdificio = item.medida === undefined && item.peorCmEdificio > 0 ? ` · ${formatoCm(item.peorCmEdificio)} cm de edificio` : "";
    // `s:3:1` (una columna de la lista) deja abierta la fila `s:3`.
    const activo = clave === seleccion || (seleccion?.startsWith(`${clave}:`) ?? false);
    return (
      <li key={clave}>
        <button
          type="button"
          onClick={() => onSeleccionar?.(activo ? null : clave)}
          className={`w-full text-left rounded-lg border px-2.5 py-1.5 transition-colors ${
            activo
              ? "border-primary/40 bg-base-100 ring-1 ring-primary/30"
              : "border-transparent hover:bg-base-100/70"
          }`}
        >
          <div className="flex items-start gap-2">
            <IconoTipo
              tipo={tipo}
              className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                item.colorIcono ?? (item.estado ? ESTADO_TEXTO[item.estado] : "text-info")
              }`}
            />
            <span className="flex-1 text-xs leading-snug text-base-content/90">{comaDecimal(item.titulo)}</span>
            {deMaqueta && (
              <span
                className="shrink-0 text-xs tabular-nums text-base-content/90"
                title={item.medida !== undefined ? undefined : "Milímetros de plancha · centímetros de edificio"}
              >
                {deMaqueta}
                {deEdificio && <span className="text-base-content/65">{deEdificio}</span>}
              </span>
            )}
          </div>
        </button>
        {activo && ficha && (
          <div data-ficha-abierta className="mx-2.5 mb-2 mt-1.5 space-y-2 scroll-mb-4">
            {ficha}
          </div>
        )}
      </li>
    );
  };

  /**
   * §2.10: lo que explica un error del modelo lleva un vínculo a ese aviso en
   * vez de repetir la explicación.
   */
  const vinculoAviso = (id: number | null, causa?: string | null) => {
    if (id == null) return null;
    const a = verificacion.avisosDelModelo.find((x) => x.id === id);
    if (!a) return causa ? <p className="text-[11px] leading-snug text-base-content/60">{causa}</p> : null;
    return (
      <p className="text-[11px] leading-snug text-base-content/60">
        {causa ? `${causa} ` : "La causa está en el modelo 3D: "}
        <button
          type="button"
          className="link link-hover text-amber-600 dark:text-amber-400"
          onClick={() => onSeleccionar?.(claveAvisoModelo(a.id))}
        >
          {comaDecimal(a.titulo)}
        </button>
      </p>
    );
  };

  /** §6.21: las piezas de este lugar que tienen un borde corrido a mano. */
  const editadasAMano = (piezas: string[]) => {
    const editadas = piezas.filter((k) => verificacion.piezas.get(k)?.editadaAMano);
    if (editadas.length === 0) return null;
    return (
      <p className="text-[11px] leading-snug text-teal-700 dark:text-teal-300">
        {editadas.join(", ")} {editadas.length === 1 ? "está editada" : "están editadas"} a mano: se
        midió con {editadas.length === 1 ? "el borde corrido" : "los bordes corridos"}.
      </p>
    );
  };

  /** B3: "A1 · Muro_Oeste": sólo si el backend manda el nombre del objeto. */
  const nombresDePiezas = (piezas: string[]) => {
    const conNombre = piezas.filter((k) => (verificacion.piezas.get(k)?.objetos.length ?? 0) > 0);
    if (conNombre.length === 0) return null;
    return (
      <p className="text-[11px] leading-snug text-base-content/65">
        En tu modelo: {piezas.map((k) => nombreDePieza(verificacion, k)).join(" · ")}
      </p>
    );
  };

  const fichaNudo = (n: NudoVerificacion, clave: string) => (
    <>
      {n.detalle && <DetalleNudoSvg detalle={n.detalle} escala={verificacion.escala} />}
      {vinculoAviso(n.avisoDelModelo)}
      {n.avisoDelModelo == null && n.quienTexto && (
        <p className="text-[11px] leading-snug text-base-content/75">{comaDecimal(n.quienTexto)}</p>
      )}
      {editadasAMano(n.piezas)}
      {nombresDePiezas(n.piezas)}
      {accionesDe(
        clave,
        [...accionesDeMoverBorde(verificacion, n), ...n.acciones],
        n.peorCmEdificio,
        n.piezas,
        n.avisoDelModelo,
        n.tipos[0] ?? "",
      )}
    </>
  );

  // Sin acciones acá: los que se pueden cerrar tienen un botón para todos en «Primero, esto» (§7.13).
  const fichaHueco = (h: HuecoVerificacion) => (
    <>
      {vinculoAviso(h.avisoDelModelo)}
      <p className="text-[11px] leading-snug text-base-content/80">{comaDecimal(h.texto)}</p>
      {verificacion.cerrarHuecos && seCierraAca(verificacion, h) ? (
        // Las dos salidas juntas: el texto del servidor sólo habla del modelo, y arriba hay un botón que lo cierra.
        <p className="text-xs leading-snug text-base-content/85">
          {dosSalidas(verificacion.cerrarHuecos.accion.etiqueta)} Si es a propósito, dejalo así.
        </p>
      ) : (
        <p className="text-[11px] leading-snug text-base-content/65">{h.pregunta}</p>
      )}
    </>
  );

  const fichaProblema = (p: ProblemaVerificacion, clave: string) => (
    <>
      {vinculoAviso(p.avisoDelModelo)}
      {(p.quienTexto || p.detalle) && (
        <p className="text-[11px] leading-snug text-base-content/75">{conElBotonDeHoy(comaDecimal(p.quienTexto ?? p.detalle))}</p>
      )}
      {p.detalle && p.quienTexto && (
        <p className="text-[11px] leading-snug text-base-content/65">{conElBotonDeHoy(p.detalle)}</p>
      )}
      {editadasAMano(p.piezas)}
      {nombresDePiezas(p.piezas)}
      {accionesDe(
        clave,
        [...accionesDeMoverBorde(verificacion, p), ...p.acciones],
        p.peorCmEdificio,
        p.piezas,
        p.avisoDelModelo,
        p.tipo,
      )}
    </>
  );

  /** Un faltante (§2.7): sin acciones, sólo su texto. Una superficie curva no es un error del modelo. */
  const fichaFaltante = (f: FaltanteVerificacion) => (
    <>
      {/* El `texto` (en la fila) ya explica que las curvas todavía no se cortan. */}
      {f.avisoDelModelo != null || f.causa ? (
        vinculoAviso(f.avisoDelModelo, f.causa) ?? (
          <p className="text-[11px] leading-snug text-base-content/60">{f.causa}</p>
        )
      ) : f.tipo === "superficie_curva" ? (
        <p className="text-[11px] leading-snug text-base-content/55">
          No es un error del modelo ni algo que se arregle con un botón.
        </p>
      ) : (
        <p className="text-[11px] leading-snug text-base-content/55">
          Revisalo antes de cortar: la maqueta va a salir sin esta parte.
        </p>
      )}
    </>
  );

  const fichaNoSeCorta = (x: NoSeCortaVerificacion) =>
    x.peldanos > 0 ? (
      <p className="text-[11px] leading-snug text-base-content/55">
        {x.peldanos} peldaños, de {x.desdeM.toLocaleString("es-AR", { maximumFractionDigits: 2 })} a{" "}
        {x.hastaM.toLocaleString("es-AR", { maximumFractionDigits: 2 })} m.
      </p>
    ) : x.puntos.length > 1 ? (
      // §2.8: columnas y parantes; la lista puede ser larga: se recorre de a uno.
      <RecorrerPuntos
        total={x.puntos.length}
        actual={(() => {
          const k = seleccion?.startsWith(`s:${x.id}:`) ? Number(seleccion.split(":")[2]) : NaN;
          return Number.isInteger(k) ? k : null;
        })()}
        onIr={(k) => onSeleccionar?.(claveNoSeCorta(x.id, k))}
      />
    ) : null;

  /** `9,7 m²`. */
  const area = (m2: number) =>
    m2 > 0 ? `${m2.toLocaleString("es-AR", { maximumFractionDigits: 1 })} m²` : null;

  /** La medida de un problema sin nudo: una pieza sin verificar no tiene; una partida, sus pedazos. */
  const medidaDeProblema = (p: ProblemaVerificacion): string | null | undefined => {
    if (p.tipo === "sin_verificar") return null;
    if (p.tipo === "pieza_partida" || p.tipo === "pieza_en_pedazos") return p.partes > 1 ? `${p.partes} pedazos` : null;
    if (p.tipo === "ranura_sin_cortar" || p.tipo === "contorno_sin_cortar") return null;
    return undefined;
  };

  const filtro = <T extends { estado: EstadoVerificacion }>(xs: T[]) =>
    soloNoArma ? xs.filter((x) => x.estado === "no_arma") : xs;

  // A3: UNA frase arriba, que sale del veredicto del backend y no se contradice
  // con lo que se lista abajo (con `soloNoArma` se lista sólo lo que no arma).
  const unico = veredictoUnico(verificacion, alLado);
  const filas = soloNoArma ? [] : loImportante(verificacion, alLado);
  const conFila = (...tipos: string[]) => filas.some((f) => tipos.includes(f.tipo));
  const nivel: NivelVeredicto = soloNoArma && unico.nivel !== "no_arma" ? "arma" : unico.nivel;
  const huecosVisibles = huecosSinRepetir(verificacion);
  // Los faltantes que ya son un renglón propio (un piso, una pared, un pedazo) no están en «Faltan N partes».
  const partesSueltas = faltantesSinDecir(verificacion).length;
  const yaDichos = verificacion.faltantes.length - partesSueltas;
  const huecosRepetidos = verificacion.huecos.length - huecosVisibles.length;
  // E1: dos preguntas distintas, cada una con su respuesta.
  const r = verificacion.resumen;
  const encuentros =
    r.unionesNoArma > 0
      ? `${r.unionesNoArma === 1 ? "1 unión no arma" : `${r.unionesNoArma} uniones no arman`} y ${r.unionesOk + r.unionesRevisar} encajan (de ${r.uniones} medidas)`
      : r.unionesRevisar > 0
        ? `${r.unionesOk} de ${r.uniones} uniones encajan justo; ${r.unionesRevisar === 1 ? "la otra queda" : "las demás quedan"} con poco juego`
        : `las ${r.uniones} uniones medidas encajan`;
  const plegar = !soloNoArma && unico.paraMirar + unico.impiden + (unico.falta ? 1 : 0) > AVISOS_A_LA_VISTA;
  /** ¿Se ve la lista de este grupo? Con lo elegido adentro, siempre. */
  const abierto = (k: string, adentro: boolean) => adentro || (grupos[k] ?? !plegar);
  const cambiar = (k: string) => setGrupos((g) => ({ ...g, [k]: !(g[k] ?? !plegar) }));
  const elegido = (claves: string[]) => claves.some((c) => seleccion === c || seleccion?.startsWith(`${c}:`));
  /** Lo que falta o sobra respecto del modelo ya está en «Primero, esto»: acá sería otra cuenta de lo mismo. */
  const difiereDelModelo = conFila("piso", "pared", "parte", "pedazo", "inventado");
  const sinComparar = sinMedirPartes.has("faltantes") || sinMedirPartes.has("inventado");
  const hayDetalle =
    errores.length + verificacion.nudos.length + problemasSinNudo(verificacion).length + verificacion.faltantes.length +
      verificacion.inventado.length + huecosVisibles.length + verificacion.curvados.length + verificacion.correccionesDeBorde.length +
      verificacion.edicionesDeBorde.length > 0;
  const escalaYMaterial = (
    <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
      {/* B8: la escala de la maqueta, visible y cambiable desde la revisión. */}
      <label className="flex items-center gap-1 text-xs text-base-content/75">
        Escala
        {onCambiarEscala ? (
          <select
            className="select select-bordered select-sm h-10 min-h-10 max-sm:text-sm bg-base-100 text-xs"
            aria-label="Escala de la maqueta"
            value={verificacion.escala}
            disabled={aplicando}
            onChange={(e) => onCambiarEscala(Number(e.target.value))}
          >
            {[...new Set([...PRINT_SCALE_OPTIONS, verificacion.escala])]
              .sort((a, b) => a - b)
              .map((d) => (
                <option key={d} value={d}>
                  {formatPrintScaleRatio(d)}
                </option>
              ))}
          </select>
        ) : (
          <b className="font-semibold text-base-content/75">{formatPrintScaleRatio(verificacion.escala)}</b>
        )}
      </label>
      {onCambiarPlaca && (
        <label className="flex items-center gap-1 text-xs text-base-content/75">
          Placa
          <select
            className="select select-bordered select-sm h-10 min-h-10 max-sm:text-sm bg-base-100 text-xs"
            aria-label="Espesor de la placa"
            value={verificacion.espesorPlacaMm || PLACA_POR_DEFECTO}
            disabled={aplicando}
            onChange={(e) => {
              const mm = parsePlaca(Number(e.target.value));
              if (mm) onCambiarPlaca(mm);
            }}
          >
            {PLACAS_MM.map((mm) => (
              <option key={mm} value={mm}>
                {nombrePlaca(mm)}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );

  /** Va al pie de «Primero, esto»; sin renglones, debajo del veredicto. */
  const descargarCorrecciones = !soloNoArma && hayCorrecciones(verificacion) && (
    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <button
        type="button"
        className="btn btn-outline btn-sm min-h-10 gap-1.5 text-xs font-medium"
        title="Un archivo de texto con lo que hay que corregir en el programa de 3D: objeto, problema, medida y lugar"
        onClick={() =>
          descargarTexto(
            `correcciones_${(archivo || "modelo").replace(/\.[^.]+$/, "")}.txt`,
            listaDeCorrecciones(verificacion, archivo),
          )
        }
      >
        <Download className="w-3.5 h-3.5" />
        Descargar lista de correcciones
      </button>
    </div>
  );

  /** El mismo número que suman las secciones de «avisos menores», y lleva ahí. */
  const irALosMenores = !soloNoArma && unico.menores > 0 && unico.nivel !== "arma" && (
    <p className="text-xs text-base-content/75">
      Además hay{" "}
      <button
        type="button"
        className="link"
        onClick={() =>
          raiz.current?.querySelector<HTMLElement>('[data-testid="avisos-menores"]')?.scrollIntoView?.({ block: "center", behavior: "smooth" })
        }
      >
        {textoMenores(unico.menores)}, más abajo
      </button>
      .
    </p>
  );

  const sinAplicar = {
    correcciones: verificacion.correccionesDeBorde.filter((c) => !c.aplicada).map(({ grupo, contra }) => ({ grupo, contra })),
    ediciones: verificacion.edicionesDeBorde.filter((e) => e.estado !== "aplicada").map(({ grupo, borde }) => ({ grupo, borde })),
  };
  const cuantasSinAplicar = sinAplicar.correcciones.length + sinAplicar.ediciones.length;
  const quitarSinAplicar = (clase: string) =>
    onQuitarSinAplicar && cuantasSinAplicar > 0 ? (
      <button
        type="button"
        className={`btn btn-sm min-h-10 shrink-0 max-sm:min-h-11 ${clase}`}
        disabled={aplicando || ocupado}
        onClick={() => onQuitarSinAplicar(sinAplicar)}
      >
        {cuantasSinAplicar === 1 ? "Quitarla" : `Quitar las ${cuantasSinAplicar}`}
      </button>
    ) : null;

  /** Los avisos del modelo, en tres listas: errores para corregir, cosas para mirar y lo que no se pudo comprobar. */
  const seccionDeAvisos = (id: string, lista: typeof errores, etiqueta: string, titulo: string, explicacion: string) => {
    if (lista.length === 0) return null;
    const grupos = agruparAvisos(lista);
    const ver = abierto(id, elegido(lista.map((a) => claveAvisoModelo(a.id))));
    return (
      <section key={id} className="px-2 pt-1" aria-label={etiqueta}>
        <TituloDeGrupo
          ambar
          abierto={ver}
          onCambiar={() => cambiar(id)}
          cuantos={cuenta("avisos_del_modelo", grupos.length)}
          marcas={grupos.map((g) => marcaDeAviso(g.peor))}
        >
          {titulo}
        </TituloDeGrupo>
        {ver && (
          <>
            <p className="px-1 pb-1 text-[11px] leading-snug text-base-content/60">{explicacion}</p>
            <ul className="space-y-1">{grupos.map(filaDeAviso)}</ul>
          </>
        )}
      </section>
    );
  };
  const filaDeAviso = (g: ReturnType<typeof agruparAvisos>[number]) => {
    const sel = seleccion ? partesClaveAviso(seleccion) : null;
    const elegidoDelGrupo = g.avisos.find((x) => x.id === sel?.id);
    const activo = elegidoDelGrupo !== undefined;
    const a = elegidoDelGrupo ?? g.peor;
    const enMaqueta = avisoEnMaqueta(g, verificacion.escala);
    const marca = marcaDeAviso(a);
    return (
      <li key={`m:${g.peor.id}`}>
        <button
          type="button"
          onClick={() => onSeleccionar?.(activo ? null : claveAvisoModelo(a.id))}
          className={`w-full text-left rounded-lg border px-2.5 py-1.5 transition-colors ${
            activo
              ? "border-amber-500/40 bg-base-100 ring-1 ring-amber-500/30"
              : "border-transparent hover:bg-base-100/70"
          }`}
        >
          <div className="flex items-start gap-2">
            <AlertTriangle
              className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                avisoImpide(a) ? "text-error" : "text-amber-500"
              }`}
            />
            <span className="flex-1 text-xs leading-snug text-base-content/90">
              {comaDecimal(g.titulo)}
              {/* C5: el título llega en cm del edificio; lo que decide es cuánto es en la maqueta. */}
              {enMaqueta && <span className="block">{enMaqueta}</span>}
            </span>
            {/* El rótulo sale del `estado` (el que decide el veredicto): así no
                dice "impide" en una maqueta que el encabezado da por armable. */}
            <span
              className={`shrink-0 rounded px-1 text-[11px] font-semibold ${MARCA_CLASE[marca]}`}
            >
              {marca === "mirar" ? "Para mirar" : TEXTO_MARCA[marca]}
            </span>
          </div>
        </button>
        {activo && (
          <div className="mx-2.5 mb-2 mt-1.5 space-y-1.5">
            <p className="text-[11px] leading-snug text-base-content/80">
              <TextoConDetalle texto={a.texto} />
            </p>
            <LugaresDelAviso grupo={g} elegido={seleccion ?? null} onElegir={onSeleccionar} />
          </div>
        )}
      </li>
    );
  };

  return (
    <div ref={raiz} className={`border-b border-base-300/30 ${girando ? "" : NIVEL_FONDO[nivel]}`}>
      {/* Queda a la vista al desplazar. En el celular, si ya está el cartel de «qué cambió», no: taparían el panel entre los dos. */}
      <div
        data-tour="armado-veredicto"
        className={soloNoArma ? "" : `sticky z-10 bg-base-100 shadow-sm ${altoDelCartel > 0 ? "max-md:static" : ""}`}
        style={soloNoArma ? undefined : { top: altoDelCartel }}
      >
        <div className={`flex items-start gap-2 px-3 py-1.5 ${girando ? "" : NIVEL_FONDO[nivel]}`}>
          {girando ? (
            <span className="loading loading-spinner loading-xs mt-0.5 shrink-0" />
          ) : nivel === "arma" ? (
            <CheckCircle2 className="w-4 h-4 text-success shrink-0 mt-0.5" />
          ) : nivel === "mirar" ? (
            <AlertTriangle className="w-4 h-4 text-warning shrink-0 mt-0.5" />
          ) : (
            <XCircle className="w-4 h-4 text-error shrink-0 mt-0.5" />
          )}
          <div className="min-w-0 flex-1">
            {girando ? (
              // El reporte que se tiene es del edificio en la otra posición: no se afirma nada.
              <p className="text-base font-semibold leading-snug text-base-content/75">Volviendo a calcular si arma…</p>
            ) : (
              <p className={`text-[15px] font-semibold leading-snug ${NIVEL_TEXTO[nivel]}`} data-veredicto={nivel}>
                {unico.frase}
              </p>
            )}
            {piezasEnDuda > 0 && !soloNoArma && (
              <p className="text-xs text-base-content/85">
                Hay una pregunta para contestar:{" "}
                <button
                  type="button"
                  className="link font-semibold"
                  onClick={() => {
                    onIrALaPregunta?.();
                    raiz.current
                      ?.querySelector<HTMLElement>('[data-testid="pregunta-cortar"]')
                      ?.scrollIntoView?.({ block: "center", behavior: "smooth" });
                  }}
                >
                  ¿Las cortamos? ({piezasEnDuda === 1 ? "1 pieza" : `${piezasEnDuda} piezas`})
                </button>
              </p>
            )}
            {aplicando && (
              <p className="text-xs text-primary flex items-center gap-1">
                <span className="loading loading-spinner loading-xs" />
                Recalculando la verificación… puede tardar unos segundos.
              </p>
            )}
          </div>
        </div>
      </div>

      <div className={`px-2 ${soloNoArma ? "" : "pt-1"}`}>
        {!soloNoArma && (
          <HayPiezasSacadas.Provider value={verificacion.noSeCortan.some((x) => x.tipo === "sacadas")}>
            {edificio ? edificio(escalaYMaterial) : <div className="px-1">{escalaYMaterial}</div>}
          </HayPiezasSacadas.Provider>
        )}
        {/* De dónde sale el "no arma", si no es de uniones (ésas ya están en la frase). */}
        {unico.nivel === "no_arma" && verificacion.resumen.unionesNoArma === 0 && (
          <p className="mt-0.5 px-1 text-xs text-base-content/75">{explicacionVeredicto(verificacion)}</p>
        )}
        {avisoEscala && <p className="mt-0.5 px-1 text-xs text-info">{avisoEscala}</p>}
        {/* Sin renglones y sin decirlo la frase (no arma), los menores se cuentan acá. */}
        {filas.length === 0 && unico.nivel === "no_arma" && <div className="px-1">{irALosMenores}</div>}
        {filas.length === 0 && descargarCorrecciones}
      </div>

      <LoImportante
        filas={filas}
        // "Podés cortar" y "primero, esto" se contradicen: con todo bien es para tener en cuenta.
        titulo={nivel === "arma" ? "Para tener en cuenta" : undefined}
        aparte={irALosMenores}
        seleccion={seleccion ?? (piezaElegida ? clavePieza(piezaElegida) : null)}
        onSeleccionar={onSeleccionar}
        onAplicar={onAplicar}
        onRecuperar={onRecuperar}
        quitarSinAplicar={quitarSinAplicar("btn-outline")}
        enCurso={enCurso}
        ocupado={ocupado}
        soloHuecos={soloRendijas(verificacion)}
        pie={descargarCorrecciones}
      />

      {arregloIA}
      {pregunta}

      {!soloNoArma && (
        <ul className="mx-3 mt-2 space-y-0.5 text-xs leading-snug text-base-content/75" data-testid="cuentas-del-armado">
          <li>
            <b className="font-semibold">Encuentros entre piezas:</b> {encuentros}.
          </li>
          {(sinComparar || !difiereDelModelo) && (
            <li>
              <b className="font-semibold">Comparado con tu modelo:</b>{" "}
              {sinComparar
                ? "no lo pudimos comparar entero."
                : verificacion.noSeCortan.length > 0
                  ? "las piezas reproducen el modelo, salvo lo que no se corta."
                  : "las piezas reproducen todo el modelo."}
            </li>
          )}
        </ul>
      )}

      <div data-tour="armado-avisos" className={`${scrollPropio ? "max-h-[55vh] overflow-y-auto custom-scrollbar" : ""} pb-2`}>
        {soloNoArma && verificacion.sinMedir.length > 0 && (
          // §2.11: en la pantalla entera es un renglón de «Primero, esto».
          <section className="px-2 pt-1" aria-label="No se pudo revisar">
            <ul className="space-y-1">
              {verificacion.sinMedir.map((x, i) => (
                <li
                  key={`${x.parte}:${i}`}
                  className="flex items-start gap-2 rounded-md bg-warning/15 px-2.5 py-1.5 text-[11px] leading-snug text-base-content/85"
                >
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-warning" />
                  <span>{x.texto || `No se pudo revisar ${x.parte}: miralo antes de cortar.`}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {!soloNoArma && filas.length > 0 && hayDetalle && (
          <h3 className="px-3 pt-3 text-[13px] font-semibold">Uno por uno</h3>
        )}
        {seccionDeAvisos("m0", errores, "Errores del modelo 3D", "El modelo 3D trae estos errores", "Se corrigen en tu programa 3D.")}
        {soloNoArma &&
          seccionDeAvisos("m1", menores.dudosos.filter((a) => a.gravedad === "impide"), "Para mirar en tu modelo", "Para mirar en tu modelo", "No lo pudimos comprobar: puede estar bien.")}
        {!soloNoArma && cuantasSinAplicar > 1 && onQuitarSinAplicar && (
          <div className="flex items-center gap-2 px-3 pt-2 text-xs">
            <span className="flex-1">{cuantasSinAplicar} correcciones tuyas no se aplicaron.</span>
            {quitarSinAplicar("btn-outline")}
          </div>
        )}
        {!soloNoArma && verificacion.correccionesDeBorde.length > 0 && (
          <section className="px-2 pt-1">
            <h4 className="px-1 pt-1 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-base-content/50">
              Bordes corregidos <span className="font-normal">({verificacion.correccionesDeBorde.length})</span>
            </h4>
            <ul className="space-y-1">
              {verificacion.correccionesDeBorde.map((c) => (
                <li
                  key={`${c.grupo}:${c.contra}`}
                  className={`flex items-start gap-2 rounded-md px-2 py-1 text-[11px] ${
                    c.aplicada ? "bg-base-200/60" : "bg-warning/10"
                  }`}
                >
                  <span className="flex-1">
                    {comaDecimal(textoDeCorreccion(verificacion, c, alLado))}
                    {c.aviso && c.aplicada && (
                      <span className="block text-amber-600 dark:text-amber-400">{c.aviso}</span>
                    )}
                  </span>
                  {onQuitarCorreccion && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-xs"
                      disabled={aplicando}
                      onClick={() => onQuitarCorreccion({ grupo: c.grupo, contra: c.contra })}
                    >
                      {c.aplicada ? "Deshacer" : "Quitar"}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
        {!soloNoArma && verificacion.edicionesDeBorde.length > 0 && (
          <section className="px-2 pt-1">
            <h4 className="px-1 pt-1 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-base-content/50">
              Bordes editados a mano <span className="font-normal">({verificacion.edicionesDeBorde.length})</span>
            </h4>
            <ul className="space-y-1">
              {verificacion.edicionesDeBorde.map((e, i) => {
                const aplicada = e.estado === "aplicada";
                return (
                  <li
                    key={`${e.grupo}:${i}`}
                    className={`flex items-start gap-2 rounded-md px-2 py-1 text-[11px] ${
                      aplicada ? "bg-base-200/60" : "bg-warning/10 text-amber-700 dark:text-amber-300"
                    }`}
                  >
                    <span className="flex-1">
                      {e.texto ||
                        `${e.pieza}: no se aplicó${e.motivo ? ` (${MOTIVOS_EDICION[e.motivo] ?? e.motivo})` : ""}.`}
                    </span>
                    {onQuitarEdicion && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-xs"
                        disabled={aplicando}
                        onClick={() => onQuitarEdicion({ grupo: e.grupo, borde: e.borde })}
                      >
                        {aplicada ? "Deshacer" : "Quitar"}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        {esV2 ? (
          <>
            {bloquesDeVerificacion(verificacion).map((b) => {
              const nudos = filtro(verificacion.nudos.filter((n) => n.quien === b.quien));
              const sueltos = filtro(problemasSinNudo(verificacion).filter((p) => p.quien === b.quien));
              if (nudos.length + sueltos.length === 0) return null;
              const ver = abierto(`q${b.quien}`, elegido([...nudos.map((n) => claveNudo(n.id)), ...sueltos.map((p) => claveProblema(p.id))]));
              return (
                <section key={b.quien ?? "sin-quien"} className="px-2 pt-1">
                  <TituloDeGrupo
                    abierto={ver}
                    onCambiar={() => cambiar(`q${b.quien}`)}
                    cuantos={nudos.length + sueltos.length}
                    detalle={composicion([...nudos, ...sueltos])}
                    marcas={[...nudos, ...sueltos].map(marcaDeLugar)}
                  >
                    {b.titulo}
                  </TituloDeGrupo>
                  {ver && (
                  <>
                  <p className="px-1 pb-1 text-[11px] leading-snug text-base-content/60">{b.ayuda}</p>
                  <ul className="space-y-1">
                    {nudos.map((n) =>
                      fila(claveNudo(n.id), n, n.tipos[0] ?? "", fichaNudo(n, claveNudo(n.id))),
                    )}
                    {sueltos.map((p) =>
                      fila(
                        claveProblema(p.id),
                        {
                          ...p,
                          medida: medidaDeProblema(p),
                          // Sin verificar: el color de la pieza (gris violáceo), no amarillo.
                          colorIcono: p.tipo === "sin_verificar" ? "text-violet-400" : undefined,
                        },
                        p.tipo,
                        fichaProblema(p, claveProblema(p.id)),
                      ),
                    )}
                  </ul>
                  </>
                  )}
                </section>
              );
            })}

            {!soloNoArma && verificacion.faltantes.length > 0 && (
              <section className="px-2 pt-2">
                <TituloDeGrupo
                  abierto={abierto("f", elegido(verificacion.faltantes.map((f) => claveFaltante(f.id))))}
                  onCambiar={() => cambiar("f")}
                  cuantos={cuenta("faltantes", verificacion.faltantes.length)}
                  detalle={yaDichos > 0 ? `${partesSueltas} ${partesSueltas === 1 ? "parte" : "partes"} y ${yaDichos} de lo que ya está arriba (pisos, paredes o pedazos de pared)` : undefined}
                  marcas={["falta"]}
                >
                  Partes del modelo que no quedaron en ninguna pieza
                </TituloDeGrupo>
                {abierto("f", elegido(verificacion.faltantes.map((f) => claveFaltante(f.id)))) && (
                <>
                <p className="px-1 pb-1 text-[11px] leading-snug text-base-content/50">
                  A la maqueta le falta esto del modelo: no va en ninguna pieza. Si no es a propósito,
                  revisalo antes de cortar. Tocá cada uno para verlo marcado en el 3D.
                </p>
                <ul className="space-y-1">
                  {verificacion.faltantes.map((f) =>
                    fila(
                      claveFaltante(f.id),
                      {
                        titulo: f.texto || f.etiqueta,
                        // Una superficie curva no es un error: violeta, no amarillo.
                        estado: f.tipo === "superficie_curva" ? null : "revisar",
                        colorIcono: f.tipo === "superficie_curva" ? "text-violet-400" : undefined,
                        peorMm: 0,
                        peorCmEdificio: 0,
                        medida: area(f.areaM2Edificio),
                      },
                      f.tipo,
                      fichaFaltante(f),
                    ),
                  )}
                </ul>
                </>
                )}
              </section>
            )}

            {!soloNoArma && verificacion.inventado.length > 0 && (
              <section className="px-2 pt-2">
                <TituloDeGrupo
                  abierto={abierto("i", elegido(verificacion.inventado.map((x) => claveInventado(x.id))))}
                  onCambiar={() => cambiar("i")}
                  cuantos={cuenta("inventado", verificacion.inventado.length)}
                  marcas={["mirar"]}
                >
                  Piezas que agregan material que el modelo no tiene
                </TituloDeGrupo>
                {abierto("i", elegido(verificacion.inventado.map((x) => claveInventado(x.id)))) && (
                <>
                <p className="px-1 pb-1 text-[11px] leading-snug text-base-content/50">
                  Tapan un hueco o sobresalen del modelo. Revisalas antes de cortar.
                </p>
                <ul className="space-y-1">
                  {verificacion.inventado.map((x) =>
                    fila(
                      claveInventado(x.id),
                      {
                        titulo:
                          x.origen === "correccion_de_borde"
                            ? `${x.texto} (lo agrega un borde que corregiste)`
                            : x.texto,
                        estado: "revisar",
                        peorMm: 0,
                        peorCmEdificio: 0,
                        medida: area(x.areaM2Edificio),
                      },
                      "inventado",
                      x.avisoDelModelo != null || x.causa
                        ? (vinculoAviso(x.avisoDelModelo, x.causa) ?? (
                            <p className="text-[11px] leading-snug text-base-content/60">{x.causa}</p>
                          ))
                        : null,
                    ),
                  )}
                </ul>
                </>
                )}
              </section>
            )}

            {!soloNoArma && huecosVisibles.length > 0 && (
              <section className="px-2 pt-2">
                <button
                  type="button"
                  aria-expanded={verHuecos || (seleccion?.startsWith("h:") ?? false)}
                  onClick={() => setVerHuecos((v) => !v)}
                  className="w-full flex flex-wrap items-center gap-1 px-1 pt-1 pb-0.5 text-left text-[10px] font-semibold uppercase tracking-wider text-base-content/65"
                >
                  <ChevronRight
                    className={`w-3 h-3 transition-transform ${
                      verHuecos || seleccion?.startsWith("h:") ? "rotate-90" : ""
                    }`}
                  />
                  Huecos que quedan en la maqueta{" "}
                  <span className="font-normal">({cuenta("huecos", huecosVisibles.length)})</span>
                  <Marca marca="mirar" />
                </button>
                {(verHuecos || seleccion?.startsWith("h:")) && (
                  <>
                    <p className="px-1 pb-1 text-[11px] leading-snug text-base-content/50">
                      Puede ser diseño (un vano, una junta) o un error del modelo. Revisalos antes de
                      cortar.
                      {huecosRepetidos > 0 &&
                        ` No se repiten acá ${huecosRepetidos === 1 ? "1 hueco que ya figura" : `${huecosRepetidos} huecos que ya figuran`} arriba, como unión.`}
                    </p>
                    <ul className="space-y-1">
                      {huecosVisibles.map((h) =>
                        fila(
                          claveHueco(h.id),
                          {
                            titulo: tituloHuecoEnMaqueta(h),
                            medida: null,
                            estado: null,
                            peorMm: h.medidaMm,
                            peorCmEdificio: h.medidaCmEdificio,
                          },
                          "luz",
                          fichaHueco(h),
                        ),
                      )}
                    </ul>
                  </>
                )}
              </section>
            )}

            {!soloNoArma && verificacion.curvados.length > 0 && (
              <section className="px-2 pt-2" data-testid="curvados">
                <button
                  type="button"
                  aria-expanded={verCurvados}
                  onClick={() => setVerCurvados((v) => !v)}
                  className="w-full flex flex-wrap items-center gap-1 px-1 pt-1 pb-0.5 text-left text-[10px] font-semibold uppercase tracking-wider text-base-content/65"
                >
                  <ChevronRight className={`w-3 h-3 transition-transform ${verCurvados ? "rotate-90" : ""}`} />
                  Piezas curvadas <span className="font-normal">({verificacion.curvados.length})</span>
                  <Marca marca="mirar" />
                </button>
                {verCurvados && (
                  <ul className="space-y-1">
                    {verificacion.curvados.map((c) => {
                      const activa = piezaElegida === c.pieza;
                      const texto = comaDecimal(c.texto || `${c.pieza} tiene un curvado que el control de armado no evalúa.`);
                      return (
                        <li key={c.pieza}>
                          {onElegirPieza ? (
                            <button
                              type="button"
                              aria-pressed={activa}
                              onClick={() => onElegirPieza(activa ? null : c.pieza)}
                              className={`w-full text-left rounded-md px-2 py-1.5 text-xs leading-snug transition-colors ${
                                activa
                                  ? "bg-base-100 ring-1 ring-primary/30 text-base-content"
                                  : "text-base-content/80 hover:bg-base-100/70"
                              }`}
                            >
                              {texto}
                            </button>
                          ) : (
                            <span className="block px-2 py-1.5 text-xs leading-snug text-base-content/80">{texto}</span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            )}

            {!soloNoArma && verificacion.escaleras.length > 0 && (
              <section className="px-2 pt-2">
                <button
                  type="button"
                  aria-expanded={verEscaleras || (seleccion?.startsWith("e:") ?? false)}
                  onClick={() => setVerEscaleras((v) => !v)}
                  className="w-full flex flex-wrap items-center gap-1 px-1 pt-1 pb-0.5 text-left text-[10px] font-semibold uppercase tracking-wider text-base-content/65"
                >
                  <ChevronRight
                    className={`w-3 h-3 transition-transform ${
                      verEscaleras || seleccion?.startsWith("e:") ? "rotate-90" : ""
                    }`}
                  />
                  Escaleras que se cortan <span className="font-normal">({verificacion.escaleras.length})</span>
                </button>
                {(verEscaleras || seleccion?.startsWith("e:")) && (
                  <ul className="space-y-1">
                    {verificacion.escaleras.map((e) =>
                      fila(
                        claveEscalera(e.id),
                        {
                          titulo: `Escalera ${e.id}, ${e.peldanos} peldaños`,
                          estado: null,
                          colorIcono: "text-base-content/45",
                          peorMm: 0,
                          peorCmEdificio: 0,
                          medida: null,
                        },
                        "escalera",
                        <div className="space-y-1 text-[11px] leading-snug text-base-content/70">
                          <p>{e.texto}</p>
                          <ol className="list-decimal pl-4">
                            {e.pasos.map((p) => (
                              <li key={p}>{p}</li>
                            ))}
                          </ol>
                          {e.ajustes.map((a) => (
                            <p key={a} className="text-base-content/55">
                              {a}
                            </p>
                          ))}
                        </div>,
                      ),
                    )}
                  </ul>
                )}
              </section>
            )}

            {!soloNoArma && verificacion.noSeCortan.length > 0 && (
              <section className="px-2 pt-2">
                <button
                  type="button"
                  aria-expanded={verNoSeCortan || (seleccion?.startsWith("s:") ?? false)}
                  onClick={() => setVerNoSeCortan((v) => !v)}
                  className="w-full flex flex-wrap items-center gap-1 px-1 pt-1 pb-0.5 text-left text-[10px] font-semibold uppercase tracking-wider text-base-content/65"
                >
                  <ChevronRight
                    className={`w-3 h-3 transition-transform ${
                      verNoSeCortan || seleccion?.startsWith("s:") ? "rotate-90" : ""
                    }`}
                  />
                  Objetos del modelo que no se cortan{" "}
                  <span className="font-normal">({cuenta("no_se_cortan", verificacion.noSeCortan.length)})</span>
                  <Marca marca="info" />
                </button>
                {(verNoSeCortan || seleccion?.startsWith("s:")) && (
                  <>
                    <p className="px-1 pb-1 text-[11px] leading-snug text-base-content/50">
                      No están en ninguna plancha de corte. No cambian el veredicto.
                    </p>
                    <ul className="space-y-1">
                      {verificacion.noSeCortan.map((x) =>
                        fila(
                          claveNoSeCorta(x.id),
                          {
                            titulo: x.texto,
                            estado: null,
                            colorIcono: "text-base-content/45",
                            peorMm: 0,
                            peorCmEdificio: 0,
                            medida: null,
                          },
                          x.tipo,
                          fichaNoSeCorta(x),
                        ),
                      )}
                    </ul>
                  </>
                )}
              </section>
            )}
          </>
        ) : (
          <ul className="px-2 space-y-1">
            {filtro(verificacion.problemas).map((p) =>
              fila(claveProblema(p.id), p, p.tipo, fichaProblema(p, claveProblema(p.id))),
            )}
          </ul>
        )}
        {!soloNoArma && unico.menores > 0 && (
          // Lo que no está en «Primero, esto»: estas secciones suman el número que se dice arriba.
          <div data-testid="avisos-menores" role="group" aria-label={textoMenores(unico.menores)}>
            <h3 className="px-3 pt-3 text-[13px] font-semibold">{textoMenores(unico.menores)}</h3>
            {seccionDeAvisos("m2", menores.modelo, "Detalles del modelo 3D", "Detalles de tu modelo", "La maqueta arma igual. Se corrigen en tu programa 3D.")}
            {seccionDeAvisos("m1", menores.dudosos, "Para mirar en tu modelo", "Para mirar en tu modelo", "No lo pudimos comprobar: puede estar bien.")}
    {!soloNoArma && verificacion.terminaciones.length > 0 && (
              <details
                className="px-3 pt-2 group"
                open={verTerminaciones}
                onToggle={(e) => setVerTerminaciones((e.currentTarget as HTMLDetailsElement).open)}
              >
                <summary className="flex items-center gap-1 cursor-pointer list-none text-xs text-base-content/70">
                  <ChevronRight className="w-3 h-3 transition-transform group-open:rotate-90" />
                  Avisos de terminación: no impiden armar ({verificacion.terminaciones.length})
                </summary>
                <ul className="mt-1 space-y-0.5 pl-4">
                  {verificacion.terminaciones.map((t) => {
                    // A3: con punto o piezas se puede ir al lugar; sin ninguno, sólo texto.
                    const clave = claveTerminacion(t.id);
                    const activo = seleccion === clave;
                    const ubicable = t.punto != null || t.piezas.length > 0;
                    return (
                      <li key={t.id}>
                        {ubicable && onSeleccionar ? (
                          <button
                            type="button"
                            onClick={() => onSeleccionar(activo ? null : clave)}
                            aria-pressed={activo}
                            className={`w-full text-left rounded-md px-1.5 py-1 text-[11px] leading-snug transition-colors ${
                              activo
                                ? "bg-base-100 ring-1 ring-primary/30 text-base-content/90"
                                : "text-base-content/60 hover:bg-base-100/70"
                            }`}
                          >
                            {comaDecimal(t.titulo)}
                          </button>
                        ) : (
                          <span className="block px-1.5 py-1 text-[11px] leading-snug text-base-content/55">
                            {comaDecimal(t.titulo)}
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </details>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
