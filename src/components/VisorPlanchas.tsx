"use client";

// ============================================================================
// Visor de planchas: TODAS las planchas en un solo lienzo, en grilla
// (Plancha 1, 2, 3… de izquierda a derecha y de arriba abajo), con movimiento
// de visor de planos: rueda = zoom hacia el cursor, arrastrar = desplazar,
// doble clic = encuadrar una plancha, "Ver todo", dos dedos en pantallas
// táctiles. La vista se conserva entre recálculos que no cambian la grilla.
//
// Antes eran dos lienzos de 300 px de alto (paredes y pisos) dentro de un
// panel con scroll: el dibujo salía cortado por el scroll del panel y el zoom
// mínimo era "lo que entraba en 300 px".
// ============================================================================

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Minus, Plus, Maximize2 } from "lucide-react";
import type { PlacedNestingPanel, NestingPanel, NestingSheet } from "@/core/sheet-nester";
import type { SheetConfig } from "@/core/types";
import {
  aristaTocada,
  bordeTocado,
  bordesDePieza,
  cajaDeElegidos,
  cajaDePieza,
  elementosEnRecuadro,
  errorTocado,
  esDeLosElegidos,
  estiloDeTrazo,
  layoutConVista,
  tramosDeErrores,
  tramosResaltados,
  trazosDePieza,
  type BordeElegido,
  type ElementoElegido,
  type LayoutPlanchas,
  type TramoDeError,
} from "@/core/plancha-edicion";
import {
  enElLienzo,
  aMetros,
  cajaEnPantalla,
  centrarEn,
  cajasDePlanchas,
  escalaMaxima,
  desplazar,
  encuadrarSinTapar,
  factorDeRueda,
  grillaDePlanchas,
  lugarDeFicha,
  mejorEncuadre,
  pellizcar,
  planchaEnPunto,
  seVe,
  unirCajas,
  zoomHacia,
  type Caja,
  type Vista,
} from "@/core/visor-planchas";
import { contornosDePieza, lugarDelNombre, pasoDeCuadriculaCm } from "@/core/relleno-pieza";
import type { ColoresDePlanchas } from "@/theme/viewer-palettes";
import { COLOR_ERROR_PLANCHA } from "@/core/operaciones";
import type { ErrorEnPlancha } from "@/core/verificacion";

/** Color de los bordes corridos a mano y del elegido para correrlo. */
export const COLOR_EDICION = "#0d9488";
/** Resaltado al pasar por un renglón de la lista de cambios. */
const COLOR_RESALTE = "#0ea5e9";

export interface SeccionDePlanchas {
  /** "Paredes" / "Pisos"; `null` con las planchas juntas (sólo "Plancha N"). */
  nombre: string | null;
  color: string;
  sheets: NestingSheet[];
}

export type Herramienta = "mover" | "seleccionar";

export interface VisorPlanchasProps {
  secciones: SeccionDePlanchas[];
  config: Pick<SheetConfig, "widthM" | "heightM">;
  colores: ColoresDePlanchas;
  /** Cuando cambia (otra escala, plancha, modo), se vuelve a "ver todo". */
  encuadreKey: string;
  editando?: boolean;
  herramienta?: Herramienta;
  seleccion?: ElementoElegido[];
  /** Un toque sin arrastre sobre el lienzo (editando). `sumar`: Shift/Ctrl/Cmd. */
  onTocar?: (e: ElementoElegido | null, borde: BordeElegido | null, sumar: boolean) => void;
  /** Un recuadro arrastrado (editando): todo lo que toca. */
  onRecuadro?: (elementos: ElementoElegido[], sumar: boolean) => void;
  bordeElegido?: BordeElegido | null;
  /** Si se pueden elegir bordes (el backend los manda). */
  conBordes?: boolean;
  errores?: Map<number, ErrorEnPlancha[]>;
  onAbrirError?: (e: ErrorEnPlancha) => void;
  errorAbierto?: ErrorEnPlancha | null;
  anteriores?: Map<number, NestingPanel>;
  editadas?: Set<string>;
  resaltados?: Map<number, Array<{ a: { x: number; y: number }; b: { x: number; y: number } }>>;
  /** Claves (`pieza|elemento`) a resaltar, desde la lista de cambios. */
  resaltarLista?: Set<string>;
  /** Las piezas recién editadas: recuadro ámbar y, si no se ven, se las trae al centro. */
  enfoque?: { grupos: number[]; seq: number } | null;
  /** La ficha de lo elegido o del error abierto; se ubica al lado, sin taparlo. */
  ficha?: ReactNode;
  /** Barra de arriba a la izquierda (editar, herramienta). */
  barra?: ReactNode;
  /** Aviso arriba al centro (resultado del último cambio). */
  aviso?: ReactNode;
  onEscape?: () => void;
  ocupado?: boolean;
  /** Piezas que no entran en la plancha (el buscador lo dice en vez de "no está"). */
  noUbicadas?: string[];
}

/** Lo que hace el gesto en curso. */
type Gesto =
  | { tipo: "nada" }
  | { tipo: "pendiente"; x: number; y: number; boton: number; sumar: boolean; caja: boolean }
  | { tipo: "mover"; x: number; y: number }
  | { tipo: "caja"; x0: number; y0: number; x1: number; y1: number; sumar: boolean }
  | { tipo: "pellizco"; a: { x: number; y: number }; b: { x: number; y: number } };

const UMBRAL_ARRASTRE = 4;

function esCampo(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA" || el.isContentEditable === true;
}

/** Contornos y lugar del nombre, en metros de la plancha: no cambian al mover la vista. */
const rellenos = new WeakMap<PlacedNestingPanel, { contornos: ReturnType<typeof contornosDePieza>; nombre: { x: number; y: number } }>();
function rellenoDe(placed: PlacedNestingPanel) {
  let r = rellenos.get(placed);
  if (!r) {
    const caja = { x: placed.x, y: placed.y, w: placed.effectiveW, h: placed.effectiveH };
    const contornos = contornosDePieza(trazosDePieza(placed, { x: 0, y: 0 }), placed.panel.isMark === true);
    r = { contornos, nombre: contornos ? lugarDelNombre(contornos, caja) : { x: caja.x + caja.w / 2, y: caja.y + caja.h / 2 } };
    rellenos.set(placed, r);
  }
  return r;
}

/** El tapete detrás de las planchas: cuadrícula y regla en centímetros reales de la plancha. */
function dibujarCuadricula(
  ctx: CanvasRenderingContext2D,
  dims: { w: number; h: number },
  vista: { scale: number; offsetX: number; offsetY: number },
  color: NonNullable<ColoresDePlanchas["tapete"]>,
) {
  const cm = pasoDeCuadriculaCm(vista.scale);
  const px = (cm / 100) * vista.scale;
  const lineas = (gruesas: boolean) => {
    ctx.beginPath();
    for (const [o, fin, vertical] of [[vista.offsetX, dims.w, true], [vista.offsetY, dims.h, false]] as const) {
      for (let i = Math.ceil(-o / px); o + i * px < fin; i++) {
        if ((i % 5 === 0) !== gruesas) continue;
        const c = Math.round(o + i * px) + 0.5;
        ctx.moveTo(vertical ? c : 0, vertical ? 0 : c);
        ctx.lineTo(vertical ? c : dims.w, vertical ? dims.h : c);
      }
    }
    ctx.stroke();
  };
  ctx.lineWidth = 1;
  ctx.setLineDash([]);
  ctx.strokeStyle = color.cuadriculaFina;
  lineas(false);
  ctx.strokeStyle = color.cuadricula;
  lineas(true);
  // La regla, sobre el borde de arriba.
  ctx.strokeStyle = color.regla;
  ctx.fillStyle = color.regla;
  ctx.font = `11px ${getComputedStyle(document.documentElement).getPropertyValue("--font-mono-e2d") || "monospace"}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.beginPath();
  for (let i = Math.max(0, Math.ceil(-vista.offsetX / px)); vista.offsetX + i * px < dims.w; i++) {
    const x = Math.round(vista.offsetX + i * px) + 0.5;
    ctx.moveTo(x, 0);
    ctx.lineTo(x, i % 5 === 0 ? 12 : 6);
    if (i % 5 === 0) ctx.fillText(`${i * cm}${i === 0 ? " cm" : ""}`, x + 4, 3);
  }
  ctx.stroke();
}

export default function VisorPlanchas({
  secciones,
  config,
  colores,
  encuadreKey,
  editando = false,
  herramienta = "mover",
  seleccion = [],
  onTocar,
  onRecuadro,
  bordeElegido = null,
  conBordes = false,
  errores,
  onAbrirError,
  errorAbierto = null,
  anteriores,
  editadas,
  resaltados,
  resaltarLista,
  enfoque = null,
  ficha,
  barra,
  aviso,
  onEscape,
  ocupado = false,
  noUbicadas = [],
}: VisorPlanchasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [dims, setDims] = useState({ w: 800, h: 500 });

  // Todas las planchas en una lista; de cada una, su sección y su número.
  const sheets = useMemo(() => secciones.flatMap((s) => s.sheets), [secciones]);
  const rotulos = useMemo(
    () =>
      secciones.flatMap((s) =>
        s.sheets.map((sh, k) => ({
          texto: `${s.nombre ? `${s.nombre} · ` : ""}Plancha ${k + 1} (${(sh.utilization * 100).toFixed(0)}%)`,
          corto: s.nombre ? `${s.nombre} ${k + 1}` : `Plancha ${k + 1}`,
          minimo: `${k + 1}`,
          color: s.color,
        })),
      ),
    [secciones],
  );
  const n = sheets.length;

  // Los controles flotantes (barra de edición, aviso, índice, zoom), en px del
  // recuadro: "ver todo" aparta las planchas sólo de lo que de verdad tapan.
  const raizRef = useRef<HTMLDivElement>(null);
  const barraRef = useRef<HTMLDivElement>(null);
  const avisoRef = useRef<HTMLDivElement>(null);
  const indiceRef = useRef<HTMLDivElement>(null);
  const zoomRef = useRef<HTMLDivElement>(null);
  const [obstaculos, setObstaculos] = useState<Caja[]>([]);
  useLayoutEffect(() => {
    const raiz = raizRef.current;
    if (!raiz) return;
    const r0 = raiz.getBoundingClientRect();
    const lista: Caja[] = [];
    // También lo de afuera que flota encima del visor (`data-flotante`, como la
    // pestaña para ocultar la barra de abajo), si cae adentro del recuadro.
    const deAfuera = Array.from(document.querySelectorAll<HTMLElement>("[data-flotante]"));
    for (const el of [barraRef.current, avisoRef.current, indiceRef.current, zoomRef.current, ...deAfuera]) {
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      if (r.right <= r0.left || r.left >= r0.right || r.bottom <= r0.top || r.top >= r0.bottom) continue;
      lista.push({
        minX: Math.round(r.left - r0.left),
        minY: Math.round(r.top - r0.top),
        maxX: Math.round(r.right - r0.left),
        maxY: Math.round(r.bottom - r0.top),
      });
    }
    const igual =
      lista.length === obstaculos.length &&
      lista.every((c, i) => {
        const o = obstaculos[i];
        return o.minX === c.minX && o.minY === c.minY && o.maxX === c.maxX && o.maxY === c.maxY;
      });
    if (!igual) setObstaculos(lista);
  });

  // `null`: "ver todo" (se rehace con cada tamaño de recuadro).
  const [vista, setVista] = useState<Vista | null>(null);
  // Las columnas se eligen con "ver todo"; moviéndose, quedan fijas (si no,
  // achicar la ventana reacomodaría las planchas bajo el cursor).
  const colsRef = useRef<{ n: number; cols: number } | null>(null);
  if (vista === null || !colsRef.current || colsRef.current.n !== n) {
    colsRef.current = { n, cols: mejorEncuadre(n, config, dims, obstaculos).cols };
  }
  const grilla = useMemo(
    () => grillaDePlanchas(n, config, colsRef.current!.cols),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [n, config.widthM, config.heightM, colsRef.current!.cols],
  );
  // Ningún control flotante tapa una plancha ni su rótulo en "ver todo".
  const ajuste = useMemo(
    () => encuadrarSinTapar(cajasDePlanchas(grilla, n), grilla.caja, dims, obstaculos),
    [grilla, n, dims, obstaculos],
  );
  const v = vista ?? ajuste;
  const layout: LayoutPlanchas = useMemo(() => layoutConVista(grilla, v), [grilla, v]);

  // Refs para los manejadores nativos (rueda, teclado), que se registran una vez.
  const estado = useRef({ v, ajuste, grilla, dims, n, obstaculos });
  estado.current = { v, ajuste, grilla, dims, n, obstaculos };

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const { width, height } = entries[0].contentRect;
      if (width > 0 && height > 0) setDims({ w: width, h: height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Otra escala, otra plancha u otro modo: todo a la vista de nuevo.
  useEffect(() => setVista(null), [encuadreKey]);

  const fijar = useCallback((nv: Vista | null) => {
    // Al instante para el próximo evento (varios movimientos o ruedas pueden
    // llegar antes de que React vuelva a dibujar).
    estado.current.v = nv ?? estado.current.ajuste;
    setVista(nv);
  }, []);

  /** Encuadra la plancha `i` (doble clic, índice). */
  const encuadrarPlancha = useCallback((i: number) => {
    const { grilla: g, dims: d, obstaculos: o } = estado.current;
    const c = g.cajaDePlancha(i);
    fijar(encuadrarSinTapar([c], c, d, o));
  }, [fijar]);

  const zoomCentro = useCallback((factor: number) => {
    const { v: cv, ajuste: aj, grilla: g, dims: d } = estado.current;
    fijar(zoomHacia(cv, factor, d.w / 2, d.h / 2, aj.scale, g.caja, d));
  }, [fijar]);

  // Buscar una pieza por su nombre: se la encuadra y se la resalta.
  const [busqueda, setBusqueda] = useState("");
  const [encontrada, setEncontrada] = useState<string | null>(null);
  const [noEsta, setNoEsta] = useState<string | false>(false);
  const nombres = useMemo(() => sheets.flatMap((sh) => sh.panels.map((p) => p.panel.id)), [sheets]);
  const buscar = (texto: string) => {
    const q = texto.trim().toLowerCase();
    if (!q) return;
    const id = nombres.find((x) => x.toLowerCase() === q);
    const c = id ? cajaDePieza(sheets, grilla, { pieza: id }) : null;
    const afuera = noUbicadas.find((x) => x.toLowerCase() === q);
    setNoEsta(c ? false : afuera ? `${afuera} no entra en la plancha` : "No está");
    setEncontrada(c ? id! : null);
    if (!c) return;
    const { dims: d, obstaculos: o, ajuste: aj } = estado.current;
    const w = c.maxX - c.minX;
    const h = c.maxY - c.minY;
    const marco = { minX: c.minX - w * 0.6, minY: c.minY - h * 0.6, maxX: c.maxX + w * 0.6, maxY: c.maxY + h * 0.6 };
    fijar(encuadrarSinTapar([c], marco, d, o, escalaMaxima(aj.scale)));
  };
  const cajaEncontrada = useMemo(
    () => (encontrada ? cajaDePieza(sheets, grilla, { pieza: encontrada }) : null),
    [encontrada, sheets, grilla],
  );

  // B12: después de una edición la vista NO salta. Sólo si la pieza editada
  // quedó fuera de la vista (se reacomodó a otra plancha) se la trae al centro,
  // con el mismo zoom.
  useEffect(() => {
    if (!enfoque || vista === null) return;
    const cajas = enfoque.grupos
      .map((g) => cajaDePieza(sheets, layout, { grupo: g }))
      .filter((c): c is Caja => c !== null);
    const c = unirCajas(cajas);
    if (!c || cajas.some((k) => seVe(v, k, dims))) return;
    setVista(centrarEn(v, c, dims));
    // Sólo con cada edición nueva.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enfoque?.seq, sheets]);

  // Rueda: zoom hacia el cursor. Siempre es del visor: la página no se mueve.
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const { v: cv, ajuste: aj, grilla: g, dims: d } = estado.current;
      // Trackpad: dos dedos sin Ctrl desplazan; pellizco (Ctrl) y rueda, zoom.
      if (!e.ctrlKey && e.deltaMode === 0 && Math.abs(e.deltaX) > Math.abs(e.deltaY) * 0.5 && e.deltaX !== 0) {
        fijar(desplazar(cv, -e.deltaX, -e.deltaY, g.caja, d));
        return;
      }
      fijar(zoomHacia(cv, factorDeRueda(e.deltaY, e.deltaMode), e.clientX - rect.left, e.clientY - rect.top, aj.scale, g.caja, d));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [fijar]);

  // Teclado: Espacio + arrastre desplaza; 0 = ver todo; + / − zoom; Esc limpia.
  const espacio = useRef(false);
  const sobreElVisor = useRef(false);
  const onEscapeRef = useRef(onEscape);
  onEscapeRef.current = onEscape;
  useEffect(() => {
    const abajo = (e: KeyboardEvent) => {
      if (esCampo(e.target)) return;
      if (e.key === "Escape") {
        setEncontrada(null);
        onEscapeRef.current?.();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === " ") {
        if (sobreElVisor.current) e.preventDefault();
        espacio.current = true;
      } else if (e.key === "0" || e.key === "Home") {
        fijar(null);
      } else if (e.key === "+" || e.key === "=") {
        zoomCentro(1.4);
      } else if (e.key === "-" || e.key === "_") {
        zoomCentro(1 / 1.4);
      }
    };
    const arriba = (e: KeyboardEvent) => {
      if (e.key === " ") espacio.current = false;
    };
    window.addEventListener("keydown", abajo);
    window.addEventListener("keyup", arriba);
    return () => {
      window.removeEventListener("keydown", abajo);
      window.removeEventListener("keyup", arriba);
    };
  }, [fijar, zoomCentro]);

  // ---- Gestos con el puntero (mouse, lápiz, dedos) --------------------------
  const punteros = useRef(new Map<number, { x: number; y: number }>());
  const gesto = useRef<Gesto>({ tipo: "nada" });
  const [cajaArrastre, setCajaArrastre] = useState<Caja | null>(null);
  const [moviendo, setMoviendo] = useState(false);
  const [hover, setHover] = useState<{ x: number; y: number; tramo: TramoDeError } | null>(null);
  const [bordeBajo, setBordeBajo] = useState<BordeElegido | null>(null);
  const tramosRef = useRef<TramoDeError[]>([]);

  const local = (e: { clientX: number; clientY: number }) => {
    const r = boxRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const p = local(e);
    punteros.current.set(e.pointerId, p);
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      /* puntero sintético o ya soltado: se sigue sin captura */
    }
    if (punteros.current.size === 2) {
      const [a, b] = [...punteros.current.values()];
      gesto.current = { tipo: "pellizco", a, b };
      setCajaArrastre(null);
      return;
    }
    if (punteros.current.size > 2) return;
    if (e.button === 1 || (e.button === 0 && espacio.current)) {
      e.preventDefault();
      gesto.current = { tipo: "mover", x: p.x, y: p.y };
      setMoviendo(true);
      return;
    }
    const sumar = e.shiftKey || e.ctrlKey || e.metaKey;
    const caja = editando && e.pointerType !== "touch" && (herramienta === "seleccionar" || e.shiftKey);
    gesto.current = { tipo: "pendiente", x: p.x, y: p.y, boton: e.button, sumar, caja };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const p = local(e);
    if (punteros.current.has(e.pointerId)) punteros.current.set(e.pointerId, p);
    const g = gesto.current;
    const { v: cv, ajuste: aj, grilla: gr, dims: d } = estado.current;
    if (g.tipo === "pellizco") {
      const [a, b] = [...punteros.current.values()];
      if (!a || !b) return;
      fijar(pellizcar(cv, { a: g.a, b: g.b }, { a, b }, aj.scale, gr.caja, d));
      gesto.current = { tipo: "pellizco", a, b };
      return;
    }
    if (g.tipo === "pendiente" && Math.hypot(p.x - g.x, p.y - g.y) > UMBRAL_ARRASTRE) {
      if (g.caja) {
        gesto.current = { tipo: "caja", x0: g.x, y0: g.y, x1: p.x, y1: p.y, sumar: g.sumar };
      } else {
        gesto.current = { tipo: "mover", x: g.x, y: g.y };
        setMoviendo(true);
      }
    }
    const g2 = gesto.current;
    if (g2.tipo === "mover") {
      fijar(desplazar(cv, p.x - g2.x, p.y - g2.y, gr.caja, d));
      gesto.current = { tipo: "mover", x: p.x, y: p.y };
      return;
    }
    if (g2.tipo === "caja") {
      gesto.current = { ...g2, x1: p.x, y1: p.y };
      setCajaArrastre({
        minX: Math.min(g2.x0, p.x),
        minY: Math.min(g2.y0, p.y),
        maxX: Math.max(g2.x0, p.x),
        maxY: Math.max(g2.y0, p.y),
      });
      return;
    }
    if (g2.tipo !== "nada" && g2.tipo !== "pendiente") return;
    // Sin gesto: lo que hay bajo el puntero.
    const m = aMetros(cv, p);
    if (editando && conBordes) {
      const b = bordeTocado(sheets, layout, m);
      setBordeBajo((x) => (x?.panelId === b?.panelId && x?.indice === b?.indice ? x : b));
    }
    const t = tramosRef.current.length > 0 ? errorTocado(tramosRef.current, cv.scale, m) : null;
    setHover((h) => (t ? { x: p.x, y: p.y, tramo: t } : h ? null : h));
  };

  const terminar = (e: React.PointerEvent<HTMLDivElement>) => {
    punteros.current.delete(e.pointerId);
    const el = e.currentTarget;
    try {
      if (el.hasPointerCapture?.(e.pointerId)) el.releasePointerCapture(e.pointerId);
    } catch {
      /* nada */
    }
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = gesto.current;
    terminar(e);
    if (g.tipo === "pellizco") {
      // Queda un dedo: no sigue como arrastre ni toque.
      gesto.current = { tipo: "nada" };
      return;
    }
    gesto.current = { tipo: "nada" };
    setMoviendo(false);
    const { v: cv } = estado.current;
    if (g.tipo === "caja") {
      setCajaArrastre(null);
      const a = aMetros(cv, { x: g.x0, y: g.y0 });
      const b = aMetros(cv, { x: g.x1, y: g.y1 });
      const caja = { minX: Math.min(a.x, b.x), minY: Math.min(a.y, b.y), maxX: Math.max(a.x, b.x), maxY: Math.max(a.y, b.y) };
      onRecuadro?.(elementosEnRecuadro(sheets, layout, caja), g.sumar);
      return;
    }
    if (g.tipo !== "pendiente" || g.boton !== 0) return;
    // Un toque: elegir (editando) o abrir un error.
    const m = aMetros(cv, local(e));
    if (editando) {
      const el = aristaTocada(sheets, layout, m);
      const b = conBordes ? bordeTocado(sheets, layout, m) : null;
      onTocar?.(el, b, g.sumar);
      return;
    }
    const t = errorTocado(tramosRef.current, cv.scale, m);
    if (t) onAbrirError?.(t.error);
  };

  const onPointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    terminar(e);
    gesto.current = { tipo: "nada" };
    setMoviendo(false);
    setCajaArrastre(null);
  };

  const onDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const m = aMetros(estado.current.v, local(e));
    const i = planchaEnPunto(grilla, n, m);
    if (i >= 0) encuadrarPlancha(i);
    else fijar(null);
  };

  // ---- Dibujo ----------------------------------------------------------------
  const claves = useMemo(() => new Set(seleccion.map((s) => `${s.panelId}|${s.elemento}`)), [seleccion]);
  const enfocadas = useMemo(
    () =>
      (enfoque?.grupos ?? [])
        .map((g) => cajaDePieza(sheets, grilla, { grupo: g }))
        .filter((c): c is Caja => c !== null),
    [enfoque, sheets, grilla],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || n === 0) return;
    const ctx = canvas.getContext?.("2d");
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = dims.w * dpr;
    canvas.height = dims.h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, dims.w, dims.h);
    const fuente = getComputedStyle(canvas).fontFamily || "sans-serif";
    const { scale, offsetX, offsetY } = layout;
    const toX = (x: number) => offsetX + x * scale;
    const toY = (y: number) => offsetY + y * scale;
    const linea = (a: { x: number; y: number }, b: { x: number; y: number }) => {
      ctx.beginPath();
      ctx.moveTo(toX(a.x), toY(a.y));
      ctx.lineTo(toX(b.x), toY(b.y));
      ctx.stroke();
    };
    /**
     * Las líneas de color (elegido, error, borde corrido) sobre el color MDF casi no
     * contrastan: en el tapete llevan un borde oscuro por debajo.
     */
    const resaltar = (a: { x: number; y: number }, b: { x: number; y: number }, color: string, ancho: number, alfa: number) => {
      if (tapete) {
        ctx.save();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
        ctx.strokeStyle = tapete.linea;
        ctx.lineWidth = ancho + 3;
        linea(a, b);
        ctx.restore();
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = ancho;
      ctx.globalAlpha = tapete ? 1 : alfa;
      linea(a, b);
      ctx.globalAlpha = 1;
    };
    const tapete = colores.tapete;
    if (tapete) dibujarCuadricula(ctx, dims, layout, tapete);
    const W = config.widthM * scale;
    const H = config.heightM * scale;

    for (let si = 0; si < n; si++) {
      const o = layout.origen(si);
      const sx = toX(o.x);
      const sy = toY(o.y);
      // Lo que no se ve no se dibuja (con muchas planchas y mucho zoom).
      if (sx > dims.w || sy > dims.h || sx + W < 0 || sy + H + 40 < 0) continue;
      ctx.fillStyle = colores.sheetBg;
      ctx.fillRect(sx, sy, W, H);
      ctx.strokeStyle = colores.sheetStroke;
      ctx.lineWidth = 1.5;
      if (!tapete) ctx.setLineDash([6, 4]);
      ctx.strokeRect(sx, sy, W, H);
      ctx.setLineDash([]);

      // Rótulo arriba de la plancha, en el lugar que la grilla le reserva.
      const rot = rotulos[si];
      const lugar = grilla.rotuloM * scale;
      const fs = Math.max(10, Math.min(15, lugar * 0.6));
      ctx.font = `600 ${fs}px ${fuente}`;
      ctx.textBaseline = "bottom";
      const texto =
        ctx.measureText(rot.texto).width <= W ? rot.texto : ctx.measureText(rot.corto).width <= W ? rot.corto : rot.minimo;
      ctx.fillStyle = colores.labelText;
      ctx.textAlign = "left";
      ctx.fillText(texto, sx, sy - Math.max(3, lugar * 0.2));

      for (const placed of sheets[si].panels) {
        const pw = placed.effectiveW;
        const ph = placed.effectiveH;
        // Esquina de arriba a la izquierda, y cualquier punto de la plancha, ya en el lienzo.
        const { x: px, y: py } = enElLienzo(o, { x: placed.x, y: placed.y + ph });
        const en = (p: { x: number; y: number }) => {
          const q = enElLienzo(o, p);
          return [toX(q.x), toY(q.y)] as const;
        };
        const isMark = placed.panel.isMark === true;
        const trazos = trazosDePieza(placed, o);
        const relleno = tapete ? rellenoDe(placed) : null;
        const contornos = relleno?.contornos;
        ctx.fillStyle = tapete ? tapete.pieza : rot.color + "18";
        if (contornos) {
          ctx.beginPath();
          for (const c of contornos) {
            c.forEach((p, i) => (i === 0 ? ctx.moveTo(...en(p)) : ctx.lineTo(...en(p))));
            ctx.closePath();
          }
          ctx.fill("evenodd");
        } else {
          ctx.fillRect(toX(px), toY(py), pw * scale, ph * scale);
        }

        const col = {
          corte: colores.flexStroke,
          pieza: tapete ? tapete.linea : rot.color,
          flex: colores.flexStroke,
          omitir: colores.omitir,
        };
        ctx.lineJoin = "round";
        const antes = placed.panel.groupId != null ? anteriores?.get(placed.panel.groupId) : undefined;
        if (antes) {
          ctx.strokeStyle = "#94a3b8";
          ctx.globalAlpha = 0.8;
          ctx.lineWidth = 2.5;
          for (const t of trazosDePieza({ ...placed, panel: antes }, o)) linea(t.a, t.b);
          ctx.globalAlpha = 1;
        }
        // Halos debajo: lo elegido y lo señalado en la lista (celeste).
        for (const t of trazos) {
          const elegida = esDeLosElegidos(placed, t, claves);
          const enLista = !!resaltarLista && esDeLosElegidos(placed, t, resaltarLista);
          if (!elegida && !enLista) continue;
          resaltar(t.a, t.b, enLista && !elegida ? COLOR_RESALTE : colores.seleccion, 7, 0.6);
        }
        for (const t of trazos) {
          const estilo = estiloDeTrazo(t, col, isMark);
          const elegida = esDeLosElegidos(placed, t, claves);
          ctx.strokeStyle = estilo.color;
          ctx.lineWidth = elegida ? estilo.ancho + 0.75 : estilo.ancho;
          ctx.setLineDash(estilo.punteado ? [4, 3] : []);
          linea(t.a, t.b);
        }
        ctx.setLineDash([]);

        for (const b of bordesDePieza(placed, o)) {
          const esElegido = !!bordeElegido && bordeElegido.panelId === b.panelId && bordeElegido.indice === b.indice;
          if (!esElegido && b.borde.moverM === 0) continue;
          resaltar(b.a, b.b, esElegido && !b.borde.editable ? "#94a3b8" : COLOR_EDICION, esElegido ? 6 : 2.5, esElegido ? 0.6 : 0.9);
        }

        // Nombre de la pieza: aparece al acercarse si no entra.
        const fsP = Math.max(9, Math.min(0.008 * scale, Math.min(pw, ph) * scale * 0.7, 28));
        ctx.font = `600 ${fsP}px ${fuente}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const editada = editadas?.has(placed.panel.id) === true;
        ctx.fillStyle = tapete ? tapete.linea : editada ? COLOR_EDICION : rot.color;
        const nombre = editada ? `${placed.panel.id}*` : placed.panel.id;
        if (ctx.measureText(nombre).width <= pw * scale * 0.9 && fsP <= ph * scale * 0.9) {
          if (relleno) ctx.fillText(nombre, ...en(relleno.nombre));
          else ctx.fillText(nombre, toX(px + pw / 2), toY(py + ph / 2));
        }
      }
    }

    // La pieza buscada, con un recuadro celeste.
    if (cajaEncontrada) {
      const c = cajaEncontrada;
      ctx.strokeStyle = COLOR_RESALTE;
      ctx.lineWidth = 3;
      ctx.strokeRect(toX(c.minX) - 8, toY(c.minY) - 8, (c.maxX - c.minX) * scale + 16, (c.maxY - c.minY) * scale + 16);
    }

    // B12: las piezas recién editadas, con un recuadro ámbar.
    for (const c of enfocadas) {
      const m = 6;
      ctx.strokeStyle = "#f59e0b";
      ctx.lineWidth = 2.5;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(toX(c.minX) - m, toY(c.minY) - m, (c.maxX - c.minX) * scale + 2 * m, (c.maxY - c.minY) * scale + 2 * m);
      ctx.setLineDash([]);
    }

    // Editando: el borde que se elegiría con un toque.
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
          linea(b.a, b.b);
          ctx.globalAlpha = 1;
          ctx.lineCap = "butt";
        }
      });
    }

    // §6.12: errores del instructivo, en magenta, con un ancho mínimo en pantalla.
    const tramos = tramosDeErrores(sheets, layout, errores ?? new Map());
    tramosRef.current = tramos;
    ctx.lineCap = "round";
    for (const t of tramos) {
      const cara = t.error.tipoDeTramo === "cara";
      const largoPx = Math.hypot(t.b.x - t.a.x, t.b.y - t.a.y) * scale;
      const abierto = errorAbierto?.clave === t.error.clave;
      const ancho = abierto ? 5 : 3.5;
      // Una cara punteada va sobre su borde oscuro continuo: se lee igual sobre la placa.
      if (tapete && largoPx >= 3) resaltar(t.a, t.b, tapete.linea, ancho, 1);
      ctx.strokeStyle = tapete ? "#ff4fd0" : COLOR_ERROR_PLANCHA;
      ctx.globalAlpha = tapete ? 1 : 0.9;
      ctx.lineWidth = ancho;
      ctx.setLineDash(cara ? [5, 4] : []);
      ctx.beginPath();
      if (largoPx < 3) {
        ctx.setLineDash([]);
        ctx.arc(toX((t.a.x + t.b.x) / 2), toY((t.a.y + t.b.y) / 2), abierto ? 6 : 4, 0, Math.PI * 2);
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
      resaltar(t.a, t.b, tapete ? "#ffe100" : "#f59e0b", 5, 0.85);
    }
    ctx.globalAlpha = 1;
    ctx.lineCap = "butt";
  }, [sheets, rotulos, n, config, colores, dims, layout, grilla, claves, resaltarLista, errores, errorAbierto, anteriores, bordeElegido, editadas, resaltados, enfocadas, editando, bordeBajo, cajaEncontrada]);

  // ---- La ficha, al lado de lo elegido ---------------------------------------
  const ancla = useMemo((): Caja | null => {
    let c: Caja | null = null;
    if (seleccion.length > 0) c = cajaDeElegidos(sheets, layout, claves);
    if (!c && bordeElegido) {
      sheets.forEach((sh, si) => {
        for (const pl of sh.panels) {
          if (pl.panel.id !== bordeElegido.panelId) continue;
          const b = bordesDePieza(pl, layout.origen(si))[bordeElegido.indice];
          if (b) c = { minX: Math.min(b.a.x, b.b.x), minY: Math.min(b.a.y, b.b.y), maxX: Math.max(b.a.x, b.b.x), maxY: Math.max(b.a.y, b.b.y) };
        }
      });
    }
    if (!c && errorAbierto) {
      const ts = tramosDeErrores(sheets, layout, errores ?? new Map()).filter((t) => t.error.clave === errorAbierto.clave);
      c = unirCajas(ts.map((t) => ({ minX: Math.min(t.a.x, t.b.x), minY: Math.min(t.a.y, t.b.y), maxX: Math.max(t.a.x, t.b.x), maxY: Math.max(t.a.y, t.b.y) })));
    }
    return c ? cajaEnPantalla(v, c) : null;
  }, [seleccion.length, sheets, layout, claves, bordeElegido, errorAbierto, errores, v]);
  const fichaRef = useRef<HTMLDivElement>(null);
  const [tamFicha, setTamFicha] = useState({ w: 320, h: 200 });
  useLayoutEffect(() => {
    const el = fichaRef.current;
    if (!el) return;
    const w = el.offsetWidth || 320;
    const h = el.offsetHeight || 200;
    if (Math.abs(w - tamFicha.w) > 1 || Math.abs(h - tamFicha.h) > 1) setTamFicha({ w, h });
  });
  const arribaFicha = barra ? 56 : 12;
  const lugar = ficha ? lugarDeFicha(ancla, tamFicha, dims, 12, arribaFicha) : null;
  // Celular: la ficha es una hoja abajo. Si tapa lo elegido, el dibujo sube
  // (una vez por selección, no a cada movimiento).
  const abajo = !!ficha && lugar === null;
  const firmaSel = `${[...claves].join(",")}|${bordeElegido?.panelId ?? ""}:${bordeElegido?.indice ?? ""}|${errorAbierto?.clave ?? ""}`;
  useEffect(() => {
    if (!abajo || !ancla) return;
    const libre = dims.h - tamFicha.h - 16;
    if (ancla.maxY <= libre && ancla.minY >= 0) return;
    const centro = (ancla.minY + ancla.maxY) / 2;
    const cv = estado.current.v;
    setVista({ ...cv, offsetY: cv.offsetY + (Math.max(libre, 40) / 2 - centro) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abajo, firmaSel, tamFicha.h]);

  const zoomPct = Math.round((v.scale / ajuste.scale) * 100);
  const enAjuste = vista === null;
  const cursor = moviendo
    ? "cursor-grabbing"
    : editando && herramienta === "seleccionar"
      ? "cursor-crosshair"
      : hover || (editando && bordeBajo)
        ? "cursor-pointer"
        : "cursor-grab";

  return (
    <div ref={raizRef} className="relative h-full w-full overflow-hidden bg-base-200/50" data-testid="visor-planchas">
      <div
        ref={boxRef}
        className={`absolute inset-0 select-none ${cursor}`}
        style={{ touchAction: "none" }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onPointerEnter={() => {
          sobreElVisor.current = true;
        }}
        onPointerLeave={() => {
          sobreElVisor.current = false;
          setHover(null);
          setBordeBajo(null);
        }}
        onDoubleClick={onDoubleClick}
        onAuxClick={(e) => e.preventDefault()}
        onContextMenu={(e) => {
          if (gesto.current.tipo !== "nada") e.preventDefault();
        }}
      >
        <canvas ref={canvasRef} className="block h-full w-full" />
      </div>

      {cajaArrastre && (
        <div
          className="pointer-events-none absolute border-2 border-dashed border-amber-500 bg-amber-500/10"
          style={{
            left: cajaArrastre.minX,
            top: cajaArrastre.minY,
            width: cajaArrastre.maxX - cajaArrastre.minX,
            height: cajaArrastre.maxY - cajaArrastre.minY,
          }}
        />
      )}

      {hover && (
        <div
          className="pointer-events-none absolute z-10 max-w-xs rounded-lg border border-fuchsia-500/50 bg-base-100/95 px-2.5 py-1.5 text-xs leading-snug shadow-lg"
          style={{ left: Math.max(4, Math.min(hover.x + 12, dims.w - 260)), top: Math.min(hover.y + 12, dims.h - 60) }}
        >
          <b className="font-semibold">{hover.tramo.error.pieza}</b>: {hover.tramo.error.texto}
          {!editando && hover.tramo.error.nudo != null && (
            <span className="block text-base-content/50">Tocá para ver cómo se arregla.</span>
          )}
        </div>
      )}

      {/* La barra y el aviso del último cambio comparten la franja de arriba
          (el aviso a la derecha de la barra si entra): tapan lo menos posible. */}
      {(barra || aviso) && (
        <div className="pointer-events-none absolute inset-x-2 z-20 flex flex-wrap items-start gap-2" style={{ top: colores.tapete ? 28 : 8 }}>
          {barra && (
            <div ref={barraRef} className="pointer-events-auto max-w-full">
              {barra}
            </div>
          )}
          {aviso && (
            <div ref={avisoRef} className="pointer-events-auto w-[min(36rem,100%)]">
              {aviso}
            </div>
          )}
        </div>
      )}
      {ocupado && (
        <div className="pointer-events-none absolute left-1/2 top-1/2 z-30 flex -translate-x-1/2 -translate-y-1/2 items-center gap-2 rounded-full border border-base-300 bg-base-100/95 px-4 py-2 text-sm font-medium shadow-lg">
          <span className="loading loading-spinner loading-sm text-primary" />
          Recalculando planchas…
        </div>
      )}

      {ficha && (
        <div
          ref={fichaRef}
          className={
            lugar
              ? "absolute z-30 w-80 overflow-y-auto rounded-xl border bg-base-100 shadow-2xl"
              : "absolute inset-x-2 bottom-2 z-30 overflow-y-auto rounded-xl border bg-base-100 shadow-2xl"
          }
          style={lugar ? { left: lugar.left, top: lugar.top, maxHeight: dims.h - arribaFicha - 12 } : { maxHeight: "45%" }}
        >
          {ficha}
        </div>
      )}

      {/* Índice de planchas: saltar a una. */}
      {n > 0 && (
        <div ref={indiceRef} data-tour="planchas-buscar" className="absolute bottom-2 left-2 z-10 flex max-w-[calc(100%-12rem)] flex-wrap items-center gap-1 rounded-lg border border-base-300/60 bg-base-100/90 p-1 text-[11px] shadow-md backdrop-blur-sm">
          <form
            className="flex items-center gap-1"
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              buscar(busqueda);
            }}
          >
            <input
              className={`input input-bordered input-xs w-24 bg-base-100 [@media(pointer:coarse)]:h-9 ${noEsta ? "input-error" : ""}`}
              list="piezas-del-visor"
              placeholder="Buscar pieza"
              aria-label="Buscar pieza"
              title="Escribí el nombre (por ejemplo A20) y Enter: la encuadra y la marca en celeste"
              value={busqueda}
              onChange={(e) => {
                setBusqueda(e.target.value);
                setNoEsta(false);
                // Al elegir de la lista se busca enseguida.
                if (nombres.includes(e.target.value)) buscar(e.target.value);
              }}
            />
            <datalist id="piezas-del-visor">
              {nombres.map((x) => (
                <option key={x} value={x} />
              ))}
            </datalist>
            {noEsta && <span className="text-error">{noEsta}</span>}
          </form>
          {n > 1 && <span className="mx-0.5 hidden h-4 w-px bg-base-300 sm:block" />}
          {n > 1 && (
            <select
              className="select select-bordered select-xs bg-base-100 sm:hidden [@media(pointer:coarse)]:h-9"
              aria-label="Ir a una plancha"
              value=""
              onChange={(e) => e.target.value !== "" && encuadrarPlancha(Number(e.target.value))}
            >
              <option value="">Ir a…</option>
              {rotulos.map((r, i) => (
                <option key={i} value={i}>
                  {r.corto}
                </option>
              ))}
            </select>
          )}
          {n > 1 && secciones.map((s, k) => {
            const desde = secciones.slice(0, k).reduce((a, x) => a + x.sheets.length, 0);
            if (s.sheets.length === 0) return null;
            return (
              <span key={k} className="hidden flex-wrap items-center gap-0.5 sm:flex">
                <span className="px-1 font-medium" style={{ color: s.color }}>{s.nombre ?? "Planchas"}</span>
                {s.sheets.map((_, i) => (
                  <button
                    key={i}
                    type="button"
                    className="btn btn-ghost btn-xs h-6 min-h-6 w-6 px-0 tabular-nums [@media(pointer:coarse)]:h-9 [@media(pointer:coarse)]:min-h-9 [@media(pointer:coarse)]:w-9"
                    onClick={() => encuadrarPlancha(desde + i)}
                    aria-label={`Ver ${s.nombre ? `${s.nombre.toLowerCase()}, ` : ""}plancha ${i + 1}`}
                    title={`Ver la plancha ${i + 1}`}
                  >
                    {i + 1}
                  </button>
                ))}
              </span>
            );
          })}
        </div>
      )}

      <div ref={zoomRef} className="absolute bottom-2 right-2 z-10 flex items-center gap-0.5 rounded-lg border border-base-300/60 bg-base-100/90 p-0.5 shadow-md backdrop-blur-sm">
        <button type="button" className="btn btn-ghost btn-xs px-1.5 [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:min-h-10 [@media(pointer:coarse)]:w-10" onClick={() => zoomCentro(1 / 1.4)} aria-label="Alejar" title="Alejar (−)">
          <Minus size={13} />
        </button>
        <span className="w-11 text-center text-[11px] font-mono tabular-nums text-base-content/60" data-testid="zoom">
          {zoomPct}%
        </span>
        <button type="button" className="btn btn-ghost btn-xs px-1.5 [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:min-h-10 [@media(pointer:coarse)]:w-10" onClick={() => zoomCentro(1.4)} aria-label="Acercar" title="Acercar (+)">
          <Plus size={13} />
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-xs gap-1 px-1.5 [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:min-h-10"
          onClick={() => fijar(null)}
          disabled={enAjuste}
          aria-label="Ver todo"
          title="Ver todas las planchas (tecla 0, o doble clic fuera de las planchas)"
        >
          <Maximize2 size={13} />
          <span className="hidden sm:inline">Ver todo</span>
        </button>
      </div>
    </div>
  );
}
