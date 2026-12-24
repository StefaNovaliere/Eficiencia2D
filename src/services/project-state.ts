import { PLACA_POR_DEFECTO, parsePlaca, type PlacaMm } from "@/core/placa";
import type { ClassificationOverride, SplitOp } from "@/core/pipeline";
import type { SheetConfig } from "@/core/types";
import type { UserCut } from "@/core/user-cuts";
import { parseUserCutsFromApi } from "@/core/user-cuts";
import type { GroupNote } from "@/core/group-notes";
import { parseGroupNotesFromApi } from "@/core/group-notes";
import type { MarkLine } from "@/core/mark-lines";
import { parseMarkLinesFromApi } from "@/core/mark-lines";
import { parseOperacionesProyecto, type OperacionesProyecto } from "@/core/operaciones";
import { parseCorrecciones, type CorreccionDeBorde } from "@/core/correcciones-borde";
import { parseEdiciones, type EdicionDeBorde } from "@/core/ediciones-borde";
import type { PdfPageMode } from "@/context/ProjectContext";
import type { SplitOperation } from "@/services/api";
import { groupNotesForApi, markLinesForApi, userCutsForApi } from "@/services/api";

/** Estado consolidado del proyecto en R2 (`estado.json`). */
export interface ProjectSavedState {
  nombre?: string;
  axis?: "Y" | "Z";
  min_area_m2?: number;
  /** Si true, los grupos de la toolbar pueden quedar abiertos a la vez. */
  pin_tools?: boolean;
  merges?: number[][];
  splits?: SplitOperation[];
  overrides?: Record<string, string>;
  wall_wall_decisions?: Record<string, number>;
  marks?: number[];
  user_cuts?: Record<string, unknown>[];
  notes?: Record<string, unknown>[];
  mark_lines?: Record<string, unknown>[];
  sheet_config?: { width_m: number; height_m: number; gap_m: number };
  scale_denom?: number;
  paper?: string;
  page_mode?: PdfPageMode;
  /** Anida paredes y pisos en las mismas planchas. */
  combine_sheets?: boolean;
  /** §7.1: vanos abiertos, con la carpintería en acetato. */
  vanos_abiertos?: boolean;
  /** §7.11: espesor de la placa, en mm. Un proyecto sin el campo es de 3 mm. */
  espesor_placa_mm?: PlacaMm;
  /** §7.16: `false` = no cortar las escaleras. Sin el campo se cortan. */
  cortar_escaleras?: boolean;
  /** §7.2: con qué cara de su muro va cada placa, por id de grupo. */
  caras?: Record<string, "exterior" | "interior">;
  /**
   * §7.3: cortar / marcar / omitir, por grupo y elemento. Campo propio del
   * estado (`ProyectoPartialSaveRequest.operaciones`), aparte de `marks`.
   */
  operaciones?: OperacionesProyecto;
  /** §7.4: correcciones de borde, en su campo propio del proyecto. */
  correcciones_de_borde?: CorreccionDeBorde[];
  /** §7.5: bordes corridos a mano, en su campo propio del proyecto. */
  ediciones_de_borde?: EdicionDeBorde[];
}

export type ProjectStatePatch = Partial<ProjectSavedState>;

export interface ProjectStatePatchResponse {
  proyecto_id: string;
  nombre: string;
  estado_r2: string;
  estado_actualizado_at: string;
  estado: ProjectSavedState;
  message: string;
}

export interface RestoredProjectState {
  projectFileName?: string;
  minAreaM2?: number;
  pinTools?: boolean;
  savedMerges?: number[][];
  savedSplits?: SplitOp[];
  savedOverrides?: ClassificationOverride[];
  savedWallWallDecisions?: Map<number, number>;
  savedMarks?: number[];
  savedUserCuts?: UserCut[];
  savedNotes?: GroupNote[];
  savedMarkLines?: MarkLine[];
  scale?: number;
  paper?: string;
  pdfPageMode?: PdfPageMode;
  combineSheets?: boolean;
  sheetConfig?: SheetConfig;
  axis?: "Y" | "Z";
  vanosAbiertos?: boolean;
  placaMm?: PlacaMm;
  cortarEscaleras?: boolean;
  caras?: Record<number, "exterior" | "interior">;
  operaciones?: OperacionesProyecto;
  correccionesDeBorde?: CorreccionDeBorde[];
  edicionesDeBorde?: EdicionDeBorde[];
}

export interface ReviewEditingSnapshot {
  overrides: ClassificationOverride[];
  wallWallDecisions: Map<number, number>;
  marks: number[];
  userCuts: UserCut[];
  notes: GroupNote[];
  markLines: MarkLine[];
}

function parseRecordOfStrings(raw: unknown): Record<string, string> | undefined {
  if (raw == null || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (value != null && value !== "") out[String(key)] = String(value);
  }
  // Conservar `{}` para poder limpiar overrides al restaurar.
  return out;
}

function parseRecordOfNumbers(raw: unknown): Record<string, number> | undefined {
  if (raw == null || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const out: Record<string, number> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const n = Number(value);
    if (Number.isFinite(n)) out[String(key)] = n;
  }
  return out;
}

function parseSplits(raw: unknown): SplitOperation[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const splits: SplitOperation[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const s = item as Record<string, unknown>;
    const groupId = Number(s.group_id ?? s.groupId);
    const mode = s.mode;
    if (!Number.isFinite(groupId) || (mode !== "components" && mode !== "panels")) continue;
    splits.push({ group_id: groupId, mode });
  }
  return splits.length > 0 ? splits : undefined;
}

function parseSheetConfig(raw: unknown): ProjectSavedState["sheet_config"] | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const s = raw as Record<string, unknown>;
  const width = Number(s.width_m ?? s.widthM);
  const height = Number(s.height_m ?? s.heightM);
  const gap = Number(s.gap_m ?? s.gapM);
  if (!Number.isFinite(width) || !Number.isFinite(height) || !Number.isFinite(gap)) {
    return undefined;
  }
  return { width_m: width, height_m: height, gap_m: gap };
}

export function parseSavedState(raw: unknown): ProjectSavedState | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const state: ProjectSavedState = {};

  if (typeof o.nombre === "string" && o.nombre.trim()) state.nombre = o.nombre.trim();
  if (o.axis === "Y" || o.axis === "Z") state.axis = o.axis;

  const minArea = Number(o.min_area_m2 ?? o.minAreaM2);
  if (Number.isFinite(minArea)) state.min_area_m2 = minArea;

  const pinTools = o.pin_tools ?? o.pinTools;
  if (typeof pinTools === "boolean") state.pin_tools = pinTools;

  if (Array.isArray(o.merges)) state.merges = o.merges as number[][];

  const splits = parseSplits(o.splits);
  if (splits) state.splits = splits;

  const overrides = parseRecordOfStrings(o.overrides);
  if (overrides) state.overrides = overrides;

  const wallDecisions = parseRecordOfNumbers(o.wall_wall_decisions ?? o.wallWallDecisions);
  if (wallDecisions) state.wall_wall_decisions = wallDecisions;

  if (Array.isArray(o.marks)) {
    state.marks = o.marks.map(Number).filter((n) => Number.isFinite(n));
  }

  if (Array.isArray(o.user_cuts)) {
    state.user_cuts = o.user_cuts as Record<string, unknown>[];
  }

  if (Array.isArray(o.notes)) {
    state.notes = o.notes as Record<string, unknown>[];
  }

  if (Array.isArray(o.mark_lines)) {
    state.mark_lines = o.mark_lines as Record<string, unknown>[];
  }

  const sheetConfig = parseSheetConfig(o.sheet_config ?? o.sheetConfig);
  if (sheetConfig) state.sheet_config = sheetConfig;

  const scale = Number(o.scale_denom ?? o.scaleDenom);
  if (Number.isFinite(scale)) state.scale_denom = scale;

  if (typeof o.paper === "string" && o.paper.trim()) state.paper = o.paper.trim();

  const pageMode = o.page_mode ?? o.pageMode;
  if (pageMode === "one_per_sheet" || pageMode === "single_page") {
    state.page_mode = pageMode;
  }

  const combine = o.combine_sheets ?? o.combineSheets;
  if (typeof combine === "boolean") state.combine_sheets = combine;

  if (typeof o.vanos_abiertos === "boolean") state.vanos_abiertos = o.vanos_abiertos;
  const placa = parsePlaca(o.espesor_placa_mm);
  if (placa) state.espesor_placa_mm = placa;
  if (typeof o.cortar_escaleras === "boolean") state.cortar_escaleras = o.cortar_escaleras;

  const caras = parseRecordOfStrings(o.caras);
  if (caras) {
    const validas = Object.entries(caras).filter(
      (e): e is [string, "exterior" | "interior"] => e[1] === "exterior" || e[1] === "interior",
    );
    if (validas.length > 0) state.caras = Object.fromEntries(validas);
  }

  const operaciones = parseOperacionesProyecto(o.operaciones);
  if (operaciones) state.operaciones = operaciones;
  if (Array.isArray(o.correcciones_de_borde))
    state.correcciones_de_borde = parseCorrecciones(o.correcciones_de_borde);
  if (Array.isArray(o.ediciones_de_borde)) state.ediciones_de_borde = parseEdiciones(o.ediciones_de_borde);

  return state;
}

export function restoreProjectState(raw: unknown): RestoredProjectState | null {
  const state = parseSavedState(raw);
  if (!state) return null;

  const restored: RestoredProjectState = {};

  if (state.nombre) restored.projectFileName = state.nombre;
  if (state.min_area_m2 != null) restored.minAreaM2 = state.min_area_m2;
  if (state.pin_tools != null) restored.pinTools = state.pin_tools;
  if (state.merges) restored.savedMerges = state.merges;
  if (state.splits) {
    restored.savedSplits = state.splits.map((s) => ({
      groupId: s.group_id,
      mode: s.mode,
    }));
  }
  if (state.overrides != null) {
    restored.savedOverrides = Object.entries(state.overrides).map(([groupId, newCategory]) => ({
      groupId: Number(groupId),
      // Los overrides persistidos son strings sueltos; el dominio sólo usa FaceCategory.
      newCategory: newCategory as ClassificationOverride["newCategory"],
    }));
  }
  if (state.wall_wall_decisions != null) {
    restored.savedWallWallDecisions = new Map(
      Object.entries(state.wall_wall_decisions).map(([k, v]) => [Number(k), v]),
    );
  }
  if (state.marks != null) restored.savedMarks = state.marks;
  if (state.user_cuts != null) restored.savedUserCuts = parseUserCutsFromApi(state.user_cuts);
  if (state.notes != null) restored.savedNotes = parseGroupNotesFromApi(state.notes);
  if (state.mark_lines != null) restored.savedMarkLines = parseMarkLinesFromApi(state.mark_lines);
  if (state.scale_denom != null) restored.scale = state.scale_denom;
  if (state.paper) restored.paper = state.paper;
  if (state.page_mode) restored.pdfPageMode = state.page_mode;
  if (state.combine_sheets != null) restored.combineSheets = state.combine_sheets;
  if (state.sheet_config) {
    restored.sheetConfig = {
      widthM: state.sheet_config.width_m,
      heightM: state.sheet_config.height_m,
      gapM: state.sheet_config.gap_m,
    };
  }
  if (state.axis) restored.axis = state.axis;
  // §6.20: desde el 21/12 las aberturas salen abiertas por defecto. Un proyecto
  // guardado antes sin el campo se armó con ellas cerradas (lo que era "sin
  // campo" entonces): se abre igual que se guardó.
  restored.vanosAbiertos = state.vanos_abiertos ?? false;
  restored.placaMm = state.espesor_placa_mm ?? PLACA_POR_DEFECTO;
  restored.cortarEscaleras = state.cortar_escaleras ?? true;
  if (state.caras) {
    restored.caras = Object.fromEntries(
      Object.entries(state.caras).map(([g, c]) => [Number(g), c]),
    ) as Record<number, "exterior" | "interior">;
  }
  if (state.operaciones) restored.operaciones = state.operaciones;
  if (state.correcciones_de_borde) restored.correccionesDeBorde = state.correcciones_de_borde;
  if (state.ediciones_de_borde) restored.edicionesDeBorde = state.ediciones_de_borde;

  return restored;
}

export function overridesToStateRecord(
  overrides: ClassificationOverride[],
): Record<string, string> {
  return Object.fromEntries(
    overrides.map((o) => [String(o.groupId), o.newCategory]),
  );
}

export function decisionsToStateRecord(
  decisions: Map<number, number>,
): Record<string, number> {
  return Object.fromEntries(
    Array.from(decisions.entries()).map(([k, v]) => [String(k), v]),
  );
}

export function buildReviewEditingPatch(snapshot: ReviewEditingSnapshot): ProjectStatePatch {
  // Siempre mandar el snapshot completo (incluye arrays/objetos vacíos).
  // Si omitimos vacíos, el merge shallow del backend conserva cortes/notas viejos.
  // Filtrar notas inválidas: un 422 en `notes` abortaba todo el PATCH (también el borrado).
  const validNotes = snapshot.notes.filter(
    (n) => n.id?.trim() && n.text?.trim() && Number.isFinite(n.groupId) && n.groupId >= 0,
  );
  return {
    overrides: overridesToStateRecord(snapshot.overrides),
    wall_wall_decisions: decisionsToStateRecord(snapshot.wallWallDecisions),
    marks: [...snapshot.marks],
    user_cuts: userCutsForApi(snapshot.userCuts),
    notes: groupNotesForApi(validNotes),
    mark_lines: markLinesForApi(snapshot.markLines),
  };
}

export function savedStateNeedsRecompute(
  restored: RestoredProjectState,
  topologyAxis: "Y" | "Z",
): boolean {
  const axisMismatch = restored.axis != null && restored.axis !== topologyAxis;
  const hasMerges = (restored.savedMerges?.length ?? 0) > 0;
  const hasSplits = (restored.savedSplits?.length ?? 0) > 0;
  const hasMinArea = restored.minAreaM2 != null;
  return axisMismatch || hasMerges || hasSplits || hasMinArea;
}
