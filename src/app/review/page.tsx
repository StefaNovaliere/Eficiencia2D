"use client";

import { EsperaAgotadaError } from "@/services/api-base";
import { faltaElTamano } from "@/core/medidas-modelo";
import { usePreguntaDelEje } from "@/core/use-pregunta-del-eje";
import { PLACA_POR_DEFECTO } from "@/core/placa";
import { decisionesPorPar } from "@/core/decisiones-por-par";
import { Suspense, useEffect, useCallback, useState, useRef, useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useProjectContext } from "@/context/ProjectContext";
import { useAuth } from "@/context/AuthContext";
import ReviewScreen from "@/components/ReviewScreen";
import type { ClassificationOverride } from "@/core/pipeline";
import type { UserCut } from "@/core/user-cuts";
import type { GroupNote } from "@/core/group-notes";
import { conEtiquetasDeCorte } from "@/core/assembly-cutset";
import {
  recomputeTopology,
  fetchNestingPreview,
  fetchVerificacion,
  opcionesDeArmado,
  operacionesParaApi,
  correccionesParaApi,
  edicionesParaApi,
  fetchEfectosVerificacion,
  empezarArregloIA,
  verArregloIA,
  cancelarArregloIA,
  type NestingPreviewPayload,
  userCutsForApi,
  groupNotesForApi,
  flexForApi,
  markLinesForApi,
  ribsForApi,
  columnsForApi,
  resolveOriginalFilename,
  overridesToRecord,
  buildRecomputePayload,
  needsTopologyRefresh,
  topologySignature,
  type AssemblyPreviewRequest,
  type RecomputePayload,
  type SplitOperation,
} from "@/services/api";
import { buildAssemblyGuideFromTopology } from "@/core/assembly-guide-build";
import type { FaceCategory } from "@/core/group-classifier";
import { useHayIA } from "@/hooks/useHayIA";
import type { PasoArregloIA } from "@/core/arreglo-ia";
import { useProjectStateAutosave } from "@/hooks/useProjectStateAutosave";
import { buildReviewEditingPatch } from "@/services/project-state";
import { useSettings } from "@/context/SettingsContext";

function decisionsToRecord(decisions: Map<number, number>): Record<number, number> {
  const out: Record<number, number> = {};
  for (const [k, v] of decisions) out[k] = v;
  return out;
}

function ReviewPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { token } = useAuth();
  const { settings, updateSettings, isLoadingSettings } = useSettings();
  const openAssemblyInstructivo = searchParams.get("assembly") === "1";
  // `?nudo=14,17`: los grupos del nudo a abrir (un error tocado en la plancha).
  const nudoParam = searchParams.get("nudo");
  const nudoInicial = useMemo(() => {
    const grupos = (nudoParam ?? "").split(",").map(Number).filter((g) => Number.isInteger(g) && g >= 0);
    return grupos.length > 0 ? grupos : null;
  }, [nudoParam]);
  const {
    phase1Result,
    setPhase1Result,
    minAreaM2,
    setMinAreaM2,
    pinTools,
    setPinTools,
    savedOverrides,
    setSavedOverrides,
    savedWallWallDecisions,
    setSavedWallWallDecisions,
    savedMerges,
    setSavedMerges,
    savedSplits,
    setSavedSplits,
    savedMarks,
    setSavedMarks,
    savedUserCuts,
    setSavedUserCuts,
    savedNotes,
    setSavedNotes,
    savedFlex,
    savedMarkLines,
    setSavedMarkLines,
    savedRibs,
    savedColumns,
    fileId,
    projectFileName,
    scale,
    setScale,
    sheetConfig,
    paper,
    pdfPageMode,
    combineSheets,
    setNestingData,
    instructivoData,
    setInstructivoData,
    vanosAbiertos,
    placaMm,
    cortarEscaleras,
    caras,
    operaciones,
    correccionesDeBorde,
    edicionesDeBorde,
    isLoadingSession,
    resetProject,
  } = useProjectContext();

  const [isGenerating, setIsGenerating] = useState(false);
  const [isRecomputing, setIsRecomputing] = useState(false);
  const [isSavingOnExit, setIsSavingOnExit] = useState(false);
  /** Evita pisar un cambio local con la hidratación tardía de settings. */
  const pinToolsHydratedRef = useRef(false);

  const { queuePatch, flushPatch, hasPendingChanges } = useProjectStateAutosave({
    token,
    projectId: fileId,
    enabled: Boolean(token && fileId),
  });

  // Preferencia de cuenta: fijar_herramientas vive en /api/settings/me.
  useEffect(() => {
    if (isLoadingSettings || pinToolsHydratedRef.current) return;
    if (!token) {
      pinToolsHydratedRef.current = true;
      return;
    }
    if (!settings) return;

    const raw = settings.preferencias_interfaz?.fijar_herramientas;
    if (typeof raw === "boolean") setPinTools(raw);
    pinToolsHydratedRef.current = true;
  }, [token, settings, isLoadingSettings, setPinTools]);

  const saveGeometryState = useCallback(
    (patch: Partial<Pick<RecomputePayload, "axis" | "min_area_m2" | "merges" | "splits">>) => {
      if (!token || !fileId) return;
      queuePatch({
        ...(patch.axis != null ? { axis: patch.axis } : {}),
        ...(patch.min_area_m2 != null ? { min_area_m2: patch.min_area_m2 } : {}),
        ...(patch.merges != null ? { merges: patch.merges } : {}),
        ...(patch.splits != null ? { splits: patch.splits } : {}),
      });
    },
    [token, fileId, queuePatch],
  );

  const lastEditingPatchKey = useRef<string | null>(null);

  const handleEditingStateChange = useCallback(
    (snapshot: Parameters<typeof buildReviewEditingPatch>[0]) => {
      // El estado ya es el del proyecto (useEstadoRevision): acá sólo se
      // guarda. Copiarlo de vuelta al proyecto volvía a disparar este efecto.
      const fullPatch = buildReviewEditingPatch(snapshot);
      const patchKey = JSON.stringify(fullPatch);
      if (lastEditingPatchKey.current === patchKey) return;
      lastEditingPatchKey.current = patchKey;

      // Autosave periódico (debounce): útil si se corta la luz / se cierra la pestaña.
      queuePatch(fullPatch);
    },
    [queuePatch],
  );

  useEffect(() => {
    // Sin saber cuánto mide el edificio no se sigue: se contesta en Subir.
    if (!isLoadingSession && (!phase1Result || faltaElTamano(phase1Result))) {
      router.replace("/home");
    }
  }, [isLoadingSession, phase1Result, router]);

  // Categorías que reflejan las etiquetas que tenemos ahora mismo. `null` hasta
  // la primera pasada, donde la topología recién cargada ya está al día.
  const labeledSignature = useRef<string | null>(null);
  // Descarta respuestas viejas: si el usuario sigue recategorizando mientras
  // vuelve un refresco, gana el último pedido.
  const labelRefreshSeq = useRef(0);

  /**
   * Mientras el instructivo está abierto no se pide `/recompute`
   * (CONTRATO_verificacion §0): cada acción se resuelve con `/verificacion`, que
   * trae las piezas recortadas y sus etiquetas. La topología de la revisión —
   * que el instructivo no usa para dibujar — se pone al día al cerrarlo.
   *
   * `mergesDeLaTopologia`: las fusiones que refleja `phase1Result` cuando el
   * instructivo aplicó otras; `null` = está al día.
   */
  const [instructivoAbierto, setInstructivoAbierto] = useState(false);
  /** Etiquetas de la última verificación y el estado al que corresponden. */
  const etiquetasVerificadas = useRef<{ firma: string; panelIdByGroup: Record<number, string> } | null>(
    null,
  );
  const mergesDeLaTopologia = useRef<string | null>(null);

  // Toda edición geométrica (eje, área, fusión, división) re-deriva la
  // topología en el backend, que es la fuente de verdad. El front sólo arma el
  // payload con el estado actual + el cambio puntual.
  const runRecompute = useCallback(
    async (
      next: Partial<
        Pick<RecomputePayload, "axis" | "min_area_m2" | "merges" | "splits" | "overrides">
      >,
    ) => {
      if (!fileId || !phase1Result) return;
      const payload = buildRecomputePayload(
        {
          fileId,
          originalFilename: resolveOriginalFilename(projectFileName, phase1Result.stem),
          axis: phase1Result.appliedAxis,
          minAreaM2,
          merges: savedMerges,
          splits: savedSplits.map((s): SplitOperation => ({ group_id: s.groupId, mode: s.mode })),
          // Sin esto el backend arma el instructivo con la clasificación
          // automática y las recategorizaciones no se reflejan.
          overrides: overridesToRecord(savedOverrides),
          // La escala hace fiel a la topología: los recortes de encaje valen
          // 3 mm de MDF, que son 6 cm de edificio a 1:20 y 60 cm a 1:200. Sin
          // mandarla, el backend devuelve la proyección cruda.
          scaleDenom: scale,
          wallWallDecisions: decisionsToRecord(savedWallWallDecisions),
          wallWallDecisionsByPair: decisionesPorPar(
            savedWallWallDecisions,
            phase1Result.wallWallJoints ?? [],
          ),
          vanosAbiertos,
          placaMm,
          cortarEscaleras,
        },
        next,
      );
      setIsRecomputing(true);
      try {
        const updated = await recomputeTopology(payload, token);
        // La topología vuelve con las etiquetas ya numeradas para estos overrides.
        labeledSignature.current = topologySignature({
          overrides: payload.overrides ?? {},
          scaleDenom: payload.scale_denom ?? scale,
          wallWallDecisions: payload.wall_wall_decisions ?? {},
          vanosAbiertos: payload.vanos_abiertos !== false,
          placaMm: payload.espesor_placa_mm ?? PLACA_POR_DEFECTO,
          cortarEscaleras: payload.cortar_escaleras !== false,
        });
        labelRefreshSeq.current += 1; // invalida cualquier refresco en vuelo
        mergesDeLaTopologia.current = null; // la topología ya refleja estas fusiones
        setPhase1Result(updated);
        saveGeometryState({
          axis: payload.axis,
          min_area_m2: payload.min_area_m2,
          merges: payload.merges,
          splits: payload.splits,
        });
      } catch (err: unknown) {
        console.error(err);
        alert(
          err instanceof Error
            ? `No se pudo recalcular en el servidor: ${err.message}`
            : "No se pudo recalcular en el servidor.",
        );
      } finally {
        setIsRecomputing(false);
      }
    },
    [fileId, projectFileName, phase1Result, minAreaM2, savedMerges, savedSplits, savedOverrides, scale, savedWallWallDecisions, vanosAbiertos, placaMm, cortarEscaleras, setPhase1Result, token, saveGeometryState],
  );

  /**
   * Las etiquetas de pieza (A1/B2…) las numera el backend sobre los grupos NO
   * descartados. Recategorizar no dispara ningún recompute, así que la lista de
   * componentes y el visor se quedaban con la numeración vieja mientras la
   * plancha de corte salía con la nueva: los mismos paneles con dos nombres.
   *
   * Se refrescan pidiéndoselas al backend (nunca replicando su numeración acá),
   * con un respiro para no mandar un pedido por clic, y aplicando SÓLO las
   * etiquetas: la geometría no cambió y reemplazar la topología entera
   * reconstruiría la escena 3D al pedo.
   */
  useEffect(() => {
    if (!fileId || !phase1Result) return;
    // Con el instructivo abierto las etiquetas salen del set de corte, no de
    // acá: este pedido (16 a 43 s en un modelo grande) corría después de cada
    // botón y competía con la verificación. Se hace al cerrar. Si además hay
    // fusiones pendientes, el recálculo completo ya trae las etiquetas.
    if (instructivoAbierto || mergesDeLaTopologia.current !== null) return;

    const signature = topologySignature({
      overrides: overridesToRecord(savedOverrides),
      scaleDenom: scale,
      wallWallDecisions: decisionsToRecord(savedWallWallDecisions),
      vanosAbiertos,
      placaMm,
      cortarEscaleras,
    });
    if (
      !needsTopologyRefresh({
        placementsFieles: phase1Result.placementsFieles,
        currentSignature: signature,
        lastRequestedSignature: labeledSignature.current,
      })
    ) {
      labeledSignature.current = signature;
      return;
    }

    // La última verificación ya trae las etiquetas de este estado: son las
    // mismas que daría /recompute (CONTRATO_verificacion §0.2), sin los 10 a
    // 40 s que tarda en un modelo grande. Se aplican sólo las etiquetas.
    const verificadas = etiquetasVerificadas.current;
    if (verificadas && verificadas.firma === signature) {
      labeledSignature.current = signature;
      labelRefreshSeq.current += 1; // invalida cualquier refresco en vuelo
      setPhase1Result({ ...phase1Result, panelIdByGroup: verificadas.panelIdByGroup });
      return;
    }

    const timer = setTimeout(() => {
      const seq = ++labelRefreshSeq.current;
      const payload = buildRecomputePayload({
        fileId,
        originalFilename: resolveOriginalFilename(projectFileName, phase1Result.stem),
        axis: phase1Result.appliedAxis,
        minAreaM2,
        merges: savedMerges,
        splits: savedSplits.map((s): SplitOperation => ({ group_id: s.groupId, mode: s.mode })),
        overrides: overridesToRecord(savedOverrides),
        scaleDenom: scale,
        wallWallDecisions: decisionsToRecord(savedWallWallDecisions),
        wallWallDecisionsByPair: decisionesPorPar(
          savedWallWallDecisions,
          phase1Result.wallWallJoints ?? [],
        ),
        vanosAbiertos,
        placaMm,
        cortarEscaleras,
      });

      void recomputeTopology(payload, token)
        .then((updated) => {
          if (seq !== labelRefreshSeq.current) return; // quedó vieja
          labeledSignature.current = signature;
          // Se aplican sólo los campos que dependen de la escala y las
          // categorías. Reemplazar la topología entera reconstruiría la escena
          // 3D (las caras son las mismas) sin ninguna necesidad.
          setPhase1Result({
            ...phase1Result,
            panelIdByGroup: updated.panelIdByGroup,
            placements: updated.placements,
            placementsFieles: updated.placementsFieles,
            plateThicknessM: updated.plateThicknessM,
            warnings: updated.warnings,
          });
        })
        .catch((err: unknown) => {
          // Se siguen viendo los datos anteriores: molesto, pero no rompe la
          // revisión. Se reintenta al próximo cambio.
          console.error("No se pudo refrescar la topología", err);
        });
    }, 700);

    return () => clearTimeout(timer);
  }, [
    savedOverrides,
    fileId,
    phase1Result,
    projectFileName,
    minAreaM2,
    savedMerges,
    savedSplits,
    scale,
    savedWallWallDecisions,
    vanosAbiertos,
    placaMm,
    cortarEscaleras,
    token,
    setPhase1Result,
    instructivoAbierto,
  ]);

  const preguntaDelEje = usePreguntaDelEje(fileId, phase1Result?.ejeDudoso);

  const handleRotateAxis = useCallback(() => {
    if (!phase1Result) return;
    const newAxis = phase1Result.appliedAxis === "Y" ? "Z" : "Y";
    setSavedOverrides([]);
    // `savedOverrides` sigue teniendo el valor viejo en este render (setState es
    // asincrónico): hay que mandar el vacío explícito, no dejar que lo resuelva
    // el default de runRecompute.
    void runRecompute({ axis: newAxis, overrides: {} });
  }, [phase1Result, runRecompute, setSavedOverrides]);

  const handleMinAreaChange = useCallback(
    (newArea: number) => {
      setMinAreaM2(newArea);
      setSavedOverrides([]);
      void runRecompute({ min_area_m2: newArea, overrides: {} });
    },
    [setMinAreaM2, runRecompute, setSavedOverrides],
  );

  const handlePinToolsChange = useCallback(
    (pin: boolean) => {
      setPinTools(pin);
      pinToolsHydratedRef.current = true;

      // Preferencia de usuario (configuración de cuenta).
      if (token) {
        void updateSettings({
          preferencias_interfaz: {
            ...(settings?.preferencias_interfaz ?? {}),
            fijar_herramientas: pin,
          },
        }).catch(() => {
          /* El toggle ya reflejó el cambio local. */
        });
      }

      // También al estado del proyecto, por si el backend lo usa en estado.json.
      if (token && fileId) queuePatch({ pin_tools: pin });
    },
    [setPinTools, token, fileId, queuePatch, updateSettings, settings?.preferencias_interfaz],
  );

  const handleAddMerge = useCallback(
    (cluster: number[]) => {
      const next = [...savedMerges, cluster];
      setSavedMerges(next);
      void runRecompute({ merges: next });
    },
    [savedMerges, setSavedMerges, runRecompute],
  );

  /**
   * Fusiones que cambia una acción de la verificación (aplicar o deshacer). No
   * recalcula la topología: el instructivo pide `/verificacion` con estas
   * fusiones y dibuja con lo que vuelve. Queda anotado que la topología de la
   * revisión está atrasada, para ponerla al día al cerrar el instructivo.
   */
  const handleMergesDeInstructivo = useCallback(
    (next: number[][]) => {
      const nuevas = JSON.stringify(next);
      if (mergesDeLaTopologia.current === null) {
        mergesDeLaTopologia.current = JSON.stringify(savedMerges);
      }
      // Volver a las fusiones que la topología ya tiene (Deshacer) la deja al día.
      if (mergesDeLaTopologia.current === nuevas) mergesDeLaTopologia.current = null;
      setSavedMerges(next);
      saveGeometryState({ merges: next });
    },
    [savedMerges, setSavedMerges, saveGeometryState],
  );

  useEffect(() => {
    if (instructivoAbierto || mergesDeLaTopologia.current === null) return;
    void runRecompute({ merges: savedMerges });
    // Sólo al cerrar el instructivo: `runRecompute` cambia con cada edición.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [instructivoAbierto]);

  const handleRemoveMerge = useCallback(
    (index: number) => {
      const next = savedMerges.filter((_, i) => i !== index);
      setSavedMerges(next);
      void runRecompute({ merges: next });
    },
    [savedMerges, setSavedMerges, runRecompute],
  );

  const handleReplaceMerges = useCallback(
    (next: number[][]) => {
      setSavedMerges(next);
      // Devuelve el recálculo para quien necesite esperarlo (Deshacer de una
      // acción de la verificación); los demás lo ignoran.
      return runRecompute({ merges: next });
    },
    [setSavedMerges, runRecompute],
  );

  const handleAddSplit = useCallback(
    (groupId: number, mode: "components" | "panels") => {
      const next = [...savedSplits, { groupId, mode }];
      setSavedSplits(next);
      void runRecompute({ splits: next.map((s): SplitOperation => ({ group_id: s.groupId, mode: s.mode })) });
    },
    [savedSplits, setSavedSplits, runRecompute],
  );

  const handleReviewConfirm = useCallback(
    async (
      overrides: ClassificationOverride[],
      wallWallDecisions: Map<number, number>,
      marks: number[],
      userCuts: UserCut[],
      notes: GroupNote[],
    ) => {
      if (!phase1Result || !fileId) return;

      setSavedOverrides(overrides);
      setSavedWallWallDecisions(wallWallDecisions);
      setSavedMarks(marks);
      setSavedUserCuts(userCuts);
      setSavedNotes(notes);
      setIsGenerating(true);

      try {
        const originalFilename = resolveOriginalFilename(projectFileName, phase1Result.stem);
        const nesting = await fetchNestingPreview({
          file_id: fileId,
          original_filename: originalFilename,
          axis: phase1Result.appliedAxis,
          min_area_m2: minAreaM2,
          merges: savedMerges,
          splits: savedSplits.map((s): SplitOperation => ({ group_id: s.groupId, mode: s.mode })),
          overrides: overridesToRecord(overrides),
          wall_wall_decisions: decisionsToRecord(wallWallDecisions),
          wall_wall_decisions_by_pair: decisionesPorPar(
            wallWallDecisions,
            phase1Result.wallWallJoints ?? [],
          ),
          marks,
          sheet_config: {
            width_m: sheetConfig.widthM,
            height_m: sheetConfig.heightM,
            gap_m: sheetConfig.gapM,
          },
          scale_denom: scale,
          paper,
          page_mode: pdfPageMode,
          combine_sheets: combineSheets,
          user_cuts: userCutsForApi(userCuts),
          flex: flexForApi(savedFlex),
          mark_lines: markLinesForApi(savedMarkLines),
          ribs: ribsForApi(savedRibs),
          columns: columnsForApi(savedColumns),
          ...opcionesDeArmado(vanosAbiertos, caras, placaMm, cortarEscaleras),
          ...operacionesParaApi(operaciones),
          ...correccionesParaApi(correccionesDeBorde),
        ...edicionesParaApi(edicionesDeBorde),
        }, token);
        setNestingData(nesting);
        if (token && fileId) {
          queuePatch({
            overrides: Object.fromEntries(
              overrides.map((o) => [String(o.groupId), o.newCategory]),
            ),
            wall_wall_decisions: decisionsToRecord(wallWallDecisions),
            marks,
            user_cuts: userCutsForApi(userCuts),
            notes: groupNotesForApi(notes),
            mark_lines: markLinesForApi(savedMarkLines),
            scale_denom: scale,
            sheet_config: {
              width_m: sheetConfig.widthM,
              height_m: sheetConfig.heightM,
              gap_m: sheetConfig.gapM,
            },
            paper,
            page_mode: pdfPageMode,
          });
        }
        router.push("/nesting");
      } catch (err: unknown) {
        console.error(err);
        alert(err instanceof Error ? err.message : "Error al previsualizar el nesting.");
        setIsGenerating(false);
      }
    },
    [
      fileId,
      projectFileName,
      phase1Result,
      minAreaM2,
      savedMerges,
      savedSplits,
      savedFlex,
      savedMarkLines,
      savedRibs,
      savedColumns,
      sheetConfig,
      scale,
      paper,
      pdfPageMode,
      combineSheets,
      vanosAbiertos,
      placaMm,
      cortarEscaleras,
      caras,
      operaciones,
      correccionesDeBorde,
      edicionesDeBorde,
      setSavedOverrides,
      setSavedWallWallDecisions,
      setSavedMarks,
      setSavedUserCuts,
      setSavedNotes,
      setNestingData,
      router,
      token,
      queuePatch,
    ],
  );

  const handleReviewCancel = useCallback(
    async (snapshot: Parameters<typeof buildReviewEditingPatch>[0]) => {
      if (isSavingOnExit) return;
      setIsSavingOnExit(true);

      // Sincronizar contexto + encolar el snapshot actual (incluye borrados).
      setSavedOverrides(snapshot.overrides);
      setSavedWallWallDecisions(snapshot.wallWallDecisions);
      setSavedMarks(snapshot.marks);
      setSavedUserCuts(snapshot.userCuts);
      setSavedNotes(snapshot.notes);
      setSavedMarkLines(snapshot.markLines);

      const patch = buildReviewEditingPatch(snapshot);
      lastEditingPatchKey.current = JSON.stringify(patch);
      queuePatch(patch);

      try {
        // Si hay cambios encolados (o un PATCH en curso), esperar a que terminen.
        if (hasPendingChanges()) {
          await flushPatch();
        }
        resetProject();
        router.replace("/home");
      } catch (err) {
        console.error(err);
        alert(
          err instanceof Error
            ? `No se pudieron guardar los cambios: ${err.message}`
            : "No se pudieron guardar los cambios. Revisá la conexión e intentá de nuevo.",
        );
      } finally {
        setIsSavingOnExit(false);
      }
    },
    [
      isSavingOnExit,
      hasPendingChanges,
      queuePatch,
      flushPatch,
      resetProject,
      router,
      setSavedOverrides,
      setSavedWallWallDecisions,
      setSavedMarks,
      setSavedUserCuts,
      setSavedNotes,
      setSavedMarkLines,
    ],
  );

  /**
   * §6.20: el proyecto guarda siempre si sus aberturas van abiertas o cerradas.
   * Un proyecto sin el campo se toma como uno viejo (cerradas): uno nuevo que no
   * lo guardara se volvería a abrir con las aberturas cerradas.
   */
  const vanosExplicitos = useRef(false);
  useEffect(() => {
    if (vanosExplicitos.current || isLoadingSession || !token || !fileId || !phase1Result) return;
    vanosExplicitos.current = true;
    queuePatch({ vanos_abiertos: vanosAbiertos, espesor_placa_mm: placaMm, cortar_escaleras: cortarEscaleras });
  }, [vanosAbiertos, placaMm, cortarEscaleras, isLoadingSession, token, fileId, phase1Result, queuePatch]);

  /**
   * Ventanas y caras (§7.1, §7.2) son del proyecto: se guardan cuando cambian.
   * La primera pasada es la carga del proyecto, no un cambio.
   */
  const armadoGuardado = useRef<string | null>(null);
  useEffect(() => {
    const clave = JSON.stringify({ vanosAbiertos, placaMm, cortarEscaleras, caras, operaciones, correccionesDeBorde, edicionesDeBorde });
    if (armadoGuardado.current === null || isLoadingSession) {
      armadoGuardado.current = clave;
      return;
    }
    if (armadoGuardado.current === clave) return;
    armadoGuardado.current = clave;
    if (token && fileId) {
      queuePatch({
        vanos_abiertos: vanosAbiertos,
        espesor_placa_mm: placaMm,
        cortar_escaleras: cortarEscaleras,
        caras: Object.fromEntries(Object.entries(caras).map(([g, c]) => [String(g), c])),
        operaciones,
        correcciones_de_borde: correccionesDeBorde,
        ediciones_de_borde: edicionesDeBorde,
      });
    }
  }, [vanosAbiertos, placaMm, cortarEscaleras, caras, operaciones, correccionesDeBorde, edicionesDeBorde, isLoadingSession, token, fileId, queuePatch]);

  /**
   * Cuerpo de `/verificacion` y `/verificacion/efectos`: el mismo que
   * `/nesting-preview`, con el estado actual de la revisión.
   */
  const payloadDelInstructivo = useCallback(
    (request: AssemblyPreviewRequest): NestingPreviewPayload | null => {
      if (!phase1Result || !fileId) return null;
      return {
        file_id: fileId,
        original_filename: resolveOriginalFilename(projectFileName, phase1Result.stem),
        axis: phase1Result.appliedAxis,
        min_area_m2: minAreaM2,
        merges: savedMerges,
        splits: savedSplits.map(
          (s): SplitOperation => ({ group_id: s.groupId, mode: s.mode }),
        ),
        overrides: overridesToRecord(request.overrides),
        wall_wall_decisions: decisionsToRecord(request.wallWallDecisions),
        wall_wall_decisions_by_pair: decisionesPorPar(
          request.wallWallDecisions,
          phase1Result.wallWallJoints ?? [],
        ),
        marks: request.marks,
        sheet_config: {
          width_m: sheetConfig.widthM,
          height_m: sheetConfig.heightM,
          gap_m: sheetConfig.gapM,
        },
        scale_denom: scale,
        paper,
        page_mode: pdfPageMode,
        user_cuts: userCutsForApi(request.userCuts),
        flex: flexForApi(savedFlex),
        mark_lines: markLinesForApi(savedMarkLines),
        ribs: ribsForApi(savedRibs),
        columns: columnsForApi(savedColumns),
        ...opcionesDeArmado(vanosAbiertos, caras, placaMm, cortarEscaleras),
        // §6.13: parte del estado; sin esto el instructivo dice "listo" con
        // una ranura de encastre marcada u omitida.
        ...operacionesParaApi(operaciones),
        ...correccionesParaApi(correccionesDeBorde),
        ...edicionesParaApi(edicionesDeBorde),
      };
    },
    [
      phase1Result,
      fileId,
      projectFileName,
      minAreaM2,
      savedMerges,
      savedSplits,
      savedFlex,
      savedMarkLines,
      savedRibs,
      savedColumns,
      sheetConfig,
      scale,
      paper,
      pdfPageMode,
      vanosAbiertos,
      placaMm,
      cortarEscaleras,
      caras,
      operaciones,
      correccionesDeBorde,
      edicionesDeBorde,
    ],
  );

  const pedidoInstructivo = useRef(0);
  const enVuelo = useRef<{ clave: string; promesa: ReturnType<typeof fetchVerificacion> } | null>(null);
  const ultimaGuia = useRef<{
    clave: string;
    grupos: NonNullable<typeof phase1Result>["groups"];
    guia: ReturnType<typeof buildAssemblyGuideFromTopology>;
  } | null>(null);
  // El instructivo muestra las piezas tal como se cortan: al abrirlo, al cambiar
  // la escala y después de cada acción se pide `/verificacion` (reporte + piezas
  // recortadas, sin planchas ni caras) y esos contornos se llevan a 3D.
  const handleRequestAssemblyPreview = useCallback(
    async (request: AssemblyPreviewRequest) => {
      if (!phase1Result) throw new Error("Proyecto no cargado");
      const payload = payloadDelInstructivo(request);
      // Sin modelo en el backend no hay set de corte que mostrar.
      if (!payload) throw new Error("Proyecto sin modelo en el backend: no hay set de corte.");

      const overridesMap = new Map<number, FaceCategory>();
      for (const o of request.overrides) {
        overridesMap.set(o.groupId, o.newCategory as FaceCategory);
      }
      // Mismo estado y misma topología que el último pedido (volver de Modelo a
      // Armado sin tocar nada): la guía es la misma, no se pide ni se rearma.
      const clave = JSON.stringify(payload);
      const ultimo = ultimaGuia.current;
      // La topología cuenta sólo si cambió la geometría (los grupos): cambiar
      // nada más que las etiquetas no cambia la guía.
      if (ultimo && ultimo.clave === clave && ultimo.grupos === phase1Result.groups) {
        // Una acción que deja todo como estaba no manda ningún pedido, pero la ventana
        // espera un reporte NUEVO (lo reconoce por identidad): sin esto quedaba en
        // "Recalculando…" hasta vencer. Es el mismo reporte, entregado otra vez.
        if (request.esperaReporte && instructivoData?.verificacion) {
          setInstructivoData({ ...instructivoData, verificacion: { ...instructivoData.verificacion } });
        }
        return ultimo.guia;
      }
      const pedido = ++pedidoInstructivo.current;
      try {
        // Uno igual ya en camino (dos efectos que piden lo mismo al montar):
        // se espera ése en vez de mandar otro. En el modelo grande, el primer
        // pedido tarda casi un minuto en el backend.
        let promesa = enVuelo.current?.clave === clave ? enVuelo.current.promesa : null;
        if (!promesa) {
          promesa = fetchVerificacion(payload, token);
          const propia = promesa;
          enVuelo.current = { clave, promesa: propia };
          void propia.finally(() => {
            if (enVuelo.current?.promesa === propia) enVuelo.current = null;
          }).catch(() => {});
        }
        const datos = await promesa;
        // Llegó tarde: ya se pidió otro estado y este reporte no le corresponde.
        if (pedido !== pedidoInstructivo.current) throw new PedidoSuperado();
        setInstructivoData(datos);
        // La guía sale del SET DE CORTE: las mismas piezas que el DXF, con
        // los nombres de la plancha. La topología numera distinto (cuenta
        // grupos que el corte descarta), y cruzar por etiqueta le asignaba a
        // cada pieza el contorno y el nombre de otra.
        const setDeCorte = datos.nestingPlacements;
        if (setDeCorte && setDeCorte.size > 0) {
          const guia = buildAssemblyGuideFromTopology(
            conEtiquetasDeCorte(phase1Result, setDeCorte),
            { overrides: overridesMap, setDeCorte },
          );
          ultimaGuia.current = { clave, grupos: phase1Result.groups, guia };
          etiquetasVerificadas.current = {
            firma: topologySignature({
              overrides: payload.overrides,
              scaleDenom: payload.scale_denom,
              wallWallDecisions: payload.wall_wall_decisions,
              vanosAbiertos: payload.vanos_abiertos !== false,
          placaMm: payload.espesor_placa_mm ?? PLACA_POR_DEFECTO,
          cortarEscaleras: payload.cortar_escaleras !== false,
            }),
            panelIdByGroup: Object.fromEntries(
              [...setDeCorte].map(([g, pl]) => [g, pl.panelId] as const).filter(([, id]) => !!id),
            ),
          };
          return guia;
        }
        throw new Error("El backend no devolvió las piezas recortadas (placements).");
      } catch (err) {
        // Uno más nuevo ya está en camino: quien pidió éste lo descarta.
        if (err instanceof PedidoSuperado) throw err;
        console.warn("[instructivo] no se pudo obtener el set de corte.", err);
        // Tardó demasiado: el texto ya dice qué pasa y qué hacer.
        if (err instanceof EsperaAgotadaError) throw err;
        // El motivo real (timeout, 500 con su detalle) va al final: sin él
        // no hay forma de saber si conviene reintentar o avisar al backend.
        const motivo = err instanceof Error && err.message ? ` Motivo: ${err.message}` : "";
        throw new Error(
          `No se pudo obtener el set de corte del backend. Sin las piezas recortadas el instructivo no puede mostrar la maqueta real.${motivo}`,
        );
      }
    },
    [phase1Result, payloadDelInstructivo, instructivoData, setInstructivoData, token],
  );

  /** Efectos previstos de las acciones del estado actual (§3.2). */
  const handleRequestEfectos = useCallback(
    async (request: AssemblyPreviewRequest) => {
      const payload = payloadDelInstructivo(request);
      if (!payload) throw new Error("Proyecto sin modelo en el backend.");
      return fetchEfectosVerificacion(payload, token);
    },
    [payloadDelInstructivo, token],
  );

  // Arreglo con IA (§7.15): sólo si el backend lo tiene prendido.
  const hayIA = useHayIA(token);
  const arregloIA = useMemo(
    () =>
      hayIA
        ? {
            proyecto: fileId,
            clave: (request: AssemblyPreviewRequest) => JSON.stringify(payloadDelInstructivo(request)),
            empezar: (request: AssemblyPreviewRequest, paso: PasoArregloIA) => {
              const payload = payloadDelInstructivo(request);
              if (!payload) return Promise.reject(new Error("Proyecto sin modelo en el backend."));
              return empezarArregloIA(payload, paso, token);
            },
            ver: (id: string) => verArregloIA(id, token),
            cancelar: (id: string) => cancelarArregloIA(id, token),
          }
        : undefined,
    [hayIA, payloadDelInstructivo, token, fileId],
  );

  if (isLoadingSession) return null;
  if (!phase1Result) return null;

  return (
    <ReviewScreen
      phase1={phase1Result}
      merges={savedMerges}
      onConfirm={handleReviewConfirm}
      onCancel={handleReviewCancel}
      onRotateAxis={handleRotateAxis}
      preguntarEje={preguntaDelEje.preguntar}
      proyecto={fileId}
      onEjeConfirmado={preguntaDelEje.confirmar}
      onAddMerge={handleAddMerge}
      onMergesDeInstructivo={handleMergesDeInstructivo}
      onInstructivoAbierto={setInstructivoAbierto}
      onRemoveMerge={handleRemoveMerge}
      onReplaceMerges={handleReplaceMerges}
      onAddSplit={handleAddSplit}
      minAreaM2={minAreaM2}
      onMinAreaChange={handleMinAreaChange}
      pinTools={pinTools}
      onPinToolsChange={handlePinToolsChange}
      initialOverrides={savedOverrides}
      initialWallWallDecisions={savedWallWallDecisions}
      initialMarks={savedMarks}
      initialUserCuts={savedUserCuts}
      initialNotes={savedNotes}
      isRecomputing={isRecomputing}
      isGenerating={isGenerating}
      isSavingOnExit={isSavingOnExit}
      onPrintScaleChange={(nextScale) => {
        setScale(nextScale);
        if (token && fileId) queuePatch({ scale_denom: nextScale });
      }}
      onEditingStateChange={handleEditingStateChange}
      onRequestAssemblyPreview={handleRequestAssemblyPreview}
      arregloIA={arregloIA}
      onRequestEfectos={handleRequestEfectos}
      openAssemblyInstructivo={openAssemblyInstructivo}
      nudoInicial={nudoInicial}
    />
  );
}

/** Un pedido del instructivo que quedó viejo: llegó otro estado después. No es un error. */
class PedidoSuperado extends Error {
  constructor() {
    super("Pedido superado por uno más nuevo.");
  }
}

export default function ReviewPage() {
  return (
    <Suspense fallback={null}>
      <ReviewPageContent />
    </Suspense>
  );
}
