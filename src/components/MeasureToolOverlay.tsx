"use client";

import { useCallback, useEffect, useRef } from "react";
import {
  createMeasureId,
  minMeasureSize,
  resolveMeasureDrag,
  type MeasureDragState,
  type MeasureShapeKind,
  type UserMeasure,
} from "@/core/measure-tool";
import type { PanelProjection } from "@/core/cut-preview";
import {
  snapCutDragToPanelEdges,
  snapPointToPanelEdges,
  type CutDragState,
} from "@/core/user-cuts";
import type { ModelViewerHandle } from "@/components/ModelViewer";

interface PlaneCache {
  scenePoint: { x: number; y: number; z: number };
  projection: PanelProjection;
}

interface MeasureToolOverlayProps {
  active: boolean;
  shapeKind: MeasureShapeKind;
  edgeSnapEnabled: boolean;
  viewerRef: React.RefObject<ModelViewerHandle | null>;
  onDraftChange: (draft: MeasureDragState | null) => void;
  onCommitMeasure: (measure: UserMeasure) => void;
  /** Avisa si hay un primer punto marcado esperando el segundo (para la ayuda). */
  onFirstPointChange?: (pending: boolean) => void;
}

/** Movimiento (px) a partir del cual apretar y mover es "arrastrar" y no un toque. */
export const MEASURE_DRAG_PX = 6;

/**
 * Medir funciona de dos maneras, con mouse o con dedo:
 * - dos toques: el primero marca el punto (se ve una cruz), el segundo lo cierra;
 * - arrastrar: apretar, mover y soltar.
 * Antes sólo andaba arrastrando: dos clics no hacían nada y no había ningún aviso.
 */
export function esToqueDeMedida(
  down: { x: number; y: number },
  up: { x: number; y: number },
): boolean {
  return Math.hypot(up.x - down.x, up.y - down.y) < MEASURE_DRAG_PX;
}

function measureToCutDraft(state: MeasureDragState): CutDragState {
  return {
    groupId: state.groupId,
    kind: state.kind,
    u0: state.u0,
    v0: state.v0,
    u1: state.u1,
    v1: state.v1,
    shiftKey: state.shiftKey,
  };
}

export default function MeasureToolOverlay({
  active,
  shapeKind,
  edgeSnapEnabled,
  viewerRef,
  onDraftChange,
  onCommitMeasure,
  onFirstPointChange,
}: MeasureToolOverlayProps) {
  const dragRef = useRef<{
    active: boolean;
    groupId: number;
    u0: number;
    v0: number;
    plane: PlaneCache;
    shiftKey: boolean;
    /** Dónde se apretó (px), para distinguir toque de arrastre. */
    downX: number;
    downY: number;
    /** true = ya hay un primer punto y este apretón es el segundo. */
    second: boolean;
  } | null>(null);
  /** Primer punto marcado con un toque, esperando el segundo. */
  const pendingRef = useRef<{
    groupId: number;
    u0: number;
    v0: number;
    plane: PlaneCache;
  } | null>(null);
  const setPending = useCallback(
    (next: typeof pendingRef.current) => {
      const had = pendingRef.current != null;
      pendingRef.current = next;
      if (had !== (next != null)) onFirstPointChange?.(next != null);
    },
    [onFirstPointChange],
  );
  const overlayRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const latestDraftRef = useRef<MeasureDragState | null>(null);
  const altHeldRef = useRef(false);

  const snapActive = edgeSnapEnabled && !altHeldRef.current;

  useEffect(() => {
    if (!active) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Alt") altHeldRef.current = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === "Alt") altHeldRef.current = false;
    };
    const onBlur = () => {
      altHeldRef.current = false;
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      altHeldRef.current = false;
    };
  }, [active]);

  const scheduleDraft = useCallback(
    (draft: MeasureDragState | null) => {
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

  useEffect(() => {
    if (!active) {
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
      scheduleDraft(null);
      setPending(null);
      dragRef.current = null;
    }
  }, [active, scheduleDraft, setPending]);

  // Esc con un primer punto marcado: lo borra (sin salir de la herramienta).
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !pendingRef.current) return;
      e.stopImmediatePropagation();
      setPending(null);
      scheduleDraft(null);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [active, setPending, scheduleDraft]);

  /** Punto final en el plano del primer punto (también en el aire, o en otra pared del mismo plano). */
  const endpointAt = useCallback(
    (clientX: number, clientY: number, plane: PlaneCache) =>
      viewerRef.current?.snapMeasureEndpoint(
        clientX,
        clientY,
        plane.scenePoint,
        plane.projection,
        edgeSnapEnabled && !altHeldRef.current,
      ) ?? null,
    [viewerRef, edgeSnapEnabled],
  );

  const snapMeasure = useCallback(
    (draft: MeasureDragState): MeasureDragState => {
      const ps = viewerRef.current?.getDisplayPanelSize(draft.groupId);
      if (!ps) return draft;
      const snapped = snapCutDragToPanelEdges(measureToCutDraft(draft), ps, snapActive);
      return { ...draft, u0: snapped.u0, v0: snapped.v0, u1: snapped.u1, v1: snapped.v1 };
    },
    [viewerRef, snapActive],
  );

  const handleMiddleMouse = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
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
  }, []);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!active) return;
      if (e.button === 1) {
        handleMiddleMouse(e);
        return;
      }
      if (e.button !== 0) return;
      if (document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-viewer-chrome]")) return;

      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);

      // Segundo punto: vale aunque caiga en el aire (se proyecta al plano del primero).
      const pending = pendingRef.current;
      if (pending) {
        const uv = endpointAt(e.clientX, e.clientY, pending.plane);
        dragRef.current = {
          active: true,
          groupId: pending.groupId,
          u0: pending.u0,
          v0: pending.v0,
          plane: pending.plane,
          shiftKey: e.shiftKey,
          downX: e.clientX,
          downY: e.clientY,
          second: true,
        };
        scheduleDraft({
          groupId: pending.groupId,
          kind: shapeKind,
          u0: pending.u0,
          v0: pending.v0,
          u1: uv ? uv.u : pending.u0,
          v1: uv ? uv.v : pending.v0,
          shiftKey: e.shiftKey,
        });
        return;
      }

      const hit = viewerRef.current?.raycastMeasure(e.clientX, e.clientY);
      if (!hit) return;

      const ps = viewerRef.current?.getDisplayPanelSize(hit.hitGroupId);
      const start = ps
        ? snapPointToPanelEdges(hit.u, hit.v, ps, snapActive)
        : { u: hit.u, v: hit.v };

      dragRef.current = {
        active: true,
        groupId: hit.hitGroupId,
        u0: start.u,
        v0: start.v,
        plane: { scenePoint: hit.scenePoint, projection: hit.projection },
        shiftKey: e.shiftKey,
        downX: e.clientX,
        downY: e.clientY,
        second: false,
      };

      scheduleDraft(
        snapMeasure({
          groupId: hit.hitGroupId,
          kind: shapeKind,
          u0: start.u,
          v0: start.v,
          u1: start.u,
          v1: start.v,
          shiftKey: e.shiftKey,
        }),
      );
    },
    [active, shapeKind, viewerRef, handleMiddleMouse, snapActive, snapMeasure, scheduleDraft, endpointAt],
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      // Con un primer punto marcado, el mouse (sin apretar) muestra la línea hasta el cursor.
      if (!dragRef.current?.active) {
        const pending = pendingRef.current;
        if (!pending || e.pointerType === "touch") return;
        const uv = endpointAt(e.clientX, e.clientY, pending.plane);
        if (!uv) return;
        scheduleDraft({
          groupId: pending.groupId,
          kind: shapeKind,
          u0: pending.u0,
          v0: pending.v0,
          u1: uv.u,
          v1: uv.v,
          shiftKey: e.shiftKey,
        });
        return;
      }

      const drag = dragRef.current;
      // snapMeasureEndpoint handles both:
      //   • Free-space projection (in air, across walls on the same plane)
      //   • Cross-panel edge snap (sticky borders of nearby panels)
      const uv = viewerRef.current?.snapMeasureEndpoint(
        e.clientX,
        e.clientY,
        drag.plane.scenePoint,
        drag.plane.projection,
        snapActive,
      );
      const u1 = uv ? uv.u : (latestDraftRef.current?.u1 ?? drag.u0);
      const v1 = uv ? uv.v : (latestDraftRef.current?.v1 ?? drag.v0);

      scheduleDraft({
        groupId: drag.groupId,
        kind: shapeKind,
        u0: drag.u0,
        v0: drag.v0,
        u1,
        v1,
        shiftKey: e.shiftKey,
      });
    },
    [shapeKind, viewerRef, scheduleDraft, snapActive, endpointAt],
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!dragRef.current?.active) return;
      const drag = dragRef.current;
      drag.active = false;
      const tap = esToqueDeMedida({ x: drag.downX, y: drag.downY }, { x: e.clientX, y: e.clientY });

      // Primer toque sin arrastrar: queda marcado el primer punto (cruz) y se
      // espera el segundo. Así anda con dos clics y con el dedo.
      if (!drag.second && tap) {
        setPending({ groupId: drag.groupId, u0: drag.u0, v0: drag.v0, plane: drag.plane });
        return;
      }

      const draft = latestDraftRef.current;
      setPending(null);
      scheduleDraft(null);

      if (!draft) return;

      const resolved = resolveMeasureDrag({ ...draft, shiftKey: e.shiftKey });
      if (minMeasureSize(shapeKind, resolved) < 0.03) return;

      onCommitMeasure({
        id: createMeasureId(),
        groupId: draft.groupId,
        kind: shapeKind,
        ...resolved,
        shiftKey: e.shiftKey,
      });
    },
    [shapeKind, onCommitMeasure, scheduleDraft, setPending],
  );

  if (!active) return null;

  return (
    <div
      ref={overlayRef}
      className="absolute inset-0 z-20"
      style={{ cursor: "crosshair", touchAction: "none" }}
      data-testid="measure-overlay"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
    />
  );
}
