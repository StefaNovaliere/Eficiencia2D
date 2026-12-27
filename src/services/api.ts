import { PLACA_POR_DEFECTO, placaParaApi, type PlacaMm } from "@/core/placa";
import { decodePackedFaces } from "@/core/packed-faces";
import type { AristaPieza, NestingPanel, NestingResult } from "@/core/sheet-nester";
import {
  esOperacion,
  parseAvisosDeOperaciones,
  parseElementos,
  parseOperacionesIgnoradas,
  type OperacionesProyecto,
} from "@/core/operaciones";
import type { CorreccionDeBorde } from "@/core/correcciones-borde";
export { correccionesParaApi } from "@/core/correcciones-borde";
import { parseBordesDePlancha, type EdicionDeBorde } from "@/core/ediciones-borde";
export { edicionesParaApi } from "@/core/ediciones-borde";
import type {
  Phase1Result,
  UnidadDelArchivo,
  NestingPreviewData,
  InstructivoData,
  ClassificationOverride,
  PlateJoint,
} from "@/core/pipeline";
import type { UserCut } from "@/core/user-cuts";
import { serializeUserCutsForApi } from "@/core/user-cuts";
import type { FlexSpec } from "@/core/flex-bending";
import { serializeFlexForApi } from "@/core/flex-bending";
import type { MarkLine } from "@/core/mark-lines";
import { serializeMarkLinesForApi } from "@/core/mark-lines";
import type { GroupNote } from "@/core/group-notes";
import { serializeGroupNotesForApi } from "@/core/group-notes";
import type { Rib, Column } from "@/core/reinforcements";
import { serializeRibsForApi, serializeColumnsForApi } from "@/core/reinforcements";
import {
  fetchWithApiFallback,
  type ApiFetchOptions,
} from "@/services/api-base";
import {
  parseAssemblyWarnings,
  parseFinalPieces,
  parseNestingPlacements,
  parsePlacementsDeEscaleras,
} from "@/core/final-pieces";
import {
  parseAberturasCerradas,
  parseAcetato,
  parseEfectos,
  parseVerificacion,
  type DecisionPorPar,
  type EfectosVerificacion,
  type Verificacion,
} from "@/core/verificacion";
import { ArregloPerdidoError, IAOcupadaError, parseArregloIA, type ArregloIA, type PasoArregloIA } from "@/core/arreglo-ia";
import { parseApiError } from "@/services/api-errors";
import { exigirVersion } from "@/services/version-servidor";
import { parseSavedState, type ProjectSavedState } from "@/services/project-state";

export type { ApiFetchOptions };

/** Serializa los cortes manuales del usuario al formato snake_case del backend. */
export function userCutsForApi(cuts: UserCut[]): Record<string, unknown>[] {
  return serializeUserCutsForApi(cuts);
}

/** Serializa los specs de flexión (kerf/auxético) al formato snake_case del backend. */
export function flexForApi(specs: FlexSpec[]): Record<string, unknown>[] {
  return serializeFlexForApi(specs);
}

/** Serializa las líneas de marca rojas al formato snake_case del backend. */
export function markLinesForApi(lines: MarkLine[]): Record<string, unknown>[] {
  return serializeMarkLinesForApi(lines);
}

/** Serializa notas de componentes al formato snake_case del backend. */
export function groupNotesForApi(notes: GroupNote[]): Record<string, unknown>[] {
  return serializeGroupNotesForApi(notes);
}

/** Serializa nervios/columnas (refuerzos estructurales) al formato del backend. */
export function ribsForApi(ribs: Rib[]): Record<string, unknown>[] {
  return serializeRibsForApi(ribs);
}
export function columnsForApi(cols: Column[]): Record<string, unknown>[] {
  return serializeColumnsForApi(cols);
}

export async function apiFetch(
  path: string,
  init?: RequestInit,
  options?: ApiFetchOptions,
): Promise<Response> {
  return fetchWithApiFallback(path, init, options);
}

export interface UploadResponse {
  message: string;
  file_id: string;
  proyecto_id?: string;
  id?: string;
  nombre?: string;
  original_filename: string;
  formato?: string;
  tamano_bytes?: number;
  file_size_mb?: number;
  fecha_creacion?: string;
  metadata_impresion?: Record<string, unknown>;
  summary: {
    walls: number;
    floors: number;
    discards: number;
    total_groups: number;
    total_faces?: number;
    total_joints?: number;
  };
  topology: Phase1Result;
  preview_obj: string;
  timing?: Record<string, unknown>;
  /** Estado UI guardado en R2 (respuesta de `/open`). */
  saved_state?: ProjectSavedState | null;
  estado_actualizado_at?: string | null;
}

// Helper to convert snake_case keys to camelCase for the frontend TS interfaces
function toCamelCase(obj: any): any {
  if (Array.isArray(obj)) {
    return obj.map(v => toCamelCase(v));
  }
  if (obj !== null && typeof obj === "object" && obj.constructor === Object) {
    return Object.keys(obj).reduce((result, key) => {
      const camelKey = key.replace(/_([a-z])/g, (g) => g[1].toUpperCase());
      result[camelKey] = toCamelCase(obj[key]);
      return result;
    }, {} as any);
  }
  return obj;
}

/**
 * Mapea la topología cruda del backend (`/api/upload` o `/api/recompute`) al
 * `Phase1Result` que consume la UI: decodifica la geometría empaquetada y
 * cameliza el resto de las claves. El backend es dueño de la geometría; acá
 * sólo desempaquetamos y renombramos.
 */
function mapTopology(topo: any, originalFilename?: string): Phase1Result {
  // Extraer geometría empaquetada antes de camelizar (evita renombrar coords_b64).
  const facesPacked = topo.faces_packed;
  const rawFacesPacked = topo.raw_faces_packed;
  delete topo.faces_packed;
  delete topo.raw_faces_packed;

  const camel = toCamelCase(topo);
  camel.faces = facesPacked ? decodePackedFaces(facesPacked) : [];
  camel.rawFaces = rawFacesPacked ? decodePackedFaces(rawFacesPacked) : [];
  camel.appliedAxis ??= "Y";
  camel.preSplitFaceCount ??= camel.rawFaces.length || camel.faces.length;
  camel.stem ??= originalFilename?.replace(/\.[^.]+$/, "") ?? "";
  camel.warnings ??= [];
  camel.suggestedMerges ??= [];

  return camel as Phase1Result;
}

/** Normaliza la respuesta de `/api/upload` o `/api/users/me/projects`. */
export function normalizeUploadResponse(data: Record<string, unknown>): UploadResponse {
  const savedId = data.proyecto_id ?? data.id;
  if (savedId != null && savedId !== "") {
    const id = String(savedId);
    data.proyecto_id = id;
    data.id = id;
    data.file_id = id;
  } else if (data.file_id != null && data.file_id !== "") {
    data.file_id = String(data.file_id);
  }

  const filename = String(data.original_filename ?? data.nombre ?? "");
  if (data.original_filename == null && filename) {
    data.original_filename = filename;
  }

  if (data.topology) {
    data.topology = mapTopology(data.topology, filename || undefined);
  }

  if (data.saved_state != null) {
    data.saved_state = parseSavedState(data.saved_state);
  }
  if (data.estado_actualizado_at != null && data.estado_actualizado_at !== "") {
    data.estado_actualizado_at = String(data.estado_actualizado_at);
  }

  return data as unknown as UploadResponse;
}

export interface SplitOperation {
  group_id: number;
  mode: "components" | "panels";
}

/**
 * Referencia al modelo en endpoints del pipeline.
 * Con JWT → `proyecto_id` (proyecto guardado). Sin auth → `file_id` temporal de /upload.
 */
export type PipelineModelRef =
  | { proyecto_id: string; file_id?: never }
  | { file_id: string; proyecto_id?: never };

/** Convierte payload interno al JSON que espera el backend. */
export function toWirePipelinePayload(
  payload: Record<string, unknown>,
  token?: string | null,
): Record<string, unknown> {
  const modelId = String(payload.proyecto_id ?? payload.file_id ?? "");
  if (!modelId) {
    throw new Error("Falta identificador del modelo (file_id / proyecto_id)");
  }

  const { file_id, proyecto_id, overrides, wall_wall_decisions, ...rest } = payload;
  const ref: PipelineModelRef = token
    ? { proyecto_id: modelId }
    : { file_id: modelId };

  const wire: Record<string, unknown> = { ...rest, ...ref };

  if (overrides != null && typeof overrides === "object") {
    wire.overrides = Object.fromEntries(
      Object.entries(overrides as Record<string, unknown>).map(([k, v]) => [String(k), v]),
    );
  }
  if (wall_wall_decisions != null && typeof wall_wall_decisions === "object") {
    wire.wall_wall_decisions = Object.fromEntries(
      Object.entries(wall_wall_decisions as Record<string, unknown>).map(([k, v]) => [
        String(k),
        v,
      ]),
    );
  }

  return wire;
}

/** Omite arrays/objetos vacíos que pueden romper el backend en nesting/generate. */
function compactOptionalPipelineFields(
  wire: Record<string, unknown>,
): Record<string, unknown> {
  const out = { ...wire };

  for (const key of ["user_cuts", "marks", "merges", "splits", "wall_wall_decisions_by_pair"] as const) {
    const val = out[key];
    if (Array.isArray(val) && val.length === 0) {
      delete out[key];
    }
  }

  for (const key of ["overrides", "wall_wall_decisions"] as const) {
    const val = out[key];
    if (val && typeof val === "object" && Object.keys(val as object).length === 0) {
      delete out[key];
    }
  }

  return out;
}

function serializePipelineBody(
  payload: Record<string, unknown>,
  token?: string | null,
): string {
  const wire = compactOptionalPipelineFields(toWirePipelinePayload(payload, token));
  return JSON.stringify(wire, (_k, v) => (v === undefined ? undefined : v));
}

/** Nombre de archivo original para payloads del pipeline. */
export function resolveOriginalFilename(
  projectFileName: string | null | undefined,
  phase1Stem: string | undefined,
  fallback = "model.obj",
): string {
  if (projectFileName?.trim()) return projectFileName.trim();
  if (phase1Stem?.trim()) {
    const stem = phase1Stem.trim();
    return /\.(obj|stl)$/i.test(stem) ? stem : `${stem}.obj`;
  }
  return fallback;
}

/** Payload para `POST /api/recompute` (re-deriva la topología en el backend). */
export interface RecomputePayload {
  /** ID interno — se serializa como `proyecto_id` o `file_id` según auth. */
  file_id: string;
  original_filename: string;
  axis: "Y" | "Z";
  min_area_m2: number;
  merges: number[][];
  splits: SplitOperation[];
  /**
   * Recategorizaciones del usuario (`{ groupId: categoría }`). El backend arma
   * `placements` y `assembly_steps` — o sea el instructivo y las etiquetas de
   * pieza — con la categoría EFECTIVA, así que sin esto lo descartado sigue
   * apareciendo y lo rescatado nunca aparece. Opcional: si no viaja, el
   * backend cae a la clasificación automática.
   */
  overrides?: Record<number, string>;
  /**
   * Escala a la que se va a cortar. Sin esto el backend devuelve la proyección
   * cruda del modelo: los recortes de encaje valen 3 mm de MDF siempre, y esos
   * 3 mm son 6 cm de edificio a 1:20 y 60 cm a 1:200. Un instructivo fiel no
   * puede ser independiente de la escala.
   */
  scale_denom?: number;
  /** Quién cede en cada junta pared-pared; sin esto los recortes elegidos no se ven. */
  wall_wall_decisions?: Record<number, number>;  /**
   * Quién cede, identificado por los dos grupos de la junta. Sobrevive a las
   * fusiones, divisiones y cambios de escala que corren el índice; si llegan
   * las dos formas para la misma unión, el backend usa ésta.
   */
  wall_wall_decisions_by_pair?: DecisionPorPar[];
  /** §7.1 / §6.20: sólo `false` ("Cerrar las aberturas"); sin el campo salen abiertas. */
  vanos_abiertos?: boolean;
  /** §7.11: espesor de la placa. Sin el campo, 3 mm. */
  espesor_placa_mm?: PlacaMm;
  /** §7.16: sólo `false` ("No cortar las escaleras"); sin el campo se cortan. */
  cortar_escaleras?: boolean;
}

/** `[{ groupId, newCategory }]` → `{ groupId: categoría }` para el backend. */
export function overridesToRecord(
  overrides: { groupId: number; newCategory: string }[],
): Record<number, string> {
  const out: Record<number, string> = {};
  for (const o of overrides) out[o.groupId] = o.newCategory;
  return out;
}

/**
 * Firma de las categorías efectivas de un proyecto.
 *
 * El backend numera las etiquetas de pieza (A1/A2 paredes, B1/B2 pisos)
 * recorriendo los grupos NO descartados, así que recategorizar corre la
 * numeración de todo lo que sigue. Comparar firmas dice cuándo las etiquetas
 * que tiene el front quedaron viejas respecto de las que saldrán en la plancha.
 *
 * No depende del orden: la lista de overrides puede reordenarse sin que cambie
 * nada real, y cada refresco de más cuesta un recompute entero.
 */
export function categorySignature(overrides: Record<number, string>): string {
  return Object.entries(overrides)
    .map(([groupId, category]) => `${groupId}:${category}`)
    .sort()
    .join("|");
}

/**
 * Firma de todo lo que hace fiel a la topología: las categorías efectivas, la
 * escala y quién cede en cada junta. La escala entra porque los recortes de
 * encaje valen 3 mm de MDF y eso son 6 cm de edificio a 1:20 y 60 cm a 1:200,
 * así que cambiarla cambia las medidas de las piezas.
 */
export function topologySignature(input: {
  overrides: Record<number, string>;
  scaleDenom: number;
  wallWallDecisions: Record<number, number>;
  /** §7.1: con las aberturas cerradas las piezas son otras (el vidrio va con el muro). */
  vanosAbiertos?: boolean;
  /** §7.11: con otra placa los recortes son otros. */
  placaMm: PlacaMm;
  /** §7.16: sin las escaleras cortadas hay otras piezas. */
  cortarEscaleras?: boolean;
}): string {
  const juntas = Object.entries(input.wallWallDecisions)
    .map(([joint, groupId]) => `${joint}>${groupId}`)
    .sort()
    .join(",");
  const placa = input.placaMm === PLACA_POR_DEFECTO ? "" : `#${input.placaMm}mm`;
  const firma = `${categorySignature(input.overrides)}#${input.scaleDenom}#${juntas}${placa}`;
  const conEscaleras = input.cortarEscaleras === false ? `${firma}#sinescaleras` : firma;
  return input.vanosAbiertos === false ? `${conEscaleras}#cerradas` : conEscaleras;
}

/**
 * ¿Hay que volver a pedir la topología?
 *
 * La de `/upload` no lleva escala, así que sus `placements` son los del modelo
 * crudo: las medidas del instructivo no son las de las piezas que se cortan.
 * Dar por buena la topología inicial sólo porque nadie tocó nada dejaba el
 * instructivo en crudo para siempre.
 *
 * `lastRequestedSignature` es la última firma para la que YA se pidió: si
 * coincide no se reintenta, aunque el backend no haya devuelto
 * `placements_fieles` (un backend viejo si no dejaría el front pidiendo en
 * bucle).
 */
export function needsTopologyRefresh(input: {
  placementsFieles: boolean | undefined;
  currentSignature: string;
  lastRequestedSignature: string | null;
}): boolean {
  if (input.lastRequestedSignature === null) {
    return input.placementsFieles !== true;
  }
  return input.lastRequestedSignature !== input.currentSignature;
}

/** Estado del proyecto del que sale un recompute. */
export interface RecomputeBase {
  fileId: string;
  originalFilename: string;
  axis: "Y" | "Z";
  minAreaM2: number;
  merges: number[][];
  splits: SplitOperation[];
  overrides: Record<number, string>;
  scaleDenom: number;
  wallWallDecisions: Record<number, number>;
  /** Las mismas decisiones expresadas por par de grupos (ver `decisionesPorPar`). */
  wallWallDecisionsByPair?: DecisionPorPar[];
  /** §7.1: `false` = "Cerrar las aberturas". Sin el campo, abiertas. */
  vanosAbiertos?: boolean;
  placaMm: PlacaMm;
  /** §7.16: `false` = no cortar las escaleras. */
  cortarEscaleras?: boolean;
}

/**
 * Arma el payload de `/recompute` con el estado actual más el cambio puntual.
 *
 * `next` PISA al estado base campo por campo, incluido `overrides`. Eso importa
 * para girar el eje y cambiar el área mínima: ahí los grupos se re-derivan y
 * las recategorizaciones viejas dejan de aplicar, así que quien llama manda
 * `overrides: {}`. No alcanza con limpiar el estado antes, porque `setState` es
 * asincrónico y el valor viejo sigue vivo en ese render.
 */
export function buildRecomputePayload(
  base: RecomputeBase,
  next: Partial<
    Pick<
      RecomputePayload,
      | "axis"
      | "min_area_m2"
      | "merges"
      | "splits"
      | "overrides"
      | "scale_denom"
      | "wall_wall_decisions"
    >
  > = {},
): RecomputePayload {
  return {
    file_id: base.fileId,
    original_filename: base.originalFilename,
    axis: next.axis ?? base.axis,
    min_area_m2: next.min_area_m2 ?? base.minAreaM2,
    merges: next.merges ?? base.merges,
    splits: next.splits ?? base.splits,
    overrides: next.overrides ?? base.overrides,
    scale_denom: next.scale_denom ?? base.scaleDenom,
    wall_wall_decisions: next.wall_wall_decisions ?? base.wallWallDecisions,
    // Si quien llama cambia las decisiones por índice, las por par de la base
    // ya no las describen: no se mandan para no pisar las nuevas.
    ...(next.wall_wall_decisions === undefined && base.wallWallDecisionsByPair
      ? { wall_wall_decisions_by_pair: base.wallWallDecisionsByPair }
      : {}),
    // §6.20: `/recompute` también recibe las aberturas, para que el visor arme
    // las mismas piezas que el instructivo. Abiertas es el valor por defecto.
    ...(base.vanosAbiertos === false ? { vanos_abiertos: false } : {}),
    ...placaParaApi(base.placaMm),
    ...(base.cortarEscaleras === false ? { cortar_escaleras: false } : {}),
  };
}

/** Payload para `POST /api/nesting-preview`. */
export interface NestingPreviewPayload {
  file_id: string;
  original_filename?: string;
  axis: "Y" | "Z";
  min_area_m2: number;
  merges: number[][];
  splits: SplitOperation[];
  overrides: Record<number, string>;
  wall_wall_decisions: Record<number, number>;
  /**
   * Quién cede, identificado por los dos grupos de la junta. Sobrevive a las
   * fusiones, divisiones y cambios de escala que corren el índice; si llegan
   * las dos formas para la misma unión, el backend usa ésta.
   */
  wall_wall_decisions_by_pair?: DecisionPorPar[];
  marks: number[];
  sheet_config: {
    width_m: number;
    height_m: number;
    gap_m: number;
  };
  scale_denom: number;
  /** Tamaño de papel del PDF. En modo cartón (`page_mode = one_per_sheet`) el
   *  backend deriva la plancha de este papel, así que afecta el preview. */
  paper?: string;
  /** Paginación del PDF. En `one_per_sheet` la plancha = papel − margen
   *  (auto-orientada); en `single_page` se usa `sheet_config` tal cual. */
  page_mode?: "one_per_sheet" | "single_page";
  /** Anida paredes y pisos en las MISMAS planchas (default false). Con `true`,
   *  `wall_nesting` trae todas las piezas y `floor_nesting.sheets` viene vacío. */
  combine_sheets?: boolean;
  /** Cortes manuales del usuario (panel-local, metros). Para previsualizar las
   *  planchas con los recortes aplicados. */
  user_cuts?: Record<string, unknown>[];
  /** Specs de flexión por grupo (kerf/auxético). Ver CONTRATO_kerf_auxetico.md. */
  flex?: Record<string, unknown>[];
  /** Líneas de marca rojas (polilíneas UV por grupo) a grabar. Ver CONTRATO_mark_lines_backend.md. */
  mark_lines?: Record<string, unknown>[];
  /** Refuerzos estructurales (nervios/columnas). Ver CONTRATO_nervios_columnas_backend.md. */
  ribs?: Record<string, unknown>[];
  columns?: Record<string, unknown>[];
  /**
   * §7.1: sin el campo (o `true`) las aberturas salen abiertas y lo que hay en
   * el vano va en acetato. Se manda sólo `false`: "Cerrar las aberturas".
   */
  vanos_abiertos?: boolean;
  /** §7.11: espesor de la placa. Sin el campo, 3 mm. */
  espesor_placa_mm?: PlacaMm;
  /** §7.16: sólo `false` ("No cortar las escaleras"); sin el campo se cortan. */
  cortar_escaleras?: boolean;
  /** §7.2: con qué cara de su muro va cada placa. Se manda sólo si hay alguna. */
  caras?: Record<number, "exterior" | "interior">;
  /** §7.3: cortar / marcar / omitir cada elemento. Se manda sólo si hay alguna. */
  operaciones?: OperacionesProyecto;
  /** §7.4: correcciones de borde del estado. Se manda sólo si hay alguna. */
  correcciones_de_borde?: CorreccionDeBorde[];
  /** §7.5: bordes corridos a mano. Se manda sólo si hay alguno. */
  ediciones_de_borde?: EdicionDeBorde[];
}

/**
 * `operaciones` (§7.3) tal como van en `/nesting-preview` y `/generate`: sólo
 * si hay alguna decisión. También va a `/verificacion` y `/verificacion/efectos`
 * (§6.13): una ranura o un contorno sin cortar son un problema del armado.
 */
export function operacionesParaApi(
  operaciones: OperacionesProyecto,
): Pick<NestingPreviewPayload, "operaciones"> {
  return Object.keys(operaciones).length > 0 ? { operaciones } : {};
}

/**
 * Las preferencias del §7 tal como van en un pedido: sólo si cambian algo.
 * Sin ellas el pedido es el de siempre, y el backend lo reconoce como el mismo
 * estado (responde de memoria).
 */
export function opcionesDeArmado(
  vanosAbiertos: boolean,
  caras: Record<number, "exterior" | "interior">,
  placaMm: PlacaMm,
  cortarEscaleras: boolean,
): Pick<NestingPreviewPayload, "vanos_abiertos" | "caras" | "espesor_placa_mm" | "cortar_escaleras"> {
  return {
    // §6.20: abiertas es el valor por defecto; sólo se avisa si se cerraron.
    ...(vanosAbiertos ? {} : { vanos_abiertos: false }),
    ...placaParaApi(placaMm),
    ...(cortarEscaleras ? {} : { cortar_escaleras: false }),
    ...(Object.keys(caras).length > 0 ? { caras } : {}),
  };
}

export interface GenerateRequestPayload {
  file_id: string;
  original_filename: string;
  axis?: "Y" | "Z";
  scale_denom?: number;
  paper?: string;
  /** Paginación del PDF de planchas: una plancha por página o todas en una. */
  page_mode?: "one_per_sheet" | "single_page";
  /** Anida paredes y pisos en las MISMAS planchas (default false). Los archivos
   *  salen como `*_Piezas_corte.*` en vez de `*_Paredes_*` + `*_Pisos_*`. */
  combine_sheets?: boolean;
  min_area_m2?: number;
  sheet_config?: {
    width_m: number;
    height_m: number;
    gap_m: number;
  };
  overrides?: Record<number, string>;
  wall_wall_decisions?: Record<number, number>;
  /**
   * Quién cede, identificado por los dos grupos de la junta. Sobrevive a las
   * fusiones, divisiones y cambios de escala que corren el índice; si llegan
   * las dos formas para la misma unión, el backend usa ésta.
   */
  wall_wall_decisions_by_pair?: DecisionPorPar[];
  merges?: number[][];
  /** Group splits recorded in Review (replayed by the backend). */
  splits?: SplitOperation[];
  /** GeometryGroup ids whose openings (inner-ring holes) must be engraved
   *  (red, MARK_VECTOR / ACI 1) instead of cut. */
  marks?: number[];
  /**
   * Si el veredicto es `no_arma`, el backend NO genera y responde 409 con el
   * reporte (`EnsambleNoArmaError`). Ver CONTRATO_verificacion.md §5.
   */
  bloquear_si_no_arma?: boolean;
  /** Generar igual aunque no arme: la segunda salida del 409. */
  forzar?: boolean;
  /** §7.1: con las aberturas abiertas (por defecto), `/generate` agrega los archivos `Acetato_*`. */
  vanos_abiertos?: boolean;
  /** §7.11: espesor de la placa. Sin el campo, 3 mm. */
  espesor_placa_mm?: PlacaMm;
  /** §7.16: sólo `false` ("No cortar las escaleras"); sin el campo se cortan. */
  cortar_escaleras?: boolean;
  /** §7.2: con qué cara de su muro va cada placa. */
  caras?: Record<number, "exterior" | "interior">;
  /** §7.3: cortar / marcar / omitir cada elemento. */
  operaciones?: OperacionesProyecto;
  /** §7.4: correcciones de borde del estado. Se manda sólo si hay alguna. */
  correcciones_de_borde?: CorreccionDeBorde[];
  /** §7.5: bordes corridos a mano. El DXF sale con la pieza editada. */
  ediciones_de_borde?: EdicionDeBorde[];
  /** Recortes manuales del usuario (panel-local, metros). Campo reservado: la
   *  herramienta de corte se re-implementará contra el backend. */
  user_cuts?: Record<string, unknown>[];
  /** Specs de flexión por grupo (kerf/auxético). Ver CONTRATO_kerf_auxetico.md. */
  flex?: Record<string, unknown>[];
  /** Líneas de marca rojas (polilíneas UV por grupo) a grabar. Ver CONTRATO_mark_lines_backend.md. */
  mark_lines?: Record<string, unknown>[];
  /** Refuerzos estructurales (nervios/columnas). Ver CONTRATO_nervios_columnas_backend.md. */
  ribs?: Record<string, unknown>[];
  columns?: Record<string, unknown>[];
}

export interface GenerateResponse {
  message: string;
  generated_files: string[];
  zip_base64?: string;
  zip_filename?: string;
  timing?: Record<string, unknown>;
}

export function base64ToBlob(base64: string, mime = "application/zip"): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

/**
 * Sube un modelo al backend.
 * Sin sesión: `POST /api/upload` (temporal).
 * Con JWT: `POST /api/users/me/projects` (R2 + PostgreSQL).
 */
/**
 * El archivo se leyó y no se procesó: tiene algo que conviene corregir (contrato §7.20) o no se sabe cuál es la
 * vertical y hay que elegir una de las dos posiciones (§7.18). La persona decide cómo sigue.
 */
export class RevisarArchivoError extends Error {
  constructor(
    public readonly avisos: import("@/core/pipeline").AvisoDeSubida[],
    public readonly posiciones: import("@/core/pipeline").PosicionDelEdificio[] = [],
  ) {
    super(avisos.map((a) => a.titulo).join(". ") || "Hay que elegir cómo va parado el edificio");
    this.name = "RevisarArchivoError";
  }
}

export function lanzarSiHayQueRevisar(data: Record<string, unknown>): void {
  if (data.revisar_archivo === true && Array.isArray(data.avisos_de_subida)) {
    throw new RevisarArchivoError(
      data.avisos_de_subida as import("@/core/pipeline").AvisoDeSubida[],
      Array.isArray(data.posiciones) ? (data.posiciones as import("@/core/pipeline").PosicionDelEdificio[]) : [],
    );
  }
}

/** `avisarAntes`: si hay algo para contestar antes, tira `RevisarArchivoError` sin procesarlo. `eje`: la posición que eligió. */
export async function uploadModelFile(
  file: File,
  token?: string | null,
  nombre?: string,
  avisarAntes = false,
  eje?: "Y" | "Z" | null,
): Promise<UploadResponse> {
  if (token) {
    const { createUserProject } = await import("@/services/projects");
    return createUserProject(token, file, nombre, avisarAntes, eje);
  }

  const formData = new FormData();
  formData.append("file", file);
  if (avisarAntes) formData.append("avisar_antes", "true");
  if (eje) formData.append("eje", eje);

  const res = await apiFetch("/api/upload", {
    method: "POST",
    body: formData,
  });

  if (!res.ok) {
    await parseApiError(res, `Error del servidor: ${res.statusText}`);
  }

  const data = await res.json();
  lanzarSiHayQueRevisar(data);
  return normalizeUploadResponse(data);
}

/** Vuelve a leer el modelo ya subido en la unidad que eligió la persona (contrato §7.17). */
export async function elegirUnidad(
  payload: { file_id: string; original_filename: string; unidad: string },
  token?: string | null,
): Promise<UploadResponse> {
  return normalizeUploadResponse(await pedirUnidad(payload, token));
}

/** La persona dijo que mide lo que ya se había leído: queda anotado y no se vuelve a bajar el modelo. */
export async function confirmarUnidad(
  payload: { file_id: string; original_filename: string; unidad: string },
  token?: string | null,
): Promise<UnidadDelArchivo | null> {
  const r = await pedirUnidad({ ...payload, sin_geometria_si_es_igual: true }, token);
  const unidad = r.unidad ?? (r.topology as Record<string, unknown> | undefined)?.unidad;
  return unidad ? (toCamelCase(unidad) as UnidadDelArchivo) : null;
}

async function pedirUnidad(payload: Record<string, unknown>, token?: string | null): Promise<Record<string, unknown>> {
  const res = await apiFetch(
    "/api/unidad",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(toWirePipelinePayload(payload, token)),
    },
    token ? { token } : undefined,
  );
  if (!res.ok) {
    await parseApiError(res, `No se pudo cambiar la medida: ${res.statusText}`);
  }
  return res.json();
}

/**
 * Re-deriva la topología en el backend tras una edición geométrica (cambio de
 * eje, área mínima, fusión o división). El backend es la fuente de verdad: el
 * front reemplaza su `phase1Result` con lo que devuelve esta llamada.
 */
export async function recomputeTopology(
  payload: RecomputePayload,
  token?: string | null,
): Promise<Phase1Result> {
  const res = await apiFetch(
    "/api/recompute",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: serializePipelineBody(payload as unknown as Record<string, unknown>, token),
    },
    token ? { token } : undefined,
  );

  if (!res.ok) {
    await parseApiError(res, `Error al recalcular: ${res.statusText}`);
  }

  const data = await res.json();
  const topo = data.topology ?? data;
  return mapTopology(topo);
}

/**
 * Lo que `/nesting-preview` y `/verificacion` devuelven IGUAL para el mismo
 * cuerpo: el set de corte, el reporte, los grupos absorbidos y los avisos.
 * Parseado a mano: el camelizado genérico tocaría también las claves de
 * `aplicar`, que hay que devolverle al backend tal cual llegaron.
 */
function camposDelCorte(
  raw: Record<string, unknown>,
): Pick<
  NestingPreviewData,
  | "nestingPlacements"
  | "verificacion"
  | "absorbedGroups"
  | "warnings"
  | "acetato"
  | "aberturasCerradas"
  | "operacionesIgnoradas"
  | "avisosDeOperaciones"
> {
  const nestingPlacements = parseNestingPlacements(raw.placements);
  // §7.16: las piezas de escalera, con ids negativos (no son grupos del modelo).
  for (const [k, pl] of parsePlacementsDeEscaleras(raw.escaleras_placements)) nestingPlacements.set(k, pl);
  const absorbedGroups = new Map<number, number>();
  for (const [k, v] of Object.entries((raw.absorbed_groups ?? {}) as Record<string, unknown>)) {
    const absorbido = Number(k);
    const dueño = Number(v);
    if (Number.isFinite(absorbido) && Number.isFinite(dueño)) {
      absorbedGroups.set(absorbido, dueño);
    }
  }
  return {
    nestingPlacements: nestingPlacements.size > 0 ? nestingPlacements : undefined,
    verificacion: parseVerificacion(raw.verificacion),
    absorbedGroups: absorbedGroups.size > 0 ? absorbedGroups : undefined,
    warnings: Array.isArray(raw.warnings)
      ? raw.warnings.filter((w: unknown): w is string => typeof w === "string")
      : undefined,
    acetato: parseAcetato(raw.acetato),
    aberturasCerradas: parseAberturasCerradas(raw.aberturas_cerradas),
    operacionesIgnoradas: parseOperacionesIgnoradas(raw.operaciones_ignoradas),
    avisosDeOperaciones: parseAvisosDeOperaciones(raw.avisos_de_operaciones),
  };
}

/**
 * Las piezas de cada plancha, con sus elementos y sus aristas validados
 * (§7.3). El camelizado no valida: una operación desconocida no puede pasar
 * como si fuera "cortar".
 */
function piezasDeLaPlancha(n: NestingResult | undefined): NestingResult | undefined {
  if (!n) return n;
  const pieza = (p: NestingPanel): NestingPanel => {
    const arista = (e: AristaPieza): AristaPieza => ({
      ...e,
      elemento: typeof e.elemento === "string" ? e.elemento : null,
      operacion: esOperacion(e.operacion) ? e.operacion : undefined,
    });
    const g = Number(p.groupId);
    return {
      ...p,
      edges: (p.edges ?? []).map(arista),
      markSegments: Array.isArray(p.markSegments) ? p.markSegments.map(arista) : undefined,
      groupId: p.groupId == null || !Number.isFinite(g) ? null : g,
      elementos: parseElementos(p.elementos),
      bordes: parseBordesDePlancha(p.bordes),
    };
  };
  return {
    ...n,
    sheets: (n.sheets ?? []).map((s) => ({
      ...s,
      panels: (s.panels ?? []).map((pp) => ({ ...pp, panel: pieza(pp.panel) })),
    })),
    unplaced: (n.unplaced ?? []).map(pieza),
  };
}

/**
 * Compara el estado de revisión enviado con lo que el backend dice haber
 * recibido (`servidor.recibido`, CONTRATO_verificacion §0.3). Devuelve qué llegó
 * de menos; vacío si coincide o si el backend no informa.
 */
export function estadoNoRecibido(
  payload: Pick<
    NestingPreviewPayload,
    "overrides" | "merges" | "wall_wall_decisions" | "wall_wall_decisions_by_pair" | "operaciones"
  >,
  servidor: unknown,
): string[] {
  const recibido = (servidor as { recibido?: Record<string, unknown> } | null | undefined)
    ?.recibido;
  if (!recibido || typeof recibido !== "object") return [];
  const enviado = {
    overrides: Object.keys(payload.overrides ?? {}).length,
    merges: (payload.merges ?? []).length,
    decisiones:
      Object.keys(payload.wall_wall_decisions ?? {}).length +
      (payload.wall_wall_decisions_by_pair ?? []).length,
    // Elementos con decisión (§7.3).
    operaciones: Object.values(payload.operaciones ?? {}).reduce((n, g) => n + Object.keys(g).length, 0),
  };
  const out: string[] = [];
  for (const [clave, n] of Object.entries(enviado)) {
    const llego = Number(recibido[clave]);
    if (Number.isFinite(llego) && llego < n) out.push(`${clave}: enviados ${n}, recibidos ${llego}`);
  }
  return out;
}

/**
 * Reporte y piezas recortadas para el instructivo (`POST /api/verificacion`,
 * CONTRATO_verificacion §0). Mismo cuerpo que `/nesting-preview`; no calcula
 * planchas ni devuelve las caras del modelo, así que es lo que se pide al
 * abrir el instructivo y después de cada acción.
 *
 * Un backend que todavía no tiene el endpoint (404/405) se atiende con
 * `/nesting-preview`, que trae lo mismo y más: más lento, pero funciona.
 */
export async function fetchVerificacion(
  payload: NestingPreviewPayload,
  token?: string | null,
): Promise<InstructivoData> {
  const res = await apiFetch(
    "/api/verificacion",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: serializePipelineBody(payload as unknown as Record<string, unknown>, token),
    },
    token ? { token } : undefined,
  );
  if (res.status === 404 || res.status === 405) {
    return fetchNestingPreview(payload, token);
  }
  if (!res.ok) {
    await parseApiError(res, `Error al verificar: ${res.statusText}`);
  }
  const raw = (await res.json()) as Record<string, unknown>;
  const faltantes = estadoNoRecibido(payload, raw.servidor);
  if (faltantes.length > 0) {
    // §0.3: el instructivo sólo refleja lo que el pedido lleva. Si el backend
    // cuenta menos de lo que se mandó, algo se perdió en el camino.
    console.warn("[verificación] el backend recibió menos estado del que se envió:", faltantes);
  }
  const plateJoints = Array.isArray(raw.plate_joints)
    ? (toCamelCase(raw.plate_joints) as PlateJoint[])
    : undefined;
  return {
    ...camposDelCorte(raw),
    plateJoints,
    // Siempre definido acá: `undefined` queda para el backend que no prevé.
    efectos: parseEfectos(raw.efectos) ?? {
      listo: true,
      calculadas: 0,
      total: 0,
      efectos: new Map(),
      sinSesion: false,
    },
  };
}

/**
 * Efecto previsto de cada acción del estado enviado (`POST
 * /api/verificacion/efectos`, §3.2). No calcula nada: informa lo que el backend
 * lleva hecho en segundo plano. Mismo cuerpo que `/verificacion`.
 */
export async function fetchEfectosVerificacion(
  payload: NestingPreviewPayload,
  token?: string | null,
): Promise<EfectosVerificacion> {
  const res = await apiFetch(
    "/api/verificacion/efectos",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: serializePipelineBody(payload as unknown as Record<string, unknown>, token),
    },
    token ? { token } : undefined,
  );
  if (!res.ok) {
    await parseApiError(res, `Error al consultar los efectos: ${res.statusText}`);
  }
  const efectos = parseEfectos(await res.json());
  if (!efectos) throw new Error("Respuesta de efectos con forma inesperada.");
  return efectos;
}

/** ¿El backend ofrece el arreglo con IA? (CONTRATO §7.15). */
/** `null`: el backend no contestó (reiniciándose, ocupado); no quiere decir que esté apagada. */
export async function fetchEstadoIA(token?: string | null): Promise<boolean | null> {
  try {
    const res = await apiFetch("/api/ia/estado");
    if (!res.ok) return res.status >= 500 ? null : false;
    const o = (await res.json()) as { activa?: unknown; requiere_sesion?: unknown };
    return o.activa === true && (o.requiere_sesion === false || Boolean(token));
  } catch {
    return null;
  }
}

async function pedirArreglo(ruta: string, init: RequestInit, token?: string | null): Promise<ArregloIA> {
  const res = await apiFetch(`/api/ia/arreglos${ruta}`, init, token ? { token } : undefined);
  if (res.status === 409) throw new IAOcupadaError();
  if (res.status === 404 && ruta.startsWith("/")) throw new ArregloPerdidoError("Ese arreglo ya no está. Empezá otro.");
  if (!res.ok) await parseApiError(res, "No se pudo usar la IA");
  return parseArregloIA(await res.json());
}

/** Empieza un arreglo con el estado actual. Mismo cuerpo que `/verificacion`. */
export function empezarArregloIA(payload: NestingPreviewPayload, paso: PasoArregloIA, token?: string | null): Promise<ArregloIA> {
  return pedirArreglo(
    `?paso=${paso}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: serializePipelineBody(payload as unknown as Record<string, unknown>, token),
    },
    token,
  );
}

export function verArregloIA(id: string, token?: string | null): Promise<ArregloIA> {
  return pedirArreglo(`/${encodeURIComponent(id)}`, { method: "GET" }, token);
}

export function cancelarArregloIA(id: string, token?: string | null): Promise<ArregloIA> {
  return pedirArreglo(`/${encodeURIComponent(id)}/cancelar`, { method: "POST" }, token);
}

/** Pide al backend el layout de planchas (nesting) para previsualizar. */
export async function fetchNestingPreview(
  payload: NestingPreviewPayload,
  token?: string | null,
): Promise<NestingPreviewData> {
  const attempts: NestingPreviewPayload[] = [
    // El payload COMPLETO va primero: `paper`/`page_mode` definen la plancha
    // efectiva (modo cartón), así que omitirlos hacía que cambiar el papel no se
    // reflejara nunca en el preview. Los intentos degradados quedan sólo como
    // fallback para backends viejos que fallaban al desempaquetar esos campos.
    payload,
    { ...payload, paper: undefined, page_mode: undefined },
    { ...payload, paper: undefined, page_mode: undefined, user_cuts: undefined },
    {
      ...payload,
      paper: undefined,
      page_mode: undefined,
      user_cuts: undefined,
      original_filename: undefined,
    },
  ];

  let lastDetail: string | undefined;

  for (let i = 0; i < attempts.length; i++) {
    const body = attempts[i];
    const res = await apiFetch(
      "/api/nesting-preview",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: serializePipelineBody(body as unknown as Record<string, unknown>, token),
      },
      token ? { token } : undefined,
    );

    if (res.ok) {
      const raw = await res.json();
      const data = toCamelCase(raw) as NestingPreviewData;
      // El camelizado no valida: las piezas y los avisos se parsean aparte para
      // que una coordenada inválida no meta NaN en la escena 3D.
      const finalPieces = parseFinalPieces(data.finalPieces ?? raw.final_pieces);
      const assemblyWarnings = parseAssemblyWarnings(
        data.assemblyWarnings ?? raw.assembly_warnings,
      );
      return {
        ...data,
        wallNesting: piezasDeLaPlancha(data.wallNesting) ?? data.wallNesting,
        floorNesting: piezasDeLaPlancha(data.floorNesting) ?? data.floorNesting,
        escalerasNesting: piezasDeLaPlancha(data.escalerasNesting ?? undefined) ?? null,
        ...(finalPieces.length > 0 ? { finalPieces } : { finalPieces: undefined }),
        ...(assemblyWarnings.length > 0
          ? { assemblyWarnings }
          : { assemblyWarnings: undefined }),
        ...camposDelCorte(raw),
      };
    }

    const errorData = await res.json().catch(() => null);
    const detail =
      typeof errorData?.detail === "string"
        ? errorData.detail
        : `Error al previsualizar nesting: ${res.statusText}`;
    lastDetail = detail;

    const retryable =
      res.status === 500 &&
      i < attempts.length - 1 &&
      /unpack|expected \d+|nesting-preview/i.test(detail);

    if (!retryable) {
      throw new Error(detail);
    }
  }

  throw new Error(lastDetail ?? "Error al previsualizar nesting");
}

// ---------------------------------------------------------------------------
// Assembly preview — POST /api/assembly-preview
// ---------------------------------------------------------------------------

/** A single physical panel in the assembly guide. */
export interface AssemblyPanel {
  id: string;
  category: "wall" | "floor" | string;
  source_group_id: number;
  width_m: number;
  height_m: number;
  area_m2: number;
  centroid: { x: number; y: number; z: number };
  normal: { x: number; y: number; z: number };
  label: string;
}

/** One step in the interactive assembly sequence (backend JSON). */
export interface AssemblySequenceStep {
  title: string;
  description: string;
  /** Part / panel ids placed in this step (`part_ids` from backend). */
  panel_ids: string[];
  /** Optional camera target from `steps[n].camera_focus`. */
  camera_focus?: { x: number; y: number; z: number };
}

/** Assembly guide response from the backend. */
export interface AssemblyPreviewData {
  panels: AssemblyPanel[];
  /** Keyed by elevation name (front/back/right/left/top). */
  elevations: Record<string, { label: string; panel_ids: string[] }>;
  /** Ordered assembly steps for the interactive 3D viewer. */
  steps?: AssemblySequenceStep[];
  /** Pre-built 3D sequence from backend `pieces` / `piezas` (when present). */
  sequencePieces?: AssemblySequencePiecePayload[];
  /** From `meta.viewer_schema` — e.g. `oriented_box_v1`. */
  viewerSchema?: string;
  totals: {
    wall_count: number;
    floor_count: number;
    total_panels: number;
  };
}

/** One animated piece for the interactive viewer (normalized from backend JSON). */
export interface AssemblySequencePiecePayload {
  id: string;
  stepIndex: number;
  /** `oriented_box` for guia_ensamble v1 thin plates. */
  kind?: "oriented_box" | string;
  position: { x: number; y: number; z: number };
  /** Euler XYZ radians (Three.js). Defaults to 0 when omitted. */
  rotation: { x: number; y: number; z: number };
  normal: { x: number; y: number; z: number };
  width_m: number;
  height_m: number;
  depth_m: number;
  category: string;
  /** Hex color from backend (`#64748b` floor, `#475569` wall). */
  color?: string;
}

/**
 * Same params as nesting-preview (sheet_config / scale_denom excluded —
 * the backend ignores them for this endpoint).
 */
export interface AssemblyPreviewPayload {
  file_id: string;
  axis: "Y" | "Z";
  min_area_m2: number;
  merges: number[][];
  splits: SplitOperation[];
  overrides: Record<number, string>;
  wall_wall_decisions: Record<number, number>;
  marks: number[];
  user_cuts?: Record<string, unknown>[];
}

/** Estado actual de la revisión enviado al pedir el instructivo interactivo. */
export interface AssemblyPreviewRequest {
  overrides: ClassificationOverride[];
  wallWallDecisions: Map<number, number>;
  marks: number[];
  userCuts: UserCut[];
  /** Lo pide una acción que se queda en "Recalculando…" hasta que llegue OTRO reporte. */
  esperaReporte?: boolean;
}

function finiteNum(n: unknown, fallback = 0): number {
  const v = Number(n);
  return Number.isFinite(v) ? v : fallback;
}

function normalizeVec3(v: unknown): { x: number; y: number; z: number } {
  if (Array.isArray(v) && v.length >= 3) {
    return {
      x: finiteNum(v[0]),
      y: finiteNum(v[1]),
      z: finiteNum(v[2]),
    };
  }
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return {
      x: finiteNum(o.x),
      y: finiteNum(o.y),
      z: finiteNum(o.z),
    };
  }
  return { x: 0, y: 0, z: 0 };
}

function normalizeSize3(v: unknown): { w: number; h: number; d: number } {
  if (Array.isArray(v) && v.length >= 3) {
    return { w: Number(v[0]), h: Number(v[1]), d: Number(v[2]) };
  }
  if (v && typeof v === "object") {
    const o = v as Record<string, number>;
    return {
      w: Number(o.w ?? o.width ?? o.width_m ?? o.widthM ?? 0),
      h: Number(o.h ?? o.height ?? o.height_m ?? o.heightM ?? 0),
      d: Number(o.d ?? o.depth ?? o.depth_m ?? o.depthM ?? 0),
    };
  }
  return { w: 0, h: 0, d: 0 };
}

function normalizeEuler3(v: unknown): { x: number; y: number; z: number } {
  if (Array.isArray(v) && v.length >= 3) {
    return {
      x: finiteNum(v[0]),
      y: finiteNum(v[1]),
      z: finiteNum(v[2]),
    };
  }
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return {
      x: finiteNum(o.x ?? o.rx),
      y: finiteNum(o.y ?? o.ry),
      z: finiteNum(o.z ?? o.rz),
    };
  }
  return { x: 0, y: 0, z: 0 };
}

const ORIENTED_BOX_V1 = "oriented_box_v1";
const DEFAULT_WALL_THICKNESS_M = 0.012;
const DEFAULT_FLOOR_THICKNESS_M = 0.04;

function categoryFromPieceColor(color: string | undefined): string {
  if (!color) return "wall";
  const c = color.toLowerCase();
  if (c.includes("64748b")) return "floor";
  return "wall";
}

function normalizeAssemblyPanel(raw: unknown): AssemblyPanel | null {
  if (!raw || typeof raw !== "object") return null;
  const p = raw as Record<string, unknown>;
  const id = p.id ?? p.piece_id ?? p.pieceId ?? p.panel_id ?? p.panelId ?? p.label;
  if (id == null || id === "") return null;

  const size = normalizeSize3(p.size);
  const hasSize = size.w > 0 || size.h > 0 || size.d > 0;
  const color = typeof p.color === "string" ? p.color : undefined;

  return {
    id: String(id),
    category: String(p.category ?? p.tipo ?? categoryFromPieceColor(color)),
    source_group_id: Number(
      p.source_group_id ?? p.sourceGroupId ?? p.group_id ?? p.groupId ?? 0,
    ),
    width_m: Number(p.width_m ?? p.widthM ?? (hasSize ? size.w : 0)),
    height_m: Number(p.height_m ?? p.heightM ?? (hasSize ? size.h : 0)),
    area_m2: Number(
      p.area_m2 ??
        p.areaM2 ??
        p.area ??
        (hasSize ? size.w * size.h : 0),
    ),
    centroid: normalizeVec3(p.centroid ?? p.position ?? p.pos ?? p.centroid_m),
    normal: normalizeVec3(p.normal ?? p.norm),
    label: String(p.label ?? id),
  };
}

function extractStepPieceIds(step: Record<string, unknown>): string[] {
  const direct =
    step.part_ids ??
    step.partIds ??
    step.panel_ids ??
    step.panelIds ??
    step.piece_ids ??
    step.pieceIds ??
    step.pieza_ids ??
    step.piezaIds;
  if (Array.isArray(direct)) return direct.map((id) => String(id).trim()).filter(Boolean);

  const embedded = step.pieces ?? step.piezas ?? step.panels;
  if (!Array.isArray(embedded)) return [];

  const ids: string[] = [];
  for (const item of embedded) {
    if (typeof item === "string" || typeof item === "number") {
      ids.push(String(item));
      continue;
    }
    if (item && typeof item === "object") {
      const o = item as Record<string, unknown>;
      const id = o.id ?? o.piece_id ?? o.pieceId ?? o.panel_id ?? o.panelId ?? o.label;
      if (id != null && id !== "") ids.push(String(id));
    }
  }
  return ids;
}

function normalizeSequencePiecePayload(
  raw: unknown,
  fallbackStepIndex = 0,
  viewerSchema = "",
): AssemblySequencePiecePayload | null {
  if (!raw || typeof raw !== "object") return null;
  const p = raw as Record<string, unknown>;
  const id = p.id ?? p.piece_id ?? p.pieceId ?? p.panel_id ?? p.panelId ?? p.label;
  if (id == null || id === "") return null;

  // Deprecated: mesh.positions (plural) — skip invalid legacy entries.
  if (p.mesh && typeof p.mesh === "object") {
    const mesh = p.mesh as Record<string, unknown>;
    if ("positions" in mesh && !("position" in p)) return null;
  }
  if ("positions" in p && !("position" in p)) return null;

  const isOrientedBox =
    viewerSchema === ORIENTED_BOX_V1 ||
    p.kind === "oriented_box" ||
    p.kind === "orientedBox";

  const size = normalizeSize3(p.size ?? p.dimensions ?? p.bbox ?? p.extents);
  const hasSize = size.w > 0 || size.h > 0 || size.d > 0;
  const color = typeof p.color === "string" ? p.color : undefined;
  const category = String(p.category ?? p.tipo ?? categoryFromPieceColor(color));
  const defaultDepth =
    category === "floor" ? DEFAULT_FLOOR_THICKNESS_M : DEFAULT_WALL_THICKNESS_M;
  const width = finiteNum(p.width_m ?? p.widthM ?? (hasSize ? size.w : 0));
  const height = finiteNum(p.height_m ?? p.heightM ?? (hasSize ? size.h : 0));
  const depth = finiteNum(
    p.depth_m ?? p.depthM ?? p.depth ?? (hasSize ? size.d : defaultDepth),
  );

  const kindRaw = p.kind;
  const kind =
    kindRaw === "oriented_box" || kindRaw === "orientedBox"
      ? "oriented_box"
      : isOrientedBox
        ? "oriented_box"
        : undefined;

  return {
    id: String(id),
    stepIndex: finiteNum(
      p.step_index ?? p.stepIndex ?? p.step ?? p.paso ?? fallbackStepIndex,
    ),
    kind,
    position: normalizeVec3(p.position ?? p.pos ?? p.centroid ?? p.centroid_m),
    rotation: normalizeEuler3(p.rotation ?? p.rot ?? p.euler),
    normal: normalizeVec3(p.normal ?? p.norm),
    width_m: width,
    height_m: height,
    depth_m: depth,
    category,
    color,
  };
}

function normalizeSequencePieces(
  raw: unknown,
  viewerSchema = "",
): AssemblySequencePiecePayload[] {
  if (!Array.isArray(raw)) return [];
  const out: AssemblySequencePiecePayload[] = [];
  for (const item of raw) {
    const piece = normalizeSequencePiecePayload(item, 0, viewerSchema);
    if (piece) out.push(piece);
  }
  return out;
}

function normalizeAssemblyPanels(raw: unknown): AssemblyPanel[] {
  if (!Array.isArray(raw)) return [];
  const out: AssemblyPanel[] = [];
  for (const item of raw) {
    const panel = normalizeAssemblyPanel(item);
    if (panel) out.push(panel);
  }
  return out;
}

function normalizeAssemblySteps(raw: unknown): AssemblySequenceStep[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((item, index) => {
    const s = item as Record<string, unknown>;
    const panelIds = extractStepPieceIds(s);
    return {
      title: String(s.title ?? s.titulo ?? s.name ?? `Paso ${index + 1}`),
      description: String(s.description ?? s.descripcion ?? s.detail ?? ""),
      panel_ids: panelIds,
      camera_focus: normalizeVec3(s.camera_focus ?? s.cameraFocus),
    };
  });
}

/** Prefer Spanish `pasos` for UI; merge `camera_focus` from canonical English `steps`. */
function normalizeAssemblyStepsFromPasos(
  pasos: unknown[],
  stepsEn: unknown[],
): AssemblySequenceStep[] {
  return pasos.map((item, index) => {
    const s = item as Record<string, unknown>;
    const en = ((stepsEn[index] ?? {}) as Record<string, unknown>);
    const panelIds = extractStepPieceIds(s);
    const enIds = extractStepPieceIds(en);
    const mergedIds = [...new Set([...panelIds, ...enIds])];
    return {
      title: String(s.titulo ?? s.title ?? en.title ?? `Paso ${index + 1}`),
      description: String(s.descripcion ?? s.description ?? en.description ?? ""),
      panel_ids: mergedIds,
      camera_focus: normalizeVec3(
        s.camera_focus ?? s.cameraFocus ?? en.camera_focus ?? en.cameraFocus,
      ),
    };
  });
}

function resolveStepIndexForPiece(
  pieceId: string,
  stepByPartId: Map<string, number>,
  lastStep: number,
): number {
  const trimmed = pieceId.trim();
  const direct = stepByPartId.get(trimmed);
  if (direct !== undefined) return direct;
  const lower = trimmed.toLowerCase();
  for (const [key, idx] of stepByPartId) {
    if (key.trim().toLowerCase() === lower) return idx;
  }
  return lastStep;
}

function assignStepIndicesToPieces(
  pieces: AssemblySequencePiecePayload[],
  steps: AssemblySequenceStep[],
): AssemblySequencePiecePayload[] {
  const lastStep = Math.max(0, steps.length - 1);
  const stepByPartId = new Map<string, number>();
  for (let i = 0; i < steps.length; i++) {
    for (const id of steps[i].panel_ids) {
      const key = id.trim();
      if (!stepByPartId.has(key)) stepByPartId.set(key, i);
    }
  }

  return pieces.map((piece) => ({
    ...piece,
    stepIndex: resolveStepIndexForPiece(piece.id, stepByPartId, lastStep),
  }));
}

/** Any pieza missing from pasos/steps is appended to the last step. */
function ensureAllPiecesInSteps(
  pieces: AssemblySequencePiecePayload[],
  steps: AssemblySequenceStep[],
): AssemblySequenceStep[] {
  if (steps.length === 0 || pieces.length === 0) return steps;

  const assigned = new Set(steps.flatMap((s) => s.panel_ids));
  const missing = pieces.filter((p) => !assigned.has(p.id)).map((p) => p.id);
  if (missing.length === 0) return steps;

  const last = steps.length - 1;
  const updated = steps.map((s) => ({ ...s, panel_ids: [...s.panel_ids] }));
  updated[last] = {
    ...updated[last],
    panel_ids: [...new Set([...updated[last].panel_ids, ...missing])],
  };
  return updated;
}

function sequencePiecesToPanels(
  pieces: AssemblySequencePiecePayload[],
): AssemblyPanel[] {
  return pieces.map((p) => ({
    id: p.id,
    category: p.category,
    source_group_id: 0,
    width_m: p.width_m,
    height_m: p.height_m,
    area_m2: p.width_m * p.height_m,
    centroid: p.position,
    normal: p.normal,
    label: p.id,
  }));
}

function normalizeElevations(
  raw: unknown,
): Record<string, { label: string; panel_ids: string[] }> {
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, { label: string; panel_ids: string[] }> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!value || typeof value !== "object") continue;
    const e = value as Record<string, unknown>;
    const panelIds = e.panel_ids ?? e.panelIds;
    out[key] = {
      label: String(e.label ?? key),
      panel_ids: Array.isArray(panelIds) ? panelIds.map(String) : [],
    };
  }
  return out;
}

function unwrapAssemblyRoot(raw: unknown): unknown {
  let root = raw;
  for (let depth = 0; depth < 4 && root && typeof root === "object"; depth++) {
    const o = root as Record<string, unknown>;
    const nested =
      o.assembly_preview ??
      o.assemblyPreview ??
      o.data ??
      o.result ??
      o.payload;
    if (nested && typeof nested === "object" && !Array.isArray(nested)) {
      const hasAssemblyFields =
        "panels" in nested ||
        "pieces" in nested ||
        "piezas" in nested ||
        "elevations" in nested ||
        "steps" in nested ||
        "pasos" in nested ||
        "totals" in nested ||
        "meta" in nested;
      if (hasAssemblyFields) {
        root = nested;
        continue;
      }
    }
    break;
  }
  return root;
}

/** Accepts snake/camel case, wrappers, and steps-only payloads from the backend. */
export function normalizeAssemblyPreviewData(raw: unknown): AssemblyPreviewData {
  const root = unwrapAssemblyRoot(raw);
  if (!root || typeof root !== "object") {
    return {
      panels: [],
      elevations: {},
      steps: [],
      totals: { wall_count: 0, floor_count: 0, total_panels: 0 },
    };
  }

  const camel = toCamelCase(root) as Record<string, unknown>;
  const metaRaw = (camel.meta ?? {}) as Record<string, unknown>;
  const viewerSchema = String(
    metaRaw.viewer_schema ?? metaRaw.viewerSchema ?? "",
  );

  const rawPieceList = Array.isArray(camel.piezas)
    ? camel.piezas
    : Array.isArray(camel.pieces)
      ? camel.pieces
      : Array.isArray(camel.panels)
        ? camel.panels
        : [];

  const rawPasos = Array.isArray(camel.pasos) ? camel.pasos : [];
  const rawStepsEn = Array.isArray(camel.steps) ? camel.steps : [];
  let steps =
    rawPasos.length > 0
      ? normalizeAssemblyStepsFromPasos(rawPasos, rawStepsEn)
      : normalizeAssemblySteps(rawStepsEn);

  let sequencePieces: AssemblySequencePiecePayload[] = [];
  if (Array.isArray(camel.sequencePieces) && camel.sequencePieces.length > 0) {
    sequencePieces = (camel.sequencePieces as unknown[])
      .map((p) => normalizeSequencePiecePayload(p, 0, viewerSchema))
      .filter((p): p is AssemblySequencePiecePayload => p != null);
  } else {
    sequencePieces = normalizeSequencePieces(rawPieceList, viewerSchema);
  }

  steps = ensureAllPiecesInSteps(sequencePieces, steps);
  sequencePieces = assignStepIndicesToPieces(sequencePieces, steps);

  let panels = normalizeAssemblyPanels(rawPieceList);
  if (panels.length === 0 && sequencePieces.length > 0) {
    panels = sequencePiecesToPanels(sequencePieces);
  }

  // Some backends embed panel geometry inside each step.
  if (panels.length === 0 && rawPasos.length > 0) {
    for (const step of rawPasos as Record<string, unknown>[]) {
      panels.push(
        ...normalizeAssemblyPanels(step.panels ?? step.pieces ?? step.piezas ?? []),
      );
    }
  }

  // Fill step panel_ids from assigned pieces when backend omits id lists.
  if (steps.length > 0 && steps.some((s) => s.panel_ids.length === 0)) {
    steps = steps.map((step, stepIndex) => {
      if (step.panel_ids.length > 0) return step;
      const ids = sequencePieces
        .filter((p) => p.stepIndex === stepIndex)
        .map((p) => p.id);
      return { ...step, panel_ids: ids };
    });
  }

  // Build sequence pieces from legacy panels + steps when no bbox list exists.
  if (sequencePieces.length === 0 && panels.length > 0 && steps.length > 0) {
    const panelById = new Map(panels.map((p) => [p.id, p]));
    for (let stepIndex = 0; stepIndex < steps.length; stepIndex++) {
      for (const panelId of steps[stepIndex].panel_ids) {
        const panel = panelById.get(panelId);
        if (!panel) continue;
        sequencePieces.push({
          id: panel.id,
          stepIndex,
          kind: viewerSchema === ORIENTED_BOX_V1 ? "oriented_box" : undefined,
          position: panel.centroid,
          rotation: { x: 0, y: 0, z: 0 },
          normal: panel.normal,
          width_m: panel.width_m,
          height_m: panel.height_m,
          depth_m: panel.category === "floor" ? DEFAULT_FLOOR_THICKNESS_M : DEFAULT_WALL_THICKNESS_M,
          category: panel.category,
        });
      }
    }
  }

  const elevations = normalizeElevations(camel.elevations ?? {});

  const meta = metaRaw as Record<string, number>;
  const totalsRaw = (camel.totals ?? {}) as Record<string, number>;
  const totals = {
    wall_count: Number(
      totalsRaw.wall_count ??
        totalsRaw.wallCount ??
        meta.wall_count ??
        meta.wallCount ??
        panels.filter((p) => p.category === "wall").length,
    ),
    floor_count: Number(
      totalsRaw.floor_count ??
        totalsRaw.floorCount ??
        meta.floor_count ??
        meta.floorCount ??
        panels.filter((p) => p.category === "floor").length,
    ),
    total_panels: Number(
      totalsRaw.total_panels ??
        totalsRaw.totalPanels ??
        meta.piece_count ??
        meta.pieceCount ??
        (panels.length || sequencePieces.length),
    ),
  };

  return {
    panels,
    elevations,
    steps: steps.length > 0 ? steps : undefined,
    sequencePieces: sequencePieces.length > 0 ? sequencePieces : undefined,
    viewerSchema: viewerSchema || undefined,
    totals,
  };
}

/** Canonical normalizer for API responses and `guia_ensamble.json` from the ZIP. */
export const normalizeAssemblyGuide = normalizeAssemblyPreviewData;

/** Fetches the interactive assembly guide (`/api/assembly-guide`, alias of assembly-preview). */
export async function fetchAssemblyGuide(
  payload: AssemblyPreviewPayload,
  token?: string | null,
): Promise<AssemblyPreviewData> {
  const res = await apiFetch(
    "/api/assembly-guide",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    token ? { token } : undefined,
  );

  if (!res.ok) {
    await parseApiError(res, `Error al cargar instructivo: ${res.statusText}`);
  }

  const raw = await res.json();
  return normalizeAssemblyGuide(raw);
}

/** @deprecated Use fetchAssemblyGuide — kept for existing call sites. */
export async function fetchAssemblyPreview(
  payload: AssemblyPreviewPayload,
  token?: string | null,
): Promise<AssemblyPreviewData> {
  try {
    return await fetchAssemblyGuide(payload, token);
  } catch {
    const res = await apiFetch(
      "/api/assembly-preview",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      },
      token ? { token } : undefined,
    );

    if (!res.ok) {
      await parseApiError(res, `Error al cargar instructivo: ${res.statusText}`);
    }

    const raw = await res.json();
    return normalizeAssemblyGuide(raw);
  }
}

export async function uploadDemoObj(
  textContent: string,
  filename: string = "demo.obj",
  token?: string | null,
): Promise<UploadResponse> {
  const blob = new Blob([textContent], { type: "text/plain" });
  const file = new File([blob], filename, { type: "text/plain" });

  return uploadModelFile(file, token);
}

/**
 * `/generate` se negó a generar porque la maqueta no arma (HTTP 409,
 * `code: "ensamble_no_arma"`). Trae el reporte para mostrar QUÉ no arma; para
 * generar igual se reenvía el mismo pedido con `forzar: true`.
 */
export class EnsambleNoArmaError extends Error {
  readonly verificacion: Verificacion | null;
  constructor(message: string, verificacion: Verificacion | null) {
    super(message);
    this.name = "EnsambleNoArmaError";
    this.verificacion = verificacion;
  }
}

/** El backend cobra y este modelo no está pago (CONTRATO §7.9). */
export class PagoRequeridoError extends Error {}

export async function generateProjectFiles(
  payload: GenerateRequestPayload,
  token?: string | null,
): Promise<GenerateResponse> {
  await exigirVersion();
  const res = await apiFetch(
    "/api/generate",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: serializePipelineBody(payload as unknown as Record<string, unknown>, token),
    },
    token ? { token } : undefined,
  );

  if (res.status === 409) {
    const body = await res.json().catch(() => null);
    if (body?.code === "ensamble_no_arma") {
      throw new EnsambleNoArmaError(
        typeof body.message === "string"
          ? body.message
          : "La maqueta tiene uniones que no arman.",
        parseVerificacion(body.verificacion) ?? null,
      );
    }
  }

  if (res.status === 402) {
    throw new PagoRequeridoError("Falta pagar esta maqueta para descargar los archivos.");
  }

  if (!res.ok) {
    await parseApiError(res, `Error al generar: ${res.statusText}`);
  }

  return res.json();
}

/** Respuesta de `POST /api/probeta`: la plancha de calibración. */
export interface ProbetaResponse {
  generatedFiles: string[];
  zipBase64: string;
  zipFilename: string;
  instrucciones: {
    espesorNominalMm: number;
    anchosMm: number[];
    pasos: string[];
    lectura: string;
  };
}

/**
 * Plancha de calibración: tres piezas para medir la placa y el láser antes de
 * cortar la maqueta. No necesita modelo. Ver CONTRATO_verificacion.md §6.
 */
export async function fetchProbeta(
  payload: { sheet_config?: { width_m: number; height_m: number; gap_m: number }; paper?: string; espesor_placa_mm?: PlacaMm } = {},
  token?: string | null,
): Promise<ProbetaResponse> {
  await exigirVersion();
  const res = await apiFetch(
    "/api/probeta",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    token ? { token } : undefined,
  );
  if (!res.ok) {
    await parseApiError(res, `Error al pedir la probeta: ${res.statusText}`);
  }
  const raw = await res.json();
  const ins = raw.instrucciones ?? {};
  return {
    generatedFiles: Array.isArray(raw.generated_files) ? raw.generated_files : [],
    zipBase64: String(raw.zip_base64 ?? ""),
    zipFilename: String(raw.zip_filename ?? "probeta_calibracion.zip"),
    instrucciones: {
      espesorNominalMm: Number(ins.espesor_nominal_mm) || 0,
      anchosMm: Array.isArray(ins.anchos_mm) ? ins.anchos_mm.map(Number) : [],
      pasos: Array.isArray(ins.pasos) ? ins.pasos.map(String) : [],
      lectura: typeof ins.lectura === "string" ? ins.lectura : "",
    },
  };
}
