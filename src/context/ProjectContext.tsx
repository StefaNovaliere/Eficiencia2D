"use client";

import { PLACA_POR_DEFECTO, parsePlaca, type PlacaMm } from "@/core/placa";
import React, { createContext, useContext, useState, useEffect, useRef, ReactNode, useCallback } from "react";
import type {
  Phase1Result,
  ClassificationOverride,
  NestingPreviewData,
  InstructivoData,
  SplitOp,
} from "@/core/pipeline";
import { DEFAULT_SHEET } from "@/core/sheet-nester";
import { JUNTAS_POR_DEFECTO, MODO_POR_DEFECTO } from "@/core/planchas-corte";
import type { SheetConfig } from "@/core/types";
import type { UserCut } from "@/core/user-cuts";
import type { MarkLine } from "@/core/mark-lines";
import type { GroupNote } from "@/core/group-notes";
import type { Rib, Column } from "@/core/reinforcements";
import type { FlexSpec } from "@/core/flex-bending";
import type { AssemblyPreviewData } from "@/services/api";
import type { RestoredProjectState } from "@/services/project-state";
import type { CaraDeMuro } from "@/core/verificacion";
import type { OperacionesProyecto } from "@/core/operaciones";
import { parseCorrecciones, type CorreccionDeBorde } from "@/core/correcciones-borde";
import { parseEdiciones, type EdicionDeBorde } from "@/core/ediciones-borde";
import { baseDelNavegador } from "@/core/base-del-navegador";
import { crearGuardado } from "@/core/guardado-del-proyecto";

/** Lo pesado: la geometría. Va aparte (ver `guardado-del-proyecto.ts`). */
interface ModeloGuardado {
  previewObj: string;
  phase1Result: Phase1Result;
}

/** Lo liviano: todo lo demás. */
interface PersistedSession {
  fileName: string;
  fileId: string;
  scale: number;
  paper: string;
  minAreaM2: number;
  sheetConfig: SheetConfig;
  overrides: ClassificationOverride[];
  wallWallDecisions: [number, number][];
  merges?: number[][];
  splits?: SplitOp[];
  marks?: number[];
  userCuts?: UserCut[];
  notes?: GroupNote[];
  flex?: FlexSpec[];
  markLines?: MarkLine[];
  ribs?: Rib[];
  columns?: Column[];
  pageMode?: PdfPageMode;
  combineSheets?: boolean;
  vanosAbiertos?: boolean;
  placaMm?: PlacaMm;
  cortarEscaleras?: boolean;
  caras?: Record<number, CaraDeMuro>;
  operaciones?: OperacionesProyecto;
  correccionesDeBorde?: CorreccionDeBorde[];
  edicionesDeBorde?: EdicionDeBorde[];
}

/**
 * Lo que la revisión sabe de su topología y tiene que seguir sabiendo si se sale
 * (a Subir, a planchas) y se vuelve a entrar.
 */
export interface MemoriaDeLaRevision {
  /** Estado que reflejan las etiquetas de pieza; `null` = todavía no se miró. */
  firmaDeEtiquetas: string | null;
  /** Fusiones que refleja la topología cuando se aplicaron otras; `null` = está al día. */
  mergesDeLaTopologia: string | null;
}

/** Paginación del PDF de planchas de corte (sólo afecta el PDF descargado). */
export type PdfPageMode = "one_per_sheet" | "single_page";


interface ProjectContextType {
  file: File | null;
  setFile: (file: File | null) => void;
  projectFileName: string | null;
  setProjectFileName: (name: string | null) => void;
  fileId: string | null;
  setFileId: (id: string | null) => void;
  previewObj: string | null;
  setPreviewObj: (obj: string | null) => void;
  scale: number;
  setScale: (scale: number) => void;
  paper: string;
  setPaper: (paper: string) => void;
  pdfPageMode: PdfPageMode;
  setPdfPageMode: (mode: PdfPageMode) => void;
  /** Anida paredes y pisos en las mismas planchas (aprovecha mejor el material). */
  combineSheets: boolean;
  setCombineSheets: (combine: boolean) => void;
  minAreaM2: number;
  setMinAreaM2: (area: number) => void;
  /** Si true, los grupos de la toolbar pueden quedar abiertos a la vez. */
  pinTools: boolean;
  setPinTools: (pin: boolean) => void;
  phase1Result: Phase1Result | null;
  setPhase1Result: (res: Phase1Result | null) => void;
  nestingData: NestingPreviewData | null;
  setNestingData: (data: NestingPreviewData | null) => void;
  /**
   * Reporte y piezas recortadas del instructivo (`/verificacion`). Aparte de
   * `nestingData`: no trae planchas, y la pantalla de planchas no tiene que
   * encontrarse con un nesting que salió de abrir el instructivo.
   */
  instructivoData: InstructivoData | null;
  setInstructivoData: (data: InstructivoData | null) => void;
  /** §7.1: vanos abiertos, con la carpintería en acetato. Preferencia del proyecto. */
  /** Espesor de la placa, en mm (§7.11). */
  placaMm: PlacaMm;
  /** §7.16: las escaleras salen como piezas (por defecto). */
  cortarEscaleras: boolean;
  setCortarEscaleras: (v: boolean) => void;
  setPlacaMm: (mm: PlacaMm) => void;
  vanosAbiertos: boolean;
  setVanosAbiertos: (v: boolean) => void;
  /** §7.2: con qué cara de su muro va cada placa, por id de grupo. Sin entrada, en el medio. */
  caras: Record<number, CaraDeMuro>;
  setCaras: (c: Record<number, CaraDeMuro>) => void;
  /**
   * §7.3: qué hace la cortadora con cada elemento de cada pieza, por id de
   * grupo. Sin entrada, lo de siempre.
   */
  operaciones: OperacionesProyecto;
  setOperaciones: (o: OperacionesProyecto) => void;
  /** §7.4: correcciones de borde del estado de la revisión. */
  correccionesDeBorde: CorreccionDeBorde[];
  setCorreccionesDeBorde: (c: CorreccionDeBorde[]) => void;
  /** §7.5: bordes corridos a mano. */
  edicionesDeBorde: EdicionDeBorde[];
  setEdicionesDeBorde: (e: EdicionDeBorde[]) => void;
  sheetConfig: SheetConfig;
  setSheetConfig: (config: SheetConfig) => void;
  savedOverrides: ClassificationOverride[];
  setSavedOverrides: (overrides: ClassificationOverride[]) => void;
  savedWallWallDecisions: Map<number, number>;
  setSavedWallWallDecisions: (decisions: Map<number, number>) => void;
  savedMerges: number[][];
  setSavedMerges: (merges: number[][]) => void;
  savedSplits: SplitOp[];
  setSavedSplits: (splits: SplitOp[]) => void;
  savedMarks: number[];
  setSavedMarks: (marks: number[]) => void;
  savedUserCuts: UserCut[];
  setSavedUserCuts: (cuts: UserCut[]) => void;
  savedNotes: GroupNote[];
  setSavedNotes: (notes: GroupNote[]) => void;
  savedMarkLines: MarkLine[];
  setSavedMarkLines: (lines: MarkLine[] | ((prev: MarkLine[]) => MarkLine[])) => void;
  savedRibs: Rib[];
  setSavedRibs: (ribs: Rib[]) => void;
  savedColumns: Column[];
  setSavedColumns: (cols: Column[]) => void;
  /** Specs de flexión (kerf/auxético) por grupo. Ver flex-bending.ts. */
  savedFlex: FlexSpec[];
  setSavedFlex: (flex: FlexSpec[]) => void;
  /** Parsed `guia_ensamble.json` from the last generate ZIP (in-memory). */
  assemblyGuideData: AssemblyPreviewData | null;
  setAssemblyGuideData: (data: AssemblyPreviewData | null) => void;
  resetProject: () => void;
  persistSession: () => Promise<void>;
  applyRestoredState: (restored: RestoredProjectState) => void;
  isLoadingSession: boolean;
  /** El modelo no entró en este navegador: si recarga o cierra, se pierde. Texto: `textoSinGuardar`. */
  sinGuardar: boolean;
  /**
   * Se recargó la página y el modelo no estaba guardado: hay que decirlo (`textoModeloPerdido`).
   * Vuelve a `null` al cargar un modelo.
   */
  modeloPerdido: { nombre: string | null } | null;
  memoriaDeLaRevision: React.MutableRefObject<MemoriaDeLaRevision>;
}

const ProjectContext = createContext<ProjectContextType | undefined>(undefined);

export function ProjectProvider({ children }: { children: ReactNode }) {
  const [file, setFile] = useState<File | null>(null);
  const [fileId, setFileId] = useState<string | null>(null);
  const [previewObj, setPreviewObj] = useState<string | null>(null);
  const [scale, setScale] = useState(100);
  const [paper, setPaper] = useState("A4");
  // El producto es para corte láser: un proyecto nuevo arranca en láser
  // ("todo en una plancha", plancha del tamaño elegido). Antes arrancaba en
  // cartón A4 y quien no tocaba el desplegable se llevaba planchitas de 18 × 23 cm.
  const [pdfPageMode, setPdfPageMode] = useState<PdfPageMode>(MODO_POR_DEFECTO);
  const [combineSheets, setCombineSheets] = useState(JUNTAS_POR_DEFECTO);
  const [minAreaM2, setMinAreaM2] = useState(1.0);
  const [pinTools, setPinTools] = useState(false);
  const [phase1Result, setPhase1Result] = useState<Phase1Result | null>(null);
  const [nestingData, setNestingData] = useState<NestingPreviewData | null>(null);
  const [instructivoData, setInstructivoData] = useState<InstructivoData | null>(null);
  // §6.20: las aberturas salen abiertas por defecto; cerrarlas es la excepción.
  const [vanosAbiertos, setVanosAbiertos] = useState(true);
  const [placaMm, setPlacaMm] = useState<PlacaMm>(PLACA_POR_DEFECTO);
  const [cortarEscaleras, setCortarEscaleras] = useState(true);
  const [caras, setCaras] = useState<Record<number, CaraDeMuro>>({});
  const [operaciones, setOperaciones] = useState<OperacionesProyecto>({});
  const [correccionesDeBorde, setCorreccionesDeBorde] = useState<CorreccionDeBorde[]>([]);
  const [edicionesDeBorde, setEdicionesDeBorde] = useState<EdicionDeBorde[]>([]);
  const [savedOverrides, setSavedOverrides] = useState<ClassificationOverride[]>([]);
  const [savedWallWallDecisions, setSavedWallWallDecisions] = useState<Map<number, number>>(new Map());
  const [savedMerges, setSavedMerges] = useState<number[][]>([]);
  const [savedSplits, setSavedSplits] = useState<SplitOp[]>([]);
  const [savedMarks, setSavedMarks] = useState<number[]>([]);
  const [savedUserCuts, setSavedUserCuts] = useState<UserCut[]>([]);
  const [savedNotes, setSavedNotes] = useState<GroupNote[]>([]);
  const [savedMarkLines, setSavedMarkLines] = useState<MarkLine[]>([]);
  const [savedRibs, setSavedRibs] = useState<Rib[]>([]);
  const [savedColumns, setSavedColumns] = useState<Column[]>([]);
  const [savedFlex, setSavedFlex] = useState<FlexSpec[]>([]);
  const [assemblyGuideData, setAssemblyGuideData] = useState<AssemblyPreviewData | null>(null);
  const [sheetConfig, setSheetConfig] = useState<SheetConfig>({ ...DEFAULT_SHEET });
  const [projectFileName, setProjectFileName] = useState<string | null>(null);
  const [isLoadingSession, setIsLoadingSession] = useState(true);

  const [sinGuardar, setSinGuardar] = useState(false);
  const [modeloPerdido, setModeloPerdido] = useState<{ nombre: string | null } | null>(null);
  const memoriaDeLaRevision = useRef<MemoriaDeLaRevision>({ firmaDeEtiquetas: null, mergesDeLaTopologia: null });
  const [guardado] = useState(() =>
    crearGuardado<PersistedSession, ModeloGuardado>(() => window.sessionStorage, baseDelNavegador),
  );
  /** Si mientras se recuperaba la sesión ya se eligió otro archivo, gana lo que hizo la persona. */
  const yaEmpezoOtro = useRef(false);
  yaEmpezoOtro.current = Boolean(file || fileId);

  // Restore session on mount
  useEffect(() => {
    let vigente = true;
    void guardado
      .leer()
      .then((leido) => {
        if (!vigente || leido.estado === "nada" || yaEmpezoOtro.current) return;
        const parsed = leido.liviano;

        // Preferencias: no dependen de la geometría, valen también si hay que subir el archivo de nuevo.
        setScale(parsed.scale);
        setPaper(parsed.paper);
        // Una sesión de antes de que existiera el campo se cortaba en cartón: la conserva.
        setPdfPageMode(parsed.pageMode ?? "one_per_sheet");
        setCombineSheets(parsed.combineSheets ?? false);
        setSheetConfig(parsed.sheetConfig);
        setVanosAbiertos(parsed.vanosAbiertos ?? false);
        setPlacaMm(parsePlaca(parsed.placaMm) ?? PLACA_POR_DEFECTO);
        setCortarEscaleras(parsed.cortarEscaleras ?? true);

        if (leido.estado === "sin-modelo") {
          // Las correcciones van por número de grupo: sin su modelo, sobre otro archivo caerían en
          // cualquier pieza. Quedan guardadas, sin aplicar.
          setModeloPerdido({ nombre: parsed.fileName ?? null });
          return;
        }

        setProjectFileName(parsed.fileName ?? null);
        setFileId(parsed.fileId);
        setPreviewObj(leido.pesado.previewObj);
        setPhase1Result(leido.pesado.phase1Result);
        setMinAreaM2(parsed.minAreaM2);
        setSavedOverrides(parsed.overrides);
        setSavedWallWallDecisions(new Map<number, number>(parsed.wallWallDecisions ?? []));
        setSavedMerges(parsed.merges ?? []);
        setSavedSplits(parsed.splits ?? []);
        setSavedMarks(parsed.marks ?? []);
        setSavedUserCuts(parsed.userCuts ?? []);
        setSavedNotes(parsed.notes ?? []);
        setSavedMarkLines(parsed.markLines ?? []);
        setSavedRibs(parsed.ribs ?? []);
        setSavedColumns(parsed.columns ?? []);
        setSavedFlex(parsed.flex ?? []);
        setCaras(parsed.caras ?? {});
        setOperaciones(parsed.operaciones ?? {});
        setCorreccionesDeBorde(parseCorrecciones(parsed.correccionesDeBorde));
        setEdicionesDeBorde(parseEdiciones(parsed.edicionesDeBorde));
      })
      .catch((err: unknown) => console.error("No se pudo recuperar la sesión", err))
      .finally(() => {
        if (vigente) setIsLoadingSession(false);
      });
    return () => {
      vigente = false;
    };
  }, [guardado]);

  useEffect(() => {
    if (phase1Result) setModeloPerdido(null);
  }, [phase1Result]);

  // Mientras el modelo no esté guardado, el navegador pregunta antes de recargar o cerrar.
  useEffect(() => {
    if (!sinGuardar) return;
    const preguntar = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", preguntar);
    return () => window.removeEventListener("beforeunload", preguntar);
  }, [sinGuardar]);

  const persistSession = useCallback(async () => {
    if (!fileId || !phase1Result) return;
    const name = file?.name || projectFileName || phase1Result.stem || "model.obj";
    setProjectFileName(name);
    const persisted: PersistedSession = {
      fileName: name,
      fileId,
      scale,
      paper,
      minAreaM2,
      sheetConfig,
      pageMode: pdfPageMode,
      combineSheets,
      overrides: savedOverrides,
      wallWallDecisions: Array.from(savedWallWallDecisions.entries()),
      merges: savedMerges,
      splits: savedSplits,
      marks: savedMarks,
      userCuts: savedUserCuts,
      notes: savedNotes,
      markLines: savedMarkLines,
      ribs: savedRibs,
      columns: savedColumns,
      flex: savedFlex,
      vanosAbiertos,
      placaMm,
      cortarEscaleras,
      caras,
      operaciones,
      correccionesDeBorde,
      edicionesDeBorde,
    };
    const entro = await guardado.guardar(persisted, { previewObj: previewObj ?? "", phase1Result });
    if (entro !== null) setSinGuardar(!entro);
  }, [guardado, file, fileId, previewObj, phase1Result, projectFileName, scale, paper, pdfPageMode, combineSheets, minAreaM2, sheetConfig, savedOverrides, savedWallWallDecisions, savedMerges, savedSplits, savedMarks, savedUserCuts, savedNotes, savedFlex, savedMarkLines, savedRibs, savedColumns, vanosAbiertos, placaMm, cortarEscaleras, caras, operaciones, correccionesDeBorde, edicionesDeBorde]);

  /**
   * Cada cambio queda en la sesión del navegador, no sólo al pasar a planchas:
   * recargar la revisión tiene que mostrar lo mismo que antes de recargar
   * (ENTREGA_FRONT §6.3). Con un respiro, para no serializar en cada clic.
   */
  useEffect(() => {
    if (isLoadingSession) return;
    const t = setTimeout(() => void persistSession(), 600);
    return () => clearTimeout(t);
  }, [persistSession, isLoadingSession]);

  const applyRestoredState = useCallback((restored: RestoredProjectState) => {
    if (restored.projectFileName != null) setProjectFileName(restored.projectFileName);
    if (restored.minAreaM2 != null) setMinAreaM2(restored.minAreaM2);
    // pinTools es preferencia de cuenta (settings), no del proyecto.
    if (restored.savedMerges != null) setSavedMerges(restored.savedMerges);
    if (restored.savedSplits != null) setSavedSplits(restored.savedSplits);
    if (restored.savedOverrides != null) setSavedOverrides(restored.savedOverrides);
    if (restored.savedWallWallDecisions != null) {
      setSavedWallWallDecisions(restored.savedWallWallDecisions);
    }
    if (restored.savedMarks != null) setSavedMarks(restored.savedMarks);
    if (restored.savedUserCuts != null) setSavedUserCuts(restored.savedUserCuts);
    if (restored.savedNotes != null) setSavedNotes(restored.savedNotes);
    if (restored.savedMarkLines != null) setSavedMarkLines(restored.savedMarkLines);
    if (restored.scale != null) setScale(restored.scale);
    if (restored.paper != null) setPaper(restored.paper);
    if (restored.pdfPageMode != null) setPdfPageMode(restored.pdfPageMode);
    if (restored.combineSheets != null) setCombineSheets(restored.combineSheets);
    if (restored.sheetConfig != null) setSheetConfig(restored.sheetConfig);
    if (restored.vanosAbiertos != null) setVanosAbiertos(restored.vanosAbiertos);
    if (restored.placaMm != null) setPlacaMm(restored.placaMm);
    if (restored.cortarEscaleras != null) setCortarEscaleras(restored.cortarEscaleras);
    if (restored.caras != null) setCaras(restored.caras);
    if (restored.operaciones != null) setOperaciones(restored.operaciones);
    if (restored.correccionesDeBorde != null) setCorreccionesDeBorde(restored.correccionesDeBorde);
    if (restored.edicionesDeBorde != null) setEdicionesDeBorde(restored.edicionesDeBorde);
  }, []);

  const resetProject = useCallback(() => {
    setFile(null);
    setProjectFileName(null);
    setFileId(null);
    setPreviewObj(null);
    setScale(100);
    setPaper("A4");
    setPdfPageMode(MODO_POR_DEFECTO);
    setCombineSheets(JUNTAS_POR_DEFECTO);
    setMinAreaM2(1.0);
    setPinTools(false);
    setPhase1Result(null);
    setNestingData(null);
    setInstructivoData(null);
    setVanosAbiertos(true);
    setPlacaMm(PLACA_POR_DEFECTO);
    setCortarEscaleras(true);
    setCaras({});
    setOperaciones({});
    setCorreccionesDeBorde([]);
    setEdicionesDeBorde([]);
    setSavedOverrides([]);
    setSavedWallWallDecisions(new Map());
    setSavedMerges([]);
    setSavedSplits([]);
    setSavedMarks([]);
    setSavedUserCuts([]);
    setSavedNotes([]);
    setSavedMarkLines([]);
    setSavedRibs([]);
    setSavedColumns([]);
    setSavedFlex([]);
    setAssemblyGuideData(null);
    setSheetConfig({ ...DEFAULT_SHEET });
    memoriaDeLaRevision.current = { firmaDeEtiquetas: null, mergesDeLaTopologia: null };
    setModeloPerdido(null);
    setSinGuardar(false);
    guardado.borrar();
  }, [guardado]);

  return (
    <ProjectContext.Provider
      value={{
        file, setFile,
        projectFileName,
        setProjectFileName,
        fileId, setFileId,
        previewObj, setPreviewObj,
        scale, setScale,
        paper, setPaper,
        pdfPageMode, setPdfPageMode,
        combineSheets, setCombineSheets,
        minAreaM2, setMinAreaM2,
        pinTools, setPinTools,
        phase1Result, setPhase1Result,
        nestingData, setNestingData,
        instructivoData, setInstructivoData,
        vanosAbiertos, setVanosAbiertos,
        placaMm, setPlacaMm,
        cortarEscaleras, setCortarEscaleras,
        caras, setCaras,
        operaciones, setOperaciones,
        correccionesDeBorde, setCorreccionesDeBorde,
        edicionesDeBorde, setEdicionesDeBorde,
        sheetConfig, setSheetConfig,
        savedOverrides, setSavedOverrides,
        savedWallWallDecisions, setSavedWallWallDecisions,
        savedMerges, setSavedMerges,
        savedSplits, setSavedSplits,
        savedMarks, setSavedMarks,
        savedUserCuts, setSavedUserCuts,
        savedNotes, setSavedNotes,
        savedMarkLines, setSavedMarkLines,
        savedRibs, setSavedRibs,
        savedColumns, setSavedColumns,
        savedFlex, setSavedFlex,
        assemblyGuideData, setAssemblyGuideData,
        resetProject,
        persistSession,
        applyRestoredState,
        isLoadingSession,
        sinGuardar,
        modeloPerdido,
        memoriaDeLaRevision,
      }}
    >
      {children}
    </ProjectContext.Provider>
  );
}

export function useProjectContext() {
  const context = useContext(ProjectContext);
  if (context === undefined) {
    throw new Error("useProjectContext must be used within a ProjectProvider");
  }
  return context;
}
