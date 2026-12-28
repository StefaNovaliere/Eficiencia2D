"use client";

import AvisoPlaca from "@/components/AvisoPlaca";
import { PLACA_POR_DEFECTO, parsePlaca, type PlacaMm } from "@/core/placa";
import { useCallback, useMemo, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { HelpCircle, PanelRightClose, PanelRightOpen, Trash2 } from "lucide-react";
import type { NestingPreviewData } from "@/core/pipeline";
import { DEFAULT_SHEET, type NestingPanel } from "@/core/sheet-nester";
import {
  agruparCambios,
  alternarEnSeleccion,
  cambiosDeOperacion,
  claveDeElegido,
  datosDeElegidos,
  dondeQuedo,
  elementosDelTipo,
  erroresPorEncuentro,
  medidaDeElemento,
  pluralDeTipo,
  sumarSeleccion,
  type BordeElegido,
  type ElegidoConDatos,
  type ElementoElegido,
} from "@/core/plancha-edicion";
import {
  MODOS_DE_CORTE,
  TAMANOS_COMUNES,
  esLaser,
  espesorMm,
  listaCorta,
  listaDeNombres,
  pendientesDelTrabajo,
  pocoUso,
  piezaMasGrande,
  conComaDecimal,
  piezasAfuera,
  planchaComunParaQueEntren,
  margenDe,
  type Pendientes,
  planchasPorTipo,
  resultadosDePlanchas,
  tamanoComun,
  textoMaterial,
  textoPiezaMasChica,
  textoPlanchas,
  textoTamano,
} from "@/core/planchas-corte";
import {
  COLOR_ERROR_PLANCHA,
  COLOR_MARCAR,
  ETIQUETA_OPERACION,
  OPERACIONES,
  decisionParaGuardar,
  nombreDeElemento,
  claseDe,
  explicacionDeElemento,
  type Operacion,
} from "@/core/operaciones";
import {
  piezasDeElegidos,
  lineasEliminables,
  queEliminar,
  type CambioDePiezas,
  type PiezaEliminada,
} from "@/core/eliminar-planchas";
import { comoSeUne, textoComoSeUne } from "@/core/como-se-une";
import { faltantesNuevos, PARTE_DEL_MODELO, type PiezaSacada } from "@/core/piezas-sacadas";
import { ranurasPorResolver, type RanuraQueFalla } from "@/core/ranuras-que-fallan";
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
import { useUIStore } from "@/stores/uiStore";
import { getNestingCanvasColors, useTheme } from "@/context/ThemeContext";
import type { PdfPageMode } from "@/context/ProjectContext";
import VisorPlanchas, { COLOR_EDICION, type Herramienta, type SeccionDePlanchas } from "./VisorPlanchas";
import { useRegisterFlowNav } from "@/hooks/useRegisterFlowNav";
import QuePaso from "@/components/QuePaso";
import { HECHO_SIN_CAMBIOS, queCambio, type OpcionesDeCambio, type QueCambio } from "@/core/que-cambio";
import ProbetaCard from "@/components/ProbetaCard";
import RenglonesPendientes, { colorVeredicto, nombresDeSacadas } from "@/components/RenglonesPendientes";
import { textoCobertura, textoPrecio, usePago } from "@/core/pago";

/** Un cambio de cortar / marcar / no sale para mandar al estado. */
export interface CambioDeOperacionPedido {
  grupo: number;
  elemento: string;
  /** `null`: vuelve a lo de siempre. */
  operacion: Operacion | null;
}

export interface NestingPreviewProps {
  nesting: NestingPreviewData;
  /** La placa que eligió el usuario: se avisa si las planchas son para otra. */
  placaMm?: PlacaMm;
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
  /**
   * Varias decisiones juntas (selección múltiple, deshacer un grupo): UN solo
   * pedido al backend y un solo recálculo. Sin esto, se llama a `onOperacion`
   * por cada una.
   */
  onOperaciones?: (cambios: CambioDeOperacionPedido[]) => void;
  /** Borra del proyecto las decisiones que el backend no pudo aplicar. */
  onQuitarIgnoradas?: () => void;
  /** Eliminar o recuperar piezas y líneas: un solo pedido y un solo recálculo. */
  onCambiarPiezas?: (cambio: CambioDePiezas) => void;
  /** Las piezas que el usuario eliminó, para poder recuperarlas. */
  eliminadas?: PiezaSacada[];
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
  /** El modelo no se pudo guardar en este navegador (`textoSinGuardar`). */
  sinGuardar?: string | null;
  /** Las ranuras por las que no se pudo generar la última vez: se marcan acá. */
  ranurasQueFallan?: RanuraQueFalla[];
}

const NINGUNA: PiezaSacada[] = [];

const PAPER_OPTIONS = ["A4", "A3", "A2", "A1"];

const SIN_RANURAS: RanuraQueFalla[] = [];

/** Saca de un texto los identificadores internos de elementos ("abertura@-2833,577" → "abertura"). */
export function sinIds(texto: string): string {
  return texto.replace(/\b([a-z_]+)@[-\d.,]+/gi, (_, tipo: string) => tipo.replace(/_/g, " ")).replace(/\s+/g, " ").trim();
}

/** Ya se le dijo dónde está la ayuda: el renglón que lo cuenta sale una sola vez. */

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
  incrustada = false,
}: {
  /** Dentro de la ficha de la selección: sin caja propia ni título. */
  incrustada?: boolean;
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
      className={incrustada ? "text-sm" : "w-80 rounded-xl border bg-base-100 p-4 shadow-xl text-sm"}
      style={incrustada ? undefined : { borderColor: COLOR_EDICION }}
      role={incrustada ? "group" : "dialog"}
      aria-label="Correr el borde"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          {!incrustada && <div className="text-xs text-base-content/50">Pieza {elegido.panelId}</div>}
          <div className={incrustada ? "text-xs text-base-content/70" : "font-semibold"}>
            {b.hueco ? "Borde de un vano" : "Borde"} de {fmtMm(largoMm)} mm
          </div>
        </div>
        {!incrustada && (
          <button className="btn btn-ghost btn-xs" aria-label="Cerrar" onClick={onCerrar}>
            ✕
          </button>
        )}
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
/** Una decisión pendiente de confirmar: sacar contornos deja piezas pegadas. */
type Confirmacion = { operacion: Operacion; datos: ElegidoConDatos[] };

/**
 * La ficha de lo elegido en la plancha: UNA sola, al lado de la selección.
 * Primero qué hace el láser con la línea (o las líneas); después, plegado,
 * correr ese borde (sólo con una línea).
 */
function FichaDeSeleccion({
  datos,
  bordeElegido,
  sheets,
  planchaDe,
  ocupado,
  onAplicar,
  onElegirMas,
  onDejarSolo,
  onCerrar,
  onEliminar,
  bordeFicha,
}: {
  datos: ElegidoConDatos[];
  bordeElegido: BordeElegido | null;
  sheets: SeccionDePlanchas["sheets"];
  /** Nombre de la plancha `i` de la lista completa ("Paredes · Plancha 2"). */
  planchaDe: (i: number) => string;
  ocupado: boolean;
  onAplicar: (datos: ElegidoConDatos[], op: Operacion) => void;
  onElegirMas: (mas: ElementoElegido[], reemplazar?: boolean) => void;
  onDejarSolo: (tipo: string) => void;
  onCerrar: () => void;
  onEliminar?: (piezas: PiezaEliminada[], lineas: ElegidoConDatos[]) => void;
  /** El contenido de "Correr este borde" (la ficha de borde incrustada). */
  bordeFicha: React.ReactNode;
}) {
  const [confirmar, setConfirmar] = useState<Confirmacion | null>(null);
  // Otra selección: lo pendiente de confirmar no vale más.
  const firma = datos.map((d) => claveDeElegido(d.sel)).join(",");
  useEffect(() => setConfirmar(null), [firma]);

  const uno = datos.length === 1 ? datos[0] : null;
  const sacables = piezasDeElegidos(datos);
  const lineas = lineasEliminables(datos);
  const piezas = [...new Set(datos.map((d) => d.pieza))];
  const tipos = [...new Set(datos.map((d) => claseDe(d.elemento)))];
  const porTipo = tipos.map((t) => ({ tipo: t, n: datos.filter((d) => claseDe(d.elemento) === t).length }));
  const permitidas = OPERACIONES.filter((op) => datos.some((d) => d.elemento.permitidas.includes(op)));
  const cuantasHacen = (op: Operacion) => datos.filter((d) => d.elemento.operacion === op).length;
  const aplicables = (op: Operacion) => datos.filter((d) => d.elemento.permitidas.includes(op));

  const elegir = (op: Operacion) => {
    const ds = aplicables(op).filter((d) => d.elemento.operacion !== op);
    if (ds.length === 0) return;
    if (op === "omitir" && ds.some((d) => d.elemento.tipo === "contorno")) {
      setConfirmar({ operacion: op, datos: ds });
      return;
    }
    onAplicar(ds, op);
  };

  // Atajos: más del mismo tipo, en la pieza, en la plancha y en toda la maqueta.
  const tipo = tipos.length === 1 ? tipos[0] : null;
  const atajos: Array<{ texto: string; mas: ElementoElegido[] }> = [];
  if (tipo) {
    const yaN = datos.length;
    const deLaPieza = piezas.length === 1 ? elementosDelTipo(sheets, tipo, { pieza: piezas[0] }) : [];
    const planchas = [...new Set(datos.map((d) => d.plancha))];
    const deLaPlancha = planchas.length === 1 ? elementosDelTipo(sheets, tipo, { plancha: planchas[0] }) : [];
    const deTodo = elementosDelTipo(sheets, tipo);
    const plural = pluralDeTipo(tipo, 2);
    const vistos = new Set<number>([yaN]);
    const sumar = (texto: string, mas: ElementoElegido[]) => {
      if (mas.length <= 1 || vistos.has(mas.length)) return;
      vistos.add(mas.length);
      atajos.push({ texto: `${texto} (${mas.length})`, mas });
    };
    sumar(`Todas las ${plural} de ${piezas[0]}`, deLaPieza);
    if (planchas.length === 1) sumar(`Todas las ${plural} de esta plancha`, deLaPlancha);
    sumar(`Todas las ${plural} de la maqueta`, deTodo);
  }
  const masculino = tipo === "contorno" || tipo === "corte_usuario" || tipo === "flex" || tipo === "hueco";
  const fixAtajo = (t: string) => (masculino ? t.replace("Todas las", "Todos los") : t);

  const titulo = uno
    ? nombreDeElemento(uno.elemento)
    : `${datos.length} líneas seleccionadas`;
  const medida = uno && uno.elemento.tipo !== "contorno" ? medidaDeElemento(sheets, uno.pieza, uno.elemento.id) : null;
  const fmt = (v: number) => v.toLocaleString("es-AR", { maximumFractionDigits: 1 });
  const detalle = uno
    ? `Pieza ${uno.pieza} · ${planchaDe(uno.plancha)}${medida ? ` · ${fmt(medida.anchoMm)} × ${fmt(medida.altoMm)} mm en la plancha` : ""}`
    : `${porTipo.map((t) => `${t.n} ${pluralDeTipo(t.tipo, t.n)}`).join(" · ")} · en ${piezas.length === 1 ? `la pieza ${piezas[0]}` : `${piezas.length} piezas`}`;

  return (
    <div className="p-3.5 text-sm" role="dialog" aria-label="Lo elegido en la plancha">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-semibold leading-snug">{datos.length > 0 ? titulo : bordeElegido?.borde.hueco ? "Borde de un vano" : "Borde"}</div>
          <div className="text-xs text-base-content/60">
            {datos.length > 0 ? detalle : bordeElegido ? `Pieza ${bordeElegido.panelId}` : ""}
          </div>
          {uno && explicacionDeElemento(uno.elemento) && (
            <div className="mt-0.5 text-xs text-base-content/60">{explicacionDeElemento(uno.elemento)}</div>
          )}
        </div>
        <button className="btn btn-ghost btn-xs" aria-label="Cerrar" title="Cerrar (Esc)" onClick={onCerrar}>
          ✕
        </button>
      </div>

      {datos.length > 0 && (
        <>
          <div className="mt-3 text-xs font-semibold text-base-content/80">
            ¿Qué hace el láser con {uno ? "esta línea" : "estas líneas"}?
          </div>
          <div className="mt-1.5 grid grid-cols-3 gap-1" role="radiogroup" aria-label="Qué hace el láser">
            {permitidas.map((op) => {
              const actual = uno ? uno.elemento.operacion === op : cuantasHacen(op) === datos.length;
              const n = aplicables(op).length;
              return (
                <button
                  key={op}
                  type="button"
                  role="radio"
                  aria-checked={actual}
                  disabled={ocupado}
                  className={`btn btn-sm h-auto min-h-9 [@media(pointer:coarse)]:min-h-12 flex-col gap-0 py-1 normal-case ${actual ? "btn-primary" : "btn-outline"}`}
                  onClick={() => elegir(op)}
                >
                  <span>{ETIQUETA_OPERACION[op]}</span>
                  {uno && uno.elemento.porDefecto === op && (
                    <span className="text-[10px] font-normal opacity-70">lo de siempre</span>
                  )}
                  {!uno && n < datos.length && (
                    <span className="text-[10px] font-normal opacity-70">a {n} de {datos.length}</span>
                  )}
                </button>
              );
            })}
          </div>
          {!uno && (
            <p className="mt-1.5 text-xs text-base-content/60">
              Ahora:{" "}
              {OPERACIONES.filter((op) => cuantasHacen(op) > 0)
                .map((op) => `${cuantasHacen(op)} ${ETIQUETA_OPERACION[op].toLowerCase()}`)
                .join(" · ")}
              . Se aplica a todas juntas, con un solo recálculo.
            </p>
          )}
          {uno?.elemento.aviso && (
            <p className="mt-2 rounded-lg bg-warning/15 px-2.5 py-1.5 text-xs">{uno.elemento.aviso}</p>
          )}
          {confirmar && (
            <div className="mt-2 rounded-lg bg-base-200 px-2.5 py-2 text-xs">
              <p>
                Sin el contorno, {uno ? `${uno.pieza} queda pegada` : "esas piezas quedan pegadas"} a la plancha y
                la maqueta no arma.
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                <button className="btn btn-xs btn-ghost border border-base-300 [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:min-h-10" onClick={() => setConfirmar(null)}>
                  Cancelar
                </button>
                <button
                  className="btn btn-xs btn-outline"
                  disabled={ocupado}
                  onClick={() => {
                    onAplicar(confirmar.datos, confirmar.operacion);
                    setConfirmar(null);
                  }}
                >
                  Que no salga igual
                </button>
                {uno && uno.elemento.tipo === "contorno" && onEliminar && uno.sel.groupId != null && (
                  <button
                    className="btn btn-xs btn-outline"
                    disabled={ocupado}
                    onClick={() => {
                      onEliminar(piezasDeElegidos([uno]), []);
                    }}
                  >
                    Eliminar {uno.pieza}
                  </button>
                )}
              </div>
            </div>
          )}

          {onEliminar && (sacables.length > 0 || lineas.length > 0) && (
            <div className="mt-3 flex flex-wrap gap-1.5 border-t border-base-300 pt-2">
              {lineas.length > 0 && (
                <button
                  type="button"
                  className="btn btn-xs btn-outline btn-error [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:min-h-10"
                  disabled={ocupado}
                  onClick={() => onEliminar([], lineas)}
                >
                  <Trash2 size={12} /> {lineas.length === 1 ? "Eliminar la línea" : `Eliminar ${lineas.length} líneas`}
                </button>
              )}
              {sacables.length > 0 && (
                <button
                  type="button"
                  className="btn btn-xs btn-outline btn-error [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:min-h-10"
                  disabled={ocupado}
                  onClick={() => onEliminar(sacables, [])}
                >
                  <Trash2 size={12} />{" "}
                  {sacables.length === 1 ? `Eliminar la pieza ${sacables[0].nombre}` : `Eliminar ${sacables.length} piezas`}
                </button>
              )}
            </div>
          )}

          {(atajos.length > 0 || tipos.length > 1) && (
            <div className="mt-3 border-t border-base-300 pt-2">
              <div className="text-[11px] font-medium text-base-content/55">Elegir de una vez</div>
              <div className="mt-1 flex flex-col items-start gap-0.5">
                {atajos.map((a) => (
                  <button
                    key={a.texto}
                    type="button"
                    className="link link-primary text-left text-xs no-underline hover:underline"
                    onClick={() => onElegirMas(a.mas)}
                  >
                    {fixAtajo(a.texto)}
                  </button>
                ))}
                {tipos.length > 1 &&
                  porTipo.map((t) => (
                    <button
                      key={t.tipo}
                      type="button"
                      className="link link-primary text-left text-xs no-underline hover:underline"
                      onClick={() => onDejarSolo(t.tipo)}
                    >
                      Dejar sólo {t.tipo === "contorno" || t.tipo === "corte_usuario" || t.tipo === "flex" ? "los" : "las"}{" "}
                      {pluralDeTipo(t.tipo, t.n)} ({t.n})
                    </button>
                  ))}
              </div>
              <p className="mt-1 text-[11px] text-base-content/45 [@media(pointer:coarse)]:hidden">
                Shift+clic suma o quita una línea. Con «Seleccionar» (o Shift+arrastre) elegís todo lo que toca un
                recuadro.
              </p>
            </div>
          )}
        </>
      )}

      {bordeElegido && datos.length <= 1 && (
        <details className="mt-3 border-t border-base-300 pt-2" open={datos.length === 0}>
          <summary className="cursor-pointer text-xs font-medium text-base-content/70">Correr este borde</summary>
          <div className="mt-2">{bordeFicha}</div>
        </details>
      )}
    </div>
  );
}

export default function NestingPreview({
  nesting,
  placaMm,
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
  onOperaciones,
  onQuitarIgnoradas,
  onCambiarPiezas,
  eliminadas = NINGUNA,
  onAbrirError,
  onCorregirBorde,
  onQuitarCorreccion,
  onEditarBorde,
  onQuitarEdicion,
  onAbrirInstructivo,
  onAbrirNudo,
  confirmando = false,
  sinGuardar = null,
  ranurasQueFallan = SIN_RANURAS,
}: NestingPreviewProps) {
  const [sinGuardarVisto, setSinGuardarVisto] = useState(false);
  const { theme } = useTheme();
  const canvasColors = useMemo(() => getNestingCanvasColors(theme), [theme]);

  // §6.11: editar las planchas. Sólo si el backend manda los elementos.
  const [editando, setEditando] = useState(false);
  const [herramienta, setHerramienta] = useState<Herramienta>("mover");
  const [seleccion, setSeleccion] = useState<ElementoElegido[]>([]);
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
  const limpiarSeleccion = useCallback(() => {
    setSeleccion([]);
    elegirBorde(null);
  }, [elegirBorde]);
  // Con un reporte nuevo los bordes de la plancha son otros: la elección se suelta.
  useEffect(() => setBordeElegido(null), [nesting.wallNesting, nesting.floorNesting]);

  // Todas las planchas, en el orden del visor (paredes y después pisos).
  const todasLasPlanchas = useMemo(
    () => resultadosDePlanchas(nesting).flatMap((r) => r.sheets),
    [nesting],
  );
  const porResolver = useMemo(
    () => (onOperacion ? ranurasPorResolver(todasLasPlanchas, ranurasQueFallan) : []),
    [onOperacion, todasLasPlanchas, ranurasQueFallan],
  );
  // La selección sobrevive a un recálculo (los elementos tienen id estable):
  // así se ve cómo quedaron. Lo que ya no existe se descarta.
  const datosSeleccion = useMemo(
    () => (conElementos ? datosDeElegidos(todasLasPlanchas, seleccion) : []),
    [conElementos, todasLasPlanchas, seleccion],
  );
  const planchaDe = useCallback(
    (i: number) => {
      const nP = nesting.wallNesting.sheets.length;
      if (combineSheets) return `Plancha ${i + 1}`;
      const nF = nesting.floorNesting.sheets.length;
      if (i < nP) return `Paredes · Plancha ${i + 1}`;
      return i < nP + nF ? `Pisos · Plancha ${i - nP + 1}` : `Escaleras · Plancha ${i - nP - nF + 1}`;
    },
    [nesting.wallNesting.sheets.length, nesting.floorNesting.sheets.length, combineSheets],
  );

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
  // llegar el nesting nuevo se marque la pieza y se diga cómo quedó.
  type Cambio = {
    grupo: number;
    /** Todas las piezas tocadas (selección múltiple). */
    grupos?: number[];
    pieza: string;
    etiqueta: string;
    ediciones?: EdicionDeBorde[];
    deshacer?: () => void;
    /** Para contar qué pasó: si sacó piezas, qué lugar quiso arreglar. */
    comparar?: OpcionesDeCambio;
  };
  const [cambioEnCurso, setCambioEnCurso] = useState<(Cambio & { nesting: NestingPreviewData }) | null>(null);
  const [ultimoCambio, setUltimoCambio] = useState<
    (Cambio & {
      resultado: QueCambio;
      plancha: { seccion: string; numero: number } | null;
      /** Sacó piezas y ahora falta algo que antes no: es por eso, no por un error del modelo. */
      faltaPorSacar: boolean;
    }) | null
  >(null);
  const [enfoque, setEnfoque] = useState<{ grupos: number[]; seq: number } | null>(null);
  useEffect(() => {
    if (!cambioEnCurso || nesting === cambioEnCurso.nesting) return;
    const { nesting: previo, ...cambio } = cambioEnCurso;
    const varias = (cambio.grupos?.length ?? 1) > 1;
    const enParedes = dondeQuedo(nesting.wallNesting.sheets, cambio.grupo);
    const enPisos = enParedes ? null : dondeQuedo(nesting.floorNesting.sheets, cambio.grupo);
    setUltimoCambio({
      ...cambio,
      resultado: queCambio(previo.verificacion, nesting.verificacion, {
        ...cambio.comparar,
        aberturas: { antes: previo.aberturasCerradas, despues: nesting.aberturasCerradas },
      }),
      faltaPorSacar: Boolean(cambio.comparar?.saco) && faltantesNuevos(previo.verificacion, nesting.verificacion).length > 0,
      plancha: varias
        ? null
        : enParedes
          ? { seccion: combineSheets ? "" : "de paredes", numero: enParedes.plancha + 1 }
          : enPisos
            ? { seccion: "de pisos", numero: enPisos.plancha + 1 }
            : null,
    });
    setEnfoque((e) => ({ grupos: cambio.grupos ?? [cambio.grupo], seq: (e?.seq ?? 0) + 1 }));
    setCambioEnCurso(null);
  }, [nesting, cambioEnCurso, combineSheets]);
  const empezarCambio = (c: Cambio) => {
    setUltimoCambio(null);
    setCambioEnCurso({ ...c, nesting });
  };

  /** Manda varias decisiones en un solo pedido (o de a una, si no hay cómo). */
  const mandarOperaciones = (cambios: CambioDeOperacionPedido[]) => {
    if (cambios.length === 0) return;
    if (onOperaciones) onOperaciones(cambios);
    else for (const c of cambios) onOperacion?.(c.grupo, c.elemento, c.operacion);
  };

  const editarBordes = (ediciones: EdicionDeBorde[], etiqueta?: string) => {
    const lugar = nudoAbierto?.grupos;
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
        comparar: { lugar },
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
    const lugar = nudoAbierto?.grupos;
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
        comparar: { lugar },
        deshacer: onQuitarCorreccion
          ? () => {
              for (const c of correcciones) onQuitarCorreccion({ grupo: c.grupo, contra: c.contra });
            }
          : undefined,
      });
    }
    onCorregirBorde?.(correcciones);
  };

  /** Cortar / marcar / no sale a una o muchas líneas: un pedido, un recálculo. */
  const aplicarOperacion = (datos: ElegidoConDatos[], nueva: Operacion) => {
    const ds = datos.filter((d) => d.sel.groupId != null && d.elemento.operacion !== nueva && d.elemento.permitidas.includes(nueva));
    if (ds.length === 0) return;
    const cambios = ds.map((d) => ({ grupo: d.sel.groupId!, elemento: d.elemento.id, operacion: decisionParaGuardar(d.elemento, nueva) }));
    const previos = ds.map((d) => ({ grupo: d.sel.groupId!, elemento: d.elemento.id, operacion: decisionParaGuardar(d.elemento, d.elemento.operacion) }));
    const piezas = [...new Set(ds.map((d) => d.pieza))];
    const tipos = [...new Set(ds.map((d) => claseDe(d.elemento)))];
    const que =
      ds.length === 1
        ? `${ds[0].pieza} · ${nombreDeElemento(ds[0].elemento)}`
        : `${piezas.length === 1 ? `${piezas[0]} · ` : ""}${ds.length} ${tipos.length === 1 ? pluralDeTipo(tipos[0], ds.length) : "líneas"}${piezas.length > 1 ? ` en ${piezas.length} piezas` : ""}`;
    empezarCambio({
      grupo: cambios[0].grupo,
      grupos: [...new Set(cambios.map((c) => c.grupo))],
      pieza: piezas.length === 1 ? piezas[0] : listaDeNombres(piezas),
      etiqueta: `${que}: ${ETIQUETA_OPERACION[nueva]}`,
      comparar: { siNada: HECHO_SIN_CAMBIOS },
      deshacer: onOperacion || onOperaciones ? () => mandarOperaciones(previos) : undefined,
    });
    mandarOperaciones(cambios);
  };

  /** Saca piezas (descarte) y líneas (no sale): un pedido, y se puede deshacer. */
  const eliminar = (piezas: PiezaEliminada[], lineas: ElegidoConDatos[]) => {
    if (!onCambiarPiezas || isRecomputing || (piezas.length === 0 && lineas.length === 0)) return;
    const operaciones = lineas.map((d) => ({
      grupo: d.sel.groupId!,
      elemento: d.elemento.id,
      operacion: decisionParaGuardar(d.elemento, "omitir"),
    }));
    const antes = lineas.map((d) => ({
      grupo: d.sel.groupId!,
      elemento: d.elemento.id,
      operacion: decisionParaGuardar(d.elemento, d.elemento.operacion),
    }));
    const nombres = [...new Set([...piezas.map((p) => p.nombre), ...lineas.map((d) => d.pieza)])];
    const que = [
      piezas.length === 1 ? `la pieza ${piezas[0].nombre}` : piezas.length > 1 ? `${piezas.length} piezas` : "",
      lineas.length === 1 ? `una línea de ${lineas[0].pieza}` : lineas.length > 1 ? `${lineas.length} líneas` : "",
    ].filter(Boolean);
    const grupos = [...new Set([...piezas.map((p) => p.grupo), ...operaciones.map((o) => o.grupo)])];
    empezarCambio({
      grupo: grupos[0],
      grupos,
      pieza: listaDeNombres(nombres),
      etiqueta: `Eliminar ${que.join(" y ")}`,
      comparar: { saco: piezas.length > 0, siNada: HECHO_SIN_CAMBIOS },
      deshacer: () => onCambiarPiezas({ restaurar: piezas.map((p) => p.grupo), operaciones: antes }),
    });
    limpiarSeleccion();
    // La ayuda tapa el panel donde queda la lista para recuperarlas.
    setAyuda(false);
    onCambiarPiezas({ eliminar: piezas, operaciones });
  };
  const recuperar = (piezas: PiezaEliminada[]) => {
    if (!onCambiarPiezas || piezas.length === 0) return;
    empezarCambio({
      grupo: piezas[0].grupo,
      grupos: piezas.map((p) => p.grupo),
      pieza: listaCorta([...new Set(piezas.map((p) => p.nombre))]),
      etiqueta: piezas.length === 1 ? `Recuperar ${piezas[0].nombre}` : `Recuperar ${piezas.length} piezas`,
      deshacer: () => onCambiarPiezas({ eliminar: piezas }),
    });
    onCambiarPiezas({ restaurar: piezas.map((p) => p.grupo) });
  };
  // Supr o Retroceso, editando y con algo elegido (nunca escribiendo en un campo).
  const alSuprimir = useRef<() => void>(() => {});
  alSuprimir.current = () => {
    if (!editando || datosSeleccion.length === 0) return;
    const { piezas, lineas } = queEliminar(datosSeleccion);
    eliminar(piezas, lineas);
  };
  useEffect(() => {
    const abajo = (e: KeyboardEvent) => {
      if ((e.key !== "Delete" && e.key !== "Backspace") || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest?.("input, textarea, select, [contenteditable='true']")) return;
      alSuprimir.current();
    };
    window.addEventListener("keydown", abajo);
    return () => window.removeEventListener("keydown", abajo);
  }, []);

  // Tocar en el lienzo (editando).
  const onTocar = (e: ElementoElegido | null, b: BordeElegido | null, sumar: boolean) => {
    if (sumar) {
      if (e) setSeleccion((s) => alternarEnSeleccion(s, e));
      elegirBorde(null);
      return;
    }
    setSeleccion(e ? [e] : []);
    elegirBorde(b);
  };
  const onRecuadro = (els: ElementoElegido[], sumar: boolean) => {
    setSeleccion((s) => (sumar ? sumarSeleccion(s, els) : els));
    elegirBorde(null);
  };

  // §6.12: los errores del instructivo, por pieza.
  const errores = useMemo(() => erroresEnPlancha(nesting.verificacion ?? null), [nesting.verificacion]);
  // Acá sólo los que se ven en el dibujo: de los que no se pudieron ubicar en ninguna de sus
  // piezas no hay nada que mirar en la plancha, y ya están en la revisión y en el control final.
  const encuentros = useMemo(
    () => erroresPorEncuentro([...errores.values()].flat()).filter((enc) => enc.lados.some((l) => l.tramos.length > 0)),
    [errores],
  );
  const listaDeErrores = useMemo(() => encuentros.flatMap((enc) => enc.lados), [encuentros]);
  const enMagenta = new Set(listaDeErrores.filter((e) => e.tramos.length > 0).map((e) => e.pieza)).size;
  /** «Con problema» sólo si alguno impide armar: si no, contradice al veredicto de arriba. */
  const deLosEncuentros = listaDeErrores.some((e) => e.estado === "no_arma") ? "con problema" : "para mirar";
  const ignoradas = nesting.operacionesIgnoradas ?? [];
  // Los textos nunca muestran identificadores internos ("abertura@-2833,577").
  const textoDeIgnorada = (x: (typeof ignoradas)[number]): string => {
    const pieza = Number.isFinite(x.groupId) ? piezaPorGrupo(x.groupId)?.id : undefined;
    const tipo = x.elemento.split("@")[0];
    const nombre = pluralDeTipo(tipo, 1);
    const art = tipo === "contorno" || tipo === "corte_usuario" || tipo === "flex" ? "El" : "La";
    const op = (ETIQUETA_OPERACION as Record<string, string>)[x.operacion]?.toLowerCase() ?? x.operacion;
    const deQuien = pieza ? ` de ${pieza}` : "";
    if (x.motivo === "no_existe") {
      return `${art} ${nombre}${deQuien} que habías pasado a «${op}» cambió de lugar con una edición: volvé a elegirl${art === "El" ? "o" : "a"} y a pasarl${art === "El" ? "o" : "a"} a «${op}».`;
    }
    if (x.motivo === "sin_pieza") return `${art} ${nombre} que habías pasado a «${op}» es de una pieza que ya no sale.`;
    return sinIds(x.mensaje) || `Una decisión${deQuien} («${op}») ya no se puede aplicar.`;
  };
  const textosIgnoradas = [...new Set(ignoradas.map(textoDeIgnorada))];
  // Un aviso que repite lo mismo que una decisión ignorada no se muestra dos veces.
  const avisos = (nesting.avisosDeOperaciones ?? []).filter(
    (a, i, arr) =>
      !ignoradas.some((x) => x.groupId === a.groupId && x.elemento === a.elemento) &&
      arr.findIndex((b) => b.groupId === a.groupId && sinIds(b.mensaje) === sinIds(a.mensaje)) === i,
  );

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

  // E5: la ayuda no se abre sola (tapaba los datos y los errores): está en el «?».
  const [ayuda, setAyuda] = useState(false);
  const cerrarAyuda = () => setAyuda(false);
  // El recorrido explica lo mismo: la ayuda no se le encima ni aparece al terminar.
  const recorriendo = useUIStore((s) => s.recorrido?.fase === "andando");
  useEffect(() => {
    if (recorriendo) cerrarAyuda();
  }, [recorriendo, ayuda]);
  const [panelAbierto, setPanelAbierto] = useState(true);
  // Pantallas bajas (celular de costado) o angostas: los controles se pliegan
  // en una franja de una línea y se abren con «Opciones», encima del dibujo.
  const [compacto, setCompacto] = useState(false);
  /** Se maneja con el dedo: la ayuda no habla de rueda ni de teclas. */
  const [tactil, setTactil] = useState(false);
  const [opcionesAbiertas, setOpcionesAbiertas] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(max-height: 599px), (max-width: 767px)");
    const costado = window.matchMedia("(max-height: 599px) and (min-width: 768px)");
    const dedo = window.matchMedia("(pointer: coarse), (max-width: 767px)");
    const ver = () => {
      setCompacto(mq.matches);
      setTactil(dedo.matches);
      // De costado no hay lugar para el panel al lado del dibujo: se cierra.
      if (costado.matches) setPanelAbierto(false);
    };
    ver();
    mq.addEventListener?.("change", ver);
    return () => mq.removeEventListener?.("change", ver);
  }, []);
  /** Renglón de la lista de cambios bajo el puntero: se resalta en el dibujo. */
  const [resaltarLista, setResaltarLista] = useState<Set<string> | undefined>(undefined);

  // Navegación de flujo constante (barra del shell) — reemplaza el footer propio.
  useRegisterFlowNav({
    backLabel: "Volver",
    onBack,
    nextLabel: "Generar y descargar",
    onNext: () => setShowConfirm(true),
    // Mientras se recalcula, lo que diría el aviso final es del estado anterior.
    canNext: !isRecomputing,
    ...(editable
      ? {
          secondaryLabel: editando ? "Terminar la edición" : "Editar planchas",
          onSecondary: () => (editando ? salirDeEdicion() : setEditando(true)),
        }
      : {}),
  });

  // A mano (cartón, una plancha por hoja) el backend deriva la plancha del
  // papel. En láser la plancha es la que se elige acá.
  const isCardboard = !esLaser(pageMode);
  const espesor = espesorMm(nesting.verificacion);
  const material = textoMaterial(espesor);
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

  const totalSheets = todasLasPlanchas.length;
  // Contar por la categoría REAL de cada panel: con planchas combinadas todas las
  // piezas viajan en `wallNesting`, así que sumar por lista etiquetaría pisos como paredes.
  const panelCountByCategory = (category: "wall" | "floor" | "escalera") =>
    resultadosDePlanchas(nesting).reduce(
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
  const stairPanels = panelCountByCategory("escalera");
  const displayScale = nesting.wallNesting.scaleDenom || nesting.floorNesting.scaleDenom || 1;

  // When a whole piece is too big for the sheet, work out the scale denominator
  // that would make the largest offending piece fit, so we can tell the user
  // exactly how much smaller to draw it instead of silently dropping it.
  const allUnplaced = resultadosDePlanchas(nesting).flatMap((r) => r.unplaced);
  let suggestedScale = scaleDenom;
  for (const p of allUnplaced) {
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
    () => (esLaser(pageMode) ? planchaComunParaQueEntren(afuera, margenDe(nesting.config)) : null),
    [afuera, pageMode, nesting.config],
  );
  const hojaSiguiente = PAPER_OPTIONS[PAPER_OPTIONS.indexOf(paper) + 1] ?? null;
  const masGrande = piezaMasGrande(afuera);
  const afueraParedes = afuera.filter((p) => p.categoria === "wall").map((p) => p.id);
  const afueraPisos = afuera.filter((p) => p.categoria === "floor").map((p) => p.id);
  const cuenta = planchasPorTipo(nesting, combineSheets);
  const hayAcetato = (nesting.acetato?.length ?? 0) > 0;
  const pendientes = useMemo(() => pendientesDelTrabajo(nesting, eliminadas), [nesting, eliminadas]);
  const union = useMemo(() => comoSeUne(nesting), [nesting]);
  const volverARevisar = onAbrirInstructivo ?? onBack;
  const pago = usePago((p) => p.activo);
  // E6: al prender o apagar "juntas", cuántas planchas salían antes (el nesting
  // anterior ya estaba calculado; no se pide otro cálculo).
  const [antesDeCombinar, setAntesDeCombinar] = useState<{ combinadas: boolean; total: number } | null>(null);
  const combinar = (juntas: boolean) => {
    setAntesDeCombinar({ combinadas: combineSheets, total: cuenta.total });
    onCombineSheetsChange(juntas);
  };
  // E1: planchas casi vacías, con las dos salidas que ya existen.
  const [dejarAsi, setDejarAsi] = useState(false);
  const uso = afuera.length === 0 && !dejarAsi ? pocoUso(nesting, combineSheets, esLaser(pageMode)) : null;
  useEffect(() => setAntesDeCombinar(null), [scaleDenom, pageMode, paper, sheetConfig.widthM, sheetConfig.heightM]);

  // B12 (c): los cambios de cortar / marcar / no sale, agrupados por pieza y tipo.
  const cambiosOps = useMemo(() => cambiosDeOperacion(todasLasPlanchas), [todasLasPlanchas]);
  const gruposDeCambios = useMemo(() => agruparCambios(todasLasPlanchas, cambiosOps), [todasLasPlanchas, cambiosOps]);
  const deshacerCambios = (cs: Array<{ grupo: number; pieza: string; elemento: { id: string } }>, etiqueta: string) => {
    if (cs.length === 0) return;
    const grupos = [...new Set(cs.map((c) => c.grupo))];
    const piezas = [...new Set(cs.map((c) => c.pieza))];
    empezarCambio({ grupo: grupos[0], grupos, pieza: listaDeNombres(piezas), etiqueta, comparar: { siNada: HECHO_SIN_CAMBIOS } });
    mandarOperaciones(cs.map((c) => ({ grupo: c.grupo, elemento: c.elemento.id, operacion: null })));
  };
  // B12 (a): el texto del reporte para las ediciones del último cambio.
  const edicionesDelUltimo = useMemo(
    () =>
      (ultimoCambio?.ediciones ?? []).flatMap((ed) =>
        (nesting.verificacion?.edicionesDeBorde ?? []).filter((e) => mismoBorde(e, ed)),
      ),
    [ultimoCambio, nesting.verificacion],
  );

  // Lo que el taller necesita saber antes de cortar.
  const detalleMm = useMemo(() => smallestHoleMm(todasLasPlanchas), [todasLasPlanchas]);
  const piezaMm = useMemo(() => smallestPieceMm(todasLasPlanchas), [todasLasPlanchas]);

  // El visor: una sola grilla; "ver todo" de nuevo sólo si cambia la grilla.
  const secciones: SeccionDePlanchas[] = useMemo(
    () =>
      combineSheets
        ? [{ nombre: null, color: canvasColors.wall, sheets: nesting.wallNesting.sheets }]
        : [
            { nombre: "Paredes", color: canvasColors.wall, sheets: nesting.wallNesting.sheets },
            { nombre: "Pisos", color: canvasColors.floor, sheets: nesting.floorNesting.sheets },
            ...(nesting.escalerasNesting
              ? [{ nombre: "Escaleras", color: canvasColors.floor, sheets: nesting.escalerasNesting.sheets }]
              : []),
          ],
    [combineSheets, canvasColors.wall, canvasColors.floor, nesting.wallNesting.sheets, nesting.floorNesting.sheets, nesting.escalerasNesting],
  );
  const encuadreKey = `${displayScale}|${pageMode}|${plancha.widthM}|${plancha.heightM}|${combineSheets}`;
  const coloresVisor = canvasColors;
  /** Las deja elegidas y a la vista, con su «No sale» en la ficha: sacarlas lo decide la persona. */
  const elegirLasQueFallan = () => {
    setEditando(true);
    elegirBorde(null);
    setSeleccion(porResolver);
    setEnfoque((e) => ({ grupos: [...new Set(porResolver.flatMap((r) => (r.groupId == null ? [] : [r.groupId])))], seq: (e?.seq ?? 0) + 1 }));
  };
  const salirDeEdicion = () => {
    setEditando(false);
    limpiarSeleccion();
    // Sin recuadros ámbar que queden de la edición.
    setEnfoque(null);
  };
  const onEscape = () => {
    if (seleccion.length > 0 || bordeElegido) limpiarSeleccion();
    else if (errorAbierto) setErrorAbierto(null);
  };

  const fichaBorde = bordeElegido ? (
    <FichaDeBorde
      incrustada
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
                comparar: { siNada: HECHO_SIN_CAMBIOS },
              });
              onQuitarEdicion({ grupo: bordeElegido.groupId, borde: bordeElegido.borde.borde });
              elegirBorde(null);
            }
          : undefined
      }
    />
  ) : null;

  // UNA ficha a la vez: editando, la de lo elegido; si no, la del error.
  const fichaDeError = !editando && errorAbierto && (
    <div className="p-3.5 text-sm" style={{ borderColor: COLOR_ERROR_PLANCHA }}>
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
                <p className="rounded-md bg-amber-500/15 px-2 py-1 text-xs text-amber-700 dark:text-amber-300">{a.aviso}</p>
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
        <p className="mt-3 text-xs text-base-content/60">Este lugar no tiene una corrección desde la plancha. Miralo en el 3D.</p>
      ) : null}
      {moverDelNudo.length > 0 && (
        <div className="mt-3 flex flex-col gap-2">
          {moverDelNudo.map((m, i) => (
            <div key={m.id || i} className="flex flex-col items-start gap-1">
              {m.aviso && (
                <p className="rounded-md bg-amber-500/15 px-2 py-1 text-xs text-amber-700 dark:text-amber-300">{m.aviso}</p>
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
  );
  const hayFichaSeleccion = editando && (datosSeleccion.length > 0 || bordeElegido != null);
  const ficha = hayFichaSeleccion ? (
    <FichaDeSeleccion
      datos={datosSeleccion}
      bordeElegido={datosSeleccion.length <= 1 ? bordeElegido : null}
      sheets={todasLasPlanchas}
      planchaDe={planchaDe}
      ocupado={isRecomputing}
      onAplicar={aplicarOperacion}
      onElegirMas={(mas) => {
        setSeleccion((s) => sumarSeleccion(s, mas));
        elegirBorde(null);
      }}
      onDejarSolo={(tipo) => setSeleccion(datosSeleccion.filter((d) => claseDe(d.elemento) === tipo).map((d) => d.sel))}
      onCerrar={limpiarSeleccion}
      onEliminar={onCambiarPiezas ? eliminar : undefined}
      bordeFicha={fichaBorde}
    />
  ) : fichaDeError ? (
    fichaDeError
  ) : null;

  const barraEdicion = (editable || listaDeErrores.length > 0) && (
    <div className={`flex flex-wrap items-center gap-1.5 rounded-lg border border-base-300/60 bg-base-100/90 p-1 text-xs shadow-md backdrop-blur-sm ${editando ? "" : "md:hidden"}`}>
      {editable && (
        <button
          // En la computadora está en la barra de abajo: no se repite.
          data-tour="flow-secondary"
          className={`btn btn-sm ${editando ? "btn-primary" : "btn-outline bg-base-100"} md:hidden`}
          onClick={() => (editando ? salirDeEdicion() : setEditando(true))}
        >
          {editando ? "Listo" : "Editar planchas"}
        </button>
      )}
      {editando && (
        <>
          <div className="join" role="radiogroup" aria-label="Qué hace arrastrar">
            {(["mover", "seleccionar"] as const).map((h) => (
              <button
                key={h}
                type="button"
                role="radio"
                aria-checked={herramienta === h}
                className={`join-item btn btn-sm normal-case ${herramienta === h ? "btn-neutral" : "btn-ghost border border-base-300"}`}
                onClick={() => setHerramienta(h)}
                title={h === "mover" ? "Arrastrar mueve la vista (Shift+arrastre: seleccionar)" : "Arrastrar un recuadro elige todo lo que toca (la rueda o Espacio+arrastre mueven)"}
              >
                {h === "mover" ? "Mover la vista" : "Seleccionar"}
              </button>
            ))}
          </div>
          <span className="hidden px-1 text-base-content/60 lg:inline">
            {seleccion.length > 1
              ? `${seleccion.length} líneas elegidas · Esc limpia`
              : herramienta === "seleccionar"
                ? "Arrastrá un recuadro sobre las líneas · Shift+clic suma o quita"
                : "Tocá una línea · Shift+clic suma · Shift+arrastre elige varias"}
          </span>
        </>
      )}
    </div>
  );

  const aviso = (cambioEnCurso || ultimoCambio) && (
    <div className="rounded-lg border border-amber-500/50 bg-base-100/95 px-3 py-2 text-xs shadow-lg backdrop-blur-sm" role="status" data-testid="que-cambio">
      {cambioEnCurso ? (
        <span className="flex items-center gap-2">
          <span className="loading loading-spinner loading-xs" />
          <b className="font-medium">{cambioEnCurso.etiqueta}</b>: volviendo a acomodar las planchas y a medir el armado…
        </span>
      ) : ultimoCambio ? (
        <div className="flex items-start gap-2">
          <div className="flex-1 space-y-0.5">
            <p>
              <b className="font-medium">{ultimoCambio.etiqueta}</b>
              {ultimoCambio.plancha && (
                <span className="text-base-content/60">
                  {" "}· {ultimoCambio.pieza} quedó en la plancha {ultimoCambio.plancha.numero}
                  {ultimoCambio.plancha.seccion ? ` ${ultimoCambio.plancha.seccion}` : ""} (recuadro ámbar).
                </span>
              )}
            </p>
            {edicionesDelUltimo.map((e, i) => (
              <p key={i} className={e.estado === "aplicada" ? "text-base-content/80" : "text-amber-700 dark:text-amber-300"}>
                {e.texto || `${e.pieza}: no se aplicó${e.motivo ? ` (${MOTIVOS_EDICION[e.motivo] ?? e.motivo})` : ""}.`}
                {e.aviso && e.estado === "aplicada" && <span className="ml-1 text-amber-700 dark:text-amber-300">{e.aviso}</span>}
              </p>
            ))}
            <p className="text-[13px] leading-snug text-base-content">
              <QuePaso q={ultimoCambio.resultado} />
            </p>
            {ultimoCambio.faltaPorSacar && (
              <p className="text-[13px] leading-snug" data-testid="falta-por-lo-que-sacaste">
                Lo que ahora falta es por lo que sacaste vos ({ultimoCambio.pieza}), no por un error de tu modelo. Con
                «Deshacer» vuelve.
              </p>
            )}
          </div>
          <div className="flex items-center gap-1">
            {ultimoCambio.deshacer && (
              <button
                className={`btn btn-sm min-h-10 ${ultimoCambio.resultado.empeoro ? "btn-warning" : "btn-outline"}`}
                disabled={isRecomputing}
                onClick={() => {
                  const u = ultimoCambio;
                  empezarCambio({ grupo: u.grupo, grupos: u.grupos, pieza: u.pieza, etiqueta: `Deshacer: ${u.etiqueta}`, comparar: { siNada: HECHO_SIN_CAMBIOS } });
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
  );

  // Con el panel al costado, el resultado del último cambio va arriba del panel
  // (no tapa el dibujo); sin panel (celular, panel cerrado), encima del dibujo.
  const avisoEnPanel = panelAbierto && !compacto;
  const modoActual = MODOS_DE_CORTE.find((m) => m.valor === pageMode) ?? MODOS_DE_CORTE[0];
  const textoCombinar = combineSheets
    ? "Se acomodan juntos: suele sobrar menos material. Sale un solo juego de archivos (Piezas)."
    : "Apagado: paredes y pisos salen en planchas y archivos separados. Prendelo si querés aprovechar más el material.";

  // E1: el tamaño lo elige la persona. Siempre a la vista, también en el celular.
  const selectorDePlancha = (
    <span className="flex flex-wrap items-center gap-1.5">
      <label className="flex items-center gap-1.5 whitespace-nowrap">
        <span className="font-semibold">¿Qué plancha usa tu taller?</span>
        <select
          className="select select-bordered select-sm h-10 bg-base-100 [@media(pointer:coarse)]:h-11"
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
      {!otroTamano && tamanoComun(sheetConfig) === tamanoComun(DEFAULT_SHEET) && (
        <span className="text-xs text-base-content/70">Viene puesta la de {textoTamano(DEFAULT_SHEET)}: si usa otra, elegila.</span>
      )}
      {(otroTamano || tamanoComun(sheetConfig) < 0) && (
        <span className="flex flex-wrap items-center gap-1.5 whitespace-nowrap">
          <input
            className={`input input-bordered input-sm w-16 bg-base-100 ${sizeInvalid ? "input-error" : ""}`}
            type="number"
            inputMode="decimal"
            step="1"
            min="10"
            aria-label="Ancho de la plancha en cm"
            value={localWidth}
            onChange={(e) => setLocalWidth(e.target.value)}
            onBlur={handleApplySize}
          />
          <span className="text-base-content/40">&times;</span>
          <input
            className={`input input-bordered input-sm w-16 bg-base-100 ${sizeInvalid ? "input-error" : ""}`}
            type="number"
            inputMode="decimal"
            step="1"
            min="10"
            aria-label="Alto de la plancha en cm"
            value={localHeight}
            onChange={(e) => setLocalHeight(e.target.value)}
            onBlur={handleApplySize}
          />
          <span className="text-base-content/60">cm</span>
          <button className="btn btn-primary btn-sm" onClick={handleApplySize} disabled={sizeInvalid}>
            Aplicar
          </button>
          {sizeInvalid && <span className="text-error text-xs">Mínimo 10 cm de ancho y de alto.</span>}
        </span>
      )}
    </span>
  );

  // Los controles de cómo se corta: en una franja (escritorio) o detrás de
  // «Opciones» (pantallas bajas o angostas).
  const controles = (
    <>
        <span className={`flex items-center gap-2 ${compacto ? "w-full flex-wrap" : ""}`}>
          <span className="font-semibold whitespace-nowrap">¿Cómo vas a cortar?</span>
          {/* En el celular, los dos a lo ancho: «A mano» se salía por la derecha. */}
          <span className={compacto ? "join flex w-full" : "join"} role="radiogroup" aria-label="Cómo vas a cortar">
            {MODOS_DE_CORTE.map((m) => {
              const activo = m.valor === pageMode;
              const titulo = m.valor === "one_per_sheet" ? `A mano · hojas ${paper}` : m.titulo;
              return (
                <button
                  key={m.valor}
                  type="button"
                  role="radio"
                  aria-checked={activo}
                  title={m.detalle(espesor)}
                  className={`join-item btn btn-sm normal-case ${compacto ? "h-auto min-h-11 min-w-0 flex-1 whitespace-normal py-1 leading-tight" : ""} ${activo ? "btn-primary" : "btn-outline"}`}
                  onClick={() => !activo && onPageModeChange(m.valor)}
                >
                  {titulo}
                </button>
              );
            })}
          </span>
        </span>
        {isCardboard ? (
          <label className="flex items-center gap-1.5 whitespace-nowrap" title="La plancha es la hoja menos el margen">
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
        ) : (
          !compacto && selectorDePlancha
        )}
        <label className="flex items-center gap-1.5 whitespace-nowrap">
          <span className="font-medium text-base-content/70">Escala</span>
          <select
            className="select select-bordered select-sm w-24 bg-base-100"
            aria-label="Escala de la maqueta"
            value={scaleDenom}
            onChange={(e) => onScaleChange(Number(e.target.value))}
          >
            {SCALE_OPTIONS.map((s) => (
              <option key={s} value={s}>1:{s}</option>
            ))}
          </select>
        </label>
        <label className="flex cursor-pointer items-center gap-1.5 whitespace-nowrap" title={textoCombinar}>
          <input
            type="checkbox"
            className="toggle toggle-sm toggle-primary"
            checked={combineSheets}
            onChange={(e) => combinar(e.target.checked)}
          />
          <span className="font-medium text-base-content/70">Paredes y pisos en las mismas planchas</span>
        </label>
        {placaMm && <AvisoPlaca elegida={placaMm} calculada={nesting.verificacion?.espesorPlacaMm} />}
        <span className="rounded-md bg-base-100 px-2 py-1 text-xs" data-testid="resumen-material">
          Material: <b>{material}</b> · Salen <b>{textoPlanchas(cuenta, plancha)}</b>
          {hayAcetato && <> · y los vidrios en acetato, aparte</>}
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
    </>
  );

  return (
    // Escritorio: una franja de controles arriba y el visor ocupa el resto, con
    // un panel al costado (plegable). Celular: el visor primero y el panel abajo.
    <div className="fixed top-[var(--flow-top-h)] left-0 right-0 bottom-[var(--flow-bar-h,4.5rem)] z-50 bg-base-100 flex flex-col overflow-y-auto">
      {/* A1: cómo se corta, en qué material y en qué planchas. Siempre a la vista, en una franja. */}
      <div data-tour="planchas-opciones" className="relative flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-base-300 bg-base-200/50 px-3 py-1.5 text-sm">
        {compacto ? (
          <>
            <span className="min-w-0 flex-1 truncate text-xs text-base-content/70">
              {esLaser(pageMode) ? "Láser" : `A mano · ${paper}`} · 1:{scaleDenom} · <b>{cuenta.total}</b> plancha{cuenta.total === 1 ? "" : "s"}
            </span>
            <button
              type="button"
              className="btn btn-sm btn-outline [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:min-h-10"
              aria-expanded={opcionesAbiertas}
              onClick={() => setOpcionesAbiertas((v) => !v)}
            >
              Opciones {opcionesAbiertas ? "▴" : "▾"}
            </button>
            {!isCardboard && <div className="order-last basis-full landscape:order-none landscape:basis-auto">{selectorDePlancha}</div>}
          </>
        ) : (
          controles
        )}
        <span className="ml-auto flex items-center gap-1">
          <button
            type="button"
            className={`btn btn-ghost btn-sm btn-square ${ayuda ? "btn-active" : ""}`}
            aria-label="Qué es cada cosa"
            aria-expanded={ayuda}
            title="Qué es cada cosa"
            onClick={() => (ayuda ? cerrarAyuda() : setAyuda(true))}
          >
            <HelpCircle size={18} />
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm btn-square hidden md:inline-flex"
            aria-label={panelAbierto ? "Ocultar el panel" : "Mostrar el panel"}
            title={panelAbierto ? "Ocultar el panel (más lugar para las planchas)" : "Mostrar el panel"}
            onClick={() => setPanelAbierto((v) => !v)}
          >
            {panelAbierto ? <PanelRightClose size={18} /> : <PanelRightOpen size={18} />}
          </button>
        </span>
        {compacto && opcionesAbiertas && (
          <div className="absolute inset-x-0 top-full z-40 flex max-h-[80dvh] flex-wrap items-center gap-x-3 gap-y-2 overflow-y-auto border-b border-base-300 bg-base-100 px-3 py-2 shadow-2xl">
            {controles}
            <button className="btn btn-sm btn-primary ml-auto" onClick={() => setOpcionesAbiertas(false)}>
              Listo
            </button>
          </div>
        )}
        {ayuda && (
          <div data-flotante className="absolute right-3 top-full z-40 mt-1 max-h-[70dvh] w-[min(28rem,calc(100vw-1.5rem))] overflow-y-auto rounded-xl border border-base-300 bg-base-100 p-4 text-xs leading-relaxed shadow-2xl" role="note">
            <div className="flex items-start justify-between gap-2">
              <b className="text-sm">Cómo leer esta pantalla</b>
              <button className="btn btn-ghost btn-xs" aria-label="Cerrar la ayuda" onClick={cerrarAyuda}>
                ✕
              </button>
            </div>
            <p className="mt-2"><b>{modoActual.valor === "one_per_sheet" ? `A mano · hojas ${paper}` : modoActual.titulo}:</b> {modoActual.detalle(espesor)}</p>
            {isCardboard && (
              <p className="mt-1.5">
                Plancha de <b>{formatSheetSizeCm(plancha.widthM, plancha.heightM)}</b>: la hoja menos el margen.
              </p>
            )}
            <p className="mt-1.5"><b>Paredes y pisos en las mismas planchas:</b> {textoCombinar}</p>
            <p className="mt-1.5">
              <b>Las líneas:</b> corta = el láser atraviesa la placa; marca (rojo) = quema la línea sin cortar; no sale
              (gris punteado) = no va en el archivo
              {listaDeErrores.length > 0 && "; a revisar (magenta) = una unión con problema, tocala para ver cómo se arregla"}.
            </p>
            <p className="mt-1.5">
              <b>Moverse:</b>{" "}
              {tactil
                ? "con un dedo movés el dibujo y con dos lo acercás o alejás; «Ver todo» vuelve a mostrar todas las planchas. Para bajar por la página, deslizá desde afuera del dibujo."
                : "la rueda acerca o aleja hacia el cursor; arrastrar mueve; doble clic en una plancha la encuadra; «Ver todo» o la tecla 0 vuelven a mostrar todas."}
            </p>
            {editable && (
              <p className="mt-1.5">
                <b>Editar:</b> con «Editar planchas» tocás una línea para decidir si se corta, se marca o no sale.{" "}
                Las piezas no se cambian de lugar a mano: las acomoda el programa.
                {!tactil && " Shift+clic suma líneas; «Seleccionar» (o Shift+arrastre) elige todo lo que toca un recuadro."}
                {onCambiarPiezas && (
                  <>
                    {" "}«Eliminar»{!tactil && " (o la tecla Supr)"} saca la línea o la pieza entera; queda en una lista
                    para recuperarla.
                  </>
                )}
              </p>
            )}
            <button className="btn btn-sm btn-primary mt-3" onClick={cerrarAyuda}>
              Entendido
            </button>
          </div>
        )}
      </div>

      {porResolver.length > 0 && !isRecomputing && (
        <div role="alert" data-testid="ranuras-que-fallan" className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-b-2 border-error px-3 py-1.5 text-sm leading-snug">
          <span className="min-w-[16rem] flex-1">
            <b className="font-semibold">No se pudieron generar los archivos</b> por {porResolver.length === 1 ? "una ranura" : `${porResolver.length} ranuras`} de{" "}
            {listaDeNombres([...new Set(porResolver.map((r) => r.panelId))])}. {porResolver.length === 1 ? "Elegila" : "Elegilas"}, tocá «No sale» y volvé a generar.
          </span>
          <button type="button" className="btn btn-primary btn-sm h-10 min-h-10 [@media(pointer:coarse)]:h-11" onClick={elegirLasQueFallan}>
            {porResolver.length === 1 ? "Elegir esa ranura" : `Elegir esas ${porResolver.length} ranuras`}
          </button>
        </div>
      )}

      {sinGuardar && !sinGuardarVisto && (
        <div role="alert" className="flex shrink-0 items-center gap-3 border-b-2 border-warning px-3 py-1.5 text-sm font-medium leading-snug">
          <span className="flex-1">{sinGuardar}</span>
          <button type="button" className="btn btn-outline btn-sm min-h-10 [@media(pointer:coarse)]:min-h-11" onClick={() => setSinGuardarVisto(true)}>
            Entendido
          </button>
        </div>
      )}

      {/* C7: el veredicto de la revisión, con sus mismas palabras. */}
      <div className="flex shrink-0 flex-wrap items-center gap-x-2 border-b border-base-300 px-3 py-1 text-sm" data-testid="veredicto-planchas">
        {isRecomputing ? (
          <span className="py-2 text-base-content/70">Volviendo a medir si la maqueta arma…</span>
        ) : (
          <>
            <b className={`font-semibold ${colorVeredicto(pendientes)}`}>{pendientes.fraseSola}</b>
            <button type="button" className="link link-primary min-h-10 [@media(pointer:coarse)]:min-h-11" onClick={volverARevisar}>
              Ver en la revisión
            </button>
            {pendientes.faltaPorSacar && (
              <span className="flex flex-wrap items-center gap-x-2" data-testid="falta-porque-la-sacaste">
                {pendientes.faltaPorSacar.length === 1 ? "La sacaste vos" : "Las sacaste vos"}: {nombresDeSacadas(pendientes.faltaPorSacar)}.
                {onCambiarPiezas && (
                  <button
                    type="button"
                    className="btn btn-outline btn-sm h-10 min-h-10 [@media(pointer:coarse)]:h-11"
                    onClick={() => recuperar(pendientes.faltaPorSacar!)}
                  >
                    {pendientes.faltaPorSacar.length === 1 ? "Recuperarla" : "Recuperarlas"}
                  </button>
                )}
              </span>
            )}
            {/* C1: antes lo decía sólo el LEEME, con la descarga hecha. */}
            {union && (
              <span className="py-1 xl:ml-auto" data-testid="como-se-une">
                <b className="font-semibold">Cómo se une:</b> {textoComoSeUne(union)}
              </span>
            )}
          </>
        )}
      </div>

      {uso && !isRecomputing && (
        <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-base-300 bg-info/10 px-3 py-1.5 text-sm" data-testid="poco-uso">
          <p className="min-w-[16rem] flex-1">
            <b className="font-semibold">Sobra mucha plancha.</b> Se usa: {uso.texto}.
            {uso.masChica && <> En una de {textoTamano(uso.masChica)} también entra cada pieza (puede que salgan más planchas).</>}
            {uso.juntar && <> Al juntarlas te decimos cuántas quedan; las podés volver a separar.</>}
          </p>
          <div className="flex flex-wrap gap-2">
            {uso.masChica && (
              <button className="btn btn-sm btn-outline h-10 min-h-10 [@media(pointer:coarse)]:h-11" onClick={() => usarPlancha(uso.masChica!)}>
                Usar plancha de {textoTamano(uso.masChica)}
              </button>
            )}
            {uso.juntar && (
              <button className="btn btn-sm btn-outline h-10 min-h-10 [@media(pointer:coarse)]:h-11" onClick={() => combinar(true)}>
                Juntar paredes y pisos en las mismas planchas
              </button>
            )}
            <button className="btn btn-sm btn-ghost h-10 min-h-10 [@media(pointer:coarse)]:h-11" onClick={() => setDejarAsi(true)}>
              Dejarlas así
            </button>
          </div>
        </div>
      )}

      {afuera.length > 0 && (
        <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-warning bg-warning px-3 py-2 text-warning-content" role="alert">
          <div className="text-sm flex-1 min-w-[16rem]">
            <p>
              <strong>
                {afuera.length === 1 ? "1 pieza no entra" : `${afuera.length} piezas no entran`} en la plancha de{" "}
                {formatSheetSizeCm(plancha.widthM, plancha.heightM)}
              </strong>{" "}
              y {afuera.length === 1 ? "no va a salir" : "no van a salir"} en los archivos:{" "}
              <b>{listaDeNombres(afuera.map((p) => p.id))}</b>
              {afueraPisos.length === afuera.length && " (pisos)"}
              {afueraParedes.length === afuera.length && " (paredes)"}.
              {masGrande && <> La más grande mide {formatSheetSizeCm(masGrande.widthM, masGrande.heightM)}.</>}{" "}
              <span className="opacity-90">
                {planchaSugerida
                  ? <>Agrandá la plancha a <b>{textoTamano(planchaSugerida)}</b>: ahí entran todas.</>
                  : isCardboard
                    ? hojaSiguiente
                      ? <>Probá con una hoja más grande ({hojaSiguiente}).</>
                      : <>No entran ni en una hoja A1.</>
                    : <>No entran en ninguna plancha común: elegí una plancha más grande en «Otro tamaño».</>}
                {nextScaleOption > scaleDenom && <> Si no, achicá la escala a 1:{nextScaleOption} (cambia el tamaño de toda la maqueta).</>}
              </span>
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

      <div className="flex min-h-0 flex-1 flex-col md:min-h-[14rem] md:flex-row">
        {/* El dibujo, protagonista. En el celular deja lugar arriba o abajo: con un dedo
            sobre el dibujo se mueve el dibujo, y la página se baja desde afuera. */}
        <div className="relative h-[48dvh] min-h-[14rem] shrink-0 md:h-auto md:min-h-0 md:flex-1 md:shrink e2d-canvas-clean" data-tour="planchas-visor" data-testid="lienzo-planchas">
          {totalSheets > 0 ? (
            <VisorPlanchas
              secciones={secciones}
              config={nesting.config}
              colores={coloresVisor}
              encuadreKey={encuadreKey}
              editando={editando}
              herramienta={herramienta}
              seleccion={editando ? seleccion : []}
              onTocar={onTocar}
              onRecuadro={onRecuadro}
              bordeElegido={editando ? bordeElegido : null}
              conBordes={conBordes}
              errores={errores}
              onAbrirError={setErrorAbierto}
              errorAbierto={editando ? null : errorAbierto}
              anteriores={anteriores}
              editadas={editadas}
              resaltados={errorAbierto && !editando ? resaltados : undefined}
              resaltarLista={resaltarLista}
              enfoque={enfoque}
              ficha={ficha}
              barra={barraEdicion}
              aviso={avisoEnPanel ? null : aviso}
              onEscape={onEscape}
              ocupado={isRecomputing}
              noUbicadas={afuera.map((p) => p.id)}
            />
          ) : (
            <div className="flex h-full items-center justify-center p-6 text-sm text-base-content/60">
              {isRecomputing ? "Recalculando planchas…" : "No hay planchas para mostrar."}
            </div>
          )}
        </div>

        {/* Panel: cambios, avisos, leyenda y datos. */}
        {panelAbierto && (
          <aside className="shrink-0 border-t border-base-300 bg-base-200/30 text-sm flex flex-col md:w-80 md:border-l md:border-t-0" aria-label="Detalle de las planchas">
            {/* E4: al pie en la computadora, arriba en el celular. Nunca tapada ni debajo del borde. */}
            <div className="shrink-0 border-b border-base-300 p-3 md:order-last md:max-h-[55%] md:overflow-y-auto md:border-b-0 md:border-t">
              <ProbetaCard key={espesor} enPlanchas placaMm={parsePlaca(espesor) ?? PLACA_POR_DEFECTO} conRanuras={union ? union.cortan.length > 0 : null} />
            </div>
            <div className="space-y-3 p-3 md:min-h-0 md:flex-1 md:overflow-y-auto">
              {avisoEnPanel && aviso}
              {/* A2: si ninguna pieza de una sección entra, la sección no desaparece. */}
              {!combineSheets && nesting.wallNesting.sheets.length === 0 && afueraParedes.length > 0 && (
                <p className="rounded-lg border border-warning/50 bg-warning/10 px-2.5 py-1.5 text-xs">
                  Paredes: Ninguna pieza entra en la plancha: <b>{listaDeNombres(afueraParedes)}</b>{" "}
                  {afueraParedes.length === 1 ? "no va a salir" : "no van a salir"} en los archivos.
                </p>
              )}
              {!combineSheets && nesting.floorNesting.sheets.length === 0 && afueraPisos.length > 0 && (
                <p className="rounded-lg border border-warning/50 bg-warning/10 px-2.5 py-1.5 text-xs">
                  Pisos: Ninguna pieza entra en la plancha: <b>{listaDeNombres(afueraPisos)}</b>{" "}
                  {afueraPisos.length === 1 ? "no va a salir" : "no van a salir"} en los archivos.
                </p>
              )}

              {(avisos.length > 0 || ignoradas.length > 0) && (
                <div className="rounded-lg bg-warning/10 px-2.5 py-2 text-xs space-y-1.5">
                  {avisos.map((a) => (
                    <p key={`a:${a.groupId}:${a.elemento}`}>
                      <b className="font-semibold">{a.pieza}</b>: {sinIds(a.mensaje)}
                    </p>
                  ))}
                  {ignoradas.length > 0 && (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="text-base-content/70">
                        {ignoradas.length === 1
                          ? "Una decisión guardada ya no se aplica"
                          : `${ignoradas.length} decisiones guardadas ya no se aplican`}
                        : {textosIgnoradas.join(" ")}
                      </span>
                      {onQuitarIgnoradas && (
                        <button className="btn btn-xs btn-ghost border border-base-300 [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:min-h-10" onClick={onQuitarIgnoradas}>
                          Quitar del proyecto
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {onCambiarPiezas && eliminadas.length > 0 && (
                <section aria-label="Piezas eliminadas">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-base-content/70">
                      Piezas eliminadas <span className="font-normal text-base-content/50">· no se cortan ({eliminadas.length})</span>
                    </div>
                    {eliminadas.length > 1 && (
                      <button
                        className="btn btn-xs btn-ghost border border-base-300 [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:min-h-10"
                        disabled={isRecomputing}
                        onClick={() => recuperar(eliminadas)}
                      >
                        Recuperar todas
                      </button>
                    )}
                  </div>
                  <ul className="mt-1 max-h-48 space-y-1 overflow-y-auto">
                    {eliminadas.map((p) => (
                      <li key={p.grupo} className="flex items-center justify-between gap-2 px-1.5 py-0.5 text-xs">
                        <span>
                          {p.nombre === PARTE_DEL_MODELO ? "Una parte del modelo" : p.nombre}
                          {p.detalle && <span className="text-base-content/70"> ({p.detalle})</span>}
                        </span>
                        <button
                          className="btn btn-xs btn-ghost border border-base-300 [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:min-h-10"
                          disabled={isRecomputing}
                          aria-label={`Recuperar ${p.nombre}${p.detalle ? ` (${p.detalle})` : ""}`}
                          onClick={() => recuperar([p])}
                        >
                          Recuperar
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {gruposDeCambios.length > 0 && (
                <section>
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-base-content/70">
                      Cambios en las planchas <span className="font-normal text-base-content/50">· distintos de lo de siempre</span>
                    </div>
                    {cambiosOps.length > 1 && (onOperacion || onOperaciones) && (
                      <button
                        className="btn btn-xs btn-ghost border border-base-300 [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:min-h-10"
                        disabled={isRecomputing}
                        onClick={() => deshacerCambios(cambiosOps, "Deshacer todos los cambios de cortar / marcar")}
                      >
                        Deshacer todo
                      </button>
                    )}
                  </div>
                  <ul className="mt-1 space-y-1">
                    {gruposDeCambios.map((g) => {
                      const clavesDe = (ls: typeof g.lineas) => new Set(ls.map((l) => `${l.pieza}|${l.elemento.id}`));
                      const nombre =
                        g.lineas.length === 1
                          ? nombreDeElemento(g.lineas[0].elemento)
                          : `${g.lineas.length} ${pluralDeTipo(g.tipo, g.lineas.length)}`;
                      const elegirEstas = (ls: typeof g.lineas) => {
                        setEditando(true);
                        elegirBorde(null);
                        setSeleccion(ls.map((l) => ({ panelId: l.pieza, groupId: l.grupo, elemento: l.elemento.id })));
                      };
                      return (
                        <li
                          key={g.clave}
                          className="rounded-md px-1.5 py-1 hover:bg-sky-500/10"
                          onMouseEnter={() => setResaltarLista(clavesDe(g.lineas))}
                          onMouseLeave={() => setResaltarLista(undefined)}
                        >
                          <div className="flex items-start gap-2">
                            <button
                              type="button"
                              className="flex-1 text-left text-xs"
                              title="Elegir estas líneas en el dibujo"
                              onClick={() => elegirEstas(g.lineas)}
                            >
                              <b className="font-semibold">{g.pieza}</b> · {nombre}: {ETIQUETA_OPERACION[g.operacion]}{" "}
                              <span className="text-base-content/50">(lo de siempre: {ETIQUETA_OPERACION[g.porDefecto].toLowerCase()})</span>
                            </button>
                            {(onOperacion || onOperaciones) && (
                              <button
                                className="btn btn-xs btn-ghost border border-base-300 [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:min-h-10"
                                disabled={isRecomputing}
                                onClick={() =>
                                  deshacerCambios(
                                    g.lineas,
                                    `${g.pieza} · ${nombre}: volver a ${ETIQUETA_OPERACION[g.porDefecto].toLowerCase()}`,
                                  )
                                }
                              >
                                Deshacer
                              </button>
                            )}
                          </div>
                          {g.lineas.length > 1 && (
                            <ul className="mt-0.5 flex flex-wrap gap-1 pl-3">
                              {g.lineas.map((l) => (
                                <li
                                  key={l.elemento.id}
                                  className="flex items-center gap-0.5 rounded border border-base-300 bg-base-100 pl-1.5 text-[11px]"
                                  onMouseEnter={(e) => {
                                    e.stopPropagation();
                                    setResaltarLista(clavesDe([l]));
                                  }}
                                  onMouseLeave={() => setResaltarLista(clavesDe(g.lineas))}
                                >
                                  <button type="button" onClick={() => elegirEstas([l])} title="Elegir esta línea">
                                    {pluralDeTipo(g.tipo, 1)} {l.numero}
                                  </button>
                                  {(onOperacion || onOperaciones) && (
                                    <button
                                      type="button"
                                      className="btn btn-ghost btn-xs h-5 min-h-5 px-1"
                                      disabled={isRecomputing}
                                      aria-label={`Deshacer ${pluralDeTipo(g.tipo, 1)} ${l.numero} de ${g.pieza}`}
                                      title="Deshacer sólo esta"
                                      onClick={() =>
                                        deshacerCambios(
                                          [l],
                                          `${g.pieza} · ${pluralDeTipo(g.tipo, 1)} ${l.numero}: volver a ${ETIQUETA_OPERACION[g.porDefecto].toLowerCase()}`,
                                        )
                                      }
                                    >
                                      ↶
                                    </button>
                                  )}
                                </li>
                              ))}
                            </ul>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              )}

              {correccionesDelEstado.length > 0 && (
                <section>
                  <div className="text-xs font-semibold text-base-content/70">Bordes corregidos</div>
                  <ul className="mt-1 space-y-1 text-xs">
                    {correccionesDelEstado.map((c) => (
                      <li key={`${c.grupo}:${c.contra}`} className="flex flex-wrap items-center gap-x-2">
                        <span className={c.aplicada ? "" : "text-warning"}>{c.texto}</span>
                        {c.aviso && c.aplicada && <span className="text-amber-600 dark:text-amber-400">{c.aviso}</span>}
                        {onQuitarCorreccion && (
                          <button
                            className="btn btn-xs btn-ghost border border-base-300 [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:min-h-10"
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
                </section>
              )}

              {edicionesDelEstado.length > 0 && (
                <section>
                  <div className="text-xs font-semibold text-base-content/70">
                    Bordes editados a mano <span className="font-normal">· se vuelve a medir con la pieza editada</span>
                  </div>
                  <ul className="mt-1 space-y-1 text-xs">
                    {edicionesDelEstado.map((e, i) => {
                      const aplicada = e.estado === "aplicada";
                      return (
                        <li key={`${e.grupo}:${i}`} className="flex flex-wrap items-center gap-x-2">
                          <span className={aplicada ? "" : "text-amber-700 dark:text-amber-300"}>
                            {e.texto || `${e.pieza}: no se aplicó${e.motivo ? ` (${MOTIVOS_EDICION[e.motivo] ?? e.motivo})` : ""}.`}
                          </span>
                          {onQuitarEdicion && (
                            <button
                              className="btn btn-xs btn-ghost border border-base-300 [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:min-h-10"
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
                </section>
              )}

              {listaDeErrores.length > 0 && (
                <details className="text-xs" open>
                  <summary className="cursor-pointer font-semibold text-base-content/70">
                    {encuentros.length === 1 ? "1 encuentro" : `${encuentros.length} encuentros`} {deLosEncuentros}{" "}
                    <span className="font-normal text-base-content/60">
                      ({enMagenta === 1 ? "1 pieza" : `${enMagenta} piezas`} en magenta)
                    </span>
                  </summary>
                  <ul className="mt-1.5 max-h-64 space-y-1.5 overflow-y-auto">
                    {encuentros.map((enc) => (
                      <li key={enc.union} className="rounded-lg border border-base-300/60 px-2 py-1.5">
                        <div className="flex items-center gap-2">
                          <i className="inline-block h-1 w-3 shrink-0 rounded" style={{ background: canvasColors.tapete ? "#ff4fd0" : COLOR_ERROR_PLANCHA }} />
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
                              <button
                                className="text-left hover:underline"
                                onClick={() => {
                                  if (editando) salirDeEdicion();
                                  setErrorAbierto(e);
                                }}
                              >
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

              <section className="text-xs" data-tour="planchas-lineas">
                <div className="font-semibold text-base-content/70">Qué es cada línea</div>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-base-content/70">
                  {/* Cada línea sobre el color de la placa, como se ve en el dibujo. */}
                  {(
                    [
                      ["corta", canvasColors.flexStroke, "solid"],
                      ["marca", COLOR_MARCAR, "solid"],
                      ["no sale", canvasColors.omitir, "dashed"],
                    ] as const
                  ).map(([texto, color, estilo]) => (
                    <span key={texto} className="flex items-center gap-1.5">
                      <i className="inline-flex h-4 w-7 items-center rounded-sm px-1" style={{ background: canvasColors.tapete?.pieza }}>
                        <i className="w-full" style={{ borderTop: `2px ${estilo} ${color}` }} />
                      </i>{" "}
                      {texto}
                    </span>
                  ))}
                  {listaDeErrores.length > 0 && (
                    <span className="flex items-center gap-1">
                      <i className="inline-block h-1 w-4 rounded" style={{ background: canvasColors.tapete ? "#ff4fd0" : COLOR_ERROR_PLANCHA }} /> a revisar
                    </span>
                  )}
                  {editadas.size > 0 && (
                    <span className="flex items-center gap-1" style={{ color: COLOR_EDICION }}>
                      <b>A1*</b> editada a mano
                    </span>
                  )}
                </div>
                <p className="mt-1 text-base-content/50">
                  Corta: el láser atraviesa la placa. Marca: quema la línea sin cortar (queda dibujada). No sale: esa
                  línea no va en el archivo.
                </p>
              </section>

              <section className="text-xs text-base-content/60">
                <div className="font-semibold text-base-content/70">Datos para el taller</div>
                <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
                  <dt>Recuadro exterior</dt>
                  <dd className="font-semibold tabular-nums text-base-content/90">{formatSheetSizeCm(plancha.widthM, plancha.heightM)}</dd>
                  <dt>Escala</dt>
                  <dd className="font-semibold tabular-nums text-base-content/80">1:{displayScale}</dd>
                  <dt>Planchas</dt>
                  <dd className="font-semibold tabular-nums text-base-content/80">{totalSheets}</dd>
                  <dt>Material</dt>
                  <dd className="font-semibold text-base-content/80">{material}</dd>
                  <dt>Piezas</dt>
                  <dd>
                    {wallPanels > 0 && (
                      <span className="font-semibold tabular-nums" style={{ color: canvasColors.wall }}>
                        {wallPanels} pared{wallPanels !== 1 ? "es" : ""}
                      </span>
                    )}
                    {wallPanels > 0 && floorPanels > 0 && " · "}
                    {floorPanels > 0 && (
                      <span className="font-semibold tabular-nums" style={{ color: canvasColors.floor }}>
                        {floorPanels} piso{floorPanels !== 1 ? "s" : ""}
                      </span>
                    )}
                    {stairPanels > 0 && (
                      <>
                        {wallPanels + floorPanels > 0 && " · "}
                        <span className="font-semibold tabular-nums">{stairPanels} de escaleras</span>
                      </>
                    )}
                  </dd>
                </dl>
                {piezaMm != null && (
                  <p className="mt-1" title="Lado menor de la pieza más chica del trabajo">
                    Pieza más chica{" "}
                    <b className="font-semibold tabular-nums text-base-content/80">{String(piezaMm).replace(".", ",")} mm</b>{" "}
                    <span className={textoPiezaMasChica(piezaMm, espesor).mirar ? "text-warning" : ""}>
                      · {textoPiezaMasChica(piezaMm, espesor).texto}
                    </span>
                  </p>
                )}
                {detalleMm != null && (
                  <p className="mt-1" title="Lado menor del hueco más chico (ventanas, puertas, calados).">
                    Hueco más chico{" "}
                    <b className="font-semibold tabular-nums text-base-content/80">{String(detalleMm).replace(".", ",")} mm</b>{" "}
                    · si es de pocos mm, preguntá en el taller si su láser lo resuelve
                  </p>
                )}
              </section>
            </div>
          </aside>
        )}
      </div>

      {showConfirm && (
        <AvisoFinal
          pendientes={pendientes}
          resumen={`${esLaser(pageMode) ? "Láser" : "A mano"} · ${material} · escala 1:${displayScale} · ${textoPlanchas(cuenta, plancha)}`}
          pago={pago}
          ocupado={confirmando}
          onCerrar={() => setShowConfirm(false)}
          onRevisar={volverARevisar}
          onAbrirNudo={onAbrirNudo}
          onRecuperar={
            onCambiarPiezas
              ? (piezas) => {
                  setShowConfirm(false);
                  recuperar(piezas);
                }
              : undefined
          }
          onSeguir={() => onConfirm({ aceptoNoArma: pendientes.veredicto === "no_arma" })}
        />
      )}
    </div>
  );
}

/**
 * A9: el ÚNICO aviso antes de generar. Dice lo mismo que la revisión (veredicto y
 * «Primero, esto»), lo que se cambió a mano y si las piezas entran, cada cosa con un
 * enlace para verla, y el precio antes del botón si hay pago.
 */
export function AvisoFinal({
  pendientes,
  resumen,
  pago,
  ocupado = false,
  onCerrar,
  onRevisar,
  onAbrirNudo,
  onRecuperar,
  onSeguir,
}: {
  pendientes: Pendientes;
  resumen: string;
  pago: boolean;
  ocupado?: boolean;
  /** Sólo cierra el aviso: se sigue en planchas. */
  onCerrar: () => void;
  /** Lleva a la revisión. */
  onRevisar: () => void;
  onAbrirNudo?: (grupos: number[]) => void;
  /** Vuelve a poner lo que la persona sacó (y vuelve a medir). */
  onRecuperar?: (piezas: PiezaSacada[]) => void;
  onSeguir: () => void;
}) {
  const precio = usePago();
  const p = pendientes;
  const noArma = p.veredicto === "no_arma";
  const etiqueta = pago
    ? `${noArma ? "Pagar y generar igual" : "Continuar al pago"} · ${textoPrecio(precio)}`
    : noArma || p.falta.length > 0
      ? "Generar igual"
      : "Generar los archivos";
  // Con «no la cortes todavía» arriba, generar no puede ser el botón más fuerte.
  const frenar = noArma || p.falta.length > 0;
  const generar = (
    <button
      className={`btn min-h-11 ${frenar ? "btn-outline" : "col-span-2 btn-primary"}`}
      onClick={onSeguir}
      disabled={ocupado}
    >
      {ocupado ? <span className="loading loading-spinner loading-sm" /> : etiqueta}
    </button>
  );
  // A2: cuelga de la página y no de Planchas. Adentro, la barra de abajo le quedaba encima y tapaba «Generar los archivos».
  return createPortal(
    <div
      className="fixed inset-x-0 top-0 z-[200] flex h-[100dvh] items-center justify-center bg-neutral/60 p-4 backdrop-blur-sm"
      onClick={ocupado ? undefined : onCerrar}
    >
      <div
        className="flex max-h-full w-full max-w-lg flex-col gap-3 rounded-2xl border border-base-300 bg-base-100 p-5 shadow-2xl sm:p-6 [@media(max-height:480px)]:gap-2 [@media(max-height:480px)]:p-3"
        role="dialog"
        aria-modal="true"
        aria-label="Antes de generar"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="shrink-0 text-xl font-bold">{p.hayAlgo ? "Antes de generar, mirá esto" : "Todo listo para generar"}</h3>
        {/* Lo único que se desplaza: los botones quedan siempre a la vista. */}
        <div className="min-h-0 overflow-y-auto text-sm" data-testid="lista-antes-de-generar" tabIndex={0}>
          <ul className="space-y-2">
            <li className={`font-semibold ${colorVeredicto(p)}`}>
              {p.nivel === "arma" ? "✓ " : p.nivel === "no_arma" ? "✗ " : ""}
              {p.frase}
            </li>
            <RenglonesPendientes
              p={p}
              onRevisar={onRevisar}
              onAbrirNudo={onAbrirNudo}
              onVerPiezasAfuera={onCerrar}
              onRecuperar={onRecuperar}
            />
            {p.afuera.length === 0 && p.ubicadas > 0 && (
              <li className="text-success">
                ✓ {p.ubicadas === 1 ? "La pieza entra" : `Las ${p.ubicadas} piezas entran`} en las planchas.
              </li>
            )}
          </ul>
        </div>
        <p className="shrink-0 rounded-lg bg-base-200 px-3 py-2 text-xs text-base-content/70">{resumen}</p>
        {pago && (
          <p className="shrink-0 text-sm">
            Precio: <b>{textoPrecio(precio)}</b>. Se paga en el paso siguiente, con Mercado Pago.{" "}
            {textoCobertura(precio)}
          </p>
        )}
        <div className="grid shrink-0 grid-cols-2 gap-2" data-testid="botones-antes-de-generar">
          <button
            className={`btn min-h-11 ${frenar ? "col-span-2 btn-primary" : "btn-outline"}`}
            onClick={onRevisar}
            disabled={ocupado}
          >
            Volver a revisar
          </button>
          <button className="btn btn-ghost min-h-11 border border-base-300" onClick={onCerrar} disabled={ocupado}>
            Seguir en planchas
          </button>
          {generar}
        </div>
      </div>
    </div>,
    document.body,
  );
}
