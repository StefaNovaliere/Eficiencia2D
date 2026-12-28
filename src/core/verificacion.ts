// ============================================================================
// Verificación de la maqueta (`verificacion` de `/nesting-preview`).
//
// El backend mide cada unión entre piezas tal como van a la plancha y entrega
// UN veredicto. Reemplaza a `assembly_warnings`, que era un chequeo sobre el
// modelo y contradecía al de las piezas que se cortan.
//
// Tres estados de la respuesta, que la UI trata distinto:
//   - `undefined`: el backend no conoce la verificación (versión vieja). Se
//     sigue mostrando lo de antes.
//   - `null`:      el backend no pudo verificar. Gris: NUNCA verde.
//   - objeto:      el veredicto.
//
// Ver CONTRATO_verificacion.md.
// ============================================================================

import type { EscaleraCortada } from "./escaleras";
import { type PlacaMm } from "@/core/placa";
import { parseOperacionesProyecto, type OperacionesProyecto } from "./operaciones";
import {
  parseCambiosDeBorde,
  parseCorrecciones,
  parseCorreccionesInformadas,
  type CambioDeBorde,
  type CorreccionDeBorde,
  type CorreccionInformada,
  type UnionTrasCorreccion,
} from "./correcciones-borde";
import {
  parseEdiciones,
  parseEdicionesInformadas,
  parseMoverBorde,
  type EdicionDeBorde,
  type EdicionInformada,
  type MoverBorde,
} from "./ediciones-borde";
import type { Vec2, Vec3 } from "./types";

export type EstadoVerificacion = "ok" | "revisar" | "no_arma";
/**
 * El estado de una PIEZA (§2, "Estados"): además de los de una unión,
 * `sin_verificar` — no se le midió ninguna unión con otra pieza. Nunca verde.
 * Orden de gravedad: `ok` < `sin_verificar` < `revisar` < `no_arma`.
 */
export type EstadoPieza = EstadoVerificacion | "sin_verificar";
export type Veredicto = "listo" | "revisar" | "no_arma";
export type TipoProblema =
  | "choque"
  | "luz"
  | "sin_cubrir"
  | "superpuestas"
  | "pieza_fina"
  | "sin_verificar"
  | "pieza_partida"
  | "tira_fragil"
  /** §7.14: una etiqueta, varios pedazos que no se tocan. */
  | "pieza_en_pedazos"
  /** §2.3: el usuario dejó una ranura de encastre o un contorno en «marcar»/«omitir». */
  | "ranura_sin_cortar"
  | "contorno_sin_cortar";
/**
 * Quién arregla un nudo (v2, §2.2): `decidir` = hay una acción del usuario que
 * cambia el resultado; `escala` = sale de cuánto edificio ocupa la placa;
 * `modelo` = el .obj trae el defecto, MEDIDO en ese lugar (`quien_texto` trae
 * la medida); `motor` = el programa todavía no resuelve ese encuentro y el
 * modelo está bien: no pedir que se corrija.
 */
export type QuienConocido = "decidir" | "escala" | "modelo" | "motor";
/**
 * Un valor que el front no conoce se conserva tal cual: la lista le hace un
 * bloque propio con su `quien_texto`, para que un valor nuevo nunca oculte un
 * nudo (ENTREGA_FRONT §6.9).
 */
export type Quien = QuienConocido | (string & {});

/**
 * Lo que una acción le cambia al estado de la revisión. Mismas claves que ya
 * viajan a `/recompute`, `/nesting-preview` y `/generate`: se guarda tal cual
 * llega (snake_case) para mandarlo de vuelta sin traducir.
 */
/** Con qué cara de su muro va la placa de una pieza (§7.2). Sin entrada, en el medio. */
export type CaraDeMuro = "exterior" | "interior";

export interface AplicarAccion {
  /** v2: cambiar la escala de la revisión a este valor. */
  scale_denom?: number;
  merges?: number[][];
  overrides?: Record<string, string>;
  wall_wall_decisions_by_pair?: DecisionPorPar[];
  /**
   * §7.2, acción `alinear_cara`: se fusiona con el mapa del proyecto (la
   * entrada de un grupo reemplaza a la anterior). `null` es del front: quita
   * la entrada y la placa vuelve al medio.
   */
  caras?: Record<string, CaraDeMuro | null>;
  /** Del front, no del reporte: cambiar la preferencia de vanos (§7.1). */
  vanos_abiertos?: boolean;
  /** Del front: cambiar el espesor de la placa (§7.11). */
  espesor_placa_mm?: PlacaMm;
  /** Del front: cortar o no las escaleras (§7.16). */
  cortar_escaleras?: boolean;
  /**
   * §7.3, acción `cortar_elemento`: se fusiona con el mapa `operaciones` del
   * proyecto, por elemento. Sin efecto previsto.
   */
  operaciones?: OperacionesProyecto;
  /** §7.4, acciones `*_borde`: se fusiona por par `(grupo, contra)`. */
  correcciones_de_borde?: CorreccionDeBorde[];
  /** §7.5, sugerencia `mover_borde` o edición a mano: se fusiona por borde. */
  ediciones_de_borde?: EdicionDeBorde[];
}

export interface DecisionPorPar {
  group_a: number;
  group_b: number;
  yield_group_id: number;
}

export interface AccionProblema {
  /** `fusionar`, `descartar`, `invertir_cede`, `cambiar_escala`, `revisar_modelo`… (v1: `escala_mas_fina`) */
  tipo: string;
  etiqueta: string;
  /** `null`: la acción es informativa, no cambia nada. */
  aplicar: AplicarAccion | null;
  /**
   * Identifica EL CAMBIO (§3): la misma acción tiene el mismo id en cualquier
   * nudo y en cualquier pedido. Es la clave de su efecto previsto. `null` en
   * las informativas y en backends anteriores.
   */
  id?: string | null;
  /** §7.4, acciones `*_borde`: qué cambia en cada pieza (ya simulado). */
  correcciones?: CambioDeBorde[];
  /** Cómo queda la unión con la acción aplicada. */
  resultado?: UnionTrasCorreccion | null;
  /** §7.5, `mover_borde`: cómo está la unión ahora. */
  antes?: UnionTrasCorreccion | null;
  /** Mostrar antes de aceptar (agrega material que el modelo no tiene). */
  aviso?: string | null;
  /** El backend la simuló: arregla de verdad. */
  verificada?: boolean;
}

/** Qué pasaría con el conjunto si se aplica una acción (§3.2). */
export type ResultadoEfecto = "mejora" | "igual" | "empeora" | "desconocido";

export interface EfectoAccion {
  resultado: ResultadoEfecto;
  /** Qué pasa con el nudo desde el que se ofrece. */
  esteLugar: "resuelto" | "sigue" | null;
  /** Listo para mostrar: "Resuelve este lugar y 1 otro más". */
  texto: string;
}

/**
 * Efectos previstos de las acciones "para decidir". El backend los calcula en
 * segundo plano y se van completando: `listo` dice cuándo están todos.
 */
export interface EfectosVerificacion {
  listo: boolean;
  calculadas: number;
  total: number;
  /** Por `accion.id`. */
  efectos: Map<string, EfectoAccion>;
  /** Todavía no se pidió `/verificacion` para este modelo, o el servidor se reinició. */
  sinSesion: boolean;
}

export interface ProblemaVerificacion {
  id: number;
  tipo: TipoProblema | string;
  estado: EstadoVerificacion;
  titulo: string;
  detalle: string;
  cantidad: number;
  /** Milímetros de PLANCHA: lo que se ve en la mano. */
  peorMm: number;
  /** Lo mismo en centímetros de EDIFICIO: la cifra para quien corrige el modelo. */
  peorCmEdificio: number;
  piezas: string[];
  piezaComun: string | null;
  /** Dónde está, en el espacio de `faces_packed`. */
  punto: Vec3 | null;
  uniones: number[];
  acciones: AccionProblema[];
  /** v2. `null` en las terminaciones y en respuestas v1. */
  quien: Quien | null;
  quienTexto: string | null;
  /** v2: escala a la que este problema deja de existir (sale de una cuenta, no se probó). */
  escalaSugerida: number | null;
  /** `pieza_partida`: en cuántos pedazos queda la pieza (§2.3). 0 en los demás. */
  partes: number;
  /** Grupos de las piezas, si vinieron. */
  grupos: number[];
  /** `ranura_sin_cortar` / `contorno_sin_cortar`: el elemento y lo que el usuario eligió. */
  elemento: string | null;
  operacion: string | null;
  /** §2.10: el aviso del modelo que explica este problema. */
  avisoDelModelo: number | null;
  /** §7.23: no es un encastre que falla, falta un pedazo de pared (el `id` del faltante). */
  pedazoQueFalta?: number | null;
  /** §7.5: movimientos de borde comprobados. Vacía si no hay. */
  moverBorde: MoverBorde[];
}

/** Una placa en el dibujo 2D de un nudo. Coordenadas `[a, b]` en metros de edificio. */
export interface PlacaDetalle {
  pieza: string;
  grupo: number;
  /** `contexto` = vecina sin problema en este nudo: va en gris. */
  estado: EstadoVerificacion | "contexto";
  poligono: Array<[number, number]>;
  /** Dónde rotular: el backend ya lo corre si dos placas caerían en el mismo punto. */
  centro: [number, number];
}

export interface CotaDetalle {
  union: number;
  tipo: string;
  piezas: string[];
  mm: number;
  cmEdificio: number;
  /** Medición exacta de la unión: NO recalcular a partir de `desde`/`hasta`. */
  texto: string;
  desde: [number, number];
  hasta: [number, number];
}

/** Corte de las placas alrededor de un nudo, para dibujar en 2D (v2 §2.2.1). */
export interface DetalleNudo {
  vista: "planta" | "corte";
  /** El dibujo va de -ventanaM a +ventanaM en los dos ejes. */
  ventanaM: number;
  espesorM: number;
  ejes: { a: Vec3; b: Vec3 };
  placas: PlacaDetalle[];
  solapes: Array<{ piezas: string[]; poligono: Array<[number, number]> }>;
  cotas: CotaDetalle[];
}

/** Un LUGAR donde algo falla: una esquina, una T, un apoyo (v2 §2.2). */
export interface NudoVerificacion {
  id: number;
  estado: EstadoVerificacion;
  quien: Quien;
  quienTexto: string;
  titulo: string;
  tipos: string[];
  peorMm: number;
  peorCmEdificio: number;
  /** Las piezas con problema acá: al abrir el nudo se muestran SÓLO éstas. */
  piezas: string[];
  /**
   * Ids de grupo de esas piezas. Las etiquetas se renumeran al fusionar o
   * descartar; los ids no: para reconocer el mismo nudo antes y después de una
   * acción se comparan éstos.
   */
  grupos: number[];
  punto: Vec3 | null;
  uniones: number[];
  /** Uniones de canto en el mismo lugar: contexto, no problema. */
  terminaciones: number[];
  problemas: number[];
  acciones: AccionProblema[];
  /** `null` en casos raros: mostrar sólo el 3D. */
  detalle: DetalleNudo | null;
  /** §2.10: el aviso del modelo que explica este nudo (su `id`). */
  avisoDelModelo: number | null;
  /** §7.23: no es un encastre que falla, falta un pedazo de pared (el `id` del faltante). */
  pedazoQueFalta?: number | null;
  /** §7.5: movimientos de borde comprobados. Vacía si no hay. */
  moverBorde: MoverBorde[];
}

export interface UnionVerificacion {
  id: number;
  piezaA: string;
  piezaB: string;
  grupoA: number;
  grupoB: number;
  tipo: string;
  estado: EstadoVerificacion;
  medidaMm: number;
  medidaCmEdificio: number;
  largoM: number;
  prevista: boolean;
  piezaQueAjusta: string | null;
  punto: Vec3 | null;
  /** Los dos extremos del tramo, en coordenadas del mundo. */
  segmento: [Vec3, Vec3] | null;  /** v2: `true` sólo en `sin_cubrir` (avisos de terminación). */
  terminacion: boolean;
  quien: Quien | null;
  /** Nudo que la contiene; `null` si está bien o es una terminación. */
  nudo: number | null;
  /** Dónde está sobre cada pieza (§2.5.1). Vacío si está bien o en backends anteriores. */
  zonas: ZonaUnion[];
  /**
   * Qué tramo de cada pieza PLANA participa (§2.5.2), en el orden `pieza_a`,
   * `pieza_b`. `null` si está bien, es una terminación o el backend no lo manda.
   */
  enPlancha: EnPlanchaPieza[] | null;
  /** §7.5: movimientos de borde comprobados. Vacía si no hay. */
  moverBorde: MoverBorde[];
}

/** `borde` (contorno o vano), `ranura` (encastre) o `cara` (no es un corte: donde llega la otra pieza). */
export type TipoDeTramo = "borde" | "ranura" | "cara";

/**
 * La parte de UNA pieza que participa de una unión con problema, en el marco
 * propio de la pieza plana: el mismo de `panel.edges` de `/nesting-preview`,
 * antes de ubicarla y rotarla (§2.5.2).
 */
export interface EnPlanchaPieza {
  pieza: string;
  /** Identidad: las etiquetas se renumeran. */
  grupo: number;
  /** Vacío: no se pudo ubicar con confianza. No resaltar nada; mostrar `texto`. */
  tramos: Array<{ a: Vec2; b: Vec2 }>;
  tipoDeTramo: TipoDeTramo | null;
  /** mm de plancha de ESTA pieza: + le falta material, − se mete o se pisa. */
  faltaMm: number | null;
  /** Listo para mostrar. */
  texto: string;
}

export interface PiezaVerificacion {
  grupo: number;
  categoria: string;
  /** El peor entre el estado propio y el de sus uniones: la pieza entera. */
  estado: EstadoPieza;
  uniones: number;
  problemas: number;
  terminaciones: number;
  /**
   * El estado de la pieza EN SÍ, sin sus uniones (§2.1): `revisar` cuando es
   * más fina que la placa, `no_arma` cuando sus ranuras la parten
   * (`pieza_partida`). `null` en backends anteriores.
   */
  estadoPropio: EstadoVerificacion | null;
  /**
   * El peor de sus uniones, o `sin_verificar` si no tiene ninguna. `null` en
   * backends anteriores.
   */
  estadoUniones: EstadoPieza | null;
  /** Ids en `uniones` de las que tienen problema. Vacío en backends anteriores. */
  unionesConProblema: number[];
  /** §7.5: tiene algún borde corrido a mano (aplicado o no). */
  editadaAMano: boolean;
  /**
   * Nombres de los objetos del .obj que forman la pieza. El backend todavía no
   * los manda (pedido: `piezas[etiqueta].objetos`); vacío si no vienen.
   */
  objetos: string[];
}

/**
 * El lugar de una unión sobre una de sus piezas (§2.5.1): un polígono sobre el
 * plano medio de la pieza, en metros de edificio y en el marco del mundo.
 */
export interface ZonaUnion {
  pieza: string;
  grupo: number;
  normal: Vec3;
  poligono: Vec3[];
}

export interface ResumenVerificacion {
  piezas: number;
  piezasOk: number;
  piezasRevisar: number;
  piezasNoArma: number;
  /** Piezas sin ninguna unión medida (§2). `piezasOk` no las cuenta. 0 en backends anteriores. */
  piezasSinVerificar: number;
  uniones: number;
  unionesOk: number;
  unionesRevisar: number;
  unionesNoArma: number;
  problemas: number;
  /** v2. En respuestas v1 valen 0. */
  nudos: number;
  /** Siempre trae las cuatro claves conocidas; también las desconocidas que vengan. */
  nudosPorQuien: Record<QuienConocido, number> & Record<string, number>;
  terminaciones: number;
  resueltasSolas: number;
  /** Huecos que el modelo deja abiertos en la maqueta (§2.6). 0 en backends anteriores. */
  huecos: number;
  /** Los de 0,75 mm o más: arma, pero la rendija se ve. Quitan el "listo" (§2.6). */
  huecosALaVista: number;
  /** Partes del modelo que no quedaron en ninguna pieza (§2.7). Sí cambian el veredicto. */
  faltantes: number;
  /** Objetos del modelo que no van a la plancha (§2.8). No cambian el veredicto. */
  noSeCortan: number;
  /** Piezas con material que el modelo no tiene (§2.9). Sí cambian el veredicto. */
  inventado: number;
  /** §2.3: ranuras de encastre y contornos que el usuario dejó sin cortar. Sólo vienen si hay. */
  ranurasSinCortar: number;
  contornosSinCortar: number;
  /** §7.4: correcciones de borde que se aplicaron. */
  correccionesDeBorde: number;
  /** §7.5: ediciones a mano del estado, y cuántas no se aplicaron. */
  edicionesDeBorde: number;
  edicionesDeBordeSinAplicar: number;
  /** §2.10: avisos del modelo, y cuántos impiden armar. */
  avisosDelModelo: number;
  avisosDelModeloImpiden: number;
  /** §2.11: partes del reporte sin medir. */
  sinMedir: number;
  /** Piezas curvadas (sin evaluar). 0 si no vino. */
  curvados: number;
}

/**
 * Un lugar donde dos piezas casi se tocan y en la maqueta queda un hueco
 * (§2.6). No cambia el veredicto: puede ser diseño (un vano, una junta) o un
 * error del modelo. No tiene acciones: se arregla en el modelo.
 */
export interface HuecoVerificacion {
  /** §2.10: el aviso del modelo que explica este hueco. */
  avisoDelModelo: number | null;
  id: number;
  piezas: string[];
  /** Ids de grupo de las dos piezas: identifican el hueco entre reportes. */
  grupos: number[];
  medidaCmEdificio: number;
  medidaMm: number;
  largoCmEdificio: number;
  punto: Vec3 | null;
  /** Listo para mostrar. */
  texto: string;
  /** Listo para mostrar: la pregunta a hacerse antes de cortar. */
  pregunta: string;
}

/**
 * Clase de un faltante (§2.7): a un muro o losa le falta una parte, un muro
 * curvo que todavía no se corta, o una superficie plana que el motor descartó.
 * Un valor desconocido se trata como `pieza_incompleta`.
 */
export type TipoFaltante =
  | "pieza_incompleta"
  | "superficie_curva"
  | "superficie_descartada"
  /** §6.7: una franja entre dos piezas del mismo plano que ninguna llena (una ranura abierta). */
  | "franja_sin_cortar"
  /** §7.5: lo que una edición a mano saca del modelo sin que otra pieza lo cubra. */
  | "recorte_a_mano";

/**
 * Algo del modelo que ninguna pieza reproduce (§2.7). Compara las piezas con
 * la malla del .obj: las piezas pueden encajar todas y aun así faltar media
 * fachada. Sin acciones: se revisa antes de cortar.
 */
export interface FaltanteVerificacion {
  id: number;
  tipo: TipoFaltante;
  /** Grupo del MODELO (el que ve el visor 3D): el primero de `grupos`. */
  grupo: number;
  /** Todos los grupos del modelo que forman el faltante: se resaltan todos. */
  grupos: number[];
  etiqueta: string;
  areaM2Edificio: number;
  punto: Vec3 | null;
  /** Listo para mostrar. */
  texto: string;
  /** `franja_sin_cortar`: las dos piezas entre las que queda. Vacío en los demás. */
  piezas: string[];
  /** `franja_sin_cortar`: medidas de la franja, en metros de edificio. `null` en los demás. */
  anchoM: number | null;
  largoM: number | null;
  /** §2.10: el aviso del modelo que lo explica, y la causa lista para mostrar. */
  avisoDelModelo: number | null;
  causa: string | null;
}

/** Un piso, un techo o una pared grande que no sale en ninguna pieza (§7.22). Resume `faltantes`. */
export interface LoQueFalta {
  id: number;
  tipo: "piso" | "pared";
  /** `false`: la pieza está, pero le falta una parte grande. */
  entero: boolean;
  titulo: string;
  queHacer: string;
  /** Ids de `faltantes`; el primero es el que se muestra. */
  faltantes: number[];
  /** Cortarlo, si el programa lo había descartado. */
  accion: AccionProblema | null;
}

/**
 * Una pieza que ocupa lugar donde el modelo no tiene material (§2.9): tapa un
 * hueco o sobresale. Es la otra mitad de los faltantes y, como ellos, pasa un
 * "listo" a "revisar". Sin acciones.
 */
export interface InventadoVerificacion {
  id: number;
  /** Etiqueta de la pieza. */
  pieza: string;
  /** Su grupo: identifica la entrada entre reportes (las etiquetas se renumeran). */
  grupo: number;
  areaM2Edificio: number;
  areaCm2Maqueta: number;
  punto: Vec3 | null;
  /** Listo para mostrar. */
  texto: string;
  /** `correccion_de_borde`: lo agrega una corrección del usuario (§7.4). `null` = el motor. */
  origen: string | null;
  avisoDelModelo: number | null;
  causa: string | null;
}

/**
 * Un objeto del modelo que no va a la plancha (§2.8): hoy, un tramo de
 * escalera. No es un defecto y no cambia el veredicto.
 */
export interface NoSeCortaVerificacion {
  id: number;
  tipo: string;
  /** Grupos del MODELO que lo forman, para resaltarlo. */
  grupos: number[];
  peldanos: number;
  desdeM: number;
  hastaM: number;
  punto: Vec3 | null;
  /** Listo para mostrar. */
  texto: string;
  /** §2.8, `columnas` / `parantes`: cuántos, y dónde está cada uno (para recorrerlos). */
  cantidad: number;
  puntos: Vec3[];
  seccionM: number[] | null;
  altoM: number | null;
}

/**
 * Un defecto del .obj (§2.10): se avisa, no se reinterpreta. Sin acciones: se
 * corrige en el modelo. Un `tipo` desconocido se muestra igual.
 */
export interface AvisoDelModelo {
  /** `false`: no está comprobado. No se presenta como error del modelo (§2.10). */
  comprobado: boolean;
  id: number;
  /** `no_apoya`, `no_llega`, `abierto`, `sin_espesor`, `caras_invertidas`, `duplicado`, `superpuestos`, `embebido`, `suelto`, `inclinado`, `girado`, `corrido`… */
  tipo: string;
  gravedad: "impide" | "aviso";
  estado: EstadoVerificacion;
  /** Nombres de los objetos del .obj (vacío si el modelo no trae nombres). */
  objetos: string[];
  /** Se resaltan todos. */
  grupos: number[];
  piezas: string[];
  punto: Vec3 | null;
  /** Si el mismo defecto se repite en cuerpos iguales: dónde. */
  lugares: Vec3[];
  medidaM: number | null;
  medidaGrados: number | null;
  volumenM3: number | null;
  sobresaleM: number | null;
  titulo: string;
  texto: string;
  /** Lo que este defecto explica (ids). */
  nudos: number[];
  problemas: number[];
  huecos: number[];
  inventado: number[];
  faltantes: number[];
}

/** §2.11: una parte del reporte que el servidor no pudo calcular. */
export interface SinMedir {
  /** `inventado`, `faltantes`, `no_se_cortan`, `huecos`, `avisos_del_modelo`, `partidas`… */
  parte: string;
  /** Listo para mostrar. */
  texto: string;
}

/**
 * Una pieza con un curvado (ranuras de flexión o patrón auxético). El control de
 * armado no la evalúa curvada: es para mirar, no impide armar. Sólo viene si hay.
 */
export interface CurvadoVerificacion {
  pieza: string;
  grupo: number | null;
  /** `kerf` / `auxetico` (u otro que mande el backend). */
  metodo: string;
  ranuras: number | null;
  evaluado: boolean;
  texto: string;
}

export function parseCurvados(raw: unknown): CurvadoVerificacion[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map(rec)
    .filter((c): c is Rec => c !== null && typeof c.pieza === "string" && c.pieza !== "")
    .map((c) => ({
      pieza: str(c.pieza),
      grupo: c.grupo == null || !Number.isFinite(Number(c.grupo)) ? null : Number(c.grupo),
      metodo: str(c.metodo),
      ranuras: c.ranuras == null || !Number.isFinite(Number(c.ranuras)) ? null : Number(c.ranuras),
      evaluado: c.evaluado === true,
      texto: str(c.texto),
    }));
}

/** §7.19: algo que la persona contesta mirando su casa. No cambia el veredicto; sin respuesta, las piezas se cortan. */
export interface PreguntaVerificacion {
  id: string;
  texto: string;
  grupos: { id: string; texto: string; piezas: { pieza: string; grupo: number }[] }[];
}

export interface Verificacion {
  /** §7.19. Vacío si no hay nada que preguntar o el backend es anterior. */
  preguntas: PreguntaVerificacion[];
  /** Piezas curvadas que el control no evalúa (lista vacía si no vino). */
  curvados: CurvadoVerificacion[];
  /** §2.11: lo que no se pudo medir. Su lista puede faltar o venir incompleta: no es "0". */
  sinMedir: SinMedir[];
  /** §2.10: defectos del modelo 3D, antes y aparte del armado. */
  avisosDelModelo: AvisoDelModelo[];
  /** El titular del bloque ("El modelo 3D trae 2 cosas para mirar."). `null` si no hay. */
  avisosDelModeloTexto: string | null;
  /** §7.4: una entrada por corrección de borde del estado. */
  correccionesDeBorde: CorreccionInformada[];
  /** §7.5: una entrada por edición a mano del estado, con su estado. */
  edicionesDeBorde: EdicionInformada[];
  version: number;
  escala: number;
  espesorPlacaMm: number;
  toleranciasMm: { ok: number; revisar: number };
  veredicto: Veredicto;
  resumen: ResumenVerificacion;
  /** Por etiqueta de pieza (la misma que `panel_id` en `placements`). */
  piezas: Map<string, PiezaVerificacion>;
  /** Agrupados por CAUSA. En v2 la lista principal es `nudos`. */
  problemas: ProblemaVerificacion[];
  /** v2: agrupados por LUGAR, ordenados (primero no_arma, y dentro los de `decidir`). */
  nudos: NudoVerificacion[];
  /** v2: uniones de canto. Arman igual; no cambian el veredicto. */
  terminaciones: ProblemaVerificacion[];
  /** Por id. */
  uniones: Map<number, UnionVerificacion>;
  /** v2: quién cede, decidido por el backend donde la sugerencia fallaba. */
  decisionesAutomaticas: DecisionPorPar[];
  /** Ordenados del más grande al más chico. Vacío en backends anteriores. */
  huecos: HuecoVerificacion[];
  /** §2.7, del más grande al más chico. Vacío en backends anteriores. */
  faltantes: FaltanteVerificacion[];
  /** §7.22: los pisos y paredes grandes de `faltantes`, de a uno. Vacío con un servidor anterior. */
  loQueFalta: LoQueFalta[];
  /** §2.8. Vacío en backends anteriores. */
  noSeCortan: NoSeCortaVerificacion[];
  /** §7.16: las escaleras que sí se cortan. Vacío si no hay o el backend es anterior. */
  escaleras: EscaleraCortada[];
  /** §2.9, de la que más inventa a la que menos. Vacío en backends anteriores. */
  inventado: InventadoVerificacion[];
  /** §7.10: todas las correcciones comprobadas en un clic. `null` si hay menos de dos. */
  corregirTodas: CorregirTodas | null;
  /** §7.13: cierra juntos los huecos que se pueden cerrar. `null` si no hay ninguno. */
  cerrarHuecos: CorregirTodas | null;
}

/** Va por el mismo camino que cada botón de corrección (`aplicar.correcciones_de_borde`). */
export interface CorregirTodas {
  accion: AccionProblema;
  cantidad: number;
  texto: string;
}

// ---------------------------------------------------------------------------

type Rec = Record<string, unknown>;

function rec(v: unknown): Rec | null {
  return v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : null;
}

function num(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function str(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v : v == null ? fallback : String(v);
}

/** Un id de aviso del modelo, o `null`. */
function idAviso(v: unknown): number | null {
  const n = Number(v);
  return v == null || !Number.isInteger(n) ? null : n;
}

function vec(v: unknown): Vec3 | null {
  const o = rec(v);
  if (!o) return null;
  const x = Number(o.x);
  const y = Number(o.y);
  const z = Number(o.z);
  return Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z) ? { x, y, z } : null;
}

function estado(v: unknown): EstadoVerificacion {
  return v === "ok" || v === "revisar" || v === "no_arma" ? v : "revisar";
}

/**
 * Estado de una pieza. Un valor que el front no conoce cae en `sin_verificar`
 * (gris): un estado desconocido no puede verse como "todo bien".
 */
function estadoPieza(v: unknown): EstadoPieza {
  return v === "ok" || v === "revisar" || v === "no_arma" || v === "sin_verificar"
    ? v
    : "sin_verificar";
}

const GRAVEDAD_PIEZA: Record<EstadoPieza, number> = {
  ok: 0,
  sin_verificar: 1,
  revisar: 2,
  no_arma: 3,
};

/** El peor de dos estados de pieza: `ok` < `sin_verificar` < `revisar` < `no_arma`. */
export function peorEstadoPieza(a: EstadoPieza, b: EstadoPieza): EstadoPieza {
  return GRAVEDAD_PIEZA[b] > GRAVEDAD_PIEZA[a] ? b : a;
}

function tipoFaltante(v: unknown): TipoFaltante {
  return v === "superficie_curva" ||
    v === "superficie_descartada" ||
    v === "franja_sin_cortar" ||
    v === "recorte_a_mano"
    ? v
    : "pieza_incompleta";
}

function veredicto(v: unknown): Veredicto {
  return v === "listo" || v === "revisar" || v === "no_arma" ? v : "revisar";
}

function quien(v: unknown): Quien | null {
  return typeof v === "string" && v.trim() !== "" ? v : null;
}

function punto2(v: unknown): [number, number] | null {
  if (!Array.isArray(v) || v.length < 2) return null;
  const a = Number(v[0]);
  const b = Number(v[1]);
  return Number.isFinite(a) && Number.isFinite(b) ? [a, b] : null;
}

function poligono(v: unknown): Array<[number, number]> {
  return Array.isArray(v) ? v.map(punto2).filter((p): p is [number, number] => p !== null) : [];
}

function numeros(v: unknown): number[] {
  return Array.isArray(v) ? v.map((x) => num(x, NaN)).filter(Number.isFinite) : [];
}

function decisionesPar(v: unknown): DecisionPorPar[] {
  return (Array.isArray(v) ? v : [])
    .map(rec)
    .filter((d): d is Rec => d !== null)
    .map((d) => ({
      group_a: num(d.group_a, NaN),
      group_b: num(d.group_b, NaN),
      yield_group_id: num(d.yield_group_id, NaN),
    }))
    .filter((d) => [d.group_a, d.group_b, d.yield_group_id].every(Number.isFinite));
}

export function acciones(v: unknown): AccionProblema[] {
  return (Array.isArray(v) ? v : [])
    .map(rec)
    .filter((a): a is Rec => a !== null)
    .map((a) => {
      const out: AccionProblema = {
        tipo: str(a.tipo),
        etiqueta: str(a.etiqueta),
        aplicar: aplicar(a.aplicar),
        id: typeof a.id === "string" && a.id ? a.id : null,
      };
      if (Array.isArray(a.correcciones)) out.correcciones = parseCambiosDeBorde(a.correcciones);
      const r = rec(a.resultado);
      if (r) out.resultado = { tipo: str(r.tipo), estado: str(r.estado), medidaMm: num(r.medida_mm) };
      if (a.aviso != null) out.aviso = str(a.aviso);
      if (a.verificada != null) out.verificada = a.verificada === true;
      return out;
    });
}

function corregirTodas(v: unknown): CorregirTodas | null {
  const o = rec(v);
  const accion = o ? acciones([o])[0] : undefined;
  if (!o || !accion?.aplicar?.correcciones_de_borde?.length) return null;
  return { accion, cantidad: num(o.cantidad), texto: str(o.texto) };
}

/** Un punto `[x, y, z]` (así llegan los polígonos de las zonas) o `{x, y, z}`. */
function punto3(v: unknown): Vec3 | null {
  if (Array.isArray(v) && v.length >= 3) {
    const [x, y, z] = v.map((n) => Number(n));
    return [x, y, z].every(Number.isFinite) ? { x, y, z } : null;
  }
  return vec(v);
}

function punto2d(v: unknown): Vec2 | null {
  const o = rec(v);
  if (!o) return null;
  const x = Number(o.x);
  const y = Number(o.y);
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}

function tipoDeTramo(v: unknown): TipoDeTramo | null {
  return v === "borde" || v === "ranura" || v === "cara" ? v : null;
}

function enPlancha(v: unknown): EnPlanchaPieza[] | null {
  if (!Array.isArray(v)) return null;
  return v
    .map(rec)
    .filter((e): e is Rec => e !== null)
    .map((e) => ({
      pieza: str(e.pieza),
      grupo: num(e.grupo, NaN),
      tramos: (Array.isArray(e.tramos) ? e.tramos : [])
        .map(rec)
        .filter((t): t is Rec => t !== null)
        .map((t) => ({ a: punto2d(t.a), b: punto2d(t.b) }))
        .filter((t): t is { a: Vec2; b: Vec2 } => t.a !== null && t.b !== null),
      tipoDeTramo: tipoDeTramo(e.tipo_de_tramo),
      faltaMm: e.falta_mm == null ? null : num(e.falta_mm, NaN),
      texto: str(e.texto),
    }));
}

function zonas(v: unknown): ZonaUnion[] {
  const out: ZonaUnion[] = [];
  for (const val of Array.isArray(v) ? v : []) {
    const z = rec(val);
    if (!z) continue;
    const normal = punto3(z.normal);
    const poligono = (Array.isArray(z.poligono) ? z.poligono : [])
      .map(punto3)
      .filter((p): p is Vec3 => p !== null);
    // Sin normal o con menos de tres puntos no hay superficie que pintar.
    if (!normal || poligono.length < 3) continue;
    out.push({ pieza: str(z.pieza), grupo: num(z.grupo, NaN), normal, poligono });
  }
  return out;
}

function detalle(v: unknown): DetalleNudo | null {
  const d = rec(v);
  if (!d) return null;
  const ejes = rec(d.ejes);
  const a = vec(ejes?.a);
  const b = vec(ejes?.b);
  if (!a || !b) return null;
  return {
    vista: d.vista === "corte" ? "corte" : "planta",
    ventanaM: num(d.ventana_m, 1.5),
    espesorM: num(d.espesor_m),
    ejes: { a, b },
    placas: (Array.isArray(d.placas) ? d.placas : [])
      .map(rec)
      .filter((p): p is Rec => p !== null)
      .map((p) => {
        const pol = poligono(p.poligono);
        return {
          pieza: str(p.pieza),
          grupo: num(p.grupo, NaN),
          estado: p.estado === "contexto" ? ("contexto" as const) : estado(p.estado),
          poligono: pol,
          centro: punto2(p.centro) ?? pol[0] ?? [0, 0],
        };
      })
      .filter((p) => p.poligono.length >= 3),
    solapes: (Array.isArray(d.solapes) ? d.solapes : [])
      .map(rec)
      .filter((x): x is Rec => x !== null)
      .map((x) => ({
        piezas: Array.isArray(x.piezas) ? x.piezas.map((y) => str(y)) : [],
        poligono: poligono(x.poligono),
      }))
      .filter((x) => x.poligono.length >= 3),
    cotas: (Array.isArray(d.cotas) ? d.cotas : [])
      .map(rec)
      .filter((c): c is Rec => c !== null)
      .map((c) => ({
        union: num(c.union, NaN),
        tipo: str(c.tipo),
        piezas: Array.isArray(c.piezas) ? c.piezas.map((y) => str(y)) : [],
        mm: num(c.mm),
        cmEdificio: num(c.cm_edificio),
        texto: str(c.texto),
        desde: punto2(c.desde) ?? [0, 0],
        hasta: punto2(c.hasta) ?? punto2(c.desde) ?? [0, 0],
      })),
  };
}

function problema(p: Rec, i: number): ProblemaVerificacion {
  return {
    id: num(p.id, i),
    tipo: str(p.tipo),
    estado: estado(p.estado),
    titulo: str(p.titulo),
    detalle: str(p.detalle),
    cantidad: num(p.cantidad, 1),
    peorMm: num(p.peor_mm),
    peorCmEdificio: num(p.peor_cm_edificio),
    piezas: Array.isArray(p.piezas) ? p.piezas.map((x) => str(x)) : [],
    piezaComun: p.pieza_comun == null ? null : str(p.pieza_comun),
    punto: vec(p.punto),
    uniones: numeros(p.uniones),
    acciones: acciones(p.acciones),
    quien: quien(p.quien),
    quienTexto: p.quien_texto == null ? null : str(p.quien_texto),
    escalaSugerida: p.escala_sugerida == null ? null : num(p.escala_sugerida, NaN) || null,
    partes: num(p.partes),
    grupos: numeros(p.grupos),
    elemento: p.elemento == null ? null : str(p.elemento),
    operacion: p.operacion == null ? null : str(p.operacion),
    avisoDelModelo: idAviso(p.aviso_del_modelo),
    pedazoQueFalta: p.pedazo_que_falta == null ? null : num(p.pedazo_que_falta),
    moverBorde: parseMoverBorde(p.mover_borde),
  };
}

function aplicar(v: unknown): AplicarAccion | null {
  const o = rec(v);
  if (!o) return null;
  const out: AplicarAccion = {};
  const escala = Number(o.scale_denom);
  if (Number.isFinite(escala) && escala > 0) out.scale_denom = escala;
  if (Array.isArray(o.merges)) {
    out.merges = o.merges
      .filter(Array.isArray)
      .map((m) => (m as unknown[]).map((x) => Number(x)).filter(Number.isFinite));
  }
  const ov = rec(o.overrides);
  if (ov) {
    out.overrides = Object.fromEntries(Object.entries(ov).map(([k, c]) => [k, str(c)]));
  }
  if (Array.isArray(o.wall_wall_decisions_by_pair)) {
    out.wall_wall_decisions_by_pair = decisionesPar(o.wall_wall_decisions_by_pair);
  }
  const ops = parseOperacionesProyecto(o.operaciones);
  if (ops && Object.keys(ops).length > 0) out.operaciones = ops;
  const bordes = parseCorrecciones(o.correcciones_de_borde);
  if (bordes.length > 0) out.correcciones_de_borde = bordes;
  const ediciones = parseEdiciones(o.ediciones_de_borde);
  if (ediciones.length > 0) out.ediciones_de_borde = ediciones;
  const caras = rec(o.caras);
  if (caras) {
    const validas = Object.entries(caras).filter(
      (e): e is [string, CaraDeMuro] => e[1] === "exterior" || e[1] === "interior",
    );
    if (validas.length > 0) out.caras = Object.fromEntries(validas);
  }
  return Object.keys(out).length > 0 ? out : null;
}

/**
 * Las caras del proyecto con las de una acción (§7.2): la entrada nueva de un
 * grupo reemplaza a la anterior; `null` la quita.
 */
export function fusionarCaras(
  actuales: Record<number, CaraDeMuro>,
  nuevas: Record<string, CaraDeMuro | null>,
): Record<number, CaraDeMuro> {
  const out: Record<number, CaraDeMuro> = { ...actuales };
  for (const [k, cara] of Object.entries(nuevas)) {
    const g = Number(k);
    if (!Number.isFinite(g)) continue;
    if (cara === "exterior" || cara === "interior") out[g] = cara;
    else delete out[g];
  }
  return out;
}

/**
 * Lista `acetato` de la respuesta (§7.1): ids de grupo que, con las ventanas
 * abiertas, van en acetato y no tienen pieza de MDF. `undefined` si no vino:
 * backend anterior.
 */
/**
 * §7.6: las aberturas que salen cerradas (el aviso de §0.4, como dato). `null`
 * si no hay ninguna; `undefined` en backends anteriores (se cae al texto).
 */
export interface AberturasCerradas {
  /** Grupos (un vidrio de dos caras son dos). */
  total: number;
  /**
   * §7.7: cuántas aberturas (vanos) son: el número que dice el texto. `null`
   * con un backend anterior, que no lo manda.
   */
  aberturas: number | null;
  vanosAbiertos: boolean;
  /** `dentro_del_muro`, `reclasificado`, `se_pidio_cerrar`. */
  porCausa: Record<string, number>;
  muros: Array<{ grupo: number; nombre: string; cantidad: number }>;
  texto: string;
}

export function parseAberturasCerradas(raw: unknown): AberturasCerradas | null | undefined {
  if (raw === undefined) return undefined;
  const o = rec(raw);
  if (!o) return null;
  return {
    total: num(o.total),
    aberturas: o.aberturas == null ? null : num(o.aberturas),
    vanosAbiertos: o.vanos_abiertos !== false,
    porCausa: Object.fromEntries(Object.entries(rec(o.por_causa) ?? {}).map(([k, n]) => [k, num(n)])),
    muros: (Array.isArray(o.muros) ? o.muros : [])
      .map(rec)
      .filter((m): m is Rec => m !== null)
      .map((m) => ({ grupo: num(m.grupo, NaN), nombre: str(m.nombre), cantidad: num(m.cantidad) })),
    texto: str(o.texto),
  };
}

/**
 * Cuántas aberturas salen cerradas sin que la persona lo pidiera. Con el dato
 * nuevo (§7.7) son las `aberturas` (vanos) y, si se pidió cerrar, ninguna: el
 * backend cuenta todas como pedidas. Con un backend anterior, los grupos.
 */
export function aberturasCerradasSinPedir(a: AberturasCerradas): number {
  if (a.aberturas != null) return a.vanosAbiertos ? a.aberturas : 0;
  return Math.max(a.total - (a.porCausa.se_pidio_cerrar ?? 0), 0);
}

export function parseAcetato(raw: unknown): number[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  return raw.map((x) => Number(x)).filter((n) => Number.isInteger(n));
}

/** El servidor cuenta partes del modelo y las llama «piezas»: 61 lamas daban «Sacaste 198 piezas». */
const textoSacadas = (n: number) =>
  n === 1
    ? "Sacaste 1 parte del modelo: no se corta. La podés recuperar cuando quieras."
    : `Sacaste ${n} partes del modelo: no se cortan. Las podés recuperar cuando quieras.`;

/**
 * Parsea `verificacion` tal como llega (snake_case). Devuelve `undefined` si
 * la clave no vino, `null` si vino en null o no se pudo leer — en ningún caso
 * se inventa un veredicto.
 */
export function parseVerificacion(raw: unknown): Verificacion | null | undefined {
  if (raw === undefined) return undefined;
  const o = rec(raw);
  if (!o) return null;
  const r = rec(o.resumen);
  if (!r) return null;

  const piezas = new Map<string, PiezaVerificacion>();
  for (const [label, val] of Object.entries(rec(o.piezas) ?? {})) {
    const p = rec(val);
    if (!p) continue;
    piezas.set(label, {
      grupo: num(p.grupo, NaN),
      categoria: str(p.categoria),
      estado: estadoPieza(p.estado),
      uniones: num(p.uniones),
      problemas: num(p.problemas),
      terminaciones: num(p.terminaciones),
      estadoPropio: p.estado_propio == null ? null : estado(p.estado_propio),
      estadoUniones: p.estado_uniones == null ? null : estadoPieza(p.estado_uniones),
      unionesConProblema: numeros(p.uniones_con_problema),
      editadaAMano: rec(p.editada_a_mano) !== null,
      objetos: (Array.isArray(p.objetos) ? p.objetos : [])
        .filter((x): x is string => typeof x === "string" && x.trim() !== ""),
    });
  }

  const lista = (v: unknown) =>
    (Array.isArray(v) ? v : []).map(rec).filter((p): p is Rec => p !== null);
  const problemas = lista(o.problemas).map(problema);
  const terminaciones = lista(o.terminaciones).map(problema);
  const nudos: NudoVerificacion[] = lista(o.nudos).map((n, i) => ({
    id: num(n.id, i),
    estado: estado(n.estado),
    // Un nudo sin `quien` se trata como del motor: no promete un arreglo y no
    // culpa al modelo sin haberlo medido (§2.2).
    quien: quien(n.quien) ?? "motor",
    quienTexto: str(n.quien_texto),
    titulo: str(n.titulo),
    tipos: Array.isArray(n.tipos) ? n.tipos.map((x) => str(x)) : [],
    peorMm: num(n.peor_mm),
    peorCmEdificio: num(n.peor_cm_edificio),
    piezas: Array.isArray(n.piezas) ? n.piezas.map((x) => str(x)) : [],
    grupos: numeros(n.grupos),
    punto: vec(n.punto),
    uniones: numeros(n.uniones),
    terminaciones: numeros(n.terminaciones),
    problemas: numeros(n.problemas),
    acciones: acciones(n.acciones),
    detalle: detalle(n.detalle),
    avisoDelModelo: idAviso(n.aviso_del_modelo),
    pedazoQueFalta: n.pedazo_que_falta == null ? null : num(n.pedazo_que_falta),
    moverBorde: parseMoverBorde(n.mover_borde),
  }));

  const huecos: HuecoVerificacion[] = lista(o.huecos).map((h, i) => ({
    id: num(h.id, i),
    piezas: Array.isArray(h.piezas) ? h.piezas.map((x) => str(x)) : [],
    grupos: numeros(h.grupos),
    medidaCmEdificio: num(h.medida_cm_edificio),
    medidaMm: num(h.medida_mm),
    largoCmEdificio: num(h.largo_cm_edificio),
    punto: vec(h.punto),
    texto: str(h.texto),
    pregunta: str(h.pregunta),
    avisoDelModelo: idAviso(h.aviso_del_modelo),
  }));

  const faltantes: FaltanteVerificacion[] = lista(o.faltantes).map((f, i) => {
    const grupo = num(f.grupo, NaN);
    const grupos = numeros(f.grupos);
    // Backend anterior al 16/12: sólo `grupo`. `grupo` es siempre el primero.
    if (grupos.length === 0 && Number.isFinite(grupo)) grupos.push(grupo);
    return {
      id: num(f.id, i),
      tipo: tipoFaltante(f.tipo),
      grupo: Number.isFinite(grupo) ? grupo : (grupos[0] ?? NaN),
      grupos,
      etiqueta: str(f.etiqueta),
      areaM2Edificio: num(f.area_m2_edificio),
      punto: vec(f.punto),
      texto: str(f.texto),
      piezas: Array.isArray(f.piezas) ? f.piezas.map((x) => str(x)).filter(Boolean) : [],
      anchoM: f.ancho_m == null ? null : num(f.ancho_m, NaN),
      largoM: f.largo_m == null ? null : num(f.largo_m, NaN),
      avisoDelModelo: idAviso(f.aviso_del_modelo),
      causa: f.causa == null ? null : str(f.causa),
    };
  });

  const inventado: InventadoVerificacion[] = lista(o.inventado).map((x, i) => ({
    id: num(x.id, i),
    pieza: str(x.pieza),
    grupo: num(x.grupo, NaN),
    areaM2Edificio: num(x.area_m2_edificio),
    areaCm2Maqueta: num(x.area_cm2_maqueta),
    punto: vec(x.punto),
    texto: str(x.texto),
    origen: x.origen == null ? null : str(x.origen),
    avisoDelModelo: idAviso(x.aviso_del_modelo),
    causa: x.causa == null ? null : str(x.causa),
  }));

  const correccionesDeBorde = parseCorreccionesInformadas(o.correcciones_de_borde);
  const edicionesDeBorde = parseEdicionesInformadas(o.ediciones_de_borde);
  const loQueFalta: LoQueFalta[] = lista(o.lo_que_falta).map((x, i) => ({
    id: num(x.id, i),
    tipo: x.tipo === "pared" ? "pared" : "piso",
    entero: x.entero !== false,
    titulo: str(x.titulo),
    queHacer: str(x.que_hacer),
    faltantes: numeros(x.faltantes),
    accion: x.accion == null ? null : (acciones([x.accion])[0] ?? null),
  }));

  const sinMedir: SinMedir[] = lista(o.sin_medir)
    .map((x) => ({ parte: str(x.parte), texto: str(x.texto) }))
    .filter((x) => x.parte || x.texto);
  const preguntas: PreguntaVerificacion[] = lista(o.preguntas)
    .map((q) => ({
      id: str(q.id),
      texto: str(q.texto),
      grupos: lista(q.grupos)
        .map((g) => {
          const ids = numeros(g.grupos);
          const nombres = Array.isArray(g.piezas) ? g.piezas.map((x) => str(x)) : [];
          // Pieza y grupo van en paralelo: sin el grupo no hay cómo sacarla.
          return {
            id: str(g.id),
            texto: str(g.texto),
            piezas: ids.length === nombres.length ? nombres.map((pieza, i) => ({ pieza, grupo: ids[i] })) : [],
          };
        })
        .filter((g) => g.piezas.length > 0),
    }))
    .filter((q) => q.grupos.length > 0);
  const avisosDelModelo: AvisoDelModelo[] = lista(o.avisos_del_modelo).map((a, i) => ({
    id: num(a.id, i),
    comprobado: a.comprobado !== false,
    tipo: str(a.tipo),
    gravedad: a.gravedad === "impide" ? "impide" : "aviso",
    estado: a.estado == null ? (a.gravedad === "impide" ? "no_arma" : "revisar") : estado(a.estado),
    objetos: Array.isArray(a.objetos) ? a.objetos.map((x) => str(x)) : [],
    grupos: numeros(a.grupos),
    piezas: Array.isArray(a.piezas) ? a.piezas.map((x) => str(x)) : [],
    punto: vec(a.punto),
    lugares: (Array.isArray(a.lugares) ? a.lugares : []).map(vec).filter((p): p is Vec3 => p !== null),
    medidaM: a.medida_m == null ? null : num(a.medida_m, NaN),
    medidaGrados: a.medida_grados == null ? null : num(a.medida_grados, NaN),
    volumenM3: a.volumen_m3 == null ? null : num(a.volumen_m3, NaN),
    sobresaleM: a.sobresale_m == null ? null : num(a.sobresale_m, NaN),
    titulo: str(a.titulo),
    texto: str(a.texto),
    nudos: numeros(a.nudos),
    problemas: numeros(a.problemas),
    huecos: numeros(a.huecos),
    inventado: numeros(a.inventado),
    faltantes: numeros(a.faltantes),
  }));
  const textos = (v: unknown): string[] =>
    Array.isArray(v) ? v.filter((t): t is string => typeof t === "string") : [];
  const escaleras: EscaleraCortada[] = lista(o.escaleras).map((x) => ({
    id: str(x.id),
    peldanos: num(x.peldanos),
    zancas: num(x.zancas),
    descansos: num(x.descansos),
    desdeM: num(x.desde_m),
    hastaM: num(x.hasta_m),
    punto: vec(x.punto),
    grupos: numeros(x.grupos),
    piezas: textos(x.piezas),
    ajustes: textos(x.ajustes),
    texto: str(x.texto),
    pasos: textos(x.pasos),
  }));
  const noSeCortan: NoSeCortaVerificacion[] = lista(o.no_se_cortan).map((x, i) => ({
    id: num(x.id, i),
    tipo: str(x.tipo),
    grupos: numeros(x.grupos),
    peldanos: num(x.peldanos),
    desdeM: num(x.desde_m),
    hastaM: num(x.hasta_m),
    punto: vec(x.punto),
    texto: str(x.tipo) === "sacadas" ? textoSacadas(Math.max(num(x.cantidad), numeros(x.grupos).length, 1)) : str(x.texto),
    cantidad: num(x.cantidad),
    puntos: (Array.isArray(x.puntos) ? x.puntos : []).map(vec).filter((p): p is Vec3 => p !== null),
    seccionM: Array.isArray(x.seccion_m)
      ? x.seccion_m.map(Number).filter(Number.isFinite)
      : x.seccion_m == null
        ? null
        : [num(x.seccion_m)],
    altoM: x.alto_m == null ? null : num(x.alto_m, NaN),
  }));

  const uniones = new Map<number, UnionVerificacion>();
  for (const val of Array.isArray(o.uniones) ? o.uniones : []) {
    const u = rec(val);
    if (!u) continue;
    const id = num(u.id, NaN);
    if (!Number.isFinite(id)) continue;
    const seg = Array.isArray(u.segmento) ? u.segmento.map(vec) : [];
    uniones.set(id, {
      id,
      piezaA: str(u.pieza_a),
      piezaB: str(u.pieza_b),
      grupoA: num(u.grupo_a, NaN),
      grupoB: num(u.grupo_b, NaN),
      tipo: str(u.tipo),
      estado: estado(u.estado),
      medidaMm: num(u.medida_mm),
      medidaCmEdificio: num(u.medida_cm_edificio),
      largoM: num(u.largo_m),
      prevista: u.prevista === true,
      piezaQueAjusta: u.pieza_que_ajusta == null ? null : str(u.pieza_que_ajusta),
      punto: vec(u.punto),
      segmento: seg.length === 2 && seg[0] && seg[1] ? [seg[0], seg[1]] : null,
      terminacion: u.terminacion === true,
      quien: quien(u.quien),
      nudo: u.nudo == null || !Number.isFinite(Number(u.nudo)) ? null : Number(u.nudo),
      zonas: zonas(u.zonas),
      enPlancha: enPlancha(u.en_plancha),
      moverBorde: parseMoverBorde(u.mover_borde),
    });
  }

  const tol = rec(o.tolerancias_mm);
  const pq = rec(r.nudos_por_quien);
  const curvados = parseCurvados(o.curvados);

  return {
    curvados,
    corregirTodas: corregirTodas(o.corregir_todas),
    cerrarHuecos: corregirTodas(o.cerrar_huecos),
    preguntas,
    version: num(o.version, 1),
    escala: num(o.escala),
    espesorPlacaMm: num(o.espesor_placa_mm),
    toleranciasMm: { ok: num(tol?.ok, 0.2), revisar: num(tol?.revisar, 0.75) },
    // §2.11: con algo sin medir nunca se dice "listo", aunque llegue así.
    veredicto: sinMedir.length > 0 && veredicto(o.veredicto) === "listo" ? "revisar" : veredicto(o.veredicto),
    sinMedir,
    resumen: {
      piezas: num(r.piezas),
      piezasOk: num(r.piezas_ok),
      piezasRevisar: num(r.piezas_revisar),
      piezasNoArma: num(r.piezas_no_arma),
      piezasSinVerificar: num(
        r.piezas_sin_verificar,
        [...piezas.values()].filter((p) => p.estado === "sin_verificar").length,
      ),
      uniones: num(r.uniones),
      unionesOk: num(r.uniones_ok),
      unionesRevisar: num(r.uniones_revisar),
      unionesNoArma: num(r.uniones_no_arma),
      problemas: num(r.problemas),
      nudos: num(r.nudos, nudos.length),
      nudosPorQuien: {
        ...Object.fromEntries(Object.entries(pq ?? {}).map(([k, n]) => [k, num(n)])),
        decidir: num(pq?.decidir),
        escala: num(pq?.escala),
        modelo: num(pq?.modelo),
        motor: num(pq?.motor),
      },
      terminaciones: num(r.terminaciones),
      resueltasSolas: num(r.resueltas_solas),
      huecos: num(r.huecos, huecos.length),
      huecosALaVista: num(r.huecos_a_la_vista, 0),
      faltantes: num(r.faltantes, faltantes.length),
      noSeCortan: num(r.no_se_cortan, noSeCortan.length),
      inventado: num(r.inventado, inventado.length),
      ranurasSinCortar: num(
        r.ranuras_sin_cortar,
        problemas.filter((p) => p.tipo === "ranura_sin_cortar").length,
      ),
      contornosSinCortar: num(
        r.contornos_sin_cortar,
        problemas.filter((p) => p.tipo === "contorno_sin_cortar").length,
      ),
      correccionesDeBorde: num(
        r.correcciones_de_borde,
        correccionesDeBorde.filter((c) => c.aplicada).length,
      ),
      edicionesDeBorde: num(r.ediciones_de_borde, edicionesDeBorde.length),
      edicionesDeBordeSinAplicar: num(
        r.ediciones_de_borde_sin_aplicar,
        edicionesDeBorde.filter((e) => e.estado !== "aplicada").length,
      ),
      avisosDelModelo: num(r.avisos_del_modelo, avisosDelModelo.length),
      sinMedir: num(r.sin_medir, sinMedir.length),
      curvados: num(r.curvados, curvados.length),
      avisosDelModeloImpiden: num(
        r.avisos_del_modelo_impiden,
        avisosDelModelo.filter((a) => a.gravedad === "impide").length,
      ),
    },
    piezas,
    problemas,
    nudos,
    terminaciones,
    uniones,
    decisionesAutomaticas: decisionesPar(o.decisiones_automaticas),
    huecos,
    faltantes,
    loQueFalta,
    noSeCortan,
    escaleras,
    correccionesDeBorde,
    edicionesDeBorde,
    avisosDelModelo,
    avisosDelModeloTexto: o.avisos_del_modelo_texto == null ? null : str(o.avisos_del_modelo_texto),
    inventado,
  };
}

/**
 * El titular. v2: `206 de 295 piezas verificadas · 50 lugares para mirar ·
 * 27 uniones resueltas automáticamente · 68 avisos de terminación` — cuenta
 * lugares (nudos) y no piezas pendientes, porque eso es lo que hay que mirar.
 * v1: `287 de 295 piezas verificadas · 8 para revisar`.
 */
export function titularVerificacion(v: Verificacion): string {
  const { piezas, piezasOk, piezasSinVerificar } = v.resumen;
  const base = `${piezasOk} de ${piezas} piezas verificadas`;
  if (v.version >= 2) {
    const { nudos, resueltasSolas, terminaciones } = v.resumen;
    const partes = [base];
    if (piezasSinVerificar > 0) partes.push(`${piezasSinVerificar} sin verificar`);
    if (nudos > 0) {
      const decidir = v.resumen.nudosPorQuien.decidir;
      partes.push(
        (nudos === 1 ? "1 lugar para mirar" : `${nudos} lugares para mirar`) +
          (decidir > 0 ? ` (${decidir} para decidir)` : ""),
      );
    }
    if (resueltasSolas > 0)
      partes.push(
        resueltasSolas === 1
          ? "1 unión resuelta automáticamente"
          : `${resueltasSolas} uniones resueltas automáticamente`,
      );
    if (terminaciones > 0)
      partes.push(
        terminaciones === 1 ? "1 aviso de terminación" : `${terminaciones} avisos de terminación`,
      );
    return partes.join(" · ");
  }
  const pendientes = Math.max(piezas - piezasOk, 0);
  return pendientes > 0 ? `${base} · ${pendientes} para revisar` : base;
}

/**
 * E3: una sola forma de escribir centímetros de edificio en todo el
 * instructivo: coma decimal, un decimal debajo de 10 cm y ninguno arriba.
 */
export function formatoCm(cm: number): string {
  return cm.toLocaleString("es-AR", { maximumFractionDigits: Math.abs(cm) < 10 ? 1 : 0 });
}

/** `1,4 mm · 14 cm de edificio`. */
export function medidaProblema(p: Pick<ProblemaVerificacion, "peorMm" | "peorCmEdificio">): string {
  const mm = p.peorMm.toLocaleString("es-AR", { maximumFractionDigits: 1 });
  const cm = formatoCm(p.peorCmEdificio);
  return p.peorCmEdificio > 0 ? `${mm} mm · ${cm} cm de edificio` : `${mm} mm`;
}

/** Segmentos de las uniones de un problema o de un nudo, para dibujarlos en el visor. */
export function segmentosDeProblema(
  v: Verificacion,
  p: { uniones: number[] },
): Array<{ a: Vec3; b: Vec3; estado: EstadoVerificacion }> {
  const out: Array<{ a: Vec3; b: Vec3; estado: EstadoVerificacion }> = [];
  for (const id of p.uniones) {
    const u = v.uniones.get(id);
    if (u?.segmento) out.push({ a: u.segmento[0], b: u.segmento[1], estado: u.estado });
  }
  return out;
}

/**
 * Lo que el visor tiene que mirar: un nudo (v2) o un problema (v1, o uno de v2
 * que no es de un lugar, como `pieza_fina`). La clave lleva el tipo para que
 * los ids de nudos y problemas no se confundan.
 */
export interface FocoVerificacion {
  clave: string;
  titulo: string;
  piezas: string[];
  punto: Vec3 | null;
  uniones: number[];
  /**
   * v2, nudo: se muestran SÓLO estas piezas, en su posición (§2.2). En un
   * problema se atenúa el resto, como en v1.
   */
  soloEstas: boolean;
  /**
   * Grupos del MODELO a resaltar (§2.7, §2.8): lo que no tiene pieza (un
   * faltante, una escalera) se muestra con su malla del modelo. Vacío en lo
   * demás.
   */
  gruposModelo: number[];
  /** Cómo resaltar `gruposModelo`. */
  tono: "faltante" | "curva" | "no_se_corta" | "aviso_modelo" | null;
}

export const claveNudo = (id: number) => `n:${id}`;
export const claveProblema = (id: number) => `p:${id}`;
export const claveHueco = (id: number) => `h:${id}`;
export const claveFaltante = (id: number) => `f:${id}`;
/** Con `cual`, uno de sus `puntos` (una columna de la lista, §2.8). */
/** §7.16: una escalera cortada, por su nombre ("E1"). */
export const claveEscalera = (id: string) => `e:${id}`;
export const claveNoSeCorta = (id: number, cual?: number) => (cual == null ? `s:${id}` : `s:${id}:${cual}`);
export const claveInventado = (id: number) => `i:${id}`;
/** Un aviso de terminación (§2.4): se mira como un nudo, sólo sus piezas. */
export const claveTerminacion = (id: number) => `t:${id}`;
/** Una pieza tocada en la lista o en el visor del armado (no es un lugar del reporte). */
export const clavePieza = (etiqueta: string) => `pz:${etiqueta}`;

/**
 * El foco de una pieza sola: resaltada sobre la maqueta atenuada, como un
 * problema. Sin punto: el visor la encuadra por su propio tamaño.
 */
export function focoDePieza(etiqueta: string | null | undefined, titulo?: string): FocoVerificacion | null {
  if (!etiqueta) return null;
  return {
    clave: clavePieza(etiqueta),
    titulo: titulo ?? `Pieza ${etiqueta}`,
    piezas: [etiqueta],
    punto: null,
    uniones: [],
    soloEstas: false,
    gruposModelo: [],
    tono: null,
  };
}
/** §7.19: las piezas de una pregunta, todas resaltadas juntas. */
export function focoDePiezas(clave: string, titulo: string, piezas: string[]): FocoVerificacion | null {
  if (piezas.length === 0) return null;
  return { clave, titulo, piezas, punto: null, uniones: [], soloEstas: false, gruposModelo: [], tono: null };
}
/** §2.10: un aviso del modelo; con `lugar`, uno de los lugares donde se repite. */
export const claveAvisoModelo = (id: number, lugar?: number) =>
  lugar == null ? `m:${id}` : `m:${id}:${lugar}`;

/** `m:3` → {id: 3, lugar: null}; `m:3:1` → {id: 3, lugar: 1}. */
export function partesClaveAviso(clave: string): { id: number; lugar: number | null } | null {
  if (!clave.startsWith("m:")) return null;
  const [id, lugar] = clave.slice(2).split(":").map(Number);
  if (!Number.isInteger(id)) return null;
  return { id, lugar: Number.isInteger(lugar) ? lugar : null };
}

/** Título corto de un hueco para la lista y el visor: "A12 · B1: hueco de 28 cm". */
export function tituloHueco(h: HuecoVerificacion): string {
  const cm = h.medidaCmEdificio.toLocaleString("es-AR", { maximumFractionDigits: 0 });
  return `${h.piezas.join(" · ")}: hueco de ${cm} cm`;
}

export function focoDe(v: Verificacion | null | undefined, clave: string | null): FocoVerificacion | null {
  if (!v || !clave) return null;
  const id = Number(clave.slice(2));
  const sinModelo: Pick<FocoVerificacion, "gruposModelo" | "tono"> = { gruposModelo: [], tono: null };
  const deAviso = partesClaveAviso(clave);
  if (deAviso) {
    // §2.10: la cámara en el punto (o en el lugar elegido) y TODOS sus grupos.
    const a = v.avisosDelModelo.find((x) => x.id === deAviso.id);
    if (!a) return null;
    const lugar = deAviso.lugar != null ? a.lugares[deAviso.lugar] : undefined;
    return {
      clave,
      titulo: a.titulo,
      piezas: a.piezas,
      punto: lugar ?? a.punto,
      uniones: [],
      soloEstas: false,
      gruposModelo: a.grupos,
      tono: "aviso_modelo",
    };
  }
  if (clave.startsWith("h:")) {
    // Un hueco se mira como un nudo: sólo sus dos piezas, en su lugar (§2.6).
    const h = v.huecos.find((x) => x.id === id);
    return h
      ? {
          clave,
          titulo: tituloHueco(h),
          piezas: h.piezas,
          punto: h.punto,
          uniones: [],
          soloEstas: true,
          ...sinModelo,
        }
      : null;
  }
  if (clave.startsWith("n:")) {
    const n = v.nudos.find((x) => x.id === id);
    return n
      ? {
          clave,
          titulo: n.titulo,
          piezas: n.piezas,
          punto: n.punto,
          uniones: n.uniones,
          soloEstas: true,
          ...sinModelo,
        }
      : null;
  }
  if (clave.startsWith("f:")) {
    // No tiene pieza: la maqueta atenuada y la parte del modelo resaltada,
    // TODOS sus grupos (un muro curvo son decenas de facetas, §2.7).
    const f = v.faltantes.find((x) => x.id === id);
    return f
      ? {
          clave,
          titulo: f.texto || f.etiqueta,
          // Una franja sin cortar queda entre dos piezas: van resaltadas.
          piezas: f.piezas,
          punto: f.punto,
          uniones: [],
          soloEstas: false,
          gruposModelo: f.grupos,
          tono: f.tipo === "superficie_curva" ? "curva" : "faltante",
        }
      : null;
  }
  if (clave.startsWith("i:")) {
    // La pieza que inventa material, resaltada sobre la maqueta (§2.9).
    const x = v.inventado.find((e) => e.id === id);
    return x
      ? {
          clave,
          titulo: x.texto,
          piezas: x.pieza ? [x.pieza] : [],
          punto: x.punto,
          uniones: [],
          soloEstas: false,
          ...sinModelo,
        }
      : null;
  }
  if (clave.startsWith("t:")) {
    // §2.4: dos o tres piezas que se tocan de canto; arman igual. Se mira como
    // un nudo: sus piezas solas, con el tramo de la unión.
    const t = v.terminaciones.find((x) => x.id === id);
    return t
      ? {
          clave,
          titulo: t.titulo,
          piezas: t.piezas,
          punto: t.punto,
          uniones: t.uniones,
          soloEstas: t.piezas.length > 0,
          ...sinModelo,
        }
      : null;
  }
  if (clave.startsWith("pz:")) return null;
  if (clave.startsWith("e:")) {
    const e = v.escaleras.find((x) => x.id === clave.slice(2));
    return e
      ? {
          clave,
          titulo: `Escalera ${e.id}, ${e.peldanos} peldaños`,
          piezas: e.piezas,
          punto: null,
          uniones: [],
          soloEstas: false,
          gruposModelo: [],
          tono: null,
        }
      : null;
  }
  if (clave.startsWith("s:")) {
    const [sid, cual] = clave.slice(2).split(":").map(Number);
    const s = v.noSeCortan.find((x) => x.id === sid);
    return s
      ? {
          clave,
          titulo: s.texto,
          piezas: [],
          punto: (Number.isInteger(cual) ? s.puntos[cual] : undefined) ?? s.punto,
          uniones: [],
          soloEstas: false,
          gruposModelo: s.grupos,
          tono: "no_se_corta",
        }
      : null;
  }
  const p = v.problemas.find((x) => x.id === id) ?? null;
  return p
    ? {
        clave,
        titulo: p.titulo,
        piezas: p.piezas,
        punto: p.punto,
        uniones: p.uniones,
        soloEstas: false,
        ...sinModelo,
      }
    : null;
}

/**
 * Problemas que no son de un lugar (no los cita ningún nudo), como
 * `pieza_fina`: sólo aparecen en `problemas`, y sin esto no se mostrarían.
 */
export function problemasSinNudo(v: Verificacion): ProblemaVerificacion[] {
  const citados = new Set(v.nudos.flatMap((n) => n.problemas));
  return v.problemas.filter((p) => !citados.has(p.id));
}

/** Clave de un conjunto de grupos, sin importar el orden. */
function claveGrupos(grupos: number[]): string {
  return [...grupos].sort((a, b) => a - b).join(",");
}

/**
 * El mismo nudo en otro reporte, reconocido por sus GRUPOS (§2.2): las
 * etiquetas y los ids de nudo se renumeran entre reportes.
 */
export function mismoNudo(v: Verificacion, grupos: number[]): NudoVerificacion | null {
  if (grupos.length === 0) return null;
  const k = claveGrupos(grupos);
  return v.nudos.find((n) => claveGrupos(n.grupos) === k) ?? null;
}

/**
 * §6.12: lo que abre la revisión cuando llega con `?nudo=<grupos>` (un error
 * tocado en la plancha). En orden: el nudo con esos grupos; un problema sin
 * nudo con esos grupos; el nudo más chico que los contiene a todos (el reporte
 * se recalculó y el lugar ganó una pieza); y, con un solo grupo, su pieza.
 * `null` si nada coincide: no se elige un lugar parecido.
 */
export function lugarDeGrupos(
  v: Verificacion,
  grupos: number[],
  etiquetaDeGrupo?: (g: number) => string | null | undefined,
): { clave: string } | { pieza: string } | null {
  const gs = [...new Set(grupos)].filter((g) => Number.isInteger(g));
  if (gs.length === 0) return null;
  const exacto = mismoNudo(v, gs);
  if (exacto) return { clave: claveNudo(exacto.id) };
  const k = claveGrupos(gs);
  const problema = problemasSinNudo(v).find((p) => p.grupos.length > 0 && claveGrupos(p.grupos) === k);
  if (problema) return { clave: claveProblema(problema.id) };
  const contiene = v.nudos
    .filter((n) => gs.every((g) => n.grupos.includes(g)))
    .sort((a, b) => a.grupos.length - b.grupos.length)[0];
  if (contiene && gs.length > 1) return { clave: claveNudo(contiene.id) };
  if (gs.length === 1) {
    for (const [etiqueta, p] of v.piezas) if (p.grupo === gs[0]) return { pieza: etiqueta };
    const etiqueta = etiquetaDeGrupo?.(gs[0]);
    if (etiqueta) return { pieza: etiqueta };
  }
  return null;
}

/** Grupos de lo seleccionado (un nudo, un hueco, un faltante, una escalera), para volver a encontrarlo en otro reporte. */
export function gruposDeClave(v: Verificacion | null | undefined, clave: string | null): number[] | null {
  if (!v || !clave) return null;
  const deAviso = partesClaveAviso(clave);
  if (deAviso) return v.avisosDelModelo.find((a) => a.id === deAviso.id)?.grupos ?? null;
  const id = Number(clave.slice(2));
  if (clave.startsWith("n:")) return v.nudos.find((n) => n.id === id)?.grupos ?? null;
  if (clave.startsWith("h:")) return v.huecos.find((h) => h.id === id)?.grupos ?? null;
  if (clave.startsWith("f:")) return v.faltantes.find((f) => f.id === id)?.grupos ?? null;
  if (clave.startsWith("e:")) return v.escaleras.find((e) => e.id === clave.slice(2))?.grupos ?? null;
  if (clave.startsWith("s:")) {
    const sid = Number(clave.slice(2).split(":")[0]);
    return v.noSeCortan.find((s) => s.id === sid)?.grupos ?? null;
  }
  if (clave.startsWith("t:")) {
    const g = v.terminaciones.find((x) => x.id === id)?.grupos ?? [];
    return g.length > 0 ? g : null;
  }
  if (clave.startsWith("i:")) {
    const g = v.inventado.find((x) => x.id === id)?.grupo;
    return g != null && Number.isFinite(g) ? [g] : null;
  }
  return null;
}

/**
 * La misma selección en otro reporte: el nudo, hueco, faltante u objeto que
 * no se corta con esos grupos. `tipo` es el prefijo de la clave (`n`, `h`,
 * `f`, `s`).
 */
export function mismaSeleccion(v: Verificacion, tipo: string, grupos: number[]): string | null {
  if (grupos.length === 0) return null;
  if (tipo === "n") {
    const n = mismoNudo(v, grupos);
    return n ? claveNudo(n.id) : null;
  }
  const k = claveGrupos(grupos);
  if (tipo === "m") {
    const a = v.avisosDelModelo.find((x) => claveGrupos(x.grupos) === k);
    return a ? claveAvisoModelo(a.id) : null;
  }
  if (tipo === "h") {
    const h = v.huecos.find((x) => claveGrupos(x.grupos) === k);
    return h ? claveHueco(h.id) : null;
  }
  if (tipo === "f") {
    const f = v.faltantes.find((x) => claveGrupos(x.grupos) === k);
    return f ? claveFaltante(f.id) : null;
  }
  if (tipo === "i") {
    const x = v.inventado.find((e) => claveGrupos([e.grupo]) === k);
    return x ? claveInventado(x.id) : null;
  }
  if (tipo === "e") {
    const e = v.escaleras.find((x) => claveGrupos(x.grupos) === k);
    return e ? claveEscalera(e.id) : null;
  }
  if (tipo === "s") {
    const s = v.noSeCortan.find((x) => claveGrupos(x.grupos) === k);
    return s ? claveNoSeCorta(s.id) : null;
  }
  if (tipo === "t") {
    const t = v.terminaciones.find((x) => claveGrupos(x.grupos) === k);
    return t ? claveTerminacion(t.id) : null;
  }
  return null;
}



const RESULTADOS: ResultadoEfecto[] = ["mejora", "igual", "empeora", "desconocido"];

/**
 * Respuesta de `/verificacion/efectos` (o la clave `efectos` de `/verificacion`).
 * `undefined` si no vino nada con esa forma: backend que no prevé efectos.
 */
export function parseEfectos(raw: unknown): EfectosVerificacion | undefined {
  const r = rec(raw);
  if (!r) return undefined;
  const efectos = new Map<string, EfectoAccion>();
  for (const [id, valor] of Object.entries(rec(r.efectos) ?? {})) {
    const e = rec(valor);
    if (!e) continue;
    const resultado = RESULTADOS.includes(e.resultado as ResultadoEfecto)
      ? (e.resultado as ResultadoEfecto)
      : "desconocido";
    efectos.set(id, {
      resultado,
      esteLugar: e.este_lugar === "resuelto" || e.este_lugar === "sigue" ? e.este_lugar : null,
      texto: str(e.texto),
    });
  }
  return {
    listo: r.listo === true,
    calculadas: num(r.calculadas),
    total: num(r.total),
    efectos,
    sinSesion: r.sin_sesion === true,
  };
}

/**
 * El aviso de `warnings` que dice que hay aberturas que salen cerradas porque
 * el modelo tiene algo dentro del vano (§0.4). Se reconoce por su texto: no
 * viene con un código.
 */
export function esAvisoAberturasCerradas(aviso: string): boolean {
  return /abertura\(s\) salen cerradas/i.test(aviso);
}

/**
 * ¿El backend manda dónde está cada problema? Con `zonas` se pinta el LUGAR y
 * la pieza con su estado propio (§10); sin ellas, la pieza entera como antes.
 */
export function pintaPorZonas(v: Verificacion): boolean {
  for (const u of v.uniones.values()) if (u.zonas.length > 0) return true;
  return false;
}

/**
 * Color de base de una pieza (§10). Con zonas, su estado propio: una losa con
 * 76 uniones y 3 malas ya no sale entera en rojo, el rojo va en la zona. Sin
 * zonas (backend anterior), el estado de siempre.
 */
export function estadoBaseDePieza(
  v: Verificacion,
  etiqueta: string,
  porZonas = pintaPorZonas(v),
): EstadoPieza | null {
  const p = v.piezas.get(etiqueta);
  // §7.16: una escalera sólo se corta si el backend la comprobó entera.
  if (!p) return v.escaleras?.some((e) => e.piezas.includes(etiqueta)) ? "ok" : null;
  if (!porZonas || p.estadoPropio == null) return p.estado;
  // Una pieza sin ninguna unión medida no tiene zona donde pintar el
  // problema: con su estado propio (`ok`) saldría verde sin que nadie haya
  // comprobado nada. Va en gris.
  const sinVerificar = p.estadoUniones === "sin_verificar" || p.estado === "sin_verificar";
  return sinVerificar ? peorEstadoPieza(p.estadoPropio, "sin_verificar") : p.estadoPropio;
}

/** Una zona lista para dibujar: dónde, de qué color y qué nudo abre. */
export interface ZonaParaPintar {
  clave: string;
  pieza: string;
  union: number;
  estado: EstadoVerificacion;
  nudo: number | null;
  normal: Vec3;
  poligono: Vec3[];
}

/**
 * Las zonas de problema de cada pieza (§10): para cada pieza, las zonas de sus
 * `uniones_con_problema` que caen sobre ella, con el color de la unión.
 * `piezas` restringe a las que se ven; `uniones`, a las de un problema abierto.
 */
export function zonasParaPintar(
  v: Verificacion,
  opts: { piezas?: Set<string>; uniones?: Set<number> } = {},
): ZonaParaPintar[] {
  const out: ZonaParaPintar[] = [];
  for (const [etiqueta, p] of v.piezas) {
    if (opts.piezas && !opts.piezas.has(etiqueta)) continue;
    for (const id of p.unionesConProblema) {
      if (opts.uniones && !opts.uniones.has(id)) continue;
      const u = v.uniones.get(id);
      if (!u || u.terminacion) continue;
      u.zonas.forEach((z, i) => {
        if (z.pieza !== etiqueta) return;
        out.push({
          clave: `${id}:${etiqueta}:${i}`,
          pieza: etiqueta,
          union: id,
          estado: u.estado,
          nudo: u.nudo,
          normal: z.normal,
          poligono: z.poligono,
        });
      });
    }
  }
  return out;
}

/** Un error del instructivo sobre una pieza de la plancha (§2.5.2, ENTREGA_FRONT §6.12). */
export interface ErrorEnPlancha {
  /** Clave estable para la UI: `<union>:<grupo>`. */
  clave: string;
  union: number;
  /** Nudo que la contiene: lo que se abre en el 3D. `null` si no tiene. */
  nudo: number | null;
  estado: EstadoVerificacion;
  pieza: string;
  grupo: number;
  tramos: Array<{ a: Vec2; b: Vec2 }>;
  tipoDeTramo: TipoDeTramo | null;
  faltaMm: number | null;
  texto: string;
}

/**
 * Los errores de cada pieza para dibujar sobre la plancha, por id de grupo
 * (la identidad: las etiquetas se renumeran). Una entrada con `tramos` vacío
 * no se dibuja: sólo se lista su texto.
 */
export function erroresEnPlancha(v: Verificacion | null | undefined): Map<number, ErrorEnPlancha[]> {
  const out = new Map<number, ErrorEnPlancha[]>();
  if (!v) return out;
  for (const u of v.uniones.values()) {
    if (!u.enPlancha || u.terminacion) continue;
    for (const e of u.enPlancha) {
      if (!Number.isFinite(e.grupo)) continue;
      const lista = out.get(e.grupo) ?? [];
      lista.push({
        clave: `${u.id}:${e.grupo}`,
        union: u.id,
        nudo: u.nudo,
        estado: u.estado,
        pieza: e.pieza,
        grupo: e.grupo,
        tramos: e.tramos,
        tipoDeTramo: e.tipoDeTramo,
        faltaMm: e.faltaMm,
        texto: e.texto,
      });
      out.set(e.grupo, lista);
    }
  }
  return out;
}

/**
 * §7.5: las sugerencias `mover_borde` de un nudo o un problema (y de sus
 * uniones), como acciones con `aplicar.ediciones_de_borde`: pasan por el mismo
 * botón, el mismo "Recalculando…" y el mismo Deshacer. No son acciones de §3
 * (no tienen efecto previsto) y van después de las del backend.
 */
export function accionesDeMoverBorde(
  v: Verificacion,
  lugar: { moverBorde: MoverBorde[]; uniones: number[] },
): AccionProblema[] {
  const vistas = new Set<string>();
  const todas = [
    ...lugar.moverBorde,
    ...lugar.uniones.flatMap((id) => v.uniones.get(id)?.moverBorde ?? []),
  ];
  return todas
    .filter((m) => {
      const k = m.id || m.etiqueta;
      if (vistas.has(k)) return false;
      vistas.add(k);
      return true;
    })
    .map((m) => ({
      tipo: "mover_borde",
      etiqueta: m.etiqueta,
      id: null,
      aplicar: { ediciones_de_borde: m.ediciones },
      aviso: m.aviso,
      antes: m.antes,
      resultado: m.resultado,
      verificada: m.verificada,
    }));
}
