"use client";

import { useCallback, useMemo, useRef, useEffect, useState } from "react";
import { Minus, Plus, Maximize2 } from "lucide-react";
import type { NestingPreviewData } from "@/core/pipeline";
import {
  type CanvasView,
  IDENTITY_VIEW,
  applyView,
  isZoomed as viewIsZoomed,
  panBy,
  wheelZoomFactor,
  zoomAt,
} from "@/core/canvas-view";
import type { NestingPanel, NestingResult, NestingSheet, PlacedNestingPanel } from "@/core/sheet-nester";
import {
  aristaTocada,
  bordeTocado,
  bordesDePieza,
  errorTocado,
  esDelElegido,
  estiloDeTrazo,
  layoutPlanchas,
  trazosDePieza,
  tramosDeErrores,
  tramosResaltados,
  type BordeElegido,
  type ElementoElegido,
  type LayoutPlanchas,
  type TramoDeError,
} from "@/core/plancha-edicion";
import {
  COLOR_ERROR_PLANCHA,
  ETIQUETA_OPERACION,
  decisionParaGuardar,
  nombreDeElemento,
  type ElementoPieza,
  type Operacion,
} from "@/core/operaciones";
import { erroresEnPlancha, type ErrorEnPlancha } from "@/core/verificacion";
import { ACCIONES_DE_BORDE, type CorreccionDeBorde } from "@/core/correcciones-borde";
import {
  MOTIVOS_EDICION,
  edicionDesdePlancha,
  type EdicionDeBorde,
  type MoverBorde,
} from "@/core/ediciones-borde";
import type { SheetConfig } from "@/core/types";
import { PRINT_SCALE_OPTIONS } from "@/core/print-scale";
import { formatSheetSizeCm, smallestHoleMm, smallestPieceMm } from "@/core/cut-sheet-spec";
import { getNestingCanvasColors, useTheme } from "@/context/ThemeContext";
import type { PdfPageMode } from "@/context/ProjectContext";
import StepIndicator from "./StepIndicator";
import { useRegisterFlowNav } from "@/hooks/useRegisterFlowNav";

export interface NestingPreviewProps {
  nesting: NestingPreviewData;
  onConfirm: () => void;
  onBack: () => void;
  sheetConfig: SheetConfig;
  onSheetConfigChange: (config: SheetConfig) => void;
  scaleDenom: number;
  onScaleChange: (scale: number) => void;
  /** Tamaño de hoja del PDF de planchas (sólo afecta el PDF descargado). */
  paper: string;
  onPaperChange: (paper: string) => void;
  /** Paginación del PDF de planchas (sólo afecta el PDF descargado). */
  pageMode: PdfPageMode;
  /** Anida paredes + pisos en las mismas planchas. */
  combineSheets: boolean;
  onCombineSheetsChange: (combine: boolean) => void;
  onPageModeChange: (mode: PdfPageMode) => void;
  /** True mientras se recalcula el nesting (cambio de escala/plancha). */
  isRecomputing?: boolean;
  /**
   * §6.11: el usuario decidió qué hacer con un elemento de una pieza. `null`
   * vuelve a lo que el backend hace por defecto (se borra la decisión).
   */
  onOperacion?: (grupo: number, elemento: string, operacion: Operacion | null) => void;
  /** Borra del proyecto las decisiones que el backend no pudo aplicar. */
  onQuitarIgnoradas?: () => void;
  /** §6.13: no cortar la pieza (descartarla) en vez de omitir su contorno. */
  onDescartarPieza?: (grupo: number) => void;
  /** §6.12: abrir en el 3D el lugar de un error marcado en la plancha. */
  onAbrirError?: (error: ErrorEnPlancha) => void;
  /** §6.14: aplicar una corrección de borde (se fusiona por par y se re-pide). */
  onCorregirBorde?: (correcciones: CorreccionDeBorde[]) => void;
  /** §6.14: deshacer una corrección de borde. */
  onQuitarCorreccion?: (par: { grupo: number; contra: number }) => void;
  /** §6.21: correr bordes a mano (se fusiona por borde y se re-pide). */
  onEditarBorde?: (ediciones: EdicionDeBorde[]) => void;
  /** §6.21: deshacer una edición de borde. */
  onQuitarEdicion?: (e: Pick<EdicionDeBorde, "grupo" | "borde">) => void;
}

/** Color de los bordes corridos a mano y del elegido para correrlo. */
const COLOR_EDICION = "#0d9488";

const PAPER_OPTIONS = ["A4", "A3", "A2", "A1"];

const PAGE_MODE_OPTIONS: { value: PdfPageMode; label: string }[] = [
  { value: "one_per_sheet", label: "Cartón · una plancha por hoja" },
  { value: "single_page", label: "Láser · todo en una plancha" },
];

function SheetCanvas({
  sheets,
  config,
  color,
  label,
  sheetBg,
  sheetStroke,
  labelText,
  flexStroke,
  editando = false,
  elegido = null,
  onElegir,
  errores,
  onAbrirError,
  anteriores,
  bordeElegido = null,
  onElegirBorde,
  editadas,
  resaltados,
}: {
  sheets: NestingSheet[];
  config: SheetConfig;
  color: string;
  label: string;
  sheetBg: string;
  sheetStroke: string;
  labelText: string;
  flexStroke: string;
  /** §6.11: tocar una arista elige su elemento. */
  editando?: boolean;
  elegido?: ElementoElegido | null;
  onElegir?: (e: ElementoElegido | null) => void;
  /** §6.12: errores del instructivo por grupo, para dibujarlos sobre las piezas. */
  errores?: Map<number, ErrorEnPlancha[]>;
  /** Tocar un error (fuera del modo edición) abre su ficha. */
  onAbrirError?: (e: ErrorEnPlancha) => void;
  /** §6.14: el contorno de antes de una corrección de borde, por grupo, en gris. */
  anteriores?: Map<number, NestingPanel>;
  /** §6.21: el borde elegido para correrlo (editando). */
  bordeElegido?: BordeElegido | null;
  onElegirBorde?: (b: BordeElegido | null) => void;
  /** §6.21: etiquetas de las piezas editadas a mano. */
  editadas?: Set<string>;
  /** §6.21: tramos de las sugerencias `mover_borde`, por grupo, en el marco de la pieza. */
  resaltados?: Map<number, Array<{ a: { x: number; y: number }; b: { x: number; y: number } }>>;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [dims, setDims] = useState({ w: 600, h: 300 });

  const [view, setView] = useState<CanvasView>(IDENTITY_VIEW);
  // El manejador nativo de la rueda se registra una sola vez: necesita leer la
  // vista actual sin volver a suscribirse en cada zoom.
  const viewRef = useRef(view);
  viewRef.current = view;
  const dimsRef = useRef(dims);
  dimsRef.current = dims;
  const dragRef = useRef<{ x: number; y: number } | null>(null);
  /** Dónde empezó el gesto: un toque que no se movió es un clic, no un arrastre. */
  const downRef = useRef<{ x: number; y: number } | null>(null);
  const zoomed = viewIsZoomed(view);
  /** El acomodo del último dibujo, para saber qué se tocó. */
  const layoutRef = useRef<LayoutPlanchas | null>(null);
  const [hover, setHover] = useState<{ x: number; y: number; tramo: TramoDeError } | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const { width, height } = entries[0].contentRect;
      if (width > 0 && height > 0) setDims({ w: width, h: height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Vuelve al encuadre completo cuando cambia lo dibujado (otra escala, otra
  // plancha): quedarse con el zoom viejo apuntaría a una zona que ya no existe.
  useEffect(() => {
    setView(IDENTITY_VIEW);
  }, [sheets.length, config.widthM, config.heightM]);

  /**
   * Zoom con la rueda, anclado en el cursor. Va como listener nativo porque
   * React registra `wheel` en modo pasivo y ahí `preventDefault()` no corre.
   */
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      const rect = el.getBoundingClientRect();
      const next = zoomAt(
        viewRef.current,
        wheelZoomFactor(e.deltaY, e.deltaMode),
        e.clientX - rect.left,
        e.clientY - rect.top,
        { w: rect.width, h: rect.height },
      );
      // Si el zoom ya está en el tope no secuestramos la rueda: alejar con el
      // dibujo entero a la vista sigue scrolleando la página, como se espera.
      if (next === viewRef.current) return;
      e.preventDefault();
      viewRef.current = next;
      setView(next);
    };

    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const onPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    downRef.current = { x: e.clientX, y: e.clientY };
    if (!viewIsZoomed(viewRef.current)) return; // sin zoom no hay nada que arrastrar
    dragRef.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  }, []);

  const tramosRef = useRef<TramoDeError[]>([]);
  /** Punto del lienzo (metros) bajo el puntero. */
  const enMetros = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const layout = layoutRef.current;
    if (!layout) return null;
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;
    return {
      cx,
      cy,
      m: { x: (cx - layout.offsetX) / layout.scale, y: (cy - layout.offsetY) / layout.scale },
      scale: layout.scale,
    };
  }, []);

  const onPointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const last = dragRef.current;
    if (!last) {
      // Sin arrastre: el texto del error bajo el puntero (§6.12.3).
      const p = tramosRef.current.length > 0 ? enMetros(e) : null;
      const t = p ? errorTocado(tramosRef.current, p.scale, p.m) : null;
      setHover((h) => (t && p ? { x: p.cx, y: p.cy, tramo: t } : h ? null : h));
      return;
    }
    const next = panBy(
      viewRef.current,
      e.clientX - last.x,
      e.clientY - last.y,
      dimsRef.current,
    );
    dragRef.current = { x: e.clientX, y: e.clientY };
    viewRef.current = next;
    setView(next);
  }, []);

  const endDrag = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    dragRef.current = null;
    const el = e.currentTarget;
    if (el.hasPointerCapture?.(e.pointerId)) el.releasePointerCapture(e.pointerId);
  }, []);

  /** Un toque sin arrastre: elegir un elemento (editando) o abrir un error. */
  const onPointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const down = downRef.current;
      downRef.current = null;
      endDrag(e);
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) return;
      const p = enMetros(e);
      const layout = layoutRef.current;
      if (!p || !layout) return;
      if (editando) {
        onElegir?.(aristaTocada(sheets, layout, p.m));
        onElegirBorde?.(bordeTocado(sheets, layout, p.m));
        return;
      }
      const t = errorTocado(tramosRef.current, p.scale, p.m);
      if (t) onAbrirError?.(t.error);
    },
    [editando, enMetros, endDrag, onAbrirError, onElegir, onElegirBorde, sheets],
  );

  /** Zoom desde los botones: anclado en el centro del recuadro. */
  const zoomFromCenter = useCallback((factor: number) => {
    const { w, h } = dimsRef.current;
    const next = zoomAt(viewRef.current, factor, w / 2, h / 2, dimsRef.current);
    viewRef.current = next;
    setView(next);
  }, []);

  const resetView = useCallback(() => {
    viewRef.current = IDENTITY_VIEW;
    setView(IDENTITY_VIEW);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || sheets.length === 0) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = dims.w * dpr;
    canvas.height = dims.h * dpr;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, dims.w, dims.h);

    const layout = layoutPlanchas(sheets.length, config, dims, (b) => applyView(b, view));
    layoutRef.current = layout;
    const { scale, offsetX, offsetY } = layout;

    function toX(v: number) { return offsetX + v * scale; }
    function toY(v: number) { return offsetY + v * scale; }

    for (let si = 0; si < sheets.length; si++) {
      const { x: sx, y: sy } = layout.origen(si);

      // Sheet background
      ctx.fillStyle = sheetBg;
      ctx.fillRect(toX(sx), toY(sy), config.widthM * scale, config.heightM * scale);

      // Sheet outline
      ctx.strokeStyle = sheetStroke;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(toX(sx), toY(sy), config.widthM * scale, config.heightM * scale);
      ctx.setLineDash([]);

      // Sheet label
      ctx.fillStyle = labelText;
      ctx.font = "11px Inter, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(
        `Plancha ${si + 1} (${(sheets[si].utilization * 100).toFixed(0)}%)`,
        toX(sx + config.widthM / 2),
        toY(sy) - 6,
      );

      // Panels — draw real cut contours (outer + holes), not just bounding boxes.
      for (const placed of sheets[si].panels) {
        const px = sx + placed.x;
        const py = sy + placed.y;
        const pw = placed.effectiveW;
        const ph = placed.effectiveH;

        ctx.fillStyle = color + "18";
        ctx.beginPath();
        ctx.rect(toX(px), toY(py), pw * scale, ph * scale);
        ctx.fill();

        // §6.11.4: negro = cortar, rojo = marcar, gris punteado = omitir. Sin
        // `operacion` (backend anterior), como antes. El "negro" es el trazo de
        // corte del tema: sobre una plancha oscura, el claro que contrasta.
        const isMark = placed.panel.isMark === true;
        const colores = { corte: flexStroke, pieza: color, flex: flexStroke, omitir: "#94a3b8" };
        ctx.lineJoin = "round";
        // §6.14.3: antes y después. El contorno anterior, en gris, debajo del nuevo.
        const antes = placed.panel.groupId != null ? anteriores?.get(placed.panel.groupId) : undefined;
        if (antes) {
          ctx.strokeStyle = "#94a3b8";
          ctx.globalAlpha = 0.8;
          ctx.lineWidth = 2.5;
          ctx.setLineDash([]);
          for (const t of trazosDePieza({ ...placed, panel: antes }, { x: sx, y: sy })) {
            ctx.beginPath();
            ctx.moveTo(toX(t.a.x), toY(t.a.y));
            ctx.lineTo(toX(t.b.x), toY(t.b.y));
            ctx.stroke();
          }
          ctx.globalAlpha = 1;
        }
        for (const t of trazosDePieza(placed, { x: sx, y: sy })) {
          const estilo = estiloDeTrazo(t, colores, isMark);
          const elegida = esDelElegido(placed, t, elegido);
          if (elegida) {
            // El elemento elegido: un halo debajo, del mismo trazo.
            ctx.strokeStyle = "#f59e0b";
            ctx.lineWidth = 6;
            ctx.setLineDash([]);
            ctx.globalAlpha = 0.55;
            ctx.beginPath();
            ctx.moveTo(toX(t.a.x), toY(t.a.y));
            ctx.lineTo(toX(t.b.x), toY(t.b.y));
            ctx.stroke();
            ctx.globalAlpha = 1;
          }
          ctx.strokeStyle = estilo.color;
          ctx.lineWidth = elegida ? estilo.ancho + 0.75 : estilo.ancho;
          ctx.setLineDash(estilo.punteado ? [4, 3] : []);
          ctx.beginPath();
          ctx.moveTo(toX(t.a.x), toY(t.a.y));
          ctx.lineTo(toX(t.b.x), toY(t.b.y));
          ctx.stroke();
        }
        ctx.setLineDash([]);
        ctx.lineWidth = 1.25;

        // §6.21: los bordes ya corridos a mano, y el elegido para correrlo.
        for (const b of bordesDePieza(placed, { x: sx, y: sy })) {
          const esElegido =
            !!bordeElegido && bordeElegido.panelId === b.panelId && bordeElegido.indice === b.indice;
          if (!esElegido && b.borde.moverM === 0) continue;
          ctx.strokeStyle = esElegido && !b.borde.editable ? "#94a3b8" : COLOR_EDICION;
          ctx.globalAlpha = esElegido ? 0.6 : 0.9;
          ctx.lineWidth = esElegido ? 6 : 2.5;
          ctx.beginPath();
          ctx.moveTo(toX(b.a.x), toY(b.a.y));
          ctx.lineTo(toX(b.b.x), toY(b.b.y));
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
        ctx.lineWidth = 1.25;

        // Panel ID — fixed size in sheet space (8mm) so labels don't scale
        // with panel size and overlap edges.
        const LABEL_M = 0.008;
        const targetPx = LABEL_M * scale;
        const maxPx = Math.min(pw, ph) * scale * 0.7;
        const fontSize = Math.max(7, Math.min(targetPx, maxPx));
        if (fontSize >= 7) {
          ctx.fillStyle = color;
          ctx.font = `600 ${fontSize}px Inter, sans-serif`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          const editada = editadas?.has(placed.panel.id) === true;
          if (editada) ctx.fillStyle = COLOR_EDICION;
          ctx.fillText(
            editada ? `${placed.panel.id}*` : placed.panel.id,
            toX(px + pw / 2),
            toY(py + ph / 2),
          );
        }
      }
    }

    // §6.12: los errores del instructivo encima de las piezas. Magenta (nunca
    // negro, rojo ni azul) y con un ancho mínimo en pantalla: hay tramos de
    // 0,1 mm. `cara` punteada: no es un corte, es donde llega la otra pieza.
    const tramos = tramosDeErrores(sheets, layout, errores ?? new Map());
    tramosRef.current = tramos;
    ctx.lineCap = "round";
    for (const t of tramos) {
      const cara = t.error.tipoDeTramo === "cara";
      const largoPx = Math.hypot(t.b.x - t.a.x, t.b.y - t.a.y) * scale;
      ctx.strokeStyle = COLOR_ERROR_PLANCHA;
      ctx.globalAlpha = 0.9;
      ctx.lineWidth = 3.5;
      ctx.setLineDash(cara ? [5, 4] : []);
      ctx.beginPath();
      if (largoPx < 3) {
        // Un tramo casi puntual: un círculo, para que se vea.
        const cx = toX((t.a.x + t.b.x) / 2);
        const cy = toY((t.a.y + t.b.y) / 2);
        ctx.setLineDash([]);
        ctx.arc(cx, cy, 4, 0, Math.PI * 2);
      } else {
        ctx.moveTo(toX(t.a.x), toY(t.a.y));
        ctx.lineTo(toX(t.b.x), toY(t.b.y));
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.setLineDash([]);

    // §6.21: el borde que una sugerencia propone mover, en ámbar.
    for (const t of tramosResaltados(sheets, layout, resaltados ?? new Map())) {
      ctx.strokeStyle = "#f59e0b";
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(toX(t.a.x), toY(t.a.y));
      ctx.lineTo(toX(t.b.x), toY(t.b.y));
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.lineCap = "butt";
  }, [sheets, config, color, dims, view, sheetBg, sheetStroke, labelText, flexStroke, elegido, errores, anteriores, bordeElegido, editadas, resaltados]);

  if (sheets.length === 0) return null;

  return (
    <div className="flex flex-col gap-4 mb-8">
      <div className="flex items-center gap-2 mb-2 font-medium">
        <span className="w-3 h-3 rounded-full" style={{ background: color }} />
        <span className="text-lg font-bold text-base-content">{label}</span>
        <span className="text-sm text-base-content/60">
          {sheets.reduce((s, sh) => s + sh.panels.length, 0)} componentes en{" "}
          {sheets.length} plancha{sheets.length !== 1 ? "s" : ""}
        </span>
      </div>
      <div
        className={`group w-full h-[300px] bg-base-200/50 rounded-xl overflow-hidden relative ${
          hover || editando
            ? "cursor-pointer"
            : zoomed
              ? "cursor-grab active:cursor-grabbing"
              : "cursor-zoom-in"
        }`}
        ref={containerRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={endDrag}
        onPointerLeave={() => setHover(null)}
        onDoubleClick={resetView}
        // Sin zoom, arrastrar sobre el lienzo scrollea la página como siempre;
        // con zoom el gesto pasa a mover la vista.
        style={{ touchAction: zoomed ? "none" : "auto" }}
      >
        <canvas
          ref={canvasRef}
          width={dims.w}
          height={dims.h}
          style={{ width: "100%", height: "100%" }}
        />

        {hover && (
          <div
            className="pointer-events-none absolute z-10 max-w-xs rounded-lg border border-fuchsia-500/50 bg-base-100/95 px-2.5 py-1.5 text-xs leading-snug shadow-lg"
            style={{ left: Math.min(hover.x + 12, dims.w - 260), top: hover.y + 12 }}
          >
            <b className="font-semibold">{hover.tramo.error.pieza}</b>: {hover.tramo.error.texto}
            {!editando && hover.tramo.error.nudo != null && (
              <span className="block text-base-content/50">Tocá para ver cómo se arregla.</span>
            )}
          </div>
        )}

        <div
          className={`absolute bottom-2 right-2 flex items-center gap-0.5 rounded-lg border border-base-300/60 bg-base-100/90 p-0.5 shadow-md backdrop-blur-sm transition-opacity ${
            zoomed ? "opacity-100" : "opacity-0 group-hover:opacity-100 focus-within:opacity-100"
          }`}
        >
          <button
            type="button"
            className="btn btn-ghost btn-xs px-1.5"
            onClick={() => zoomFromCenter(1 / 1.4)}
            disabled={!zoomed}
            aria-label={`Alejar ${label.toLowerCase()}`}
            title="Alejar"
          >
            <Minus size={13} />
          </button>
          <span className="w-10 text-center text-[11px] font-mono tabular-nums text-base-content/60">
            {Math.round(view.zoom * 100)}%
          </span>
          <button
            type="button"
            className="btn btn-ghost btn-xs px-1.5"
            onClick={() => zoomFromCenter(1.4)}
            aria-label={`Acercar ${label.toLowerCase()}`}
            title="Acercar"
          >
            <Plus size={13} />
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-xs px-1.5"
            onClick={resetView}
            disabled={!zoomed}
            aria-label={`Ver ${label.toLowerCase()} completo`}
            title="Ver todo (doble clic)"
          >
            <Maximize2 size={13} />
          </button>
        </div>
      </div>
    </div>
  );
}

const SCALE_OPTIONS = PRINT_SCALE_OPTIONS;

const fmtMm = (mm: number) => mm.toLocaleString("es-AR", { maximumFractionDigits: 2 });

/** "luz de 1,45 mm" / "encaja": el antes y después de una sugerencia `mover_borde`. */
function textoDeUnion(u: { tipo: string; estado: string; medidaMm: number }): string {
  if (u.tipo === "encaja" || (u.estado === "ok" && u.medidaMm === 0)) return "encaja";
  const nombre = u.tipo.replace(/_/g, " ");
  return u.medidaMm ? `${nombre} de ${fmtMm(u.medidaMm)} mm` : nombre;
}

/**
 * §6.21: correr un borde entero escribiendo los milímetros de plancha (+ hacia
 * afuera, agrega; − hacia adentro, quita). El resultado lo dice el reporte
 * nuevo: acá no se promete nada.
 */
export function FichaDeBorde({
  elegido,
  escala,
  mmTexto,
  onMm,
  ocupado,
  onCerrar,
  onCorrer,
  onVolver,
}: {
  elegido: BordeElegido;
  escala: number;
  mmTexto: string;
  onMm: (t: string) => void;
  ocupado: boolean;
  onCerrar: () => void;
  onCorrer: (mm: number) => void;
  onVolver?: () => void;
}) {
  const b = elegido.borde;
  const largoMm = Math.hypot(b.b.x - b.a.x, b.b.y - b.a.y) * 1000;
  const yaMm = (b.moverM * 1000) / escala;
  const mm = Number(mmTexto.replace(",", "."));
  const valido = mmTexto.trim() !== "" && Number.isFinite(mm) && mm !== 0;
  return (
    <div
      className="fixed right-4 bottom-24 z-20 w-80 rounded-xl border bg-base-100 p-4 shadow-xl text-sm"
      style={{ borderColor: COLOR_EDICION }}
      role="dialog"
      aria-label="Correr el borde"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-xs text-base-content/50">Pieza {elegido.panelId}</div>
          <div className="font-semibold">
            {b.hueco ? "Borde de un vano" : "Borde"} de {fmtMm(largoMm)} mm
          </div>
        </div>
        <button className="btn btn-ghost btn-xs" aria-label="Cerrar" onClick={onCerrar}>
          ✕
        </button>
      </div>
      {yaMm !== 0 && (
        <p className="mt-1 text-xs text-base-content/70">
          Ya está corrido {fmtMm(Math.abs(yaMm))} mm hacia {yaMm > 0 ? "afuera" : "adentro"}.
        </p>
      )}
      {!b.editable ? (
        <p className="mt-3 rounded-lg bg-base-200 px-2.5 py-1.5 text-xs">
          En este borde abre una ranura de encastre: correrlo cambiaría la profundidad del encastre y
          rompería la otra pieza sin que se vea. Por ahora no se puede correr.
        </p>
      ) : (
        <>
          <label className="mt-3 flex items-center gap-2">
            <span className="text-xs text-base-content/70">Correrlo</span>
            <input
              className="input input-bordered input-sm w-24"
              type="number"
              step="0.1"
              inputMode="decimal"
              aria-label="Milímetros"
              value={mmTexto}
              onChange={(e) => onMm(e.target.value)}
            />
            <span className="text-xs text-base-content/70">mm</span>
          </label>
          <p className="mt-1 text-[11px] leading-snug text-base-content/55">
            + hacia afuera (agrega material) · − hacia adentro (quita). En el borde de un vano, hacia
            afuera achica el vano. Después se vuelve a medir todo con la pieza editada.
          </p>
          <div className="mt-3 flex gap-2">
            {onVolver && (
              <button className="btn btn-ghost btn-sm flex-1" disabled={ocupado} onClick={onVolver}>
                Volver a su lugar
              </button>
            )}
            <button
              className="btn btn-sm flex-1 text-white"
              style={{ background: COLOR_EDICION }}
              disabled={ocupado || !valido}
              onClick={() => onCorrer(mm)}
            >
              Correr el borde
            </button>
          </div>
        </>
      )}
    </div>
  );
}

export default function NestingPreview({
  nesting,
  onConfirm,
  onBack,
  sheetConfig,
  onSheetConfigChange,
  scaleDenom,
  onScaleChange,
  paper,
  onPaperChange,
  pageMode,
  onPageModeChange,
  combineSheets,
  onCombineSheetsChange,
  isRecomputing = false,
  onOperacion,
  onQuitarIgnoradas,
  onDescartarPieza,
  onAbrirError,
  onCorregirBorde,
  onQuitarCorreccion,
  onEditarBorde,
  onQuitarEdicion,
}: NestingPreviewProps) {
  const { theme } = useTheme();
  const canvasColors = getNestingCanvasColors(theme);

  // §6.11: editar las planchas. Sólo si el backend manda los elementos.
  const [editando, setEditando] = useState(false);
  const [elegido, setElegido] = useState<ElementoElegido | null>(null);
  const [propuesta, setPropuesta] = useState<Operacion | null>(null);
  const conElementos =
    onOperacion != null &&
    [nesting.wallNesting, nesting.floorNesting].some((r) =>
      r.sheets.some((sh) => sh.panels.some((p) => (p.panel.elementos?.length ?? 0) > 0)),
    );
  // §6.21: también se edita si el backend manda los bordes de cada pieza.
  const conBordes =
    onEditarBorde != null &&
    [nesting.wallNesting, nesting.floorNesting].some((r) =>
      r.sheets.some((sh) => sh.panels.some((p) => (p.panel.bordes?.length ?? 0) > 0)),
    );
  const editable = conElementos || conBordes;
  const [bordeElegido, setBordeElegido] = useState<BordeElegido | null>(null);
  const [mmTexto, setMmTexto] = useState("");
  const elegirBorde = useCallback((b: BordeElegido | null) => {
    setBordeElegido(b);
    setMmTexto("");
  }, []);
  const elegir = useCallback((e: ElementoElegido | null) => {
    setElegido(e);
    setPropuesta(null);
  }, []);
  // Con un reporte nuevo los bordes de la plancha son otros: la elección se suelta.
  useEffect(() => setBordeElegido(null), [nesting.wallNesting, nesting.floorNesting]);
  const elementoElegido = useMemo((): { pieza: string; elemento: ElementoPieza } | null => {
    if (!elegido) return null;
    for (const r of [nesting.wallNesting, nesting.floorNesting]) {
      for (const sh of r.sheets) {
        for (const p of sh.panels) {
          if (p.panel.id !== elegido.panelId) continue;
          const el = p.panel.elementos?.find((x) => x.id === elegido.elemento);
          if (el) return { pieza: p.panel.id, elemento: el };
        }
      }
    }
    return null;
  }, [elegido, nesting.wallNesting, nesting.floorNesting]);

  // §6.14: la ficha del error tocado, con las correcciones que el backend ya simuló.
  const [errorAbierto, setErrorAbierto] = useState<ErrorEnPlancha | null>(null);
  /** Contorno de cada pieza antes de la última corrección, para dibujarlo en gris. */
  const [anteriores, setAnteriores] = useState<Map<number, NestingPanel> | undefined>(undefined);
  const piezaPorGrupo = useCallback(
    (g: number): NestingPanel | undefined => {
      for (const r of [nesting.wallNesting, nesting.floorNesting]) {
        for (const sh of r.sheets) for (const p of sh.panels) if (p.panel.groupId === g) return p.panel;
      }
      return undefined;
    },
    [nesting.wallNesting, nesting.floorNesting],
  );
  // Cada reporte renumera los nudos y sus acciones valen para el estado con que
  // se pidió: con un reporte nuevo la ficha se cierra, no se reusa.
  useEffect(() => setErrorAbierto(null), [nesting.verificacion]);
  const nudoAbierto = useMemo(() => {
    if (!errorAbierto || errorAbierto.nudo == null) return null;
    return nesting.verificacion?.nudos.find((n) => n.id === errorAbierto.nudo) ?? null;
  }, [errorAbierto, nesting.verificacion]);
  const correccionesDelNudo = (nudoAbierto?.acciones ?? []).filter(
    (a) => ACCIONES_DE_BORDE.has(a.tipo) && (a.aplicar?.correcciones_de_borde?.length ?? 0) > 0,
  );
  const correccionesDelEstado = nesting.verificacion?.correccionesDeBorde ?? [];
  // §6.21: sugerencias comprobadas de cuánto correr un borde, y lo ya editado a mano.
  const moverDelNudo: MoverBorde[] = useMemo(() => {
    if (!nudoAbierto) return [];
    const v = nesting.verificacion;
    const deUniones = nudoAbierto.uniones.flatMap((id) => v?.uniones.get(id)?.moverBorde ?? []);
    const vistas = new Set<string>();
    return [...nudoAbierto.moverBorde, ...deUniones].filter((m) => {
      const k = m.id || m.etiqueta;
      if (vistas.has(k)) return false;
      vistas.add(k);
      return true;
    });
  }, [nudoAbierto, nesting.verificacion]);
  const resaltados = useMemo(() => {
    const out = new Map<number, Array<{ a: { x: number; y: number }; b: { x: number; y: number } }>>();
    for (const m of moverDelNudo) {
      for (const mov of m.movimientos) {
        if (!mov.bordeEnPlancha || !Number.isFinite(mov.grupo)) continue;
        out.set(mov.grupo, [...(out.get(mov.grupo) ?? []), mov.bordeEnPlancha]);
      }
    }
    return out;
  }, [moverDelNudo]);
  const edicionesDelEstado = nesting.verificacion?.edicionesDeBorde ?? [];
  const editadas = useMemo(
    () =>
      new Set(
        [...(nesting.verificacion?.piezas ?? new Map()).entries()]
          .filter(([, p]) => p.editadaAMano)
          .map(([k]) => k),
      ),
    [nesting.verificacion],
  );
  const editarBordes = (ediciones: EdicionDeBorde[]) => {
    const antes = new Map<number, NestingPanel>();
    for (const e of ediciones) {
      const p = piezaPorGrupo(e.grupo);
      if (p) antes.set(e.grupo, p);
    }
    setAnteriores(antes);
    setErrorAbierto(null);
    onEditarBorde?.(ediciones);
  };
  const corregir = (correcciones: CorreccionDeBorde[]) => {
    const antes = new Map<number, NestingPanel>();
    for (const c of correcciones) {
      for (const g of [c.grupo, c.contra]) {
        const p = piezaPorGrupo(g);
        if (p) antes.set(g, p);
      }
    }
    setAnteriores(antes);
    setErrorAbierto(null);
    onCorregirBorde?.(correcciones);
  };

  // §6.12: los errores del instructivo, por pieza.
  const errores = useMemo(() => erroresEnPlancha(nesting.verificacion ?? null), [nesting.verificacion]);
  const listaDeErrores = useMemo(() => [...errores.values()].flat(), [errores]);
  const avisos = nesting.avisosDeOperaciones ?? [];
  const ignoradas = nesting.operacionesIgnoradas ?? [];

  const [localWidth, setLocalWidth] = useState(String(sheetConfig.widthM));
  const [localHeight, setLocalHeight] = useState(String(sheetConfig.heightM));
  const [showConfirm, setShowConfirm] = useState(false);

  // Navegación de flujo constante (barra del shell) — reemplaza el footer propio.
  useRegisterFlowNav({
    backLabel: "Volver",
    onBack,
    nextLabel: "Generar y Descargar",
    onNext: () => setShowConfirm(true),
  });

  // En modo cartón (una plancha por hoja) el backend deriva la plancha del
  // papel; los inputs manuales se ocultan. En modo láser (todo en una hoja) la
  // plancha es el material editable a mano.
  const isCardboard = pageMode === "one_per_sheet";
  // La plancha efectiva es siempre la que usó el backend (`nesting.config`):
  // en cartón es la derivada del papel, en láser coincide con `sheetConfig`.
  const plancha = nesting.config;

  // Validación visible del tamaño de plancha (en vez de ignorar en silencio).
  const sizeInvalid = !(parseFloat(localWidth) > 0.1 && parseFloat(localHeight) > 0.1);

  const handleApplySize = useCallback(() => {
    const w = parseFloat(localWidth);
    const h = parseFloat(localHeight);
    if (w > 0.1 && h > 0.1) {
      onSheetConfigChange({ widthM: w, heightM: h, gapM: sheetConfig.gapM });
    }
  }, [localWidth, localHeight, sheetConfig.gapM, onSheetConfigChange]);

  const totalWallSheets = nesting.wallNesting.sheets.length;
  const totalFloorSheets = nesting.floorNesting.sheets.length;
  const totalSheets = totalWallSheets + totalFloorSheets;
  // Contar por la categoría REAL de cada panel: con planchas combinadas todas las
  // piezas viajan en `wallNesting`, así que sumar por lista etiquetaría pisos como paredes.
  const panelCountByCategory = (category: "wall" | "floor") =>
    [nesting.wallNesting, nesting.floorNesting].reduce(
      (total, result) =>
        total +
        result.sheets.reduce(
          (n, sh) => n + sh.panels.filter((p) => p.panel.category === category).length,
          0,
        ),
      0,
    );
  const wallPanels = panelCountByCategory("wall");
  const floorPanels = panelCountByCategory("floor");
  const unplacedCount = nesting.wallNesting.unplaced.length + nesting.floorNesting.unplaced.length;
  const displayScale = nesting.wallNesting.scaleDenom || nesting.floorNesting.scaleDenom || 1;

  // When a whole piece is too big for the sheet, work out the scale denominator
  // that would make the largest offending piece fit, so we can tell the user
  // exactly how much smaller to draw it instead of silently dropping it.
  const allUnplaced = [
    ...nesting.wallNesting.unplaced,
    ...nesting.floorNesting.unplaced,
  ];
  let suggestedScale = scaleDenom;
  for (const p of allUnplaced) {
    // p dimensions are already at the current scale (real / scaleDenom).
    // Largest side must fit in the largest sheet side (rotation allowed).
    const pieceMax = Math.max(p.widthM, p.heightM);
    const pieceMin = Math.min(p.widthM, p.heightM);
    const sheetMax = Math.max(plancha.widthM, plancha.heightM);
    const sheetMin = Math.min(plancha.widthM, plancha.heightM);
    const factor = Math.max(pieceMax / sheetMax, pieceMin / sheetMin);
    if (factor > 1) {
      const needed = Math.ceil(scaleDenom * factor);
      if (needed > suggestedScale) suggestedScale = needed;
    }
  }
  const nextScaleOption = SCALE_OPTIONS.find((s) => s >= suggestedScale) ?? suggestedScale;

  // Lo que el taller necesita saber antes de cortar: cuánto mide el recuadro
  // exterior y cuál es el detalle más chico del archivo. Salía todo en metros,
  // que es la unidad del modelo, no la del taller.
  const todasLasPlanchas = useMemo(
    () => [...nesting.wallNesting.sheets, ...nesting.floorNesting.sheets],
    [nesting.wallNesting.sheets, nesting.floorNesting.sheets],
  );
  const detalleMm = useMemo(() => smallestHoleMm(todasLasPlanchas), [todasLasPlanchas]);
  const piezaMm = useMemo(() => smallestPieceMm(todasLasPlanchas), [todasLasPlanchas]);

  return (
    <div className="fixed top-0 left-0 right-0 bottom-[var(--flow-bar-h,3.5rem)] z-50 bg-base-100 flex flex-col">
      <div className="flex flex-wrap items-center justify-between gap-4 p-4 border-b border-base-300 bg-base-200/50 shrink-0">
        <button className="btn btn-ghost btn-sm" onClick={onBack}>
          &larr; Volver a revisión
        </button>
        <div className="hidden md:block w-64">
          <StepIndicator current="nesting" variant="compact" />
        </div>
        <div className="flex items-center gap-2 flex-wrap text-sm">
          <label className="font-medium text-base-content/70">Escala:</label>
          <select
            className="select select-bordered select-sm w-24 bg-base-100"
            value={scaleDenom}
            onChange={(e) => onScaleChange(Number(e.target.value))}
          >
            {SCALE_OPTIONS.map((s) => (
              <option key={s} value={s}>1:{s}</option>
            ))}
          </select>
          <span className="text-base-content/40 mx-2">&middot;</span>
          <label className="font-medium text-base-content/70">Plancha:</label>
          {isCardboard ? (
            // En cartón la plancha la define el papel (auto-orientada, con
            // margen): se muestra de sólo lectura, sin inputs editables.
            <span className="text-base-content/80 font-semibold tabular-nums">
              {formatSheetSizeCm(plancha.widthM, plancha.heightM)}
              <span className="text-base-content/50 font-normal ml-1">({paper}, auto)</span>
            </span>
          ) : (
            <>
              <input
                className={`input input-bordered input-sm w-20 bg-base-100 ${sizeInvalid ? "input-error" : ""}`}
                type="number"
                step="0.01"
                min="0.1"
                value={localWidth}
                onChange={(e) => setLocalWidth(e.target.value)}
                onBlur={handleApplySize}
              />
              <span className="text-base-content/40">&times;</span>
              <input
                className={`input input-bordered input-sm w-20 bg-base-100 ${sizeInvalid ? "input-error" : ""}`}
                type="number"
                step="0.01"
                min="0.1"
                value={localHeight}
                onChange={(e) => setLocalHeight(e.target.value)}
                onBlur={handleApplySize}
              />
              <span className="text-base-content/60 font-medium">m</span>
              <button
                className="btn btn-primary btn-sm ml-2"
                onClick={handleApplySize}
                disabled={sizeInvalid}
              >
                Aplicar
              </button>
              {sizeInvalid && (
                <span className="text-error text-xs w-full sm:w-auto sm:ml-2">
                  El alto y ancho deben ser mayores a 0,1 m.
                </span>
              )}
            </>
          )}
        </div>
      </div>

      {/* Opciones del PDF descargado (no afectan la vista previa) */}
      <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 border-b border-base-300 bg-base-100 text-sm shrink-0">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-base-content/40">PDF</span>
        <label className="font-medium text-base-content/70">Papel:</label>
        <select
          className="select select-bordered select-sm w-20 bg-base-100"
          value={paper}
          onChange={(e) => onPaperChange(e.target.value)}
        >
          {PAPER_OPTIONS.map((p) => (
            <option key={p} value={p}>{p}</option>
          ))}
        </select>
        <span className="text-base-content/40 mx-1">&middot;</span>
        <label className="font-medium text-base-content/70">Páginas:</label>
        <select
          className="select select-bordered select-sm bg-base-100"
          value={pageMode}
          onChange={(e) => onPageModeChange(e.target.value as PdfPageMode)}
        >
          {PAGE_MODE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
        <span className="text-xs text-base-content/40 ml-1">
          {isCardboard
            ? "En cartón manda el papel: la plancha sale de la hoja menos 1 cm de margen por lado, auto-orientada."
            : "En láser manda la plancha de arriba; el papel sólo cambia el PDF, no lo que se corta."}
        </span>
      </div>

      {/* Combinar paredes + pisos en las mismas planchas (aprovecha material) */}
      <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 border-b border-base-300 bg-base-100 text-sm shrink-0">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-base-content/40">
          Material
        </span>
        <label className="flex cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            className="toggle toggle-sm toggle-primary"
            checked={combineSheets}
            onChange={(e) => onCombineSheetsChange(e.target.checked)}
          />
          <span className="font-medium text-base-content/70">Planchas combinadas</span>
        </label>
        <span className="text-xs text-base-content/40 ml-1">
          {combineSheets
            ? "Paredes y pisos se anidan juntos en las mismas planchas."
            : "Paredes y pisos van en planchas separadas (por material)."}
        </span>
      </div>

      {unplacedCount > 0 && (
        <div className="alert alert-warning rounded-none border-x-0 shrink-0 flex-wrap gap-x-3 py-3">
          <svg xmlns="http://www.w3.org/2000/svg" className="stroke-current shrink-0 h-5 w-5" fill="none" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
          <span className="text-sm">
            <strong>{unplacedCount} componente{unplacedCount !== 1 ? "s" : ""}</strong> no
            {unplacedCount === 1 ? " entra" : " entran"} entero{unplacedCount !== 1 ? "s" : ""} en la
            plancha ({formatSheetSizeCm(plancha.widthM, plancha.heightM)}).{" "}
            {nextScaleOption > scaleDenom
              ? <>Reducí la escala a <strong>1:{nextScaleOption}</strong> para que quepan.</>
              : <>Usá una plancha más grande o reducí la escala.</>}
          </span>
          {nextScaleOption > scaleDenom && (
            <button className="btn btn-sm btn-neutral ml-auto" onClick={() => onScaleChange(nextScaleOption)}>
              Aplicar 1:{nextScaleOption}
            </button>
          )}
        </div>
      )}

      {correccionesDelEstado.length > 0 && (
        <div className="shrink-0 border-b border-base-300 bg-base-200/40 px-4 py-2 text-sm">
          <div className="text-xs font-semibold text-base-content/60">Bordes corregidos</div>
          <ul className="mt-1 space-y-1">
            {correccionesDelEstado.map((c) => (
              <li key={`${c.grupo}:${c.contra}`} className="flex flex-wrap items-center gap-x-3">
                <span className={c.aplicada ? "" : "text-warning"}>{c.texto}</span>
                {c.aviso && c.aplicada && <span className="text-xs text-amber-600 dark:text-amber-400">{c.aviso}</span>}
                {onQuitarCorreccion && (
                  <button
                    className="btn btn-xs btn-ghost border border-base-300"
                    disabled={isRecomputing}
                    onClick={() => {
                      const antes = new Map<number, NestingPanel>();
                      for (const g of [c.grupo, c.contra]) {
                        const p = piezaPorGrupo(g);
                        if (p) antes.set(g, p);
                      }
                      setAnteriores(antes);
                      onQuitarCorreccion({ grupo: c.grupo, contra: c.contra });
                    }}
                  >
                    {c.aplicada ? "Deshacer" : "Quitar"}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {edicionesDelEstado.length > 0 && (
        <div className="shrink-0 border-b border-base-300 bg-base-200/40 px-4 py-2 text-sm">
          <div className="text-xs font-semibold text-base-content/60">
            Bordes editados a mano{" "}
            <span className="font-normal">· se vuelve a medir con la pieza editada</span>
          </div>
          <ul className="mt-1 space-y-1">
            {edicionesDelEstado.map((e, i) => {
              const aplicada = e.estado === "aplicada";
              return (
                <li key={`${e.grupo}:${i}`} className="flex flex-wrap items-center gap-x-3">
                  <span className={aplicada ? "" : "text-amber-700 dark:text-amber-300"}>
                    {e.texto ||
                      `${e.pieza}: no se aplicó${e.motivo ? ` (${MOTIVOS_EDICION[e.motivo] ?? e.motivo})` : ""}.`}
                  </span>
                  {onQuitarEdicion && (
                    <button
                      className="btn btn-xs btn-ghost border border-base-300"
                      disabled={isRecomputing}
                      onClick={() => {
                        const p = piezaPorGrupo(e.grupo);
                        setAnteriores(p ? new Map([[e.grupo, p]]) : undefined);
                        onQuitarEdicion({ grupo: e.grupo, borde: e.borde });
                      }}
                    >
                      {aplicada ? "Deshacer" : "Quitar"}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {(avisos.length > 0 || ignoradas.length > 0) && (
        <div className="shrink-0 border-b border-base-300 bg-warning/10 px-4 py-2.5 text-sm space-y-1.5">
          {avisos.map((a) => (
            <p key={`a:${a.groupId}:${a.elemento}`}>
              <b className="font-semibold">{a.pieza}</b>: {a.mensaje}
            </p>
          ))}
          {ignoradas.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="text-base-content/70">
                {ignoradas.length === 1
                  ? "Una decisión guardada ya no se aplica"
                  : `${ignoradas.length} decisiones guardadas ya no se aplican`}
                : {ignoradas.map((x) => x.mensaje).join(" · ")}
              </span>
              {onQuitarIgnoradas && (
                <button className="btn btn-xs btn-ghost border border-base-300" onClick={onQuitarIgnoradas}>
                  Quitar del proyecto
                </button>
              )}
            </div>
          )}
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-4 md:p-8 bg-base-100 relative e2d-canvas-clean">
        {(editable || listaDeErrores.length > 0) && (
          <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
            {editable && (
              <button
                className={`btn btn-sm ${editando ? "btn-primary" : "btn-outline"}`}
                onClick={() => {
                  setEditando((v) => !v);
                  elegir(null);
                }}
              >
                {editando ? "Listo" : "Editar planchas"}
              </button>
            )}
            {editando && (
              <span className="text-base-content/60">
                {conBordes
                  ? "Tocá una línea para elegir qué hacer con ella, o para correr ese borde."
                  : "Tocá una línea para elegir qué hacer con ella."}
              </span>
            )}
            <span className="flex items-center gap-3 text-base-content/60">
              <span className="flex items-center gap-1">
                <i className="inline-block h-0.5 w-4" style={{ background: canvasColors.flexStroke }} /> corta
              </span>
              <span className="flex items-center gap-1">
                <i className="inline-block h-0.5 w-4 bg-red-600" /> marca
              </span>
              <span className="flex items-center gap-1">
                <i className="inline-block w-4 border-t-2 border-dashed border-slate-400" /> no sale
              </span>
              {listaDeErrores.length > 0 && (
                <span className="flex items-center gap-1">
                  <i className="inline-block h-1 w-4 rounded" style={{ background: COLOR_ERROR_PLANCHA }} /> a revisar
                </span>
              )}
              {editadas.size > 0 && (
                <span className="flex items-center gap-1" style={{ color: COLOR_EDICION }}>
                  <b>A1*</b> editada a mano
                </span>
              )}
            </span>
          </div>
        )}

        {!editando && errorAbierto && (
          <div className="fixed right-4 top-40 z-20 w-80 rounded-xl border border-fuchsia-500/40 bg-base-100 p-4 shadow-xl text-sm">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-xs text-base-content/50">Pieza {errorAbierto.pieza}</div>
                <div className="font-semibold">{nudoAbierto?.titulo ?? errorAbierto.texto}</div>
              </div>
              <button className="btn btn-ghost btn-xs" aria-label="Cerrar" onClick={() => setErrorAbierto(null)}>
                ✕
              </button>
            </div>
            {nudoAbierto && <p className="mt-1 text-xs text-base-content/70">{errorAbierto.texto}</p>}
            {correccionesDelNudo.length > 0 ? (
              <div className="mt-3 flex flex-col gap-2">
                {correccionesDelNudo.map((a, i) => (
                  <div key={a.id ?? i} className="flex flex-col items-start gap-1">
                    {a.aviso && (
                      <p className="rounded-md bg-amber-500/15 px-2 py-1 text-xs text-amber-700 dark:text-amber-300">
                        {a.aviso}
                      </p>
                    )}
                    <button
                      className="btn btn-primary btn-sm h-auto min-h-8 py-1 text-left normal-case"
                      disabled={isRecomputing || !onCorregirBorde}
                      onClick={() => corregir(a.aplicar?.correcciones_de_borde ?? [])}
                    >
                      {a.etiqueta}
                    </button>
                    {a.resultado?.estado === "ok" && (
                      <span className="text-[11px] text-success">El backend lo probó: con esto la unión encaja.</span>
                    )}
                  </div>
                ))}
              </div>
            ) : moverDelNudo.length === 0 ? (
              <p className="mt-3 text-xs text-base-content/60">
                Este lugar no tiene una corrección desde la plancha. Miralo en el 3D.
              </p>
            ) : null}
            {moverDelNudo.length > 0 && (
              <div className="mt-3 flex flex-col gap-2">
                {moverDelNudo.map((m, i) => (
                  <div key={m.id || i} className="flex flex-col items-start gap-1">
                    {m.aviso && (
                      <p className="rounded-md bg-amber-500/15 px-2 py-1 text-xs text-amber-700 dark:text-amber-300">
                        {m.aviso}
                      </p>
                    )}
                    <button
                      className="btn btn-outline btn-sm h-auto min-h-8 py-1 text-left normal-case"
                      disabled={isRecomputing || !onEditarBorde}
                      onClick={() => editarBordes(m.ediciones)}
                    >
                      {m.etiqueta}
                    </button>
                    {m.antes && m.resultado && (
                      <span className="text-[11px] text-base-content/60">
                        {textoDeUnion(m.antes)} → {textoDeUnion(m.resultado)}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
            {onAbrirError && errorAbierto.nudo != null && (
              <button className="btn btn-ghost btn-xs mt-3" onClick={() => onAbrirError(errorAbierto)}>
                Ver en 3D
              </button>
            )}
          </div>
        )}

        {editando && elementoElegido && (
          <div className="fixed right-4 top-40 z-20 w-72 rounded-xl border border-base-300 bg-base-100 p-4 shadow-xl text-sm">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-xs text-base-content/50">Pieza {elementoElegido.pieza}</div>
                <div className="font-semibold">{nombreDeElemento(elementoElegido.elemento)}</div>
              </div>
              <button className="btn btn-ghost btn-xs" aria-label="Cerrar" onClick={() => elegir(null)}>
                ✕
              </button>
            </div>
            <div className="mt-3 flex flex-col gap-1.5" role="radiogroup">
              {elementoElegido.elemento.permitidas.map((op) => {
                const actual = (propuesta ?? elementoElegido.elemento.operacion) === op;
                return (
                  <label key={op} className="flex cursor-pointer items-center gap-2">
                    <input
                      type="radio"
                      className="radio radio-sm"
                      name="operacion-elemento"
                      checked={actual}
                      onChange={() => setPropuesta(op)}
                    />
                    <span>{ETIQUETA_OPERACION[op]}</span>
                    {elementoElegido.elemento.porDefecto === op && (
                      <span className="text-xs text-base-content/45">(lo de siempre)</span>
                    )}
                  </label>
                );
              })}
            </div>
            {elementoElegido.elemento.aviso && propuesta == null && (
              <p className="mt-3 rounded-lg bg-warning/15 px-2.5 py-1.5 text-xs">
                {elementoElegido.elemento.aviso}
              </p>
            )}
            {propuesta === "omitir" &&
              elementoElegido.elemento.tipo === "contorno" &&
              onDescartarPieza &&
              elegido?.groupId != null && (
                <div className="mt-3 rounded-lg bg-base-200 px-2.5 py-2 text-xs">
                  <p>
                    Sin el contorno, {elementoElegido.pieza} queda pegada a la plancha y la maqueta no
                    arma. ¿Querés no cortar la pieza?
                  </p>
                  <button
                    className="btn btn-xs btn-outline mt-1.5"
                    disabled={isRecomputing}
                    onClick={() => {
                      const g = elegido.groupId;
                      if (g == null) return;
                      onDescartarPieza(g);
                      elegir(null);
                    }}
                  >
                    No cortar {elementoElegido.pieza}
                  </button>
                </div>
              )}
            {propuesta != null && propuesta !== elementoElegido.elemento.operacion && (
              <div className="mt-3 flex gap-2">
                <button className="btn btn-ghost btn-sm flex-1" onClick={() => setPropuesta(null)}>
                  Cancelar
                </button>
                <button
                  className="btn btn-primary btn-sm flex-1"
                  disabled={isRecomputing || elegido?.groupId == null}
                  onClick={() => {
                    if (elegido?.groupId == null) return;
                    onOperacion?.(
                      elegido.groupId,
                      elementoElegido.elemento.id,
                      decisionParaGuardar(elementoElegido.elemento, propuesta),
                    );
                    setPropuesta(null);
                  }}
                >
                  Aplicar
                </button>
              </div>
            )}
          </div>
        )}

        {editando && bordeElegido && (
          <FichaDeBorde
            elegido={bordeElegido}
            escala={displayScale}
            mmTexto={mmTexto}
            onMm={setMmTexto}
            ocupado={isRecomputing}
            onCerrar={() => elegirBorde(null)}
            onCorrer={(mm) => {
              editarBordes([edicionDesdePlancha(bordeElegido.groupId, bordeElegido.borde, mm, displayScale)]);
              elegirBorde(null);
            }}
            onVolver={
              onQuitarEdicion && bordeElegido.borde.moverM !== 0
                ? () => {
                    const p = piezaPorGrupo(bordeElegido.groupId);
                    setAnteriores(p ? new Map([[bordeElegido.groupId, p]]) : undefined);
                    onQuitarEdicion({ grupo: bordeElegido.groupId, borde: bordeElegido.borde.borde });
                    elegirBorde(null);
                  }
                : undefined
            }
          />
        )}

        {isRecomputing && (
          <div className="absolute inset-0 z-10 flex items-center justify-center gap-3 bg-base-100/60 backdrop-blur-[1px] text-base-content/70">
            <span className="loading loading-spinner text-primary" />
            <span className="text-sm font-medium">Recalculando planchas…</span>
          </div>
        )}
        <SheetCanvas
          sheets={nesting.wallNesting.sheets}
          config={nesting.config}
          color={canvasColors.wall}
          label={combineSheets ? "Piezas (paredes + pisos)" : "Paredes"}
          sheetBg={canvasColors.sheetBg}
          sheetStroke={canvasColors.sheetStroke}
          labelText={canvasColors.labelText}
          flexStroke={canvasColors.flexStroke}
          editando={editando}
          elegido={elegido}
          onElegir={elegir}
          errores={errores}
          onAbrirError={setErrorAbierto}
          anteriores={anteriores}
          bordeElegido={bordeElegido}
          onElegirBorde={conBordes ? elegirBorde : undefined}
          editadas={editadas}
          resaltados={errorAbierto ? resaltados : undefined}
        />
        <SheetCanvas
          sheets={nesting.floorNesting.sheets}
          config={nesting.config}
          color={canvasColors.floor}
          label="Pisos"
          sheetBg={canvasColors.sheetBg}
          sheetStroke={canvasColors.sheetStroke}
          labelText={canvasColors.labelText}
          flexStroke={canvasColors.flexStroke}
          editando={editando}
          elegido={elegido}
          onElegir={elegir}
          errores={errores}
          onAbrirError={setErrorAbierto}
          anteriores={anteriores}
          bordeElegido={bordeElegido}
          onElegirBorde={conBordes ? elegirBorde : undefined}
          editadas={editadas}
          resaltados={errorAbierto ? resaltados : undefined}
        />
      </div>

      {listaDeErrores.length > 0 && (
        <details className="shrink-0 border-t border-base-300 bg-base-200/30 px-4 py-2 text-sm">
          <summary className="cursor-pointer font-medium">
            Piezas con errores del instructivo ({new Set(listaDeErrores.map((e) => e.pieza)).size})
          </summary>
          <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto">
            {listaDeErrores.map((e) => (
              <li key={e.clave} className="flex items-start gap-2">
                <i
                  className="mt-1.5 inline-block h-1 w-3 shrink-0 rounded"
                  style={{ background: e.tramos.length > 0 ? COLOR_ERROR_PLANCHA : "transparent", border: e.tramos.length > 0 ? undefined : `1px solid ${COLOR_ERROR_PLANCHA}` }}
                />
                <button className="flex-1 text-left hover:underline" onClick={() => setErrorAbierto(e)}>
                  <b className="font-semibold">{e.pieza}</b>: {e.texto}
                </button>
                {onAbrirError && e.nudo != null && (
                  <button className="btn btn-ghost btn-xs" onClick={() => onAbrirError(e)}>
                    Ver en 3D
                  </button>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}

      <div className="mt-auto border-t border-base-300 p-4 bg-base-200/30 flex flex-col sm:flex-row items-center justify-between gap-4 shrink-0">
        <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-5 gap-y-1 text-xs">
          <span className="text-base-content/55">
            Recuadro exterior{" "}
            <b className="text-base-content/90 font-semibold tabular-nums">
              {formatSheetSizeCm(plancha.widthM, plancha.heightM)}
            </b>
          </span>
          <span className="text-base-content/55">
            Escala <b className="text-base-content/80 font-semibold tabular-nums">1:{displayScale}</b>
          </span>
          {piezaMm != null && (
            <span className="text-base-content/55" title="Lado menor de la pieza más chica del trabajo">
              Pieza más chica{" "}
              <b className="text-base-content/80 font-semibold tabular-nums">
                {String(piezaMm).replace(".", ",")} mm
              </b>
            </span>
          )}
          {detalleMm != null && (
            <span
              className="text-base-content/55"
              title="Lado menor del hueco más chico (ventanas, puertas, calados). Consultá con el taller si su láser lo resuelve a esta escala."
            >
              Detalle más chico{" "}
              <b className="text-base-content/80 font-semibold tabular-nums">
                {String(detalleMm).replace(".", ",")} mm
              </b>
            </span>
          )}
          <span className="text-base-content/55">
            <b className="text-base-content/80 font-semibold tabular-nums">{totalSheets}</b> plancha{totalSheets !== 1 ? "s" : ""}
          </span>
          {wallPanels > 0 && (
            <span className="font-semibold tabular-nums" style={{ color: canvasColors.wall }}>
              {wallPanels} pared{wallPanels !== 1 ? "es" : ""}
            </span>
          )}
          {floorPanels > 0 && (
            <span className="font-semibold tabular-nums" style={{ color: canvasColors.floor }}>
              {floorPanels} piso{floorPanels !== 1 ? "s" : ""}
            </span>
          )}
        </div>
      </div>

      {showConfirm && (
        <div className="fixed inset-0 z-[200] bg-neutral/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200" onClick={() => setShowConfirm(false)}>
          <div className="card bg-base-100 shadow-2xl max-w-md w-full border border-base-300 text-center" onClick={(e) => e.stopPropagation()}>
            <div className="card-body">
              <div className="text-warning flex justify-center mb-4">
                <svg
                  width="48"
                  height="48"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                  <line x1="12" y1="9" x2="12" y2="13" />
                  <line x1="12" y1="17" x2="12.01" y2="17" />
                </svg>
              </div>
              <h3 className="text-xl font-bold mb-2">¿Revisaste todo bien?</h3>
              <p className="text-sm text-base-content/70 mb-4">
                Después de pagar no vas a poder modificar las planchas. Asegurate de
                haber revisado:
              </p>
              <ul className="text-left text-sm text-base-content/70 list-disc list-inside mb-6 space-y-1">
                <li>La clasificación de cada componente (pisos, paredes, descartados)</li>
                <li>La escala y el tamaño de la plancha</li>
                <li>Que no haya componentes sin ubicar</li>
              </ul>
              <div className="flex gap-2 w-full">
                <button
                  className="btn btn-outline flex-1"
                  onClick={() => setShowConfirm(false)}
                >
                  Volver a revisar
                </button>
                <button
                  className="btn btn-primary flex-1"
                  onClick={() => {
                    setShowConfirm(false);
                    onConfirm();
                  }}
                >
                  Continuar al pago
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
