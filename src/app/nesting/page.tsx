"use client";

import { decisionesPorPar } from "@/core/decisiones-por-par";
import { faltaElTamano } from "@/core/medidas-modelo";
import { useEffect, useCallback, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useProjectContext, type PdfPageMode } from "@/context/ProjectContext";
import { useAuth } from "@/context/AuthContext";
import NestingPreview from "@/components/NestingPreview";
import { fetchNestingPreview, resolveOriginalFilename, userCutsForApi, flexForApi, markLinesForApi, ribsForApi, columnsForApi, opcionesDeArmado, operacionesParaApi, type SplitOperation } from "@/services/api";
import type { SheetConfig } from "@/core/types";
import { useProjectStateAutosave } from "@/hooks/useProjectStateAutosave";
import { conOperacion, conOperaciones, sinIgnoradas, type Operacion, type OperacionesProyecto } from "@/core/operaciones";
import { overridesConPiezas, type CambioDePiezas } from "@/core/eliminar-planchas";
import { faltantesNuevos, guardarSacadas, leerSacadas, PARTE_DEL_MODELO, piezasSacadas, SIN_SACADAS, type RecuerdoDeSacadas } from "@/core/piezas-sacadas";
import { leerRanurasQueFallan, type RanuraQueFalla } from "@/core/ranuras-que-fallan";
import { textoSinGuardar } from "@/core/guardado-del-proyecto";
import type { ErrorEnPlancha } from "@/core/verificacion";
import type { ClassificationOverride, NestingPreviewData } from "@/core/pipeline";
import {
  correccionesParaApi,
  fusionarCorrecciones,
  sinCorreccion,
  type CorreccionDeBorde,
} from "@/core/correcciones-borde";
import {
  edicionesParaApi,
  fusionarEdiciones,
  sinEdicion,
  type EdicionDeBorde,
} from "@/core/ediciones-borde";

function overridesToRecord(
  overrides: { groupId: number; newCategory: string }[],
): Record<number, string> {
  const out: Record<number, string> = {};
  for (const o of overrides) out[o.groupId] = o.newCategory;
  return out;
}

function decisionsToRecord(decisions: Map<number, number>): Record<number, number> {
  const out: Record<number, number> = {};
  for (const [k, v] of decisions) out[k] = v;
  return out;
}

export default function NestingPage() {
  const router = useRouter();
  const { token } = useAuth();
  const {
    nestingData,
    sinGuardar,
    setNestingData,
    phase1Result,
    scale,
    setScale,
    paper,
    setPaper,
    pdfPageMode,
    setPdfPageMode,
    combineSheets,
    setCombineSheets,
    minAreaM2,
    sheetConfig,
    setSheetConfig,
    savedOverrides,
    setSavedOverrides,
    savedWallWallDecisions,
    savedMerges,
    savedSplits,
    savedMarks,
    savedUserCuts,
    savedFlex,
    savedMarkLines,
    savedRibs,
    savedColumns,
    vanosAbiertos,
    placaMm,
    cortarEscaleras,
    caras,
    operaciones,
    setOperaciones,
    correccionesDeBorde,
    setCorreccionesDeBorde,
    edicionesDeBorde,
    setEdicionesDeBorde,
    fileId,
    projectFileName,
    persistSession,
    isLoadingSession,
  } = useProjectContext();

  const [isRecomputing, setIsRecomputing] = useState(false);

  const { queuePatch } = useProjectStateAutosave({
    token,
    projectId: fileId,
    enabled: Boolean(token && fileId),
  });

  const savePrintSettings = useCallback(
    (
      newScale: number,
      newConfig: SheetConfig,
      newPaper: string,
      newMode: PdfPageMode,
      newCombine: boolean,
    ) => {
      queuePatch({
        scale_denom: newScale,
        sheet_config: {
          width_m: newConfig.widthM,
          height_m: newConfig.heightM,
          gap_m: newConfig.gapM,
        },
        paper: newPaper,
        page_mode: newMode,
        combine_sheets: newCombine,
      });
    },
    [queuePatch],
  );

  useEffect(() => {
    if (isLoadingSession) return;
    // Sin saber cuánto mide el edificio no se sigue: se contesta en Subir.
    if (faltaElTamano(phase1Result)) router.replace("/home");
    else if (!nestingData) router.replace(phase1Result ? "/review" : "/home");
  }, [isLoadingSession, nestingData, phase1Result, router]);

  // A9: el aviso final ya mostró lo pendiente. La descarga arranca sola
  // (`generar=1`) y, si el usuario vio que no arma y siguió, no se le vuelve a
  // preguntar (`acepto=1`).
  const [confirmando, setConfirmando] = useState(false);
  const handleNestingConfirm = useCallback(async ({ aceptoNoArma }: { aceptoNoArma: boolean }) => {
    setConfirmando(true);
    try {
      await persistSession();
      router.push(`/payment?generar=1${aceptoNoArma ? "&acepto=1" : ""}`);
    } finally {
      setConfirmando(false);
    }
  }, [persistSession, router]);

  const handleAbrirInstructivo = useCallback(() => {
    router.push("/review?assembly=1");
  }, [router]);

  const handleNestingBack = useCallback(() => {
    setNestingData(null);
    router.push("/review");
  }, [setNestingData, router]);

  // El nesting lo calcula el backend; el front sólo le pide el layout con la
  // nueva escala / configuración de plancha.
  const recompute = useCallback(
    async (
      newScale: number,
      newConfig: SheetConfig,
      newPaper: string,
      newMode: PdfPageMode,
      newCombine: boolean,
      cambios: {
        ops?: OperacionesProyecto;
        overrides?: ClassificationOverride[];
        correcciones?: CorreccionDeBorde[];
        ediciones?: EdicionDeBorde[];
      } = {},
    ): Promise<NestingPreviewData | null> => {
      const ops = cambios.ops ?? operaciones;
      const correcciones = cambios.correcciones ?? correccionesDeBorde;
      const ediciones = cambios.ediciones ?? edicionesDeBorde;
      const overrides = cambios.overrides ?? savedOverrides;
      if (!phase1Result || !fileId) return null;
      setIsRecomputing(true);
      try {
        const nesting = await fetchNestingPreview({
          file_id: fileId,
          original_filename: resolveOriginalFilename(projectFileName, phase1Result.stem),
          axis: phase1Result.appliedAxis,
          min_area_m2: minAreaM2,
          merges: savedMerges,
          splits: savedSplits.map((s): SplitOperation => ({ group_id: s.groupId, mode: s.mode })),
          overrides: overridesToRecord(overrides),
          wall_wall_decisions: decisionsToRecord(savedWallWallDecisions),
          wall_wall_decisions_by_pair: decisionesPorPar(
            savedWallWallDecisions,
            phase1Result.wallWallJoints ?? [],
          ),
          marks: savedMarks,
          sheet_config: {
            width_m: newConfig.widthM,
            height_m: newConfig.heightM,
            gap_m: newConfig.gapM,
          },
          scale_denom: newScale,
          paper: newPaper,
          page_mode: newMode,
          combine_sheets: newCombine,
          user_cuts: userCutsForApi(savedUserCuts),
          flex: flexForApi(savedFlex),
          mark_lines: markLinesForApi(savedMarkLines),
          ribs: ribsForApi(savedRibs),
          columns: columnsForApi(savedColumns),
          ...opcionesDeArmado(vanosAbiertos, caras, placaMm, cortarEscaleras),
          ...operacionesParaApi(ops),
          ...correccionesParaApi(correcciones),
          ...edicionesParaApi(ediciones),
        }, token);
        setNestingData(nesting);
        savePrintSettings(newScale, newConfig, newPaper, newMode, newCombine);
        return nesting;
      } catch (err: unknown) {
        console.error(err);
        alert(err instanceof Error ? err.message : "No se pudo recalcular el nesting.");
        return null;
      } finally {
        setIsRecomputing(false);
      }
    },
    [phase1Result, fileId, projectFileName, minAreaM2, savedMerges, savedSplits, savedOverrides, savedWallWallDecisions, savedMarks, savedUserCuts, savedFlex, savedMarkLines, savedRibs, savedColumns, vanosAbiertos, cortarEscaleras, caras, operaciones, correccionesDeBorde, edicionesDeBorde, setNestingData, token, savePrintSettings],
  );

  const handleSheetConfigChange = useCallback((newConfig: SheetConfig) => {
    setSheetConfig(newConfig);
    void recompute(scale, newConfig, paper, pdfPageMode, combineSheets);
  }, [recompute, scale, paper, pdfPageMode, combineSheets, setSheetConfig]);

  const handleScaleChange = useCallback((newScale: number) => {
    setScale(newScale);
    void recompute(newScale, sheetConfig, paper, pdfPageMode, combineSheets);
  }, [recompute, sheetConfig, paper, pdfPageMode, combineSheets, setScale]);

  // En modo cartón (one_per_sheet) la plancha = papel, así que cambiar el papel
  // o el modo cambia el preview → hay que recalcular.
  const handlePaperChange = useCallback((newPaper: string) => {
    setPaper(newPaper);
    void recompute(scale, sheetConfig, newPaper, pdfPageMode, combineSheets);
  }, [recompute, scale, sheetConfig, pdfPageMode, combineSheets, setPaper]);

  const handlePageModeChange = useCallback((newMode: PdfPageMode) => {
    setPdfPageMode(newMode);
    void recompute(scale, sheetConfig, paper, newMode, combineSheets);
  }, [recompute, scale, sheetConfig, paper, combineSheets, setPdfPageMode]);

  // Planchas combinadas: paredes + pisos anidados en las mismas planchas.
  const handleCombineSheetsChange = useCallback((next: boolean) => {
    setCombineSheets(next);
    void recompute(scale, sheetConfig, paper, pdfPageMode, next);
  }, [recompute, scale, sheetConfig, paper, pdfPageMode, setCombineSheets]);

  // §6.11: una decisión sobre un elemento se guarda en el proyecto (campo
  // `operaciones`, aparte de `marks`) y se vuelve a pedir el nesting con ella.
  const aplicarOperaciones = useCallback((ops: OperacionesProyecto) => {
    setOperaciones(ops);
    queuePatch({ operaciones: ops });
    void recompute(scale, sheetConfig, paper, pdfPageMode, combineSheets, { ops });
  }, [setOperaciones, queuePatch, recompute, scale, sheetConfig, paper, pdfPageMode, combineSheets]);

  const handleOperacion = useCallback(
    (grupo: number, elemento: string, op: Operacion | null) =>
      aplicarOperaciones(conOperacion(operaciones, grupo, elemento, op)),
    [aplicarOperaciones, operaciones],
  );

  // Selección múltiple: todas las decisiones juntas, un solo recálculo.
  const handleOperaciones = useCallback(
    (cambios: Array<{ grupo: number; elemento: string; operacion: Operacion | null }>) =>
      aplicarOperaciones(conOperaciones(operaciones, cambios)),
    [aplicarOperaciones, operaciones],
  );

  const handleQuitarIgnoradas = useCallback(
    () => aplicarOperaciones(sinIgnoradas(operaciones, nestingData?.operacionesIgnoradas ?? [])),
    [aplicarOperaciones, operaciones, nestingData],
  );

  // Eliminar o recuperar piezas (y líneas) desde la plancha: un descarte
  // (`overrides`) más las decisiones por línea, en un solo recálculo. Lo que cada
  // pieza tenía antes y su código se recuerdan para poder recuperarla y para que se
  // llame igual al volver de la Descarga.
  const [sacadas, setSacadas] = useState(SIN_SACADAS);
  useEffect(() => setSacadas(leerSacadas(fileId)), [fileId]);
  const [ranurasQueFallan, setRanurasQueFallan] = useState<RanuraQueFalla[]>([]);
  useEffect(() => setRanurasQueFallan(leerRanurasQueFallan(fileId)), [fileId]);
  const handleCambiarPiezas = useCallback((cambio: CambioDePiezas) => {
    const nombres = new Map(sacadas.nombres);
    const previos = new Map(sacadas.previos);
    const faltan = new Map(sacadas.faltan);
    const sacar = cambio.eliminar ?? [];
    for (const p of sacar) {
      const antes = savedOverrides.find((o) => o.groupId === p.grupo);
      if (antes && antes.newCategory !== "discard") previos.set(p.grupo, antes);
      // Volver a sacar una de la que no se sabe el código: el texto de reemplazo no es un código.
      if (p.nombre !== PARTE_DEL_MODELO) nombres.set(p.grupo, p.nombre);
    }
    for (const g of [...sacar.map((p) => p.grupo), ...(cambio.restaurar ?? [])]) faltan.delete(g);
    const recordar = (r: RecuerdoDeSacadas) => {
      setSacadas(r);
      guardarSacadas(fileId, r);
    };
    const overrides = overridesConPiezas(savedOverrides, cambio, previos);
    recordar({ ...sacadas, nombres, previos, faltan });
    const ops = cambio.operaciones?.length ? conOperaciones(operaciones, cambio.operaciones) : operaciones;
    setSavedOverrides(overrides);
    if (ops !== operaciones) setOperaciones(ops);
    queuePatch({ overrides: overridesToRecord(overrides), ...(ops !== operaciones ? { operaciones: ops } : {}) });
    const antes = nestingData?.verificacion;
    void recompute(scale, sheetConfig, paper, pdfPageMode, combineSheets, { overrides, ops }).then((nuevo) => {
      // Sólo sacó: lo que ahora falta y antes no, falta por eso. Si a la vez volvió otra, no se sabe.
      const claves = sacar.length > 0 && !cambio.restaurar?.length ? faltantesNuevos(antes, nuevo?.verificacion) : [];
      if (claves.length === 0) return;
      for (const p of sacar) faltan.set(p.grupo, claves);
      recordar({ ...sacadas, nombres, previos, faltan: new Map(faltan) });
    });
  }, [sacadas, fileId, nestingData, savedOverrides, setSavedOverrides, operaciones, setOperaciones, queuePatch, recompute, scale, sheetConfig, paper, pdfPageMode, combineSheets]);
  const eliminadas = useMemo(
    () => piezasSacadas(savedOverrides, phase1Result?.groups ?? [], sacadas),
    [savedOverrides, phase1Result, sacadas],
  );

  // §6.14: una corrección de borde cambia la pieza: se guarda y se vuelve a
  // pedir el nesting, que trae también la verificación nueva.
  const aplicarCorrecciones = useCallback((correcciones: CorreccionDeBorde[]) => {
    setCorreccionesDeBorde(correcciones);
    queuePatch({ correcciones_de_borde: correcciones });
    void recompute(scale, sheetConfig, paper, pdfPageMode, combineSheets, { correcciones });
  }, [setCorreccionesDeBorde, queuePatch, recompute, scale, sheetConfig, paper, pdfPageMode, combineSheets]);
  const handleCorregirBorde = useCallback(
    (nuevas: CorreccionDeBorde[]) => aplicarCorrecciones(fusionarCorrecciones(correccionesDeBorde, nuevas)),
    [aplicarCorrecciones, correccionesDeBorde],
  );
  const handleQuitarCorreccion = useCallback(
    (par: { grupo: number; contra: number }) => aplicarCorrecciones(sinCorreccion(correccionesDeBorde, par)),
    [aplicarCorrecciones, correccionesDeBorde],
  );

  // §6.21: un borde corrido a mano cambia la pieza: se guarda y se vuelve a
  // pedir el nesting, que trae también la verificación medida con la pieza editada.
  const aplicarEdiciones = useCallback((ediciones: EdicionDeBorde[]) => {
    setEdicionesDeBorde(ediciones);
    queuePatch({ ediciones_de_borde: ediciones });
    void recompute(scale, sheetConfig, paper, pdfPageMode, combineSheets, { ediciones });
  }, [setEdicionesDeBorde, queuePatch, recompute, scale, sheetConfig, paper, pdfPageMode, combineSheets]);
  const handleEditarBorde = useCallback(
    (nuevas: EdicionDeBorde[]) => aplicarEdiciones(fusionarEdiciones(edicionesDeBorde, nuevas)),
    [aplicarEdiciones, edicionesDeBorde],
  );
  const handleQuitarEdicion = useCallback(
    (e: Pick<EdicionDeBorde, "grupo" | "borde">) => aplicarEdiciones(sinEdicion(edicionesDeBorde, e)),
    [aplicarEdiciones, edicionesDeBorde],
  );

  // §6.12: un error tocado en la plancha se abre en el instructivo, por los
  // grupos de su nudo (o de su pieza si no tiene nudo).
  const handleAbrirError = useCallback((e: ErrorEnPlancha) => {
    const nudo = e.nudo != null ? nestingData?.verificacion?.nudos.find((n) => n.id === e.nudo) : null;
    const grupos = nudo?.grupos ?? [e.grupo];
    router.push(`/review?assembly=1&nudo=${grupos.join(",")}`);
  }, [nestingData, router]);

  if (isLoadingSession) return null;
  if (!nestingData) return null;

  return (
    <NestingPreview
      nesting={nestingData}
      placaMm={placaMm}
      onConfirm={handleNestingConfirm}
      onBack={handleNestingBack}
      sheetConfig={sheetConfig}
      onSheetConfigChange={handleSheetConfigChange}
      scaleDenom={scale}
      onScaleChange={handleScaleChange}
      paper={paper}
      onPaperChange={handlePaperChange}
      pageMode={pdfPageMode}
      onPageModeChange={handlePageModeChange}
      combineSheets={combineSheets}
      onCombineSheetsChange={handleCombineSheetsChange}
      isRecomputing={isRecomputing}
      onOperacion={handleOperacion}
      onOperaciones={handleOperaciones}
      onQuitarIgnoradas={handleQuitarIgnoradas}
      onCambiarPiezas={handleCambiarPiezas}
      eliminadas={eliminadas}
      onCorregirBorde={handleCorregirBorde}
      onQuitarCorreccion={handleQuitarCorreccion}
      onEditarBorde={handleEditarBorde}
      onQuitarEdicion={handleQuitarEdicion}
      onAbrirError={handleAbrirError}
      onAbrirInstructivo={handleAbrirInstructivo}
      onAbrirNudo={(grupos) => router.push(`/review?assembly=1&nudo=${grupos.join(",")}`)}
      confirmando={confirmando}
      ranurasQueFallan={ranurasQueFallan}
      sinGuardar={sinGuardar ? textoSinGuardar(Boolean(token)) : null}
    />
  );
}
