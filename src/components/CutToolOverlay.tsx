"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  type ActiveCutShapeKind,
  type CutDragState,
  type CutPrecisionSpec,
  type UserCut,
  createUserCutId,
  cutCoordsFromPrecision,
  cutDimensionsLabel,
  findCutAtPoint,
  getCutPrecisionSpec,
  panelEdgeSnapHints,
  resolveCutDrag,
  snapCutDragToPanelEdges,
  snapPointToPanelEdges,
  translateCut,
  MIN_CUT_COMMIT_SIZE_M,
} from "@/core/user-cuts";
import type { PanelProjection } from "@/core/cut-preview";
import type { ModelViewerHandle } from "@/components/ModelViewer";
import CutPrecisionPanel from "@/components/CutPrecisionPanel";
import { corteCentradoEn, describirCortePendiente, puntoDentroDelCorte } from "@/core/corte-pendiente";

/** Cached panel plane — used for O(1) ray-plane intersections during drag. */
interface PlaneCache {
  scenePoint: { x: number; y: number; z: number };
  projection: PanelProjection;
  surfaceNormal: { x: number; y: number; z: number };
  surfaceOffset: number;
}

type DragMode =
  | { type: "create"; groupId: number; u0: number; v0: number; plane: PlaneCache }
  | { type: "move"; startU: number; startV: number; original: UserCut; latest: UserCut; plane: PlaneCache };

interface CutToolOverlayProps {
  active: boolean;
  shapeKind: ActiveCutShapeKind;
  /** Sticky snap to panel edges (full-width / full-height cuts). Alt temporarily disables. */
  edgeSnapEnabled: boolean;
  userCuts: UserCut[];
  selectedCutId: string | null;
  onSelectedCutIdChange: (id: string | null) => void;
  viewerRef: React.RefObject<ModelViewerHandle | null>;
  /** Pared seleccionada — preview en vivo al editar medidas. */
  targetGroupId?: number | null;
  /** Throttled (rAF) — drives the 3D preview for both create and move. */
  onDraftChange: (draft: CutDragState | null) => void;
  /** Which cut is currently being moved (show it hidden at its old position). */
  onMovingCutId: (id: string | null) => void;
  /** Called once on pointer-up: new cut. */
  onCommitCut: (cut: UserCut) => void;
  /** Called once on pointer-up: moved cut. */
  onCommitMove: (cut: UserCut) => void;
  /** Avisa si hay un corte en vista previa esperando "Aplicar" (para la ayuda). */
  onPendingChange?: (pending: boolean) => void;
}

const DEFAULT_PRECISION: CutPrecisionSpec = {
  widthM: 1,
  heightM: 1,
  horizontalEdge: "left",
  verticalEdge: "top",
  offsetHorizontalM: 0.5,
  offsetVerticalM: 0.5,
};

function userCutToDraft(cut: UserCut): CutDragState {
  return {
    groupId: cut.groupId,
    kind: cut.kind,
    u0: cut.u0,
    v0: cut.v0,
    u1: cut.u1,
    v1: cut.v1,
    shiftKey: false,
    surfaceNormal: cut.surfaceNormal,
    surfaceOffset: cut.surfaceOffset,
  };
}

function minSize(
  kind: ActiveCutShapeKind,
  r: Pick<UserCut, "u0" | "v0" | "u1" | "v1">,
): number {
  if (kind === "line") return Math.hypot(r.u1 - r.u0, r.v1 - r.v0);
  return Math.min(Math.abs(r.u1 - r.u0), Math.abs(r.v1 - r.v0));
}

const MIN_COMMIT_SIZE_M = MIN_CUT_COMMIT_SIZE_M;

function supportsPrecision(kind: ActiveCutShapeKind): boolean {
  return kind === "rect" || kind === "circle";
}

export default function CutToolOverlay({
  active,
  shapeKind,
  edgeSnapEnabled,
  userCuts,
  selectedCutId,
  onSelectedCutIdChange,
  viewerRef,
  targetGroupId = null,
  onDraftChange,
  onMovingCutId,
  onCommitCut,
  onCommitMove,
  onPendingChange,
}: CutToolOverlayProps) {
  const dragRef = useRef<{ active: boolean; mode: DragMode } | null>(null);
  /**
   * Corte en VISTA PREVIA (todavía no está en el modelo). Lo arma un clic, un
   * arrastre o las medidas del panel; lo aplica "Aplicar el corte" o un segundo
   * clic adentro del recuadro; Esc o "Descartar" lo sacan.
   */
  const [pendingCut, setPendingCutState] = useState<UserCut | null>(null);
  const pendingRef = useRef<UserCut | null>(null);
  /** Apretón sobre el corte pendiente: si se suelta sin mover, se aplica. */
  const applyTapRef = useRef<{ x: number; y: number } | null>(null);
  const overlayRef = useRef<HTMLDivElement>(null);

  const rafRef = useRef<number | null>(null);
  const latestDraftRef = useRef<CutDragState | null>(null);

  const [labelInfo, setLabelInfo] = useState<{
    cut: Pick<UserCut, "kind" | "u0" | "v0" | "u1" | "v1"> & { groupId: number };
    x: number;
    y: number;
    isMove: boolean;
    hoverOnly: boolean;
    snapActive: boolean;
    edgeHints: { left: boolean; right: boolean; bottom: boolean; top: boolean } | null;
  } | null>(null);

  const [altHeld, setAltHeld] = useState(false);
  const [hoverCutId, setHoverCutId] = useState<string | null>(null);
  const hoverRafRef = useRef<number | null>(null);

  const [precision, setPrecision] = useState<CutPrecisionSpec>(DEFAULT_PRECISION);
  const [precisionPanelOpen, setPrecisionPanelOpen] = useState(true);
  const [isDragging, setIsDragging] = useState(false);
  const precisionEdgesRef = useRef({
    horizontalEdge: DEFAULT_PRECISION.horizontalEdge,
    verticalEdge: DEFAULT_PRECISION.verticalEdge,
  });
  const lastPlaneRef = useRef<PlaneCache | null>(null);
  const activeGroupRef = useRef<number | null>(null);
  /** Id of the cut auto-committed from the precision panel (null = none yet). */
  const editingCutIdRef = useRef<string | null>(null);

  const snapActive = edgeSnapEnabled && !altHeld;
  const showPrecision = active && supportsPrecision(shapeKind) && precisionPanelOpen;

  useEffect(() => {
    if (active && supportsPrecision(shapeKind)) setPrecisionPanelOpen(true);
  }, [active, shapeKind]);

  useEffect(() => {
    precisionEdgesRef.current = {
      horizontalEdge: precision.horizontalEdge,
      verticalEdge: precision.verticalEdge,
    };
  }, [precision.horizontalEdge, precision.verticalEdge]);

  useEffect(() => {
    if (!active) {
      setAltHeld(false);
      setPrecisionPanelOpen(false);
      editingCutIdRef.current = null;
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Alt") setAltHeld(true);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === "Alt") setAltHeld(false);
    };
    const onBlur = () => setAltHeld(false);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [active]);

  useEffect(() => {
    if (targetGroupId != null) activeGroupRef.current = targetGroupId;
  }, [targetGroupId]);

  // Sync precision form from selected cut (when not dragging).
  useEffect(() => {
    if (!showPrecision || isDragging) return;
    if (!selectedCutId) return;
    const cut = userCuts.find((c) => c.id === selectedCutId);
    if (!cut || cut.kind === "line") return;
    const ps = viewerRef.current?.getPanelSize(cut.groupId);
    if (!ps) return;
    setPrecision(
      getCutPrecisionSpec(cut, ps.widthM, ps.heightM, precisionEdgesRef.current),
    );
  }, [selectedCutId, userCuts, showPrecision, isDragging, viewerRef]);

  const snapDraft = useCallback(
    (draft: CutDragState): CutDragState => {
      const ps = viewerRef.current?.getPanelSize(draft.groupId);
      if (!ps) return draft;
      return snapCutDragToPanelEdges(draft, ps, snapActive);
    },
    [viewerRef, snapActive],
  );

  const scheduleDraft = useCallback(
    (draft: CutDragState | null) => {
      latestDraftRef.current = draft;
      if (draft === null) {
        if (rafRef.current != null) {
          cancelAnimationFrame(rafRef.current);
          rafRef.current = null;
        }
        onDraftChange(null);
        return;
      }
      if (rafRef.current != null) return;
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        onDraftChange(latestDraftRef.current);
      });
    },
    [onDraftChange],
  );

  const setPendingCut = useCallback(
    (cut: UserCut | null) => {
      const had = pendingRef.current != null;
      pendingRef.current = cut;
      setPendingCutState(cut);
      if (cut) scheduleDraft(userCutToDraft(cut));
      if (had !== (cut != null)) onPendingChange?.(cut != null);
    },
    [scheduleDraft, onPendingChange],
  );

  const applyPending = useCallback(() => {
    const cut = pendingRef.current;
    if (!cut) return;
    setPendingCut(null);
    scheduleDraft(null);
    onCommitCut(cut);
    onSelectedCutIdChange(null);
  }, [setPendingCut, scheduleDraft, onCommitCut, onSelectedCutIdChange]);

  const discardPending = useCallback(() => {
    if (!pendingRef.current) return;
    setPendingCut(null);
    scheduleDraft(null);
  }, [setPendingCut, scheduleDraft]);

  // Esc con un corte en vista previa: lo descarta (sin salir de la herramienta).
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !pendingRef.current) return;
      e.stopImmediatePropagation();
      discardPending();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [active, discardPending]);

  useEffect(() => {
    if (!active) {
      if (pendingRef.current) {
        pendingRef.current = null;
        setPendingCutState(null);
        onPendingChange?.(false);
      }
      if (rafRef.current != null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (hoverRafRef.current != null) {
        cancelAnimationFrame(hoverRafRef.current);
        hoverRafRef.current = null;
      }
      scheduleDraft(null);
      onMovingCutId(null);
      setLabelInfo(null);
      setHoverCutId(null);
      setIsDragging(false);
    }
  }, [active, scheduleDraft, onMovingCutId]);

  const findCutAt = useCallback(
    (groupId: number, u: number, v: number, forceCreate: boolean): UserCut | null => {
      const ps = viewerRef.current?.getPanelSize(groupId);
      if (!ps) return null;
      return findCutAtPoint(userCuts, groupId, u, v, ps.widthM, ps.heightM, {
        forceCreate,
        preferredId: selectedCutId,
      });
    },
    [userCuts, viewerRef, selectedCutId],
  );

  const syncPrecisionFromCut = useCallback(
    (cut: Pick<UserCut, "kind" | "u0" | "v0" | "u1" | "v1">, groupId: number) => {
      const ps = viewerRef.current?.getPanelSize(groupId);
      if (!ps) return;
      setPrecision(
        getCutPrecisionSpec(cut, ps.widthM, ps.heightM, precisionEdgesRef.current),
      );
    },
    [viewerRef],
  );

  const placeCutFromSpec = useCallback(
    (
      groupId: number,
      plane: Pick<PlaneCache, "surfaceNormal" | "surfaceOffset">,
      spec: CutPrecisionSpec,
    ): UserCut | null => {
      const ps = viewerRef.current?.getPanelSize(groupId);
      if (!ps) return null;
      if (spec.widthM < MIN_COMMIT_SIZE_M || spec.heightM < MIN_COMMIT_SIZE_M) return null;
      const coords = cutCoordsFromPrecision(spec, ps.widthM, ps.heightM);
      return {
        id: createUserCutId(),
        groupId,
        kind: shapeKind,
        ...coords,
        surfaceNormal: plane.surfaceNormal,
        surfaceOffset: plane.surfaceOffset,
      };
    },
    [viewerRef, shapeKind],
  );

  const previewCutFromSpec = useCallback(
    (groupId: number, spec: CutPrecisionSpec) => {
      const ps = viewerRef.current?.getPanelSize(groupId);
      if (!ps) return;
      const coords = cutCoordsFromPrecision(spec, ps.widthM, ps.heightM);
      const plane = lastPlaneRef.current;
      const draft: CutDragState = {
        groupId,
        kind: shapeKind,
        ...coords,
        shiftKey: false,
        ...(plane
          ? {
              surfaceNormal: plane.surfaceNormal,
              surfaceOffset: plane.surfaceOffset,
            }
          : {}),
      };
      scheduleDraft(snapDraft(draft));
    },
    [viewerRef, shapeKind, scheduleDraft, snapDraft],
  );

  /**
   * Like previewCutFromSpec but commits permanently — reuses the same cut id
   * so repeated panel edits update the same cut in place (no "Aceptar" needed).
   */
  /**
   * Medidas del panel sobre la pared elegida: arman (o actualizan) el corte en
   * VISTA PREVIA. Antes lo agregaban al modelo de una, sin "Aplicar".
   */
  const autoCommitFromSpec = useCallback(
    (groupId: number, spec: CutPrecisionSpec) => {
      const ps = viewerRef.current?.getPanelSize(groupId);
      if (!ps) return;
      if (spec.widthM < MIN_COMMIT_SIZE_M || spec.heightM < MIN_COMMIT_SIZE_M) {
        previewCutFromSpec(groupId, spec);
        return;
      }
      const coords = cutCoordsFromPrecision(spec, ps.widthM, ps.heightM);
      const plane = lastPlaneRef.current;
      const prev = pendingRef.current?.groupId === groupId ? pendingRef.current : null;
      setPendingCut({
        id: prev?.id ?? createUserCutId(),
        groupId,
        kind: shapeKind,
        ...coords,
        ...(plane
          ? { surfaceNormal: plane.surfaceNormal, surfaceOffset: plane.surfaceOffset }
          : {}),
      });
    },
    [viewerRef, shapeKind, previewCutFromSpec, setPendingCut],
  );

  useEffect(() => {
    if (!active || !supportsPrecision(shapeKind) || isDragging || !precisionPanelOpen) return;
    if (selectedCutId || pendingCut) return;
    const gid = activeGroupRef.current ?? targetGroupId;
    if (gid == null) return;
    previewCutFromSpec(gid, precision);
  }, [
    active,
    shapeKind,
    isDragging,
    precisionPanelOpen,
    selectedCutId,
    pendingCut,
    targetGroupId,
    precision,
    previewCutFromSpec,
  ]);

  const handleAccept = useCallback(() => {
    if (selectedCutId) {
      const cut = userCuts.find((c) => c.id === selectedCutId);
      if (cut && cut.kind !== "line") {
        const ps = viewerRef.current?.getPanelSize(cut.groupId);
        if (ps) {
          const coords = cutCoordsFromPrecision(precision, ps.widthM, ps.heightM);
          onCommitMove({ ...cut, ...coords });
        }
        onSelectedCutIdChange(null);
        previewCutFromSpec(cut.groupId, precision);
      } else {
        onSelectedCutIdChange(null);
        scheduleDraft(null);
      }
    } else {
      const gid = activeGroupRef.current ?? targetGroupId;
      if (gid != null) {
        const plane = lastPlaneRef.current;
        if (plane) {
          const placed = placeCutFromSpec(gid, plane, precision);
          if (placed) {
            onCommitCut(placed);
          }
        } else {
          const ps = viewerRef.current?.getPanelSize(gid);
          if (ps) {
            const coords = cutCoordsFromPrecision(precision, ps.widthM, ps.heightM);
            if (
              coords.u1 - coords.u0 >= MIN_COMMIT_SIZE_M &&
              coords.v1 - coords.v0 >= MIN_COMMIT_SIZE_M
            ) {
              const cut: UserCut = {
                id: createUserCutId(),
                groupId: gid,
                kind: shapeKind,
                ...coords,
              };
              onCommitCut(cut);
            }
          }
        }
        previewCutFromSpec(gid, precision);
      } else {
        scheduleDraft(null);
      }
    }
    setPrecisionPanelOpen(true);
  }, [
    selectedCutId,
    userCuts,
    viewerRef,
    precision,
    onCommitMove,
    targetGroupId,
    placeCutFromSpec,
    onCommitCut,
    onSelectedCutIdChange,
    shapeKind,
    scheduleDraft,
    previewCutFromSpec,
  ]);

  const handlePrecisionChange = useCallback(
    (next: CutPrecisionSpec) => {
      const edgesOnly =
        next.widthM === precision.widthM &&
        next.heightM === precision.heightM &&
        next.offsetHorizontalM === precision.offsetHorizontalM &&
        next.offsetVerticalM === precision.offsetVerticalM &&
        (next.horizontalEdge !== precision.horizontalEdge ||
          next.verticalEdge !== precision.verticalEdge);

      // Hay un corte en vista previa: las medidas lo ajustan (no se aplica).
      const pend = pendingRef.current;
      if (pend && !dragRef.current?.active && pend.kind !== "line") {
        const ps = viewerRef.current?.getPanelSize(pend.groupId);
        if (ps) {
          if (edgesOnly) {
            setPrecision(
              getCutPrecisionSpec(pend, ps.widthM, ps.heightM, {
                horizontalEdge: next.horizontalEdge,
                verticalEdge: next.verticalEdge,
              }),
            );
            return;
          }
          setPrecision(next);
          setPendingCut({ ...pend, ...cutCoordsFromPrecision(next, ps.widthM, ps.heightM) });
          return;
        }
      }

      // Cambiar solo el borde de referencia: re-lee offsets, no mueve el corte.
      if (edgesOnly) {
        const drag = dragRef.current;
        const sourceCut =
          drag?.active && drag.mode.type === "move"
            ? drag.mode.latest
            : drag?.active && drag.mode.type === "create" && latestDraftRef.current
              ? latestDraftRef.current
              : selectedCutId
                ? userCuts.find((c) => c.id === selectedCutId)
                : null;

        if (sourceCut) {
          const groupId =
            "groupId" in sourceCut
              ? sourceCut.groupId
              : drag?.mode.type === "create"
                ? drag.mode.groupId
                : selectedCutId
                  ? userCuts.find((c) => c.id === selectedCutId)?.groupId
                  : undefined;
          if (groupId != null) {
            const ps = viewerRef.current?.getPanelSize(groupId);
            if (ps) {
              setPrecision(
                getCutPrecisionSpec(sourceCut, ps.widthM, ps.heightM, {
                  horizontalEdge: next.horizontalEdge,
                  verticalEdge: next.verticalEdge,
                }),
              );
              return;
            }
          }
        }

        setPrecision(next);
        return;
      }

      setPrecision(next);

      // Live-update draft while creating/moving.
      const drag = dragRef.current;
      if (drag?.active) {
        const groupId =
          drag.mode.type === "move" ? drag.mode.original.groupId : drag.mode.groupId;
        const ps = viewerRef.current?.getPanelSize(groupId);
        if (!ps) return;
        const coords = cutCoordsFromPrecision(next, ps.widthM, ps.heightM);
        if (drag.mode.type === "create") {
          const draft: CutDragState = {
            groupId,
            kind: shapeKind,
            ...coords,
            shiftKey: false,
            surfaceNormal: drag.mode.plane.surfaceNormal,
            surfaceOffset: drag.mode.plane.surfaceOffset,
          };
          scheduleDraft(draft);
          setLabelInfo((prev) =>
            prev
              ? { ...prev, cut: { groupId, kind: shapeKind, ...coords }, hoverOnly: false }
              : prev,
          );
        } else {
          const updated: UserCut = {
            ...drag.mode.original,
            ...coords,
          };
          scheduleDraft(userCutToDraft(updated));
          dragRef.current = {
            active: true,
            mode: { ...drag.mode, latest: updated },
          };
          setLabelInfo((prev) =>
            prev ? { ...prev, cut: updated, hoverOnly: false } : prev,
          );
        }
        return;
      }

      // Auto-commit on target wall (or refine selected cut — already handled above).
      if (!selectedCutId) {
        const gid = activeGroupRef.current ?? targetGroupId;
        if (gid != null && !isDragging) autoCommitFromSpec(gid, next);
        return;
      }
      const cut = userCuts.find((c) => c.id === selectedCutId);
      if (!cut || cut.kind === "line") return;
      const ps = viewerRef.current?.getPanelSize(cut.groupId);
      if (!ps) return;
      const coords = cutCoordsFromPrecision(next, ps.widthM, ps.heightM);
      onCommitMove({ ...cut, ...coords });
    },
    [
      precision,
      viewerRef,
      shapeKind,
      scheduleDraft,
      selectedCutId,
      userCuts,
      onCommitMove,
      targetGroupId,
      isDragging,
      previewCutFromSpec,
      autoCommitFromSpec,
      setPendingCut,
    ],
  );

  const handleMiddleMouse = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const overlay = overlayRef.current;
      if (!overlay) return;

      overlay.style.pointerEvents = "none";

      const canvas = overlay.parentElement?.querySelector("canvas");
      if (canvas) {
        canvas.dispatchEvent(
          new PointerEvent("pointerdown", {
            pointerId: e.nativeEvent.pointerId,
            clientX: e.clientX,
            clientY: e.clientY,
            screenX: e.nativeEvent.screenX,
            screenY: e.nativeEvent.screenY,
            button: 1,
            buttons: 4,
            bubbles: true,
            cancelable: true,
            pressure: e.nativeEvent.pressure,
            pointerType: e.nativeEvent.pointerType,
            isPrimary: e.nativeEvent.isPrimary,
          }),
        );
      }

      const restore = () => {
        overlay.style.pointerEvents = "";
        window.removeEventListener("pointerup", restore);
      };
      window.addEventListener("pointerup", restore, { once: true });
    },
    [],
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!active) return;
      if (e.button === 1) {
        handleMiddleMouse(e);
        return;
      }
      if (e.button !== 0) return;
      if (document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-viewer-chrome]")) {
        return;
      }

      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);

      const hit = viewerRef.current?.raycastPanelFull(e.clientX, e.clientY);
      if (!hit) return;

      // Segundo clic adentro del corte en vista previa: se aplica al soltar.
      const pend = pendingRef.current;
      if (pend && puntoDentroDelCorte(pend, hit.groupId, hit.u, hit.v)) {
        applyTapRef.current = { x: e.clientX, y: e.clientY };
        return;
      }
      // Clic en otro lado: la vista previa anterior se reemplaza por la nueva.
      if (pend) setPendingCut(null);

      const plane: PlaneCache = {
        scenePoint: hit.scenePoint,
        projection: hit.projection,
        surfaceNormal: hit.surfaceNormal,
        surfaceOffset: hit.surfaceOffset,
      };
      lastPlaneRef.current = plane;
      activeGroupRef.current = hit.groupId;

      const forceCreate = altHeld;
      const existing = findCutAt(hit.groupId, hit.u, hit.v, forceCreate);

      const panelSize = viewerRef.current?.getPanelSize(hit.groupId);
      const startUv =
        panelSize != null
          ? snapPointToPanelEdges(hit.u, hit.v, panelSize, snapActive)
          : { u: hit.u, v: hit.v };

      if (existing) {
        onSelectedCutIdChange(existing.id);
        onMovingCutId(existing.id);
        scheduleDraft(userCutToDraft(existing));
        setIsDragging(true);
        dragRef.current = {
          active: true,
          mode: {
            type: "move",
            startU: startUv.u,
            startV: startUv.v,
            original: existing,
            latest: existing,
            plane: {
              scenePoint: hit.scenePoint,
              projection: hit.projection,
              surfaceNormal: existing.surfaceNormal ?? hit.surfaceNormal,
              surfaceOffset: existing.surfaceOffset ?? hit.surfaceOffset,
            },
          },
        };
        setLabelInfo({
          cut: existing,
          x: e.clientX,
          y: e.clientY,
          isMove: true,
          hoverOnly: false,
          snapActive,
          edgeHints: panelSize ? panelEdgeSnapHints(startUv.u, startUv.v, panelSize) : null,
        });
        syncPrecisionFromCut(existing, existing.groupId);
        return;
      }

      onSelectedCutIdChange(null);
      const initDraft: CutDragState = snapDraft({
        groupId: hit.groupId,
        kind: shapeKind,
        u0: startUv.u,
        v0: startUv.v,
        u1: startUv.u,
        v1: startUv.v,
        shiftKey: e.shiftKey,
        surfaceNormal: hit.surfaceNormal,
        surfaceOffset: hit.surfaceOffset,
      });
      setIsDragging(true);
      editingCutIdRef.current = null; // new drag → new cut, don't reuse panel-placed id
      dragRef.current = {
        active: true,
        mode: { type: "create", groupId: hit.groupId, u0: startUv.u, v0: startUv.v, plane },
      };
      scheduleDraft(initDraft);
      setLabelInfo({
        cut: { ...initDraft, ...resolveCutDrag(initDraft) },
        x: e.clientX,
        y: e.clientY,
        isMove: false,
        hoverOnly: false,
        snapActive,
        edgeHints: panelSize ? panelEdgeSnapHints(startUv.u, startUv.v, panelSize) : null,
      });
    },
    [
      active,
      shapeKind,
      viewerRef,
      findCutAt,
      scheduleDraft,
      onMovingCutId,
      onSelectedCutIdChange,
      handleMiddleMouse,
      snapActive,
      snapDraft,
      altHeld,
      setPendingCut,
    ],
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!dragRef.current?.active) {
        if (!active) return;
        if (document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-viewer-chrome]")) {
          setLabelInfo(null);
          return;
        }
        if (hoverRafRef.current != null) return;
        hoverRafRef.current = requestAnimationFrame(() => {
          hoverRafRef.current = null;
          const hit = viewerRef.current?.raycastPanelFull(e.clientX, e.clientY);
          if (!hit) {
            setLabelInfo(null);
            setHoverCutId(null);
            return;
          }
          lastPlaneRef.current = {
            scenePoint: hit.scenePoint,
            projection: hit.projection,
            surfaceNormal: hit.surfaceNormal,
            surfaceOffset: hit.surfaceOffset,
          };
          activeGroupRef.current = hit.groupId;
          const ps = viewerRef.current?.getPanelSize(hit.groupId);
          if (!ps) {
            setLabelInfo(null);
            setHoverCutId(null);
            return;
          }
          const snapped = snapPointToPanelEdges(hit.u, hit.v, ps, snapActive);
          const hoverCut = findCutAt(hit.groupId, snapped.u, snapped.v, altHeld);
          setHoverCutId(hoverCut?.id ?? null);

          if (hoverCut) {
            setLabelInfo({
              cut: hoverCut,
              x: e.clientX,
              y: e.clientY,
              isMove: true,
              hoverOnly: true,
              snapActive,
              edgeHints: null,
            });
            return;
          }

          const hints = panelEdgeSnapHints(snapped.u, snapped.v, ps);
          const nearEdge = hints.left || hints.right || hints.bottom || hints.top;
          if (!nearEdge && !snapActive) {
            setLabelInfo(null);
            return;
          }
          setLabelInfo({
            cut: {
              groupId: hit.groupId,
              kind: shapeKind,
              u0: snapped.u,
              v0: snapped.v,
              u1: snapped.u,
              v1: snapped.v,
            },
            x: e.clientX,
            y: e.clientY,
            isMove: false,
            hoverOnly: true,
            snapActive,
            edgeHints: nearEdge ? hints : null,
          });
        });
        return;
      }

      const mode = dragRef.current.mode;

      const uv = viewerRef.current?.getUVFromMouseOnPlane(
        e.clientX,
        e.clientY,
        mode.plane.scenePoint,
        mode.plane.projection,
        mode.plane.surfaceNormal,
      );

      const ps = viewerRef.current?.getPanelSize(
        mode.type === "move" ? mode.original.groupId : mode.groupId,
      );

      if (mode.type === "move") {
        const u = uv ? uv.u : mode.startU;
        const v = uv ? uv.v : mode.startV;

        const moved = translateCut(mode.original, u - mode.startU, v - mode.startV);
        const snapped = snapDraft(userCutToDraft(moved));

        setLabelInfo({
          cut: snapped,
          x: e.clientX,
          y: e.clientY,
          isMove: true,
          hoverOnly: false,
          snapActive,
          edgeHints: ps ? panelEdgeSnapHints(snapped.u0, snapped.v0, ps) : null,
        });
        scheduleDraft(snapped);
        if (ps && supportsPrecision(shapeKind)) {
          setPrecision(
            getCutPrecisionSpec(snapped, ps.widthM, ps.heightM, precisionEdgesRef.current),
          );
        }

        dragRef.current = {
          active: true,
          mode: { ...mode, latest: { ...moved, ...snapped } },
        };
        return;
      }

      const u1 = uv ? uv.u : (latestDraftRef.current?.u1 ?? mode.u0);
      const v1 = uv ? uv.v : (latestDraftRef.current?.v1 ?? mode.v0);

      const draft = snapDraft({
        groupId: mode.groupId,
        kind: shapeKind,
        u0: mode.u0,
        v0: mode.v0,
        u1,
        v1,
        shiftKey: e.shiftKey,
        surfaceNormal: mode.plane.surfaceNormal,
        surfaceOffset: mode.plane.surfaceOffset,
      });
      scheduleDraft(draft);
      const resolved = resolveCutDrag(draft);
      setLabelInfo({
        cut: { ...draft, ...resolved },
        x: e.clientX,
        y: e.clientY,
        isMove: false,
        hoverOnly: false,
        snapActive,
        edgeHints: ps ? panelEdgeSnapHints(resolved.u1, resolved.v1, ps) : null,
      });
      if (ps && supportsPrecision(shapeKind)) {
        setPrecision(
          getCutPrecisionSpec(
            { ...draft, ...resolved },
            ps.widthM,
            ps.heightM,
            precisionEdgesRef.current,
          ),
        );
      }
    },
    [
      active,
      shapeKind,
      viewerRef,
      scheduleDraft,
      snapActive,
      snapDraft,
      findCutAt,
      altHeld,
      precision,
    ],
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const tapStart = applyTapRef.current;
      if (tapStart) {
        applyTapRef.current = null;
        if (Math.hypot(e.clientX - tapStart.x, e.clientY - tapStart.y) < 8) applyPending();
        return;
      }
      if (!dragRef.current?.active) return;
      const mode = dragRef.current.mode;
      dragRef.current.active = false;
      setIsDragging(false);

      const committedDraft = latestDraftRef.current;

      setLabelInfo(null);
      scheduleDraft(null);

      if (mode.type === "move") {
        onMovingCutId(null);
        const orig = mode.original;
        const latest = mode.latest;
        const moved =
          latest.u0 !== orig.u0 ||
          latest.v0 !== orig.v0 ||
          latest.u1 !== orig.u1 ||
          latest.v1 !== orig.v1;
        if (moved) {
          onCommitMove(latest);
        }
        onSelectedCutIdChange(latest.id);
        syncPrecisionFromCut(latest, latest.groupId);
        return;
      }

      if (!committedDraft) return;

      const snapped = snapDraft({ ...committedDraft, shiftKey: e.shiftKey });
      const resolved = resolveCutDrag({ ...snapped, shiftKey: e.shiftKey });

      // Clic casi sin arrastre → VISTA PREVIA con las medidas del panel, centrada
      // donde se hizo clic. Se aplica con "Aplicar el corte" o un segundo clic.
      if (minSize(shapeKind, resolved) < MIN_COMMIT_SIZE_M) {
        if (supportsPrecision(shapeKind) && snapped.surfaceNormal != null) {
          const ps = viewerRef.current?.getPanelSize(snapped.groupId);
          const placed = placeCutFromSpec(
            snapped.groupId,
            {
              surfaceNormal: snapped.surfaceNormal,
              surfaceOffset: snapped.surfaceOffset ?? 0,
            },
            precision,
          );
          if (placed && ps) {
            const centered: UserCut = {
              ...placed,
              ...corteCentradoEn(
                committedDraft.u0,
                committedDraft.v0,
                precision.widthM,
                precision.heightM,
                ps.widthM,
                ps.heightM,
              ),
            };
            onSelectedCutIdChange(null);
            setPrecisionPanelOpen(true);
            setPendingCut(centered);
            syncPrecisionFromCut(centered, centered.groupId);
          }
        }
        return;
      }

      const cut: UserCut = {
        id: createUserCutId(),
        groupId: snapped.groupId,
        kind: shapeKind,
        ...resolved,
        surfaceNormal: snapped.surfaceNormal,
        surfaceOffset: snapped.surfaceOffset,
      };
      // Arrastre terminado: queda en VISTA PREVIA con sus medidas en el panel.
      onSelectedCutIdChange(null);
      setPrecisionPanelOpen(true);
      setPendingCut(cut);
      if (supportsPrecision(shapeKind)) syncPrecisionFromCut(cut, cut.groupId);
    },
    [
      shapeKind,
      onCommitCut,
      onCommitMove,
      onMovingCutId,
      onSelectedCutIdChange,
      scheduleDraft,
      snapDraft,
      placeCutFromSpec,
      precision,
      syncPrecisionFromCut,
      previewCutFromSpec,
      setPendingCut,
      applyPending,
      viewerRef,
    ],
  );

  const isDraggingMove = dragRef.current?.active && dragRef.current.mode.type === "move";
  const isHoveringCut = hoverCutId != null && !isDraggingMove;
  const nearEdgeHover =
    labelInfo?.edgeHints != null &&
    (labelInfo.edgeHints.left ||
      labelInfo.edgeHints.right ||
      labelInfo.edgeHints.bottom ||
      labelInfo.edgeHints.top);

  if (!active) return null;

  const panelSize =
    labelInfo != null
      ? viewerRef.current?.getPanelSize(labelInfo.cut.groupId) ?? undefined
      : undefined;

  const label = labelInfo ? cutDimensionsLabel(labelInfo.cut, panelSize) : null;
  const isHoverOnly = labelInfo != null && labelInfo.hoverOnly;

  const edgeHintLabel = (() => {
    const h = labelInfo?.edgeHints;
    if (!h) return null;
    const parts: string[] = [];
    if (h.left) parts.push("izq");
    if (h.right) parts.push("der");
    if (h.bottom) parts.push("abajo");
    if (h.top) parts.push("arriba");
    return parts.length > 0 ? parts.join(" · ") : null;
  })();

  return (
    <>
      <div
        ref={overlayRef}
        className="absolute inset-0 z-20"
        style={{
          cursor: isDraggingMove
            ? "grabbing"
            : isHoveringCut
              ? "grab"
              : nearEdgeHover && snapActive
                ? "cell"
                : "crosshair",
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => {
          if (!dragRef.current?.active) {
            setLabelInfo(null);
            setHoverCutId(null);
          }
        }}
      />
      {label && labelInfo && (
        <div
          className={`fixed z-30 pointer-events-none px-2.5 py-1.5 rounded-xl bg-base-100/96 border shadow-lg text-sm font-mono max-w-xs leading-snug ${
            snapActive ? "border-warning/50 text-warning" : "border-base-300/60 text-base-content/80"
          }`}
          style={{ left: labelInfo.x + 16, top: labelInfo.y + 16 }}
        >
          {isHoverOnly ? (
            <span className="text-[11px] font-sans text-base-content/70">
              {labelInfo.isMove
                ? "Arrastrá para mover · Alt+clic dibuja encima"
                : snapActive
                  ? edgeHintLabel
                    ? `Borde ${edgeHintLabel}`
                    : "Acercate a un borde"
                  : "Modo libre"}
            </span>
          ) : (
            label
          )}
          {labelInfo.isMove && !isHoverOnly && (
            <span className="block text-[11px] text-base-content/50 mt-0.5 font-sans">
              Soltá para confirmar
            </span>
          )}
          {!labelInfo.isMove && !isHoverOnly && snapActive && edgeHintLabel && (
            <span className="block text-[11px] text-warning/70 mt-0.5 font-sans">
              Pegado a {edgeHintLabel}
            </span>
          )}
          {!labelInfo.isMove && !isHoverOnly && altHeld && (
            <span className="block text-[11px] text-base-content/50 mt-0.5 font-sans">
              Alt — corte libre (puerta / ventana)
            </span>
          )}
        </div>
      )}

      {showPrecision && (
        <CutPrecisionPanel
          spec={precision}
          liveFromDrag={isDragging}
          onChange={handlePrecisionChange}
          pendingLabel={pendingCut ? describirCortePendiente(pendingCut) : null}
          onApply={applyPending}
          onDiscard={discardPending}
        />
      )}
      {!showPrecision && pendingCut && (
        <div
          data-viewer-chrome
          className="absolute bottom-3 right-3 z-30 w-[min(100%-1.5rem,19rem)] rounded-xl border border-warning/50 bg-base-100/95 shadow-xl backdrop-blur-sm p-3 space-y-2 pointer-events-auto"
        >
          <p className="text-xs font-semibold text-warning">
            Vista previa: {describirCortePendiente(pendingCut)}
          </p>
          <div className="flex gap-2">
            <button type="button" className="btn btn-xs btn-primary" onClick={applyPending}>
              Aplicar el corte
            </button>
            <button type="button" className="btn btn-xs btn-ghost" onClick={discardPending}>
              Descartar
            </button>
          </div>
        </div>
      )}
    </>
  );
}
