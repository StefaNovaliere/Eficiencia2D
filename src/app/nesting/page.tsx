"use client";

import { decisionesPorPar } from "@/core/decisiones-por-par";
import { useEffect, useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { useProjectContext, type PdfPageMode } from "@/context/ProjectContext";
import { useAuth } from "@/context/AuthContext";
import NestingPreview from "@/components/NestingPreview";
import { fetchNestingPreview, resolveOriginalFilename, userCutsForApi, flexForApi, markLinesForApi, ribsForApi, columnsForApi, opcionesDeArmado, type SplitOperation } from "@/services/api";
import type { SheetConfig } from "@/core/types";
import { useProjectStateAutosave } from "@/hooks/useProjectStateAutosave";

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
    caras,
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
    if (!isLoadingSession && !nestingData) {
      router.replace(phase1Result ? "/review" : "/home");
    }
  }, [isLoadingSession, nestingData, phase1Result, router]);

  const handleNestingConfirm = useCallback(async () => {
    await persistSession();
    router.push("/payment");
  }, [persistSession, router]);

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
    ) => {
      if (!phase1Result || !fileId) return;
      setIsRecomputing(true);
      try {
        const nesting = await fetchNestingPreview({
          file_id: fileId,
          original_filename: resolveOriginalFilename(projectFileName, phase1Result.stem),
          axis: phase1Result.appliedAxis,
          min_area_m2: minAreaM2,
          merges: savedMerges,
          splits: savedSplits.map((s): SplitOperation => ({ group_id: s.groupId, mode: s.mode })),
          overrides: overridesToRecord(savedOverrides),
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
          ...opcionesDeArmado(vanosAbiertos, caras),
        }, token);
        setNestingData(nesting);
        savePrintSettings(newScale, newConfig, newPaper, newMode, newCombine);
      } catch (err: unknown) {
        console.error(err);
        alert(err instanceof Error ? err.message : "No se pudo recalcular el nesting.");
      } finally {
        setIsRecomputing(false);
      }
    },
    [phase1Result, fileId, projectFileName, minAreaM2, savedMerges, savedSplits, savedOverrides, savedWallWallDecisions, savedMarks, savedUserCuts, savedFlex, savedMarkLines, savedRibs, savedColumns, vanosAbiertos, caras, setNestingData, token, savePrintSettings],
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

  if (isLoadingSession) return null;
  if (!nestingData) return null;

  return (
    <NestingPreview
      nesting={nestingData}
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
    />
  );
}
