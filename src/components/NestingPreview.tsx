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
  ESTADO_DE_PIEZA,
  aristaTocada,
  bordeTocado,
  bordesDePieza,
  cambiosDeOperacion,
  dondeQuedo,
  errorTocado,
  erroresPorEncuentro,
  esDelElegido,
  estiloDeTrazo,
  layoutPlanchas,
  resultadoDeCambio,
  trazosDePieza,
  tramosDeErrores,
  tramosResaltados,
  vistaParaEnfocar,
  type BordeElegido,
  type ElementoElegido,
  type LayoutPlanchas,
  type ResultadoDeCambio,
  type TramoDeError,
} from "@/core/plancha-edicion";
import {
  MODOS_DE_CORTE,
  TAMANOS_COMUNES,
  esLaser,
  espesorMm,
  listaDeNombres,
  pendientesParaGenerar,
  piezaMasGrande,
  conComaDecimal,
  piezasAfuera,
  planchaComunParaQueEntren,
  type Pendientes,
  planchasPorTipo,
  tamanoComun,
  textoMaterial,
  textoPiezaMasChica,
  textoPlanchas,
  textoTamano,
} from "@/core/planchas-corte";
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
  mismoBorde,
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
import { pagoDesactivado, textoPrecio } from "@/core/pago";

export interface NestingPreviewProps {
  nesting: NestingPreviewData;
  /**
   * A9: seguir a la descarga desde el aviso final. `aceptoNoArma`: el aviso le
   * mostró al usuario que la maqueta no arma y eligió seguir igual (no se le
   * vuelve a preguntar en la pantalla siguiente).
   */
  onConfirm: (opciones: { aceptoNoArma: boolean }) => void;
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
  /** A9: abrir en el instructivo un encuentro, por los grupos de su nudo. */
  onAbrirNudo?: (grupos: number[]) => void;
  /** A9: abrir el instructivo (modo armado) desde el aviso final. */
  onAbrirInstructivo?: () => void;
  /** True mientras se guarda y se pasa a la descarga. */
  confirmando?: boolean;
}

/** Color de los bordes corridos a mano y del elegido para correrlo. */
const COLOR_EDICION = "#0d9488";

const PAPER_OPTIONS = ["A4", "A3", "A2", "A1"];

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
  enfoque = null,
  afuera = [],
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
  /**
   * B12: la pieza recién editada. El nesting se recalcula y la pieza puede
   * cambiar de lugar: se la encuadra y se la marca donde haya quedado.
   * `seq` cambia con cada edición, para volver a enfocar aunque sea la misma.
   */
  enfoque?: { grupo: number; seq: number } | null;
  /** A2: las piezas de esta sección que no entran en la plancha (no salen). */
  afuera?: string[];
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
  /** Editando: el borde que se elegiría al tocar acá (se ve antes de tocar). */
  const [bordeBajo, setBordeBajo] = useState<BordeElegido | null>(null);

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

  // B12: después de una edición, la pieza editada al centro, esté donde esté.
  const enfocada = useMemo(
    () => (enfoque ? dondeQuedo(sheets, enfoque.grupo) : null),
    [enfoque, sheets],
  );
  useEffect(() => {
    if (!enfocada) return;
    const base = layoutPlanchas(sheets.length, config, dimsRef.current);
    const v = vistaParaEnfocar(base, enfocada.plancha, enfocada.placed, dimsRef.current);
    viewRef.current = v;
    setView(v);
    // Sólo al llegar una edición nueva (o el nesting con la pieza ya movida).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enfoque?.seq, enfocada]);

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
      if (editando && onElegirBorde && layoutRef.current) {
        const q = enMetros(e);
        const b = q ? bordeTocado(sheets, layoutRef.current, q.m) : null;
        setBordeBajo((v) =>
          v?.panelId === b?.panelId && v?.indice === b?.indice ? v : b,
        );
      }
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
  }, [editando, enMetros, onElegirBorde, sheets]);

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
          const texto = editada ? `${placed.panel.id}*` : placed.panel.id;
          // E8: si el nombre no entra en la pieza se pisaría con las vecinas:
          // aparece al acercarse (el zoom agranda la pieza, no la letra).
          if (ctx.measureText(texto).width <= pw * scale * 0.9) {
            ctx.fillText(texto, toX(px + pw / 2), toY(py + ph / 2));
          }
        }
      }
    }

    // B12: la pieza recién editada, con un recuadro ámbar alrededor.
    if (enfocada) {
      const { x: sx, y: sy } = layout.origen(enfocada.plancha);
      const pl = enfocada.placed;
      const m = 6;
      ctx.strokeStyle = "#f59e0b";
      ctx.lineWidth = 2.5;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(
        toX(sx + pl.x) - m,
        toY(sy + pl.y) - m,
        pl.effectiveW * scale + 2 * m,
        pl.effectiveH * scale + 2 * m,
      );
      ctx.setLineDash([]);
    }

    // Editando: el borde que se elegiría con un toque, antes de tocar.
    if (editando && bordeBajo && !(bordeElegido && bordeElegido.panelId === bordeBajo.panelId && bordeElegido.indice === bordeBajo.indice)) {
      sheets.forEach((sheet, si) => {
        for (const placed of sheet.panels) {
          if (placed.panel.id !== bordeBajo.panelId) continue;
          const b = bordesDePieza(placed, layout.origen(si))[bordeBajo.indice];
          if (!b) continue;
          ctx.strokeStyle = COLOR_EDICION;
          ctx.globalAlpha = 0.45;
          ctx.lineWidth = 7;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(toX(b.a.x), toY(b.a.y));
          ctx.lineTo(toX(b.b.x), toY(b.b.y));
          ctx.stroke();
          ctx.globalAlpha = 1;
          ctx.lineCap = "butt";
        }
      });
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
  }, [sheets, config, color, dims, view, sheetBg, sheetStroke, labelText, flexStroke, elegido, errores, anteriores, bordeElegido, editadas, resaltados, enfocada, editando, bordeBajo]);

  // A2: si ninguna pieza de esta sección entra, la sección no desaparece:
  // dice cuáles quedaron afuera.
  if (sheets.length === 0) {
    if (afuera.length === 0) return null;
    return (
      <div className="flex flex-col gap-2 mb-8">
        <div className="flex items-center gap-2 font-medium">
          <span className="w-3 h-3 rounded-full" style={{ background: color }} />
          <span className="text-lg font-bold text-base-content">{label}</span>
        </div>
        <p className="rounded-lg border border-warning/50 bg-warning/10 px-3 py-2 text-sm">
          Ninguna pieza entra en la plancha: <b>{listaDeNombres(afuera)}</b>{" "}
          {afuera.length === 1 ? "no va a salir" : "no van a salir"} en los archivos. Mirá el aviso de
          arriba para agrandar la plancha.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 mb-8">
      <div className="flex items-center gap-2 mb-2 font-medium">
        <span className="w-3 h-3 rounded-full" style={{ background: color }} />
        <span className="text-lg font-bold text-base-content">{label}</span>
        <span className="text-sm text-base-content/60">
          {sheets.reduce((s, sh) => s + sh.panels.length, 0)} piezas en{" "}
          {sheets.length} plancha{sheets.length !== 1 ? "s" : ""}
        </span>
      </div>
      {afuera.length > 0 && (
        <p className="-mt-2 text-sm text-warning">
          No entran en la plancha y no van a salir: <b>{listaDeNombres(afuera)}</b>.
        </p>
      )}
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
        onPointerLeave={() => {
          setHover(null);
          setBordeBajo(null);
        }}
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
  onAbrirInstructivo,
  onAbrirNudo,
  confirmando = false,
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
  // B12: un cambio en la plancha vuelve a calcular todo y las piezas se
  // reacomodan. Se recuerda qué se cambió y con qué reporte, para que al
  // llegar el nesting nuevo se encuadre la pieza y se diga cómo quedó.
  const [cambioEnCurso, setCambioEnCurso] = useState<{
    grupo: number;
    pieza: string;
    etiqueta: string;
    ediciones?: EdicionDeBorde[];
    deshacer?: () => void;
    nesting: NestingPreviewData;
  } | null>(null);
  const [ultimoCambio, setUltimoCambio] = useState<{
    grupo: number;
    pieza: string;
    etiqueta: string;
    ediciones?: EdicionDeBorde[];
    deshacer?: () => void;
    resultado: ResultadoDeCambio;
    plancha: { seccion: string; numero: number } | null;
  } | null>(null);
  const [enfoque, setEnfoque] = useState<{ grupo: number; seq: number } | null>(null);
  useEffect(() => {
    if (!cambioEnCurso || nesting === cambioEnCurso.nesting) return;
    const { nesting: previo, ...cambio } = cambioEnCurso;
    const enParedes = dondeQuedo(nesting.wallNesting.sheets, cambio.grupo);
    const enPisos = enParedes ? null : dondeQuedo(nesting.floorNesting.sheets, cambio.grupo);
    setUltimoCambio({
      ...cambio,
      resultado: resultadoDeCambio(previo.verificacion, nesting.verificacion, cambio.grupo),
      plancha: enParedes
        ? { seccion: combineSheets ? "" : "de paredes", numero: enParedes.plancha + 1 }
        : enPisos
          ? { seccion: "de pisos", numero: enPisos.plancha + 1 }
          : null,
    });
    setEnfoque((e) => ({ grupo: cambio.grupo, seq: (e?.seq ?? 0) + 1 }));
    setCambioEnCurso(null);
  }, [nesting, cambioEnCurso, combineSheets]);
  const empezarCambio = (c: Omit<NonNullable<typeof cambioEnCurso>, "nesting">) => {
    setUltimoCambio(null);
    setCambioEnCurso({ ...c, nesting });
  };

  const editarBordes = (ediciones: EdicionDeBorde[], etiqueta?: string) => {
    const antes = new Map<number, NestingPanel>();
    for (const e of ediciones) {
      const p = piezaPorGrupo(e.grupo);
      if (p) antes.set(e.grupo, p);
    }
    setAnteriores(antes);
    setErrorAbierto(null);
    const g = ediciones[0]?.grupo;
    if (g != null) {
      const pieza = piezaPorGrupo(g)?.id ?? "";
      empezarCambio({
        grupo: g,
        pieza,
        etiqueta: etiqueta ?? `Correr un borde de ${pieza}`,
        ediciones,
        deshacer: onQuitarEdicion
          ? () => {
              for (const e of ediciones) onQuitarEdicion({ grupo: e.grupo, borde: e.borde });
            }
          : undefined,
      });
    }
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
    const c0 = correcciones[0];
    if (c0) {
      const pieza = piezaPorGrupo(c0.grupo)?.id ?? "";
      empezarCambio({
        grupo: c0.grupo,
        pieza,
        etiqueta: `Corregir el borde de ${pieza}`,
        deshacer: onQuitarCorreccion
          ? () => {
              for (const c of correcciones) onQuitarCorreccion({ grupo: c.grupo, contra: c.contra });
            }
          : undefined,
      });
    }
    onCorregirBorde?.(correcciones);
  };

  /** Cortar / marcar / no sale: se registra para encuadrar y decir cómo quedó. */
  const cambiarOperacion = (
    grupo: number,
    pieza: string,
    elemento: ElementoPieza,
    nueva: Operacion,
  ) => {
    const previa = elemento.operacion;
    empezarCambio({
      grupo,
      pieza,
      etiqueta: `${pieza} · ${nombreDeElemento(elemento)}: ${ETIQUETA_OPERACION[nueva]}`,
      deshacer: onOperacion
        ? () => onOperacion(grupo, elemento.id, decisionParaGuardar(elemento, previa))
        : undefined,
    });
    onOperacion?.(grupo, elemento.id, decisionParaGuardar(elemento, nueva));
  };

  // §6.12: los errores del instructivo, por pieza.
  const errores = useMemo(() => erroresEnPlancha(nesting.verificacion ?? null), [nesting.verificacion]);
  const listaDeErrores = useMemo(() => [...errores.values()].flat(), [errores]);
  const encuentros = useMemo(() => erroresPorEncuentro(listaDeErrores), [listaDeErrores]);
  const avisos = nesting.avisosDeOperaciones ?? [];
  const ignoradas = nesting.operacionesIgnoradas ?? [];

  // El tamaño "otro" se escribe en centímetros (ancho × alto).
  const cmTexto = (m: number) => String(Math.round(m * 1000) / 10);
  const [localWidth, setLocalWidth] = useState(cmTexto(sheetConfig.widthM));
  const [localHeight, setLocalHeight] = useState(cmTexto(sheetConfig.heightM));
  const [otroTamano, setOtroTamano] = useState(tamanoComun(sheetConfig) < 0);
  useEffect(() => {
    setLocalWidth(cmTexto(sheetConfig.widthM));
    setLocalHeight(cmTexto(sheetConfig.heightM));
  }, [sheetConfig.widthM, sheetConfig.heightM]);
  const [showConfirm, setShowConfirm] = useState(false);

  // Navegación de flujo constante (barra del shell) — reemplaza el footer propio.
  useRegisterFlowNav({
    backLabel: "Volver",
    onBack,
    nextLabel: "Generar y descargar",
    onNext: () => setShowConfirm(true),
  });

  // A mano (cartón, una plancha por hoja) el backend deriva la plancha del
  // papel. En láser la plancha es la que se elige acá.
  const isCardboard = !esLaser(pageMode);
  const espesor = espesorMm(nesting.verificacion);
  const material = textoMaterial(pageMode, espesor);
  // La plancha efectiva es siempre la que usó el backend (`nesting.config`):
  // en cartón es la derivada del papel, en láser coincide con `sheetConfig`.
  const plancha = nesting.config;

  // Validación visible del tamaño de plancha (en vez de ignorar en silencio).
  const cm = (t: string) => parseFloat(t.replace(",", "."));
  const sizeInvalid = !(cm(localWidth) >= 10 && cm(localHeight) >= 10);

  const handleApplySize = useCallback(() => {
    const w = cm(localWidth) / 100;
    const h = cm(localHeight) / 100;
    if (w >= 0.1 && h >= 0.1 && (Math.abs(w - sheetConfig.widthM) > 1e-6 || Math.abs(h - sheetConfig.heightM) > 1e-6)) {
      onSheetConfigChange({ widthM: w, heightM: h, gapM: sheetConfig.gapM });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [localWidth, localHeight, sheetConfig, onSheetConfigChange]);

  const elegirTamano = (valor: string) => {
    if (valor === "otro") {
      setOtroTamano(true);
      return;
    }
    const t = TAMANOS_COMUNES[Number(valor)];
    if (!t) return;
    setOtroTamano(false);
    onSheetConfigChange({ widthM: t.widthM, heightM: t.heightM, gapM: sheetConfig.gapM });
  };
  const usarPlancha = (t: { widthM: number; heightM: number }) => {
    setOtroTamano(tamanoComun(t) < 0);
    onSheetConfigChange({ widthM: t.widthM, heightM: t.heightM, gapM: sheetConfig.gapM });
  };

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

  // A2: las piezas que no entran, por nombre, y la plancha común más chica en
  // la que entrarían (misma cuenta que el backend: derecha o girada).
  const afuera = useMemo(() => piezasAfuera(nesting), [nesting]);
  // Sólo en láser: a mano la plancha es la hoja de papel, no se elige en cm.
  const planchaSugerida = useMemo(
    () => (esLaser(pageMode) ? planchaComunParaQueEntren(afuera) : null),
    [afuera, pageMode],
  );
  const hojaSiguiente = PAPER_OPTIONS[PAPER_OPTIONS.indexOf(paper) + 1] ?? null;
  const masGrande = piezaMasGrande(afuera);
  const afueraParedes = afuera.filter((p) => p.categoria === "wall").map((p) => p.id);
  const afueraPisos = afuera.filter((p) => p.categoria === "floor").map((p) => p.id);
  const cuenta = planchasPorTipo(nesting, combineSheets);
  const hayAcetato = (nesting.acetato?.length ?? 0) > 0;
  const pendientes = pendientesParaGenerar(
    nesting.verificacion,
    afuera,
    [nesting.wallNesting, nesting.floorNesting].reduce((n, r) => n + r.sheets.reduce((k, sh) => k + sh.panels.length, 0), 0),
  );
  const pago = !pagoDesactivado();
  // E6: al prender o apagar "juntas", cuántas planchas salían antes (el nesting
  // anterior ya estaba calculado; no se pide otro cálculo).
  const [antesDeCombinar, setAntesDeCombinar] = useState<{ combinadas: boolean; total: number } | null>(null);
  useEffect(() => setAntesDeCombinar(null), [scaleDenom, pageMode, paper, sheetConfig.widthM, sheetConfig.heightM]);

  // B12 (c): los cambios de cortar / marcar / no sale, con deshacer.
  const cambiosOps = useMemo(
    () => cambiosDeOperacion([...nesting.wallNesting.sheets, ...nesting.floorNesting.sheets]),
    [nesting.wallNesting.sheets, nesting.floorNesting.sheets],
  );
  // B12 (a): el texto del reporte para las ediciones del último cambio.
  const edicionesDelUltimo = useMemo(
    () =>
      (ultimoCambio?.ediciones ?? []).flatMap((ed) =>
        (nesting.verificacion?.edicionesDeBorde ?? []).filter((e) => mismoBorde(e, ed)),
      ),
    [ultimoCambio, nesting.verificacion],
  );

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
    // En celular la pantalla entera se desplaza (los bloques de arriba no le
    // comen el lugar al dibujo); en escritorio sólo se desplaza el dibujo.
    <div className="fixed top-0 left-0 right-0 bottom-[var(--flow-bar-h,3.5rem)] z-50 bg-base-100 flex flex-col overflow-y-auto md:overflow-y-hidden">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 border-b border-base-300 bg-base-200/50 shrink-0">
        <button className="btn btn-ghost btn-sm" onClick={onBack}>
          &larr; Volver a revisión
        </button>
        <div className="hidden md:block w-64">
          <StepIndicator current="nesting" variant="compact" />
        </div>
        <label className="flex items-center gap-2 text-sm whitespace-nowrap">
          <span className="font-medium text-base-content/70">Escala de la maqueta</span>
          <select
            className="select select-bordered select-sm w-24 bg-base-100"
            value={scaleDenom}
            onChange={(e) => onScaleChange(Number(e.target.value))}
          >
            {SCALE_OPTIONS.map((s) => (
              <option key={s} value={s}>1:{s}</option>
            ))}
          </select>
        </label>
      </div>

      {/* A1: cómo se corta, en qué material y en qué planchas. Siempre a la vista. */}
      <div className="shrink-0 border-b border-base-300 bg-base-100 px-4 py-3 text-sm space-y-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="font-semibold">¿Cómo vas a cortar?</span>
          <div className="join join-vertical sm:join-horizontal" role="radiogroup" aria-label="Cómo vas a cortar">
            {MODOS_DE_CORTE.map((m) => {
              const activo = m.valor === pageMode;
              const titulo = m.valor === "one_per_sheet" ? `A mano · cartón, hojas ${paper}` : m.titulo;
              return (
                <button
                  key={m.valor}
                  type="button"
                  role="radio"
                  aria-checked={activo}
                  className={`join-item btn btn-sm normal-case ${activo ? "btn-primary" : "btn-outline"}`}
                  onClick={() => !activo && onPageModeChange(m.valor)}
                >
                  {titulo}
                </button>
              );
            })}
          </div>
        </div>
        <p className="text-xs text-base-content/60 max-w-3xl">
          {(MODOS_DE_CORTE.find((m) => m.valor === pageMode) ?? MODOS_DE_CORTE[0]).detalle(espesor)}
        </p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {isCardboard ? (
            <span className="flex flex-wrap items-center gap-2 whitespace-nowrap">
              <label className="flex items-center gap-2">
                <span className="font-medium text-base-content/70">Hoja</span>
                <select
                  className="select select-bordered select-sm w-20 bg-base-100"
                  value={paper}
                  onChange={(e) => onPaperChange(e.target.value)}
                >
                  {PAPER_OPTIONS.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
              </label>
              <span className="text-base-content/60">
                plancha de <b className="text-base-content/90 tabular-nums">{formatSheetSizeCm(plancha.widthM, plancha.heightM)}</b>{" "}
                (la hoja menos el margen)
              </span>
            </span>
          ) : (
            <span className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-2 whitespace-nowrap">
                <span className="font-medium text-base-content/70">Plancha</span>
                <select
                  className="select select-bordered select-sm bg-base-100"
                  aria-label="Tamaño de plancha"
                  value={otroTamano || tamanoComun(sheetConfig) < 0 ? "otro" : String(tamanoComun(sheetConfig))}
                  onChange={(e) => elegirTamano(e.target.value)}
                >
                  {TAMANOS_COMUNES.map((t, i) => (
                    <option key={i} value={String(i)}>{textoTamano(t)}</option>
                  ))}
                  <option value="otro">Otro tamaño…</option>
                </select>
              </label>
              {(otroTamano || tamanoComun(sheetConfig) < 0) && (
                <span className="flex flex-wrap items-center gap-2 whitespace-nowrap">
                  <label className="flex items-center gap-1">
                    <span className="text-xs text-base-content/60">ancho</span>
                    <input
                      className={`input input-bordered input-sm w-20 bg-base-100 ${sizeInvalid ? "input-error" : ""}`}
                      type="number"
                      inputMode="decimal"
                      step="1"
                      min="10"
                      aria-label="Ancho de la plancha en cm"
                      value={localWidth}
                      onChange={(e) => setLocalWidth(e.target.value)}
                      onBlur={handleApplySize}
                    />
                  </label>
                  <span className="text-base-content/40">&times;</span>
                  <label className="flex items-center gap-1">
                    <span className="text-xs text-base-content/60">alto</span>
                    <input
                      className={`input input-bordered input-sm w-20 bg-base-100 ${sizeInvalid ? "input-error" : ""}`}
                      type="number"
                      inputMode="decimal"
                      step="1"
                      min="10"
                      aria-label="Alto de la plancha en cm"
                      value={localHeight}
                      onChange={(e) => setLocalHeight(e.target.value)}
                      onBlur={handleApplySize}
                    />
                  </label>
                  <span className="text-base-content/60">cm</span>
                  <button className="btn btn-primary btn-sm" onClick={handleApplySize} disabled={sizeInvalid}>
                    Aplicar
                  </button>
                  {sizeInvalid && (
                    <span className="text-error text-xs">El ancho y el alto tienen que ser de al menos 10 cm.</span>
                  )}
                </span>
              )}
            </span>
          )}
          <span className="rounded-md bg-base-200 px-2 py-1 text-xs" data-testid="resumen-material">
            Material: <b>{material}</b> · Salen <b>{textoPlanchas(cuenta, plancha)}</b>
            {hayAcetato && <> · y los vidrios en acetato, aparte</>}
          </span>
        </div>
        <label className="flex flex-wrap cursor-pointer items-center gap-x-2 gap-y-1">
          <input
            type="checkbox"
            className="toggle toggle-sm toggle-primary"
            checked={combineSheets}
            onChange={(e) => {
              setAntesDeCombinar({ combinadas: combineSheets, total: cuenta.total });
              onCombineSheetsChange(e.target.checked);
            }}
          />
          <span className="font-medium text-base-content/70">Paredes y pisos en las mismas planchas</span>
          <span className="text-xs text-base-content/50">
            {combineSheets
              ? "Se acomodan juntos: suele sobrar menos material. Sale un solo juego de archivos (Piezas)."
              : "Apagado: paredes y pisos salen en planchas y archivos separados. Prendelo si querés aprovechar más el material."}
          </span>
          {antesDeCombinar && antesDeCombinar.combinadas !== combineSheets && !isRecomputing && (
            <span className="text-xs font-medium text-base-content/80" data-testid="comparacion-combinar">
              {antesDeCombinar.combinadas ? "Juntas" : "Separadas"}: {antesDeCombinar.total} plancha
              {antesDeCombinar.total === 1 ? "" : "s"} · {combineSheets ? "juntas" : "separadas"}: {cuenta.total} plancha
              {cuenta.total === 1 ? "" : "s"}
              {cuenta.total < antesDeCombinar.total
                ? ` (ahorrás ${antesDeCombinar.total - cuenta.total})`
                : cuenta.total > antesDeCombinar.total
                  ? ` (${cuenta.total - antesDeCombinar.total} más)`
                  : " (las mismas)"}
              .
            </span>
          )}
        </label>
      </div>

      {afuera.length > 0 && (
        <div className="alert alert-warning rounded-none border-x-0 shrink-0 flex-wrap items-start gap-x-3 gap-y-2 py-3" role="alert">
          <svg xmlns="http://www.w3.org/2000/svg" className="stroke-current shrink-0 h-5 w-5" fill="none" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
          <div className="text-sm flex-1 min-w-[16rem] space-y-1">
            <p>
              <strong>
                {afuera.length === 1 ? "1 pieza no entra" : `${afuera.length} piezas no entran`} en la plancha de{" "}
                {formatSheetSizeCm(plancha.widthM, plancha.heightM)}
              </strong>{" "}
              y {afuera.length === 1 ? "no va a salir" : "no van a salir"} en los archivos:{" "}
              <b>{listaDeNombres(afuera.map((p) => p.id))}</b>
              {afueraPisos.length > 0 && afueraParedes.length === 0 && " (pisos)"}
              {afueraParedes.length > 0 && afueraPisos.length === 0 && " (paredes)"}.
              {masGrande && (
                <> La más grande mide {formatSheetSizeCm(masGrande.widthM, masGrande.heightM)}.</>
              )}
            </p>
            <p className="text-base-content/80">
              {planchaSugerida
                ? <>Agrandá la plancha a <b>{textoTamano(planchaSugerida)}</b>: ahí entran todas.</>
                : isCardboard
                  ? hojaSiguiente
                    ? <>Probá con una hoja más grande ({hojaSiguiente}).</>
                    : <>No entran ni en una hoja A1.</>
                  : <>No entran en ninguna plancha común: elegí una plancha más grande en «Otro tamaño».</>}
              {nextScaleOption > scaleDenom && <> Si no, achicá la escala a 1:{nextScaleOption} (cambia el tamaño de toda la maqueta).</>}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 ml-auto">
            {planchaSugerida && (
              <button className="btn btn-sm btn-neutral" disabled={isRecomputing} onClick={() => usarPlancha(planchaSugerida)}>
                Usar plancha de {textoTamano(planchaSugerida)}
              </button>
            )}
            {isCardboard && hojaSiguiente && (
              <button className="btn btn-sm btn-neutral" disabled={isRecomputing} onClick={() => onPaperChange(hojaSiguiente)}>
                Probar con hoja {hojaSiguiente}
              </button>
            )}
            {!planchaSugerida && !isCardboard && (
              <button className="btn btn-sm btn-neutral" onClick={() => setOtroTamano(true)}>
                Elegir otro tamaño
              </button>
            )}
            {nextScaleOption > scaleDenom && (
              <button className="btn btn-sm btn-ghost border border-base-content/20" disabled={isRecomputing} onClick={() => onScaleChange(nextScaleOption)}>
                Cambiar a 1:{nextScaleOption}
              </button>
            )}
          </div>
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
                        empezarCambio({ grupo: e.grupo, pieza: e.pieza, etiqueta: `Deshacer el borde de ${e.pieza}` });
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

      {cambiosOps.length > 0 && (
        <div className="shrink-0 border-b border-base-300 bg-base-200/40 px-4 py-2 text-sm">
          <div className="text-xs font-semibold text-base-content/60">
            Cambios en las planchas{" "}
            <span className="font-normal">· cortar / marcar / no sale, distintos de lo de siempre</span>
          </div>
          <ul className="mt-1 space-y-1">
            {cambiosOps.map((c) => (
              <li key={`${c.grupo}:${c.elemento.id}`} className="flex flex-wrap items-center gap-x-3">
                <span>
                  <b className="font-semibold">{c.pieza}</b> · {nombreDeElemento(c.elemento)}:{" "}
                  {ETIQUETA_OPERACION[c.operacion]}{" "}
                  <span className="text-base-content/50">(lo de siempre: {ETIQUETA_OPERACION[c.porDefecto].toLowerCase()})</span>
                </span>
                {onOperacion && (
                  <button
                    className="btn btn-xs btn-ghost border border-base-300"
                    disabled={isRecomputing}
                    onClick={() => {
                      empezarCambio({
                        grupo: c.grupo,
                        pieza: c.pieza,
                        etiqueta: `${c.pieza} · ${nombreDeElemento(c.elemento)}: volver a ${ETIQUETA_OPERACION[c.porDefecto].toLowerCase()}`,
                      });
                      onOperacion(c.grupo, c.elemento.id, null);
                    }}
                  >
                    Deshacer
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {(cambioEnCurso || ultimoCambio) && (
        <div className="shrink-0 border-b border-amber-500/40 bg-amber-500/10 px-4 py-2 text-sm" role="status">
          {cambioEnCurso ? (
            <span className="flex items-center gap-2">
              <span className="loading loading-spinner loading-xs" />
              <b className="font-medium">{cambioEnCurso.etiqueta}</b>: volviendo a acomodar las planchas y a medir el armado…
            </span>
          ) : ultimoCambio ? (
            <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
              <div className="flex-1 min-w-[16rem] space-y-0.5">
                <p>
                  <b className="font-medium">{ultimoCambio.etiqueta}</b>
                  {ultimoCambio.plancha && (
                    <span className="text-base-content/60">
                      {" "}· {ultimoCambio.pieza} quedó en la plancha {ultimoCambio.plancha.numero}
                      {ultimoCambio.plancha.seccion ? ` ${ultimoCambio.plancha.seccion}` : ""} (recuadro ámbar): las piezas se reacomodan con cada cambio.
                    </span>
                  )}
                </p>
                {edicionesDelUltimo.map((e, i) => (
                  <p key={i} className={e.estado === "aplicada" ? "text-base-content/80" : "text-amber-700 dark:text-amber-300"}>
                    {e.texto ||
                      `${e.pieza}: no se aplicó${e.motivo ? ` (${MOTIVOS_EDICION[e.motivo] ?? e.motivo})` : ""}.`}
                    {e.aviso && e.estado === "aplicada" && <span className="ml-1 text-amber-700 dark:text-amber-300">{e.aviso}</span>}
                  </p>
                ))}
                <p className="text-base-content/80">
                  {!ultimoCambio.resultado.medido ? (
                    "No se pudo volver a medir el armado: no sabemos si este cambio sirvió."
                  ) : (
                    <>
                      Cómo quedó:{" "}
                      {ultimoCambio.resultado.estadoPieza && (
                        <>
                          {ultimoCambio.pieza} {ESTADO_DE_PIEZA[ultimoCambio.resultado.estadoPieza] ?? ultimoCambio.resultado.estadoPieza}
                          {" · "}
                        </>
                      )}
                      {ultimoCambio.resultado.resueltos > 0
                        ? `resolvió ${ultimoCambio.resultado.resueltos} ${ultimoCambio.resultado.resueltos === 1 ? "lugar" : "lugares"}`
                        : "no resolvió ningún lugar"}
                      {" · "}
                      {ultimoCambio.resultado.nuevos > 0 ? (
                        <span className="text-error">
                          {ultimoCambio.resultado.nuevos === 1
                            ? "apareció 1 unión nueva que no arma"
                            : `aparecieron ${ultimoCambio.resultado.nuevos} uniones nuevas que no arman`}
                        </span>
                      ) : (
                        "no apareció ninguna unión nueva que no arme"
                      )}
                      .
                    </>
                  )}
                </p>
              </div>
              <div className="flex items-center gap-1">
                {ultimoCambio.deshacer && (
                  <button
                    className="btn btn-xs btn-ghost border border-base-300"
                    disabled={isRecomputing}
                    onClick={() => {
                      const u = ultimoCambio;
                      empezarCambio({ grupo: u.grupo, pieza: u.pieza, etiqueta: `Deshacer: ${u.etiqueta}` });
                      u.deshacer?.();
                    }}
                  >
                    Deshacer
                  </button>
                )}
                <button
                  className="btn btn-xs btn-ghost btn-square"
                  aria-label="Cerrar el resultado"
                  onClick={() => {
                    setUltimoCambio(null);
                    setEnfoque(null);
                  }}
                >
                  ✕
                </button>
              </div>
            </div>
          ) : null}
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

      <div className="shrink-0 min-h-[70vh] md:min-h-0 md:shrink md:flex-1 md:overflow-y-auto p-4 md:p-8 bg-base-100 relative e2d-canvas-clean">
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
                  ? "Tocá una línea para elegir qué hacer con ella, o para correr ese borde (al pasar por encima se resalta el borde que vas a elegir)."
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
            <span className="basis-full text-base-content/50">
              Corta: el láser atraviesa la placa. Marca: quema la línea sin cortar (queda dibujada).
              No sale: esa línea no va en el archivo.
              {listaDeErrores.length > 0 && " A revisar: una unión con problema, tocala para ver cómo se arregla."}
            </span>
          </div>
        )}

        {!editando && errorAbierto && (
          <div className="fixed right-4 top-40 z-20 w-80 rounded-xl border border-fuchsia-500/40 bg-base-100 p-4 shadow-xl text-sm">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-xs text-base-content/50">Pieza {errorAbierto.pieza}</div>
                <div className="font-semibold">{conComaDecimal(nudoAbierto?.titulo ?? errorAbierto.texto)}</div>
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
                      onClick={() => editarBordes(m.ediciones, m.etiqueta)}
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
                    cambiarOperacion(elegido.groupId, elementoElegido.pieza, elementoElegido.elemento, propuesta);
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
              editarBordes(
                [edicionDesdePlancha(bordeElegido.groupId, bordeElegido.borde, mm, displayScale)],
                `Correr ${fmtMm(Math.abs(mm))} mm hacia ${mm > 0 ? "afuera" : "adentro"} un borde de ${bordeElegido.panelId}`,
              );
              elegirBorde(null);
            }}
            onVolver={
              onQuitarEdicion && bordeElegido.borde.moverM !== 0
                ? () => {
                    const p = piezaPorGrupo(bordeElegido.groupId);
                    setAnteriores(p ? new Map([[bordeElegido.groupId, p]]) : undefined);
                    empezarCambio({
                      grupo: bordeElegido.groupId,
                      pieza: bordeElegido.panelId,
                      etiqueta: `Volver a su lugar un borde de ${bordeElegido.panelId}`,
                    });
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
          enfoque={enfoque}
          afuera={combineSheets ? afuera.map((p) => p.id) : afueraParedes}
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
          enfoque={enfoque}
          afuera={combineSheets ? [] : afueraPisos}
        />
      </div>

      {listaDeErrores.length > 0 && (
        <details className="shrink-0 border-t border-base-300 bg-base-200/30 px-4 py-2 text-sm">
          <summary className="cursor-pointer font-medium">
            {encuentros.length === 1 ? "1 encuentro con problema" : `${encuentros.length} encuentros con problema`}{" "}
            <span className="font-normal text-base-content/60">
              ({new Set(listaDeErrores.map((e) => e.pieza)).size} piezas marcadas en magenta)
            </span>
          </summary>
          <ul className="mt-2 max-h-48 space-y-2 overflow-y-auto">
            {encuentros.map((enc) => (
              <li key={enc.union} className="rounded-lg border border-base-300/60 px-2 py-1.5">
                <div className="flex items-center gap-2">
                  <i className="inline-block h-1 w-3 shrink-0 rounded" style={{ background: COLOR_ERROR_PLANCHA }} />
                  <b className="flex-1 font-semibold">{listaDeNombres([...new Set(enc.lados.map((e) => e.pieza))])}</b>
                  {onAbrirError && enc.nudo != null && (
                    <button className="btn btn-ghost btn-xs" onClick={() => onAbrirError(enc.lados[0])}>
                      Ver en 3D
                    </button>
                  )}
                </div>
                <ul className="mt-0.5 space-y-0.5 pl-5">
                  {enc.lados.map((e) => (
                    <li key={e.clave}>
                      <button className="text-left hover:underline" onClick={() => setErrorAbierto(e)}>
                        <b className="font-medium">{e.pieza}</b>: {e.texto}
                      </button>
                    </li>
                  ))}
                </ul>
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
              </b>{" "}
              <span className={textoPiezaMasChica(piezaMm, espesor).mirar ? "text-warning" : ""}>
                · {textoPiezaMasChica(piezaMm, espesor).texto}
              </span>
            </span>
          )}
          {detalleMm != null && (
            <span
              className="text-base-content/55"
              title="Lado menor del hueco más chico (ventanas, puertas, calados)."
            >
              Hueco más chico{" "}
              <b className="text-base-content/80 font-semibold tabular-nums">
                {String(detalleMm).replace(".", ",")} mm
              </b>{" "}
              · si es de pocos mm, preguntá en el taller si su láser lo resuelve
            </span>
          )}
          <span className="text-base-content/55">
            <b className="text-base-content/80 font-semibold tabular-nums">{totalSheets}</b> plancha{totalSheets !== 1 ? "s" : ""}
          </span>
          <span className="text-base-content/55">
            Material <b className="text-base-content/80 font-semibold">{material}</b>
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
        <AvisoFinal
          pendientes={pendientes}
          resumen={`${esLaser(pageMode) ? "Láser" : "A mano"} · ${material} · escala 1:${displayScale} · ${textoPlanchas(cuenta, plancha)}`}
          pago={pago}
          ocupado={confirmando}
          onVolver={() => setShowConfirm(false)}
          onVerPiezasAfuera={() => setShowConfirm(false)}
          onAbrirInstructivo={onAbrirInstructivo}
          onAbrirNudo={onAbrirNudo}
          onSeguir={() => onConfirm({ aceptoNoArma: pendientes.veredicto === "no_arma" })}
        />
      )}
    </div>
  );
}

/**
 * A9: el ÚNICO aviso antes de generar. Resume lo que de verdad queda pendiente
 * (uniones que no arman, piezas que no entran, avisos del modelo), cada cosa
 * con un enlace para volver a verla, y el precio antes del botón si hay pago.
 */
export function AvisoFinal({
  pendientes,
  resumen,
  pago,
  ocupado = false,
  onVolver,
  onVerPiezasAfuera,
  onAbrirInstructivo,
  onAbrirNudo,
  onSeguir,
}: {
  pendientes: Pendientes;
  resumen: string;
  pago: boolean;
  ocupado?: boolean;
  onVolver: () => void;
  onVerPiezasAfuera: () => void;
  onAbrirInstructivo?: () => void;
  onAbrirNudo?: (grupos: number[]) => void;
  onSeguir: () => void;
}) {
  const p = pendientes;
  const noArma = p.veredicto === "no_arma";
  const verInstructivo = onAbrirInstructivo && (
    <button type="button" className="link link-primary text-xs ml-1" onClick={onAbrirInstructivo}>
      Ver en el instructivo
    </button>
  );
  const etiqueta = pago
    ? `${noArma ? "Pagar y generar igual" : "Continuar al pago"} · ${textoPrecio()}`
    : noArma
      ? "Generar igual"
      : "Generar los archivos";
  return (
    <div
      className="fixed inset-0 z-[200] bg-neutral/60 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={ocupado ? undefined : onVolver}
    >
      <div
        className="card bg-base-100 shadow-2xl max-w-md w-full border border-base-300"
        role="dialog"
        aria-label="Antes de generar"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="card-body gap-3">
          <h3 className="text-xl font-bold">
            {p.hayAlgo ? "Antes de generar, mirá esto" : "Todo listo para generar"}
          </h3>
          <ul className="text-sm space-y-2">
            {p.veredicto === "listo" && <li className="text-success">✓ La maqueta arma: todas las uniones encajan.</li>}
            {p.veredicto === "revisar" && (
              <li>
                La maqueta arma, con{" "}
                {p.unionesRevisar === 1 ? "1 unión para mirar" : `${p.unionesRevisar} uniones para mirar`}.
                {verInstructivo}
              </li>
            )}
            {noArma && (
              <li className="text-error">
                ✗ La maqueta no arma:{" "}
                {p.unionesNoArma === 1 ? "1 unión no encaja" : `${p.unionesNoArma} uniones no encajan`}. Si cortás
                así, esas piezas no van a encastrar.
                {verInstructivo}
              </li>
            )}
            {p.veredicto === null && (
              <li className="text-warning">
                No se pudo verificar el armado: no sabemos si encaja.
                {verInstructivo}
              </li>
            )}
            {p.encuentros.length > 0 && (
              <li>
                <ul className="ml-4 list-disc space-y-0.5 text-xs">
                  {p.encuentros.slice(0, 8).map((e, i) => (
                    <li key={i} className={e.estado === "no_arma" ? "text-error" : ""}>
                      {e.titulo}
                      {onAbrirNudo && e.grupos.length > 0 && (
                        <button type="button" className="link link-primary ml-1" onClick={() => onAbrirNudo(e.grupos)}>
                          Ver
                        </button>
                      )}
                    </li>
                  ))}
                  {p.encuentros.length > 8 && <li>y {p.encuentros.length - 8} más.</li>}
                </ul>
              </li>
            )}
            {p.avisosDelModelo > 0 && (
              <li>
                El modelo 3D trae{" "}
                {p.avisosDelModelo === 1 ? "1 cosa para mirar" : `${p.avisosDelModelo} cosas para mirar`}.
                {verInstructivo}
              </li>
            )}
            {p.afuera.length === 0 && p.ubicadas > 0 && (
              <li className="text-success">
                ✓ {p.ubicadas === 1 ? "La pieza entra" : `Las ${p.ubicadas} piezas entran`} en las planchas.
              </li>
            )}
            {p.afuera.length > 0 && (
              <li className="text-warning">
                {p.afuera.length === 1 ? "1 pieza no entra" : `${p.afuera.length} piezas no entran`} en la plancha y{" "}
                <b>no {p.afuera.length === 1 ? "va" : "van"} a salir en los archivos</b>:{" "}
                {listaDeNombres(p.afuera.map((x) => x.id))}.
                <button type="button" className="link link-primary text-xs ml-1" onClick={onVerPiezasAfuera}>
                  Ver en la plancha
                </button>
              </li>
            )}
          </ul>
          <p className="rounded-lg bg-base-200 px-3 py-2 text-xs text-base-content/70">{resumen}</p>
          {pago && (
            <p className="text-sm">
              Precio: <b>{textoPrecio()}</b>. Se paga en el paso siguiente, con Mercado Pago. Después de pagar
              no vas a poder modificar estas planchas.
            </p>
          )}
          <div className="flex flex-col sm:flex-row gap-2 w-full mt-1">
            <button className="btn btn-outline flex-1" onClick={onVolver} disabled={ocupado}>
              Volver a revisar
            </button>
            <button
              className={`btn flex-1 ${noArma ? "btn-warning" : "btn-primary"}`}
              onClick={onSeguir}
              disabled={ocupado}
            >
              {ocupado ? <span className="loading loading-spinner loading-sm" /> : etiqueta}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
