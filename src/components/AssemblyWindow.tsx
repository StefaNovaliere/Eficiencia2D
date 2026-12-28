"use client";

import AvisoPlaca from "@/components/AvisoPlaca";
import { espesorMm, textoMaterial } from "@/core/planchas-corte";
import { useState, useCallback, useEffect, useMemo, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  X,
  Printer,
  Package,
  Layers,
  Square,
  ChevronDown,
  ChevronRight,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  Palette,
} from "lucide-react";
import {
  normalizeAssemblyPreviewData,
  type AssemblyPreviewData,
  type AssemblyPanel,
} from "@/services/api";
import type { Phase1Result, PlateJoint } from "@/core/pipeline";
import type { FaceCategory } from "@/core/group-classifier";
import type { Vec3 } from "@/core/types";
import { getEffectiveCategory } from "@/core/discard-by-area";
import {
  buildAssemblyPieces,
  resolveAssemblySteps,
  type AssemblyLiftContext,
} from "@/core/assembly-sequence";
import { claseDeEtiqueta, conPasosDeEscaleras, nombreDeEscalera } from "@/core/escaleras";
import { centroDePlacement, esTechoInclinado, groupLabel, stepsFromAssemblySteps } from "@/core/assembly-guide-build";
import { useProjectContext } from "@/context/ProjectContext";
import { recordarCodigos } from "@/core/piezas-sacadas";
import ErrorBoundary from "@/components/ErrorBoundary";
import InteractiveAssemblyViewer from "@/components/InteractiveAssemblyViewer";
import {
  formatWarningMeasure,
  sortWarningsBySeverity,
  warningAdvice,
  warningTypeLabel,
} from "@/core/final-pieces";
import type { NestingPanel } from "@/core/sheet-nester";
import type { NestingPlacement } from "@/core/final-pieces";
import { resolveSlabThicknessM } from "@/core/assembly-slab";
import { buildYieldClipSpecs, type WallWallDecisions } from "@/core/wall-yield-clip";
import { buildAssemblyDump, logAssemblyDump } from "@/core/assembly-dump";
import { conEtiquetasDeCorte } from "@/core/assembly-cutset";
import { liftFaces } from "@/core/assembly-lift";
import {
  claveNudo,
  aberturasCerradasSinPedir,
  esAvisoAberturasCerradas,
  lugarDeGrupos,
  focoDe,
  focoDePiezas,
  focoDePieza,
  gruposDeClave,
  mismaSeleccion,
  type AccionProblema,
  type EfectosVerificacion,
  type AplicarAccion,
  type AberturasCerradas,
  type ResumenVerificacion,
  type Verificacion,
} from "@/core/verificacion";
import { CLAVE_LO_IMPORTANTE } from "@/components/LoImportante";
import { loImportante, tituloHuecoEnMaqueta, type DatosDeAlLado } from "@/core/lo-importante";
import ArregloConIA, { CLAVE_ARREGLO_IA } from "@/components/ArregloConIA";
import type { ServicioArregloIA } from "@/core/arreglo-ia";
import QuePaso from "@/components/QuePaso";
import { HECHO_SIN_CAMBIOS, queCambio, type QueCambio } from "@/core/que-cambio";
import TuEdificio from "@/components/TuEdificio";
import { pedirElTamano } from "@/core/abrir-tamano";
import { medidasDelEdificio } from "@/core/medidas-modelo";
import PreguntaCortar from "@/components/PreguntaCortar";
import { useRespuestaCortar } from "@/core/use-respuesta-cortar";
import VerificacionPanel, { piezasQueSaca, TextoConDetalle, type VerificacionPanelProps } from "@/components/VerificacionPanel";
import {
  tamañoEnEdificio,
  tamañoEnMaqueta,
  textoEscalaRecalculada,
  textoActualizado,
  textoMenores,
  paraRevisarEnTexto,
  veredictoUnico,
} from "@/core/revision-resumen";
import { alternarPieza, focoDelArmado } from "@/core/armado-vista";
import { formatPrintScaleRatio } from "@/core/print-scale";
import SelectorModo from "@/components/SelectorModo";
import EsperaProceso from "@/components/EsperaProceso";
import { FRASES_INSTRUCTIVO, SEGUNDOS_DEMORA_LARGA } from "@/core/espera";
import { esEsperaAgotada } from "@/services/api-base";
import type { EdicionDeBorde } from "@/core/ediciones-borde";
import { useColoresDeArmado } from "@/context/ThemeContext";
import { useUIStore } from "@/stores/uiStore";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Coma decimal, con las cifras fijas. */
const conComa = (n: number, dec: number) => n.toFixed(dec).replace(".", ",");

function fmt(m: number, dec = 2) {
  return conComa(m * 100, dec);
}

/** Alinea la respuesta del backend con overrides locales (descartes, etc.). */
function filterAssemblyData(
  data: AssemblyPreviewData,
  phase1: Phase1Result,
  categoryOverrides: Map<number, FaceCategory>,
  /** Grupos que se cortan. Con esto, la categoría automática ya no decide. */
  gruposDeCorte?: Set<number>,
): AssemblyPreviewData {
  const normalized = normalizeAssemblyPreviewData(data);

  // Guía interactiva bbox: usar piezas tal cual; no filtrar por descartes locales.
  if ((normalized.sequencePieces?.length ?? 0) > 0) {
    const pieces = normalized.sequencePieces!;
    const steps = normalized.steps ?? [];
    return {
      panels: normalized.panels.length > 0 ? normalized.panels : pieces.map((p) => ({
        id: p.id,
        category: p.category,
        source_group_id: 0,
        width_m: p.width_m,
        height_m: p.height_m,
        area_m2: p.width_m * p.height_m,
        centroid: p.position,
        normal: p.normal,
        label: p.id,
      })),
      elevations: normalized.elevations,
      steps,
      sequencePieces: pieces,
      viewerSchema: normalized.viewerSchema,
      totals: {
        ...contarMurosYPisos(pieces),
        total_panels: pieces.length,
      },
    };
  }

  const groupById = new Map(phase1.groups.map((g) => [g.id, g]));
  const sourcePanels = normalized.panels;
  const panels = sourcePanels.filter((p) => {
    if (p.source_group_id <= 0) return true;
    // Una pieza del set de corte se dibuja (§0.3), aunque su grupo figure como
    // descartado en la topología: pasa cuando queda como dueña de una fusión.
    // Sólo la esconde un descarte que el usuario acaba de pedir, mientras
    // llega el reporte que lo confirma.
    if (gruposDeCorte?.has(p.source_group_id)) {
      return categoryOverrides.get(p.source_group_id) !== "discard";
    }
    const group = groupById.get(p.source_group_id);
    if (!group) return true;
    return getEffectiveCategory(group, categoryOverrides) !== "discard";
  });
  const visibleIds = new Set(panels.map((p) => p.id));
  const steps = (normalized.steps ?? []).map((step) => ({
    ...step,
    panel_ids: step.panel_ids.filter((id) => visibleIds.has(id)),
  }));
  const sequencePieces = (normalized.sequencePieces ?? []).filter((p) =>
    visibleIds.has(p.id),
  );
  const elevations = Object.fromEntries(
    Object.entries(normalized.elevations).map(([key, elev]) => [
      key,
      { ...elev, panel_ids: (elev.panel_ids ?? []).filter((id) => visibleIds.has(id)) },
    ]),
  );
  return {
    panels,
    elevations,
    steps: steps.length > 0 ? steps : undefined,
    sequencePieces: sequencePieces.length > 0 ? sequencePieces : undefined,
    viewerSchema: normalized.viewerSchema,
    totals: {
      ...contarMurosYPisos(panels),
      total_panels: panels.length,
    },
  };
}

/** Las piezas de escalera se cuentan aparte: un peldaño no es un piso. */
function contarMurosYPisos(piezas: Array<{ id: string; category: string }>) {
  const sinEscaleras = piezas.filter((p) => claseDeEtiqueta(p.id) === null);
  return {
    wall_count: sinEscaleras.filter((p) => p.category === "wall").length,
    floor_count: sinEscaleras.filter((p) => p.category === "floor").length,
  };
}

const CLASE_DE_ESCALERA = { peldano: "Peldaño", zanca: "Zanca", descanso: "Descanso" } as const;

function categoryLabel(cat: string, etiqueta = "") {
  const clase = claseDeEtiqueta(etiqueta);
  if (clase) return CLASE_DE_ESCALERA[clase];
  if (cat === "wall") return "Muro";
  if (cat === "floor") return "Piso";
  return cat;
}

// ---------------------------------------------------------------------------
// Print-only panel card (simple, no interactivity)
// ---------------------------------------------------------------------------
function PrintPanelCard({ panel }: { panel: AssemblyPanel }) {
  return (
    <div className="border border-base-300 rounded-lg px-3 py-2 break-inside-avoid">
      <div className="flex items-center gap-2 mb-0.5">
        <span className="font-mono font-bold text-base">{panel.id}</span>
        <span className="text-xs text-base-content/50 uppercase tracking-wide">
          {categoryLabel(panel.category, panel.id)}
        </span>
      </div>
      <p className="text-xs text-base-content/60 font-mono">
        {fmt(panel.width_m)} × {fmt(panel.height_m)} cm &nbsp;|&nbsp;{" "}
        {conComa(panel.area_m2, 3)} m²
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Interactive sidebar panel card
// ---------------------------------------------------------------------------
function InteractivePanelCard({
  panel,
  isSelected,
  onSelect,
  escala,
  objetos = [],
}: {
  panel: AssemblyPanel;
  isSelected: boolean;
  onSelect: (id: string) => void;
  escala: number;
  /** §7.7: los objetos del .obj que forman la pieza (de más a menos superficie). */
  objetos?: string[];
}) {
  return (
    <button
      type="button"
      data-pieza={panel.id}
      aria-pressed={isSelected}
      onClick={() => onSelect(panel.id)}
      className={`w-full text-left rounded-lg border px-3 py-2 transition-all ${
        isSelected
          ? "bg-primary/10 border-primary/40 ring-1 ring-primary/30"
          : "bg-base-200/40 border-base-300/40 hover:bg-base-200 hover:border-base-300"
      }`}
    >
      <div className="flex items-center gap-2 mb-0.5">
        <span
          className={`font-mono font-bold text-sm ${isSelected ? "text-primary" : ""}`}
        >
          {panel.id}
        </span>
        <span className="badge badge-xs badge-ghost">{categoryLabel(panel.category, panel.id)}</span>
      </div>
      {objetos.length > 0 && (
        <p className="truncate text-xs text-base-content/70" title={objetos.join(", ")}>
          {objetos[0]}
          {objetos.length > 1 && <span className="text-base-content/50"> y {objetos.length - 1} más</span>}
        </p>
      )}
      {/* B9: primero cuánto mide en la maqueta (lo que se corta), después en el edificio. */}
      <p className="text-xs text-base-content/80">
        <span className="font-mono">{tamañoEnMaqueta(panel.width_m, panel.height_m, escala)}</span>{" "}
        <span className="text-base-content/60">en la maqueta</span>
      </p>
      <p className="text-[11px] text-base-content/55">
        <span className="font-mono">{tamañoEnEdificio(panel.width_m, panel.height_m)}</span> de edificio ·{" "}
        {panel.area_m2.toLocaleString("es-AR", { maximumFractionDigits: 2 })} m²
      </p>
    </button>
  );
}

/** E3: sacar piezas y elegir las parecidas está sólo en Modelo; desde acá se llega con la pieza ya elegida. */
const TEXTO_IR_A_MODELO = "Sacarla o elegir las parecidas";
const COLOR_DEL_VEREDICTO = { arma: "text-success", mirar: "text-warning", no_arma: "text-error" } as const;

/** B6: la pieza elegida, debajo del veredicto. Antes abría la lista entera y se llevaba el panel. */
function PiezaElegida({
  id,
  panel,
  tipo,
  escala,
  objetos,
  onVerEnModelo,
  onSoltar,
}: {
  id: string;
  panel?: AssemblyPanel;
  tipo: string;
  escala: number;
  objetos: string[];
  onVerEnModelo?: () => void;
  onSoltar: () => void;
}) {
  return (
    <section
      data-testid="pieza-elegida"
      aria-label="Pieza elegida"
      className="assembly-no-print my-1.5 rounded-lg border border-primary/50 bg-base-100 px-2.5 py-2"
    >
      <p className="text-sm leading-snug">
        <b className="font-mono text-primary">{id}</b> · {tipo}
        {panel && <> · {tamañoEnMaqueta(panel.width_m, panel.height_m, escala)} en la maqueta</>}
      </p>
      {(panel || objetos.length > 0) && (
        <p className="truncate text-xs text-base-content/70" title={objetos.join(", ") || undefined}>
          {panel && `${tamañoEnEdificio(panel.width_m, panel.height_m)} de edificio`}
          {objetos.length > 0 && `${panel ? " · " : ""}${objetos[0]}${objetos.length > 1 ? ` y ${objetos.length - 1} más` : ""}`}
        </p>
      )}
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {onVerEnModelo && (
          <button type="button" className="btn btn-outline btn-sm min-h-10 pointer-coarse:min-h-11" onClick={onVerEnModelo}>
            {TEXTO_IR_A_MODELO}
          </button>
        )}
        <button
          type="button"
          className="btn btn-ghost btn-sm min-h-10 pointer-coarse:min-h-11"
          onClick={onSoltar}
          title="Soltar la pieza elegida y volver a ver el edificio entero"
        >
          Soltar la pieza
        </button>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Elevation section — collapsible (interactive) / always-open (print)
// ---------------------------------------------------------------------------
function ElevationSection({
  label,
  panelIds,
  panelMap,
  selectedId,
  onSelect,
  escala,
  objetosDe,
}: {
  label: string;
  panelIds: string[];
  panelMap: Map<string, AssemblyPanel>;
  selectedId: string | null;
  onSelect: (id: string) => void;
  escala: number;
  objetosDe?: (id: string) => string[];
}) {
  const [open, setOpen] = useState(true);
  const panels = panelIds.map((id) => panelMap.get(id)).filter(Boolean) as AssemblyPanel[];
  // A3: una pieza tocada en el visor abre su grupo para poder mostrar su tarjeta.
  const contieneElegida = selectedId != null && panelIds.includes(selectedId);
  useEffect(() => {
    if (contieneElegida) setOpen(true);
  }, [contieneElegida]);

  return (
    <section className="border border-base-300/40 rounded-xl overflow-hidden print:border-base-300 print:mb-4">
      {/* Header — hidden on print, replaced by a plain heading */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="print:hidden flex items-center gap-2 w-full px-3 py-2.5 bg-base-200/70 hover:bg-base-200 transition-colors text-sm font-semibold text-base-content/80"
      >
        {open ? (
          <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-50" />
        ) : (
          <ChevronRight className="w-3.5 h-3.5 shrink-0 opacity-50" />
        )}
        <Layers className="w-3.5 h-3.5 shrink-0 text-primary/70" />
        <span className="flex-1 text-left">{label}</span>
        <span className="badge badge-sm badge-ghost font-mono">{panels.length}</span>
      </button>

      {/* Print heading */}
      <h3 className="hidden print:block px-3 pt-2 pb-1 text-sm font-bold uppercase tracking-wide text-base-content/70 border-b border-base-300">
        {label} ({panels.length} {panels.length === 1 ? "pieza" : "piezas"})
      </h3>

      {/* Panel list */}
      <div
        className={`px-2 py-2 space-y-1.5 print:grid print:grid-cols-3 print:gap-2 print:space-y-0 ${
          open ? "" : "print:block hidden"
        }`}
      >
        {panels.map((p) => (
          <div key={p.id}>
            {/* Interactive (screen) */}
            <div className="print:hidden">
              <InteractivePanelCard
                panel={p}
                isSelected={selectedId === p.id}
                onSelect={onSelect}
                escala={escala}
                objetos={objetosDe?.(p.id)}
              />
            </div>
            {/* Print-only */}
            <div className="hidden print:block">
              <PrintPanelCard panel={p} />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Totals strip
// ---------------------------------------------------------------------------
function TotalsStrip({ totals }: { totals: AssemblyPreviewData["totals"] }) {
  return (
    <div className="flex items-center gap-4 text-sm text-base-content/70">
      <span>
        <strong className="text-base-content">{totals.total_panels}</strong> piezas totales
      </span>
      <span className="opacity-30">·</span>
      <span>
        <strong className="text-base-content">{totals.wall_count}</strong> muros
      </span>
      {totals.floor_count > 0 && (
        <>
          <span className="opacity-30">·</span>
          <span>
            <strong className="text-base-content">{totals.floor_count}</strong> pisos
          </span>
        </>
      )}
      {totals.total_panels > totals.wall_count + totals.floor_count && (
        <>
          <span className="opacity-30">·</span>
          <span>
            <strong className="text-base-content">
              {totals.total_panels - totals.wall_count - totals.floor_count}
            </strong>{" "}
            de escaleras
          </span>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Full dimensions table (for "tabla" view)
// ---------------------------------------------------------------------------
function DimensionsTable({
  panels,
  selectedId,
  onSelect,
  escala,
}: {
  panels: AssemblyPanel[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  escala: number;
}) {
  return (
    <div className="overflow-auto">
      <table className="table table-sm w-full print:text-xs">
        <thead className="bg-base-200/60 print:bg-transparent">
          <tr className="text-base-content/50 text-xs uppercase tracking-wide">
            <th>ID</th>
            <th>Tipo</th>
            <th>En la maqueta</th>
            <th>Edificio (cm)</th>
            <th>Área (m²)</th>
          </tr>
        </thead>
        <tbody>
          {panels.map((p, i) => (
            <tr
              key={p.id}
              data-pieza={p.id}
              onClick={() => onSelect(p.id)}
              className={`cursor-pointer hover:bg-base-200 print:cursor-default print:hover:bg-transparent border-b border-base-200 print:border-base-300 ${
                selectedId === p.id ? "bg-primary/10" : i % 2 === 0 ? "" : "bg-base-200/30"
              }`}
            >
              <td className="font-mono font-bold text-primary">{p.id}</td>
              <td className="text-xs text-base-content/60">{categoryLabel(p.category, p.id)}</td>
              <td className="font-mono text-sm">{tamañoEnMaqueta(p.width_m, p.height_m, escala)}</td>
              <td className="font-mono text-sm text-base-content/60">{tamañoEnEdificio(p.width_m, p.height_m)}</td>
              <td className="font-mono text-sm">{conComa(p.area_m2, 3)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------------------------------------------------------------------------
// A8: hoja de impresión (texto oscuro sobre blanco, sin depender del tema)
// ---------------------------------------------------------------------------
const TINTA = "#111827";
const TINTA_SUAVE = "#4b5563";
const COLOR_NIVEL: Record<string, string> = { arma: "#166534", mirar: "#92400e", no_arma: "#991b1b" };

export function HojaDeImpresion({
  proyecto,
  escala,
  verificacion,
  totales,
  secciones,
  imagen,
  alLado,
}: {
  proyecto: string;
  escala: number;
  verificacion: import("@/core/verificacion").Verificacion | null | undefined;
  totales: AssemblyPreviewData["totals"];
  secciones: Array<{ titulo: string; piezas: AssemblyPanel[] }>;
  imagen: string | null;
  /** Lo mismo que se le pasa al panel: sin esto la hoja callaba las ventanas tapadas. */
  alLado?: DatosDeAlLado;
}) {
  const veredicto = verificacion ? veredictoUnico(verificacion, alLado) : null;
  const revisar = verificacion
    ? [
        ...paraRevisarEnTexto(verificacion),
        ...loImportante(verificacion, alLado)
          .filter((f) => f.tipo === "abertura")
          .map((f) => ({ texto: [f.titulo, ...(f.detalle ?? [])].join(". "), impide: false })),
      ]
    : [];
  const celda: React.CSSProperties = { padding: "2px 6px", borderBottom: "1px solid #d1d5db", textAlign: "left" };
  return (
    <div
      className="hoja-impresion hidden"
      aria-hidden
      style={{ color: TINTA, background: "#fff", fontFamily: "'Punto medio', var(--font-e2d), system-ui, sans-serif", fontSize: "11pt" }}
    >
      <header style={{ borderBottom: "2px solid #111827", paddingBottom: 6, marginBottom: 10 }}>
        <h1 style={{ fontSize: "18pt", fontWeight: 700, margin: 0 }}>Instructivo de armado · {proyecto}</h1>
        <p style={{ margin: "2px 0 0", color: TINTA_SUAVE }}>
          Escala {formatPrintScaleRatio(escala)} · {totales.total_panels} piezas ({totales.wall_count} muros
          {totales.floor_count > 0 ? `, ${totales.floor_count} pisos` : ""}
          {totales.total_panels > totales.wall_count + totales.floor_count
            ? `, ${totales.total_panels - totales.wall_count - totales.floor_count} de escaleras`
            : ""}
          ) · {textoMaterial(espesorMm(verificacion))}
        </p>
      </header>
      <p
        style={{
          fontSize: "13pt",
          fontWeight: 700,
          margin: "0 0 8px",
          color: veredicto ? COLOR_NIVEL[veredicto.nivel] : TINTA,
        }}
      >
        {veredicto ? veredicto.fraseSola : "Encaje sin verificar: el servidor no mandó el reporte."}
      </p>
      {imagen && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={imagen}
          alt="La maqueta terminada"
          style={{ maxWidth: "100%", maxHeight: "95mm", objectFit: "contain", objectPosition: "left", borderRadius: 2, marginBottom: 10 }}
        />
      )}
      {revisar.length > 0 && (
        <section style={{ marginBottom: 12, breakInside: "avoid" }}>
          <h2 style={{ fontSize: "12pt", fontWeight: 700, margin: "0 0 4px" }}>Lo que hay que revisar</h2>
          <ol style={{ margin: 0, paddingLeft: 18 }}>
            {revisar.map((r, i) => (
              <li key={i} style={{ marginBottom: 2 }}>
                {r.texto}
                {r.impide && <b style={{ color: COLOR_NIVEL.no_arma }}> · impide armar</b>}
              </li>
            ))}
          </ol>
        </section>
      )}
      <h2 style={{ fontSize: "12pt", fontWeight: 700, margin: "0 0 4px" }}>Piezas</h2>
      {secciones
        .filter((sec) => sec.piezas.length > 0)
        .map((sec) => (
          <section key={sec.titulo} style={{ marginBottom: 8, breakInside: "avoid" }}>
            <h3 style={{ fontSize: "10.5pt", fontWeight: 700, margin: "4px 0 2px" }}>
              {sec.titulo} ({sec.piezas.length})
            </h3>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "10pt" }}>
              <thead>
                <tr>
                  <th style={celda}>Pieza</th>
                  <th style={celda}>Tipo</th>
                  <th style={celda}>En la maqueta</th>
                  <th style={{ ...celda, color: TINTA_SUAVE }}>En el edificio</th>
                </tr>
              </thead>
              <tbody>
                {sec.piezas.map((p) => (
                  <tr key={p.id}>
                    <td style={{ ...celda, fontFamily: "monospace", fontWeight: 700 }}>{p.id}</td>
                    <td style={celda}>{categoryLabel(p.category, p.id)}</td>
                    <td style={celda}>{tamañoEnMaqueta(p.width_m, p.height_m, escala)}</td>
                    <td style={{ ...celda, color: TINTA_SUAVE }}>{tamañoEnEdificio(p.width_m, p.height_m)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ))}
    </div>
  );
}

/** Claves de los botones de fuera de la lista, para marcar cuál recalcula. */
const CLAVE_VANOS = "vanos";
const CLAVE_ESCALERAS = "escaleras";
const CLAVE_CARAS = "cara:";
const CLAVE_ESCALA = "escala";
const CLAVE_SACAR = "sacar";
/** Los únicos botones de «Primero, esto» que cortan algo que faltaba. */
/** Lo que la persona elige, no un arreglo: se hizo aunque el reporte diga lo mismo. */
const CLAVES_DE_LO_QUE_SE_ELIGE = [CLAVE_VANOS, CLAVE_ESCALERAS, CLAVE_CARAS];
const CLAVES_DE_LO_QUE_FALTA = [`${CLAVE_LO_IMPORTANTE}piso`, `${CLAVE_LO_IMPORTANTE}pared`];

// ---------------------------------------------------------------------------
// Main AssemblyWindow component
// ---------------------------------------------------------------------------

/** Lo que llega cuando nadie dice cómo se llama el proyecto. */
const SIN_NOMBRE = "Proyecto";

export interface AssemblyWindowProps {
  data: AssemblyPreviewData | null;
  loading: boolean;
  error: string | null;
  phase1: Phase1Result;
  categoryOverrides: Map<number, FaceCategory>;
  /** Decisiones de quién cede en encuentros pared-pared (live de revisión). */
  wallWallDecisions?: WallWallDecisions;
  projectName?: string;
  onClose: () => void;
  /** Vuelve a pedir la verificación; si devuelve una promesa, se espera para avisar el resultado. */
  onReload: () => void | Promise<void>;
  /**
   * Aplica una acción de un problema de la verificación: fusiona `aplicar` con
   * el estado de la revisión y vuelve a pedir el nesting. El reporte siguiente
   * es la verdad; acá no se lleva la cuenta.
   */
  onAplicarAccion?: (aplicar: AplicarAccion) => Promise<void>;
  /**
   * Vuelve al estado anterior a la última acción aplicada y re-pide la
   * verificación. Resuelve `false` si no había nada que deshacer.
   */
  onDeshacerAccion?: () => Promise<boolean>;
  /** §6.14: quitar una corrección de borde del estado y volver a pedir. */
  onQuitarCorreccion?: (par: { grupo: number; contra: number }) => void;
  /** §6.21: deshacer una edición de borde a mano. */
  onQuitarEdicion?: (e: Pick<EdicionDeBorde, "grupo" | "borde">) => void;
  /** B9: quitar de una vez todas las correcciones que no se aplicaron (un solo cálculo). */
  onQuitarSinAplicar?: VerificacionPanelProps["onQuitarSinAplicar"];
  /** §7.19: sacar piezas del corte, o recuperarlas, todas de una vez. */
  onSacarPiezas?: (grupos: number[], sacar: boolean) => void;
  /** Con qué se recuerda la respuesta a «¿Las cortamos?» (el id del archivo). */
  proyecto?: string | null;
  /**
   * Efectos previstos de las acciones del estado actual (§3.2). El backend los
   * calcula en segundo plano: se consulta hasta que estén todos.
   */
  onPedirEfectos?: () => Promise<EfectosVerificacion>;
  /** Arreglo con IA (§7.15). Sin esto no se ofrece. */
  arregloIA?: ServicioArregloIA<void>;
  /** Elegir una pieza acá la deja elegida también en Modelo. */
  onSeleccionarGrupo?: (grupo: number | null) => void;
  /** Pasa a Modelo con esa pieza elegida: ahí se saca o se eligen las parecidas. */
  onVerEnModelo?: (grupo: number) => void;
  /**
   * En modo Modelo queda montado y oculto, sin dibujar: volver a Armado no
   * reconstruye la maqueta (en el modelo grande eran varios segundos).
   */
  oculto?: boolean;
  /** D2: sale a Subir, guardando, para cambiar cuánto mide el edificio. */
  onCambiarMedida?: () => void;
  /** D1: girar el edificio (lo mismo que «Rotar eje» en Modelo). */
  onGirar?: () => void;
  /** Se está recalculando el modelo en el servidor. */
  recalculando?: boolean;
  /** Grupos de un nudo a abrir apenas llegue el reporte (§6.12: desde la plancha). */
  nudoInicial?: number[] | null;
}

/** Qué quiere decir cada color del visor con "Color: estado". */
function ReferenciaDeColores() {
  const c = useColoresDeArmado();
  const filas = [
    [c.ok, "encaja"],
    [c.revisar, "para mirar"],
    [c.no_arma, "no arma"],
    [c.sin_verificar, "sin comprobar"],
  ];
  return (
    <ul data-tour="armado-referencia" className="assembly-no-print flex flex-wrap gap-x-4 gap-y-1 px-3 py-2 border-b border-base-300/30 text-xs bg-base-100" aria-label="Qué quiere decir cada color">
      {filas.map(([color, texto]) => (
        <li key={texto} className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-[2px]" style={{ backgroundColor: color }} />
          {texto}
        </li>
      ))}
    </ul>
  );
}

export default function AssemblyWindow({
  data,
  loading,
  error,
  phase1,
  categoryOverrides,
  wallWallDecisions,
  projectName = SIN_NOMBRE,
  onClose,
  onReload,
  onAplicarAccion,
  onDeshacerAccion,
  onQuitarCorreccion,
  onQuitarEdicion,
  onQuitarSinAplicar,
  onSacarPiezas,
  proyecto = null,
  onPedirEfectos,
  arregloIA,
  onSeleccionarGrupo,
  onVerEnModelo,
  oculto = false,
  onCambiarMedida,
  onGirar,
  recalculando = false,
  nudoInicial = null,
}: AssemblyWindowProps) {
  const [selectedPanelId, setSelectedPanelId] = useState<string | null>(null);
  const [view, setView] = useState<"elevations" | "table">("elevations");
  // Reporte y piezas recortadas de `/verificacion`. Se llama `nestingData` en
  // lo que sigue porque tiene la misma forma, sin las planchas.
  const { instructivoData: nestingData, scale, vanosAbiertos, cortarEscaleras, caras, placaMm, fileId } = useProjectContext();
  // Espesor de la placa elegida (§7.11) a la escala actual. No se lee de la topología:
  // con el instructivo abierto queda la de antes de cambiar la escala o la placa.
  const slabThicknessM = resolveSlabThicknessM(placaMm / 1000, scale);

  /**
   * El set de corte (`placements` de `/nesting-preview`) es la ÚNICA fuente del
   * instructivo: las mismas piezas que el DXF, con sus nombres y su contorno.
   * Antes se elegía en runtime entre éste y `topology.placements` según cuál
   * trajera más contornos, y el visor dibujaba cosas distintas según el
   * proyecto y según si el nesting había respondido.
   */
  const setDeCorte = nestingData?.nestingPlacements;
  const hayCorte = (setDeCorte?.size ?? 0) > 0;
  /** Topología con los nombres de la plancha: todos los cruces por etiqueta quedan alineados con el DXF. */
  const phase1Corte = useMemo(
    () => (setDeCorte && setDeCorte.size > 0 ? conEtiquetasDeCorte(phase1, setDeCorte) : phase1),
    [phase1, setDeCorte],
  );

  // Ya no se cierra con Escape: no es una ventana, es el modo Armado de la
  // revisión (§7). Se cambia de modo con el selector.

  // Diagnóstico: si el backend no manda `assembly_steps`, el orden de armado
  // usa un respaldo del front (por eso puede verse "igual que antes").
  useEffect(() => {
    if (!data) return;
    const n = phase1.assemblySteps?.length ?? 0;
    if (n === 0) {
      console.warn(
        "[instructivo] topology.assembly_steps ausente: el backend aún no envía el orden de armado; usando respaldo del front.",
      );
    } else {
      console.info(`[instructivo] usando assembly_steps del backend (${n} pasos).`);
    }
  }, [data, phase1.assemblySteps]);

  const displayData = useMemo(
    () =>
      data
        ? filterAssemblyData(
            data,
            phase1,
            categoryOverrides,
            hayCorte && setDeCorte ? new Set(setDeCorte.keys()) : undefined,
          )
        : null,
    [data, phase1, categoryOverrides, hayCorte, setDeCorte],
  );

  const panelMap = useMemo(
    () => new Map((displayData?.panels ?? []).map((p) => [p.id, p])),
    [displayData],
  );

  // Orden de revelación: SIEMPRE `assembly_steps` del backend cuando viene
  // (contrato), sin importar si los datos son del preview o del ZIP. Si no hay
  // assembly_steps, se usa el orden de la guía (pasos/elevaciones).
  const assemblySteps = useMemo(() => {
    if (!displayData) return [];
    const validLabels = new Set(displayData.panels.map((p) => p.id));
    return conPasosDeEscaleras(
      stepsFromAssemblySteps(phase1Corte, categoryOverrides, validLabels) ??
        resolveAssemblySteps(displayData),
      nestingData?.verificacion?.escaleras ?? [],
      (id) => {
        const p = displayData.panels.find((x) => x.id === id);
        return p && claseDeEtiqueta(id) === null && Math.abs(p.normal.y) > 0.25 ? p.centroid.y : null;
      },
    );
  }, [displayData, phase1Corte, categoryOverrides, nestingData?.verificacion]);

  // Cuerpo = malla del modelo + engrosado inward + clips de cesión.
  const liftContext = useMemo<AssemblyLiftContext>(() => {
    const labelToGroupId = new Map<string, number>();
    const faceIndicesByLabel = new Map<string, number[]>();
    const normalByGroupId = new Map<number, Vec3>();
    const centroidByGroupId = new Map<number, Vec3>();
    const groupById = new Map(phase1.groups.map((g) => [g.id, g]));
    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (const g of phase1Corte.groups) {
      const label = groupLabel(g, phase1Corte.panelIdByGroup);
      labelToGroupId.set(label, g.id);
      // Con set de corte NO hay respaldo a la malla del modelo: una pieza sin
      // contorno de corte no se dibuja inventada, se cuenta como faltante.
      if (!hayCorte) faceIndicesByLabel.set(label, g.faceIndices);
      normalByGroupId.set(g.id, g.representativeNormal);
      centroidByGroupId.set(g.id, g.centroid);
      cx += g.centroid.x;
      cy += g.centroid.y;
      cz += g.centroid.z;
    }
    // Piezas del set de corte sin grupo en la topología del front: se cortan,
    // así que también tienen que poder ubicarse por su etiqueta.
    if (hayCorte && setDeCorte) {
      for (const [groupId, pl] of setDeCorte) {
        if (groupById.has(groupId)) continue;
        labelToGroupId.set(pl.panelId || `G${groupId}`, groupId);
        normalByGroupId.set(groupId, pl.normal);
        centroidByGroupId.set(groupId, centroDePlacement(pl));
      }
    }
    const n = Math.max(phase1.groups.length, 1);
    const buildingCentroid = { x: cx / n, y: cy / n, z: cz / n };

    const plateJointsByGroupId = new Map<number, PlateJoint[]>();
    for (const j of nestingData?.plateJoints ?? []) {
      const arr = plateJointsByGroupId.get(j.cutId);
      if (arr) arr.push(j);
      else plateJointsByGroupId.set(j.cutId, [j]);
    }

    const decisions = wallWallDecisions ?? new Map<number, number>();
    const yieldClips = buildYieldClipSpecs(
      phase1.wallWallJoints ?? [],
      phase1.joints ?? [],
      phase1.groups,
      decisions,
      slabThicknessM,
    );

    // Piezas finales del backend: traen el contorno ya recortado, así que el
    // instructivo muestra la maqueta que se arma y no la proyección del modelo.
    const finalPieceById = new Map(
      (nestingData?.finalPieces ?? []).map((fp) => [fp.id, fp]),
    );

    // Ruta alternativa al mismo resultado: marcos recortados + el contorno de
    // corte de cada pieza en la plancha.
    const nestingPanelByLabel = new Map<string, NestingPanel>();
    for (const result of [nestingData?.wallNesting, nestingData?.floorNesting]) {
      for (const sheet of result?.sheets ?? []) {
        for (const placed of sheet.panels) {
          nestingPanelByLabel.set(placed.panel.id, placed.panel);
        }
      }
    }

    return {
      labelToGroupId,
      faces: phase1.faces,
      faceIndicesByLabel,
      plateJointsByGroupId,
      normalByGroupId,
      centroidByGroupId,
      groupById,
      yieldClips,
      buildingCentroid,
      finalPieceById,
      nestingPlacementByGroupId: hayCorte ? setDeCorte : undefined,
      nestingPanelByLabel,
    };
  }, [phase1, phase1Corte, hayCorte, setDeCorte, nestingData, wallWallDecisions, slabThicknessM]);

  // Choques del chequeo de ensamble, lo más grave primero.
  /**
   * Veredicto del backend sobre las piezas que se cortan. `undefined`: backend
   * que no lo conoce, se sigue con `assemblyWarnings`. Si viene (aunque sea
   * null), la lista vieja deja de mostrarse: salía de un chequeo sobre el
   * MODELO y contradecía a éste.
   */
  const verificacion = nestingData?.verificacion;
  // C2: Planchas y Descarga nombran lo que se saca con el código que la persona vio acá.
  useEffect(() => recordarCodigos(fileId, verificacion), [fileId, verificacion]);
  /** §7.7: "A1 · Muro_Sur" en la tarjeta de cada pieza. */
  const objetosDePieza = useCallback(
    (id: string) => verificacion?.piezas.get(id)?.objetos ?? [],
    [verificacion],
  );
  /**
   * Avisos de la subida más los de la generación a esta escala (fusiones
   * automáticas, piezas más finas que la placa). Antes sólo se veían los de la
   * subida, que no dependen de la escala.
   */
  const avisosTodos = useMemo(
    () => [...new Set([...phase1.warnings, ...(nestingData?.warnings ?? [])])],
    [phase1.warnings, nestingData?.warnings],
  );
  /**
   * Aberturas que salen CERRADAS (§0.4): algo del modelo dentro del vano ocupa
   * la placa del muro. Va a la vista, fuera de los avisos plegados: es la
   * diferencia entre una maqueta con ventanas y una sin ventanas.
   */
  // §7.6: el dato `aberturas_cerradas`. Sólo un backend anterior, que no lo
  // manda (`undefined`), cae a reconocer el texto.
  const aberturasCerradas = nestingData?.aberturasCerradas;
  const avisoAberturas =
    aberturasCerradas === undefined
      ? (avisosTodos.find((w) => esAvisoAberturasCerradas(w)) ?? null)
      : aberturasCerradas && aberturasCerradas.total > 0
        ? aberturasCerradas.texto || `${aberturasCerradas.aberturas ?? aberturasCerradas.total} abertura(s) salen cerradas.`
        : null;
  /** Las que salen cerradas porque se pidió: en aberturas (§7.7) o, con un backend anterior, en grupos. */
  const pedidasCerrar = !aberturasCerradas
    ? 0
    : aberturasCerradas.vanosAbiertos
      ? 0
      : (aberturasCerradas.aberturas ?? aberturasCerradas.porCausa.se_pidio_cerrar ?? 0);
  /** Sin reporte no hay «Primero, esto»: las que quedan cerradas sin pedirlo se dicen en su cartel. */
  const avisoSinReporte =
    !verificacion && avisoAberturas && (!aberturasCerradas || aberturasCerradasSinPedir(aberturasCerradas) > 0) ? avisoAberturas : null;
  /** B4: cuántos elementos van en acetato, contado igual que en el reporte (`no_se_cortan`, tipo `acetato`). */
  const acetatoReporte = verificacion?.noSeCortan.find((x) => x.tipo === "acetato");
  const cantidadAcetato = acetatoReporte ? acetatoReporte.cantidad : null;
  const [aberturasPlegado, setAberturasPlegado] = useState(false);
  // B4/B2: el aviso de texto de los vanos repite lo que dicen el cartel de
  // aberturas y "Objetos que no se cortan": con el dato, no se lista otra vez.
  const avisos = avisosTodos.filter(
    (w) => w !== avisoAberturas && !(acetatoReporte && /acetato/i.test(w)),
  );
  /** §7.1: los grupos que van en acetato, de la lista del backend (no del texto del aviso). */
  const acetato = useMemo(() => nestingData?.acetato ?? [], [nestingData?.acetato]);
  /** La malla del modelo de unos grupos (los que no tienen pieza de MDF). */
  const gruposPorId = useMemo(() => new Map(phase1.groups.map((g) => [g.id, g])), [phase1.groups]);
  const mallasDeGrupos = useCallback(
    (ids: number[]) =>
      ids.flatMap((id) => {
        const g = gruposPorId.get(id);
        if (!g) return [];
        const caras = g.faceIndices.map((i) => phase1.faces[i]).filter(Boolean);
        const { positions } = liftFaces(caras);
        return positions.length >= 9 ? [{ id, positions, centro: g.centroid }] : [];
      }),
    [gruposPorId, phase1.faces],
  );
  /** Su malla del modelo, para dibujarlos transparentes en el armado. */
  const piezasAcetato = useMemo(
    () => (acetato.length === 0 ? [] : mallasDeGrupos(acetato)),
    [acetato, mallasDeGrupos],
  );

  /**
   * Etiqueta de un grupo para nombrar sus caras alineadas (§7.2): la de su
   * pieza; si está dentro de otra, la de ésa.
   */
  const etiquetaDeGrupo = useCallback(
    (g: number): string => {
      const propia = nestingData?.nestingPlacements?.get(g)?.panelId;
      if (propia) return propia;
      const dueño = nestingData?.absorbedGroups?.get(g);
      const deDueño = dueño != null ? nestingData?.nestingPlacements?.get(dueño)?.panelId : undefined;
      return deDueño ?? `grupo ${g}`;
    },
    [nestingData],
  );
  const cantidadEscaleras = nestingData?.verificacion?.escaleras?.length ?? 0;
  const carasAlineadas = Object.entries(caras).map(([g, cara]) => ({ grupo: Number(g), cara }));
  /** Clave de lo abierto en la lista: `n:<id>` un nudo, `p:<id>` un problema. */
  const [seleccion, setSeleccion] = useState<string | null>(null);
  const [colorElegido, setColorPorEstado] = useState(false);
  const efectoDelRecorrido = useUIStore((s) => s.pasoDelRecorrido?.efecto ?? null);
  // En el paso del color, el recorrido lo muestra andando; al salir vuelve a lo elegido.
  const colorPorEstado = colorElegido || efectoDelRecorrido === "color-estado";
  const problemaActivo = useMemo(() => {
    const foco = focoDe(verificacion, seleccion);
    // C5: el cartel del 3D dice lo mismo que la lista, con la medida de la maqueta primero.
    const hueco = seleccion?.startsWith("h:") ? verificacion?.huecos.find((h) => `h:${h.id}` === seleccion) : null;
    return foco && hueco ? { ...foco, titulo: tituloHuecoEnMaqueta(hueco) } : foco;
  }, [verificacion, seleccion]);
  /**
   * Un faltante o una escalera (§2.7, §2.8) no tienen pieza: se muestra la
   * malla del modelo de TODOS sus grupos.
   */
  const partesDelModelo = useMemo(
    () => mallasDeGrupos(problemaActivo?.gruposModelo ?? []),
    [problemaActivo, mallasDeGrupos],
  );
  /**
   * Grupos del nudo abierto. Cada reporte renumera nudos y etiquetas, pero no
   * los ids de grupo (§2.2): con esto la ficha sigue abierta en el MISMO lugar
   * después de una acción, o se cierra si ese lugar desapareció.
   */
  const gruposSeleccion = useRef<{ tipo: string; grupos: number[] } | null>(null);
  /**
   * C6: después de un cambio el panel vuelve arriba, al veredicto nuevo. `pedido` se
   * prende al aplicar o deshacer; `quieto`, al subir, para que el lugar que sigue abierto
   * (o que el reporte nuevo renumeró) no vuelva a bajar la lista.
   */
  const volverArriba = useRef({ pedido: false, quieto: false });
  const listaRef = useRef<HTMLElement>(null);
  const elegirPiezaRef = useRef<(id: string | null) => void>(() => {});
  const seleccionar = useCallback(
    (clave: string | null) => {
      volverArriba.current.quieto = false;
      // «Ver» de un renglón que es una pieza entera, no un lugar.
      if (clave?.startsWith("pz:")) return elegirPiezaRef.current(clave.slice(3));
      setSeleccion(clave);
      // El lugar y la pieza elegidos se excluyen: manda lo último que se tocó.
      if (clave) setSelectedPanelId(null);
      const grupos = gruposDeClave(verificacion, clave);
      gruposSeleccion.current = grupos && clave ? { tipo: clave[0], grupos } : null;
    },
    [verificacion],
  );
  // §6.12: un error tocado en la plancha abre su nudo, por grupos (el reporte
  // del instructivo numera los nudos a su manera). Una sola vez.
  const nudoInicialUsado = useRef(false);
  useEffect(() => {
    if (nudoInicialUsado.current || !nudoInicial || !verificacion) return;
    // Si la persona ya eligió otra cosa, no se le cambia.
    if (seleccion != null || selectedPanelId != null) {
      nudoInicialUsado.current = true;
      return;
    }
    const lugar = lugarDeGrupos(verificacion, nudoInicial, (g) => {
      const dueño = nestingData?.absorbedGroups?.get(g) ?? g;
      return phase1Corte.panelIdByGroup?.[dueño];
    });
    // Sin coincidencia se espera el próximo reporte (el primero puede ser el
    // guardado, de antes de recalcular): no se elige un lugar parecido.
    if (!lugar) return;
    nudoInicialUsado.current = true;
    if ("clave" in lugar) seleccionar(lugar.clave);
    else handleSelectPanel(lugar.pieza);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nudoInicial, verificacion, seleccionar]);
  // Un nudo o un hueco se vuelve a encontrar por sus grupos (§2.2, §2.6).
  useEffect(() => {
    const sel = gruposSeleccion.current;
    const igual = sel && verificacion ? mismaSeleccion(verificacion, sel.tipo, sel.grupos) : null;
    setSeleccion(igual);
    if (!igual) gruposSeleccion.current = null;
    if (volverArriba.current.pedido) {
      volverArriba.current = { pedido: false, quieto: true };
      if (listaRef.current) listaRef.current.scrollTop = 0;
    }
  }, [verificacion]);

  /**
   * La acción que está recalculando (§3.1). NO termina cuando vuelve
   * `onAplicarAccion` — eso sólo dispara la recarga —, sino cuando llega OTRO
   * reporte, cuando la recarga falla o cuando vence. Antes terminaba enseguida:
   * los botones volvían a habilitarse mientras el backend seguía calculando.
   */
  const [enCurso, setEnCurso] = useState<{
    clave: string;
    indice: number;
    etiqueta: string;
    resumen: ResumenVerificacion | null;
    /** El nudo tocado, para decir si sigue igual. */
    grupos: number[];
    /** La escala con la que se aplicó: si el reporte nuevo viene en otra, se explica. */
    escala?: number | null;
    /** El reporte vigente al aplicar: hasta que no llegue OTRO no hay "después". */
    reporte: Verificacion | null | undefined;
    /** §7.6: viene al lado del reporte. */
    aberturas?: AberturasCerradas | null;
    /** Sacó una pieza entera: no "resolvió" nada, la maqueta queda sin ella. */
    saco?: boolean;
    /** Deshacer: recalcula igual, pero no hay un antes y después que contar. */
    sinComparar?: boolean;
  } | null>(null);
  const [errorAccion, setErrorAccion] = useState<string | null>(null);
  /**
   * Una acción falló o venció: el cambio ya quedó en la revisión pero el
   * reporte que se ve es el anterior. Se ofrece deshacerla además de reintentar.
   */
  const [accionFallida, setAccionFallida] = useState(false);
  /** Qué cambió con la última acción: la misma frase que en Planchas. */
  const [comparacion, setComparacion] = useState<{ etiqueta: string; q: QueCambio } | null>(null);
  /** B8: la línea que explica un reporte recalculado a otra escala. */
  const [avisoEscala, setAvisoEscala] = useState<string | null>(null);

  // Llegó el reporte nuevo: antes y después (§3).
  useEffect(() => {
    if (!enCurso || !verificacion || verificacion === enCurso.reporte) return;
    if (!enCurso.sinComparar) {
      const q = queCambio(enCurso.reporte, verificacion, {
        saco: enCurso.saco,
        cortaba: CLAVES_DE_LO_QUE_FALTA.includes(enCurso.clave),
        lugar: enCurso.grupos,
        siNada:
          enCurso.clave === CLAVE_ARREGLO_IA
            ? "Listo: abajo está lo que cambió. El resultado del armado quedó igual."
            : CLAVES_DE_LO_QUE_SE_ELIGE.some((c) => enCurso.clave.startsWith(c))
              ? HECHO_SIN_CAMBIOS
              : undefined,
        aberturas: { antes: enCurso.aberturas, despues: aberturasCerradas },
      });
      // Cambiar la escala desde el selector ya lo explica su propia línea (B8): el cartel, sólo si cambió algo.
      if (enCurso.clave !== CLAVE_ESCALA || q.cambio) setComparacion({ etiqueta: enCurso.etiqueta, q });
    }
    if (enCurso.escala != null && verificacion.escala !== enCurso.escala) {
      setAvisoEscala(
        textoEscalaRecalculada(
          verificacion.escala,
          verificacion.espesorPlacaMm || 3,
          enCurso.resumen?.unionesNoArma ?? null,
          verificacion.resumen.unionesNoArma,
        ),
      );
    }
    setEnCurso(null);
  }, [verificacion, enCurso, aberturasCerradas]);

  // Un reporte nuevo (un reintento, o el resultado tardío de uno que venció)
  // deja sin efecto el aviso de error.
  useEffect(() => {
    setErrorAccion(null);
    setAccionFallida(false);
  }, [verificacion]);

  // Falló la recarga: se rehabilita todo y se dice por qué.
  useEffect(() => {
    if (!enCurso || !error) return;
    setErrorAccion(error);
    setAccionFallida(!enCurso.sinComparar);
    setEnCurso(null);
  }, [error, enCurso]);

  // Venció. El contrato pide esperar al menos 60 s: el primer pedido de un
  // modelo grande tarda 9 a 19 s y uno no previsto 4 a 8 s. Pasado un margen
  // amplio, se suelta la pantalla en vez de dejarla trabada.
  useEffect(() => {
    if (!enCurso) return;
    const t = setTimeout(() => {
      setErrorAccion(
        "El backend no respondió a tiempo. Podés reintentar; si el resultado llega igual, se va a ver solo.",
      );
      setAccionFallida(!enCurso.sinComparar);
      setEnCurso(null);
    }, 90_000);
    return () => clearTimeout(t);
  }, [enCurso]);

  const aplicarAccion = useCallback(
    async (accion: AccionProblema, clave: string, indice: number) => {
      if (!onAplicarAccion || !accion.aplicar) return;
      const nudo = verificacion?.nudos.find((n) => claveNudo(n.id) === clave) ?? null;
      volverArriba.current.pedido = true;
      setComparacion(null);
      setErrorAccion(null);
      setAccionFallida(false);
      setEnCurso({
        clave,
        indice,
        etiqueta: accion.etiqueta,
        saco: piezasQueSaca(accion) !== null,
        resumen: verificacion?.resumen ?? null,
        grupos: nudo?.grupos ?? [],
        aberturas: aberturasCerradas,
        escala: verificacion?.escala ?? null,
        reporte: verificacion,
      });
      setAvisoEscala(null);
      try {
        await onAplicarAccion(accion.aplicar as AplicarAccion);
      } catch (e) {
        setErrorAccion(e instanceof Error ? e.message : "No se pudo aplicar la acción.");
        setEnCurso(null);
      }
    },
    [onAplicarAccion, verificacion, aberturasCerradas],
  );

  // Deshacer es volver a mandar el estado anterior a `/verificacion` (§3): el
  // backend lo tiene guardado y responde al instante, pero es un pedido, así
  // que pasa por el mismo "Recalculando…" que una acción.
  const deshacer = useCallback(async () => {
    if (!onDeshacerAccion) return;
    volverArriba.current.pedido = true;
    setComparacion(null);
    setErrorAccion(null);
    setAccionFallida(false);
    setEnCurso({
      clave: "",
      indice: -1,
      etiqueta: "Deshacer",
      resumen: verificacion?.resumen ?? null,
      grupos: [],
      escala: verificacion?.escala ?? null,
      reporte: verificacion,
      sinComparar: true,
    });
    setAvisoEscala(null);
    try {
      // Sin nada que deshacer no va a llegar ningún reporte: no se espera.
      if (!(await onDeshacerAccion())) setEnCurso(null);
    } catch (e) {
      setErrorAccion(e instanceof Error ? e.message : "No se pudo deshacer.");
      setEnCurso(null);
    }
  }, [onDeshacerAccion, verificacion]);

  /**
   * Efecto previsto de cada botón (§3.2). Con la respuesta de `/verificacion`
   * llegan los que ya estaban calculados; el resto se consulta cada 1,5 s hasta
   * que estén todos. Lo consultado vale sólo para el reporte con el que se
   * pidió: otro reporte es otro estado, con otros efectos.
   */
  const [consultados, setConsultados] = useState<{
    reporte: object;
    efectos: EfectosVerificacion;
  } | null>(null);
  const efectosIniciales = nestingData?.efectos;
  const efectos =
    consultados && consultados.reporte === verificacion ? consultados.efectos : efectosIniciales;
  const reintentoSinSesion = useRef(false);
  const accionEnCurso = enCurso !== null;
  useEffect(() => {
    // Mientras recalcula no se consulta: el pedido ya iría con el estado nuevo
    // y borraría los textos de los botones que todavía se ven.
    if (!verificacion || !onPedirEfectos || accionEnCurso) return;
    if (!efectosIniciales || efectosIniciales.listo) return;
    const reporte = verificacion;
    let vivo = true;
    let fallos = 0;
    let consultas = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const consultar = async () => {
      consultas += 1;
      try {
        const e = await onPedirEfectos();
        if (!vivo) return;
        fallos = 0;
        if (e.sinSesion) {
          // El backend perdió la memoria de este modelo (se reinició): se
          // vuelve a pedir la verificación, una sola vez.
          if (!reintentoSinSesion.current) {
            reintentoSinSesion.current = true;
            onReload();
          }
          return;
        }
        reintentoSinSesion.current = false;
        setConsultados({ reporte, efectos: e });
        if (e.listo) return;
      } catch {
        if (!vivo) return;
        fallos += 1;
        // Los botones funcionan igual sin el texto: no se insiste.
        if (fallos >= 3) return;
      }
      // En el modelo grande del contrato terminan en ~90 s; el tope es amplio.
      if (consultas < 240) timer = setTimeout(consultar, 1500);
    };
    timer = setTimeout(consultar, 1000);
    return () => {
      vivo = false;
      clearTimeout(timer);
    };
    // `onPedirEfectos` y `onReload` cambian con cada edición de la revisión;
    // lo que define una ronda de consultas es el reporte.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [verificacion, accionEnCurso, efectosIniciales]);

  const assemblyWarnings = useMemo(
    () => sortWarningsBySeverity(nestingData?.assemblyWarnings ?? []),
    [nestingData],
  );

  const assemblyPieces = useMemo(
    () => (displayData ? buildAssemblyPieces(displayData, assemblySteps, liftContext) : []),
    [displayData, assemblySteps, liftContext],
  );

  /**
   * Piezas que NO salieron de un contorno recortado: se dibujaron con la malla
   * cruda del modelo, o como caja. Importa decirlo porque el síntoma engaña —
   * un muro macizo del modelo tiene DOS pieles, así que la malla cruda lo dibuja
   * como dos placas paralelas y parece que el instructivo inventara paredes.
   */
  const piezasSinRecortar = useMemo(
    () =>
      assemblyPieces.filter(
        (p) => p.liftSource === "faces" || p.liftSource === "box",
      ).length,
    [assemblyPieces],
  );

  /**
   * Lo que se dibuja. Con set de corte, sólo piezas con su contorno de corte:
   * una pieza sin contorno no se reemplaza por una caja ni por la malla del
   * modelo, porque eso es justamente dibujar algo que no se va a cortar.
   */
  const piezasDibujables = useMemo(
    () => (hayCorte ? assemblyPieces.filter((p) => p.lifted) : assemblyPieces),
    [assemblyPieces, hayCorte],
  );


  /**
   * Volcado de diagnóstico: `?dumpPieza=A4` una pieza, `?dumpPieza=*` todas.
   * Imprime de qué fuente salió cada una, el marco crudo del backend, los
   * números finales y las tres comprobaciones (coplanaridad, área, esquina).
   * Sólo lee: no cambia nada de lo que se dibuja.
   */
  useEffect(() => {
    if (typeof window === "undefined") return;
    const selector = new URLSearchParams(window.location.search).get("dumpPieza");
    if (!selector || assemblyPieces.length === 0) return;
    logAssemblyDump(
      buildAssemblyDump(
        assemblyPieces,
        {
          labelToGroupId: liftContext.labelToGroupId,
          placementByGroupId: liftContext.nestingPlacementByGroupId,
        },
        selector,
      ),
    );
  }, [assemblyPieces, liftContext]);

  /** Grupo de cada etiqueta de pieza, para compartir la selección con el modo Modelo. */
  const grupoDeEtiqueta = liftContext.labelToGroupId;
  const handleSelectPanel = useCallback(
    (id: string | null) => {
      setSelectedPanelId(id);
      // A3: elegir una pieza suelta el lugar que estuviera abierto.
      if (id) {
        setSeleccion(null);
        gruposSeleccion.current = null;
      }
      onSeleccionarGrupo?.(id ? (grupoDeEtiqueta.get(id) ?? null) : null);
    },
    [onSeleccionarGrupo, grupoDeEtiqueta],
  );
  /** A3: tocar una tarjeta (o la misma pieza en el visor) la elige; el segundo toque la suelta. */
  const alternarPanel = useCallback(
    (id: string) => handleSelectPanel(alternarPieza(selectedPanelId, id)),
    [handleSelectPanel, selectedPanelId],
  );
  elegirPiezaRef.current = handleSelectPanel;
  /**
   * B6: la lista de piezas la abre sólo la persona. Elegir una en el 3D la muestra en su
   * tarjeta, debajo del veredicto, y no mueve el panel.
   */
  const [listaAbierta, setListaAbierta] = useState(false);
  // En los pasos del recorrido que muestran el panel, abierta: uno de ellos la explica.
  const recorridoEnElPanel = useUIStore((st) => st.pasoDelRecorrido?.pantalla === "armado" && st.pasoDelRecorrido.efecto === null);
  const verLista = listaAbierta || recorridoEnElPanel;
  const [mirandoLaPregunta, setMirandoLaPregunta] = useState(false);
  /** A2: ✕ Ver todo el edificio, Esc, clic en el fondo: nada elegido. */
  const salirDelLugar = useCallback(() => {
    setMirandoLaPregunta(false);
    seleccionar(null);
    if (selectedPanelId) handleSelectPanel(null);
  }, [seleccionar, selectedPanelId, handleSelectPanel]);
  // Recorrido: el lugar que se haya tocado en el paso de los avisos se suelta al seguir.
  const soltarLugar = useRef(salirDelLugar);
  soltarLugar.current = salirDelLugar;
  useEffect(() => {
    if (efectoDelRecorrido !== "avisos") return;
    return () => soltarLugar.current();
  }, [efectoDelRecorrido]);
  /** Lo que mira el visor: el lugar de la lista o, si no hay, la pieza elegida. */
  const focoPieza = useMemo(() => {
    if (!selectedPanelId) return null;
    const pn = panelMap.get(selectedPanelId);
    const titulo = pn
      ? `${pn.id} · ${nombreDeEscalera(pn.id, nestingData?.verificacion?.escaleras ?? []) ?? categoryLabel(pn.category, pn.id)} · ${tamañoEnMaqueta(pn.width_m, pn.height_m, scale)} en la maqueta`
      : undefined;
    return focoDePieza(selectedPanelId, titulo);
  }, [selectedPanelId, panelMap, scale, nestingData?.verificacion]);
  // §7.19: al tocar el cartel se ven resaltadas las que quedaron marcadas; un lugar o una pieza elegida manda.
  const { respuesta: respuestaCortar, guardar: guardarRespuestaCortar } = useRespuestaCortar(proyecto);
  const [enLaPregunta, setEnLaPregunta] = useState<string[]>([]);
  /**
   * El 3D abre siempre con el edificio entero. La pregunta enfoca sus piezas recién cuando la
   * persona toca su enlace, el cartel o un código, y se apaga al contestarla o con «Ver todo el edificio».
   */
  const mirarLaPregunta = () => {
    if (seleccion) seleccionar(null);
    if (selectedPanelId) handleSelectPanel(null);
    setMirandoLaPregunta(true);
  };
  const preguntaCortar = verificacion?.preguntas.find((q) => q.id === "cortar") ?? null;
  const firmaPregunta = (preguntaCortar?.grupos ?? [])
    .flatMap((g) => g.piezas.map((p) => p.grupo))
    .sort((a, b) => a - b)
    .join(",");
  const sacadasDelCartel = useMemo(
    () => respuestaCortar.sacadas.filter((p) => categoryOverrides.get(p.grupo) === "discard"),
    [respuestaCortar.sacadas, categoryOverrides],
  );
  const focoPregunta = useMemo(
    () => focoDePiezas("q:cortar", `¿Las cortamos? ${enLaPregunta.length === 1 ? "1 pieza" : `${enLaPregunta.length} piezas`}`, enLaPregunta),
    [enLaPregunta],
  );
  /** D5: la pieza de la pregunta que se está señalando manda mientras se la señala. */
  const [piezaSeñalada, setPiezaSeñalada] = useState<string | null>(null);
  const focoSeñalada = useMemo(
    () => (piezaSeñalada ? focoDePiezas("q:cortar", `¿La cortamos? ${piezaSeñalada}`, [piezaSeñalada]) : null),
    [piezaSeñalada],
  );
  const focoArmado = focoSeñalada ?? focoDelArmado(problemaActivo, focoPieza) ?? (mirandoLaPregunta ? focoPregunta : null);

  /**
   * El nombre que tenía cada pieza que se sacó: el reporte trae sólo su número interno. Sale de
   * los reportes que ya se vieron o de lo que se contestó en la pregunta; si no, no se inventa.
   */
  const nombresVistos = useRef(new Map<number, string>());
  if (verificacion) for (const [nombre, p] of verificacion.piezas) nombresVistos.current.set(p.grupo, nombre);
  const nombresDelCartel = new Map(respuestaCortar.sacadas.map((p) => [p.grupo, p.nombre]));
  /** Lo que cambia la maqueta y no viene en el reporte, para «Primero, esto». */
  const alLado: DatosDeAlLado = {
    aberturasCerradas,
    textoAberturas: aberturasCerradas === undefined ? avisoAberturas : null,
    piezaDeGrupo: (g) => {
      const nombre = etiquetaDeGrupo(g);
      return panelMap.has(nombre) ? nombre : null;
    },
    codigoDeSacada: (g) => nombresDelCartel.get(g) || nombresVistos.current.get(g) || null,
  };
  /** Las que el reporte ya cuenta como sacadas están en «Primero, esto»; las otras (todavía recalculando), en el cartel. */
  const yaEnElReporte = new Set(verificacion?.noSeCortan.filter((x) => x.tipo === "sacadas").flatMap((x) => x.grupos) ?? []);
  /** Sacar o recuperar desde el panel contesta igual que los demás botones: qué cambió, y «Deshacer». */
  const esperarElCambio = (etiqueta: string, saco: boolean) =>
    setEnCurso({
      clave: CLAVE_SACAR,
      indice: -1,
      etiqueta,
      saco,
      resumen: verificacion?.resumen ?? null,
      grupos: [],
      aberturas: aberturasCerradas,
      reporte: verificacion,
    });
  const recuperarPiezas = (grupos: number[]) => {
    volverArriba.current.pedido = true;
    setComparacion(null);
    setMirandoLaPregunta(false);
    guardarRespuestaCortar({ sacadas: respuestaCortar.sacadas.filter((p) => !grupos.includes(p.grupo)), cortar: "" });
    esperarElCambio(grupos.length === 1 ? "Recuperar 1 pieza" : `Recuperar ${grupos.length} piezas`, false);
    onSacarPiezas?.(grupos, false);
  };
  /** B3: cuánto pesa sacar una pieza entera. */
  const datosDePieza = (etiqueta: string) => {
    const p = panelMap.get(etiqueta);
    return p
      ? { medida: tamañoEnMaqueta(p.width_m, p.height_m, scale), pisoOTecho: p.category === "floor" || esTechoInclinado(p.category as FaceCategory, p.normal) }
      : null;
  };

  // A6: "Volver a verificar" dice qué hizo al terminar.
  const [actualizando, setActualizando] = useState<{
    reporte: object | null | undefined;
    /** El pedido ya volvió (o no hizo falta: el estado era el mismo del último cálculo). */
    terminado: boolean;
  } | null>(null);
  const [avisoActualizado, setAvisoActualizado] = useState<string | null>(null);
  const resumenAntes = useRef<ResumenVerificacion | null>(null);
  const actualizar = useCallback(() => {
    resumenAntes.current = verificacion?.resumen ?? null;
    setAvisoActualizado(null);
    const reporte = verificacion;
    setActualizando({ reporte, terminado: false });
    void Promise.resolve(onReload()).finally(() =>
      setActualizando((a) => (a && a.reporte === reporte ? { ...a, terminado: true } : a)),
    );
  }, [verificacion, onReload]);
  useEffect(() => {
    if (!actualizando) return;
    if (verificacion !== actualizando.reporte) {
      setAvisoActualizado(textoActualizado(resumenAntes.current, verificacion?.resumen ?? null));
      setActualizando(null);
      return;
    }
    if (error && !loading) {
      setAvisoActualizado("No se pudo actualizar");
      setActualizando(null);
      return;
    }
    if (!actualizando.terminado) return;
    // Volvió y el reporte es el mismo (con el mismo estado no se vuelve a
    // calcular): se dice, con un respiro por si el reporte nuevo está por llegar.
    const t = setTimeout(() => {
      setAvisoActualizado("Actualizado · sin cambios");
      setActualizando(null);
    }, 400);
    return () => clearTimeout(t);
  }, [verificacion, error, loading, actualizando]);
  useEffect(() => {
    if (!avisoActualizado) return;
    const t = setTimeout(() => setAvisoActualizado(null), 7000);
    return () => clearTimeout(t);
  }, [avisoActualizado]);
  useEffect(() => {
    if (!actualizando) return;
    const t = setTimeout(() => {
      setAvisoActualizado("El servidor no respondió a tiempo");
      setActualizando(null);
    }, 90_000);
    return () => clearTimeout(t);
  }, [actualizando]);

  // A8: la hoja de impresión, con una foto de la maqueta terminada.
  const capturaRef = useRef<(() => string | null) | null>(null);
  const registrarCaptura = useCallback((f: (() => string | null) | null) => {
    capturaRef.current = f;
  }, []);
  const [ordenTerminada, setOrdenTerminada] = useState(0);
  const [imagenImpresion, setImagenImpresion] = useState<string | null>(null);
  const [preparandoImpresion, setPreparandoImpresion] = useState(false);
  const imprimir = useCallback(() => {
    setPreparandoImpresion(true);
    salirDelLugar();
    setOrdenTerminada((n) => n + 1);
    // La cámara vuelve a la vista general (animación corta) y se saca la foto.
    setTimeout(() => {
      setImagenImpresion(capturaRef.current?.() ?? null);
      setTimeout(() => {
        setPreparandoImpresion(false);
        window.print();
      }, 150);
    }, 1100);
  }, [salirDelLugar]);
  /** El panel se corrió hacia abajo: su veredicto ya no se ve. */
  const [panelBajado, setPanelBajado] = useState(false);
  /**
   * E3: al volver de Modelo, el veredicto a la vista y el edificio entero. Lo elegido allá sigue
   * elegido allá; acá, enfocarlo dejaba la cámara adentro de la casa.
   */
  const estabaOculto = useRef(oculto);
  useEffect(() => {
    const vuelve = estabaOculto.current && !oculto;
    estabaOculto.current = oculto;
    if (!vuelve) return;
    setMirandoLaPregunta(false);
    seleccionar(null);
    setSelectedPanelId(null);
    if (listaRef.current) listaRef.current.scrollTop = 0;
    setPanelBajado(false);
    // Sólo al volver a mostrarse.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [oculto]);
  /** El celular le da más alto al 3D mientras se arma de a una pieza. */
  const [pasoAPaso, setPasoAPaso] = useState(false);

  const grupoDeLaElegida = selectedPanelId ? grupoDeEtiqueta.get(selectedPanelId) : undefined;
  /** Un peldaño, por ejemplo, no tiene su pieza en el modelo: ahí no hay adónde ir. */
  const irAModelo =
    onVerEnModelo && grupoDeLaElegida !== undefined && gruposPorId.has(grupoDeLaElegida)
      ? () => onVerEnModelo(grupoDeLaElegida)
      : undefined;
  const panelElegido = selectedPanelId ? panelMap.get(selectedPanelId) : undefined;
  const tarjetaElegida = selectedPanelId ? (
    <PiezaElegida
      id={selectedPanelId}
      panel={panelElegido}
      tipo={
        nombreDeEscalera(selectedPanelId, verificacion?.escaleras ?? []) ??
        (panelElegido ? categoryLabel(panelElegido.category, selectedPanelId) : "Pieza")
      }
      escala={scale}
      objetos={objetosDePieza(selectedPanelId)}
      onVerEnModelo={irAModelo}
      onSoltar={() => handleSelectPanel(null)}
    />
  ) : null;

  const unico = verificacion ? veredictoUnico(verificacion, alLado) : null;
  /** B5: lo que hay más abajo, contado igual que en el panel. */
  const loQueSigue = !unico
    ? ""
    : unico.renglones > 0
      ? `Deslizá: hay ${unico.renglones === 1 ? "1 cosa" : `${unico.renglones} cosas`} para ${unico.nivel === "arma" ? "tener en cuenta" : "mirar"}`
      : unico.menores > 0
        ? `Deslizá: hay ${textoMenores(unico.menores)}`
        : "Deslizá para ver el resto";
  const bajarALoImportante = () => {
    const aside = listaRef.current;
    const el = aside?.querySelector('[data-testid="lo-importante"], [data-tour="armado-avisos"]');
    if (!aside || !el) return;
    // Lugar para el veredicto, que queda fijo arriba.
    const top = el.getBoundingClientRect().top - aside.getBoundingClientRect().top - 52;
    aside.scrollBy?.({ top, behavior: "smooth" });
  };

  const sacadasSinDecir = sacadasDelCartel.filter((p) => !yaEnElReporte.has(p.grupo));
  const preguntaPendiente = preguntaCortar !== null && respuestaCortar.cortar !== firmaPregunta;
  const cartelCortar: ReactNode =
    onSacarPiezas && (preguntaCortar || sacadasSinDecir.length > 0) ? (
      // En la captura: si lo que se tocó contesta la pregunta, su botón la apaga después.
      <div onClickCapture={mirarLaPregunta}>
        <PreguntaCortar
          pregunta={preguntaCortar}
          sacadas={sacadasSinDecir}
          respondida={firmaPregunta !== "" && respuestaCortar.cortar === firmaPregunta}
          ocupado={loading || enCurso != null}
          onCortar={() => {
            setComparacion(null);
            setMirandoLaPregunta(false);
            guardarRespuestaCortar({ cortar: firmaPregunta });
          }}
          onSacar={(grupos) => {
            const nombre = new Map(preguntaCortar?.grupos.flatMap((g) => g.piezas.map((p) => [p.grupo, p.pieza])) as [number, string][]);
            const quedan = firmaPregunta.split(",").filter((g) => g && !grupos.includes(Number(g)));
            volverArriba.current.pedido = true;
            setComparacion(null);
            setMirandoLaPregunta(false);
            guardarRespuestaCortar({
              // Las que desmarcó son un «sí, cortalas»: no se vuelven a preguntar.
              cortar: quedan.join(","),
              sacadas: [...sacadasDelCartel, ...grupos.map((g) => ({ grupo: g, nombre: nombre.get(g) ?? "" }))],
            });
            esperarElCambio(grupos.length === 1 ? "Sacar 1 pieza" : `Sacar ${grupos.length} piezas`, true);
            onSacarPiezas(grupos, true);
          }}
          onRecuperar={recuperarPiezas}
          onMarcadas={setEnLaPregunta}
          onSeñalar={setPiezaSeñalada}
        />
      </div>
    ) : null;

  // D1 y D2: lo que el programa entendió del edificio, y cómo corregirlo.
  const medidas = useMemo(() => medidasDelEdificio(phase1.faces), [phase1.faces]);
  const [giro, setGiro] = useState<"girando" | "listo" | "fallo" | null>(null);
  /** Con qué se empezó a girar: termina cuando cambió la vertical y llegó OTRO reporte. */
  const antesDeGirar = useRef<{ eje: string; data: AssemblyPreviewData | null; arranco: boolean } | null>(null);
  const girar = () => {
    antesDeGirar.current = { eje: phase1.appliedAxis, data, arranco: false };
    setComparacion(null);
    salirDelLugar();
    setGiro("girando");
    onGirar?.();
  };
  useEffect(() => {
    const g = antesDeGirar.current;
    if (giro !== "girando" || !g) return;
    if (recalculando) g.arranco = true;
    const giroElModelo = phase1.appliedAxis !== g.eje;
    if (giroElModelo && !loading && (data !== g.data || error)) setGiro(error ? null : "listo");
    // El servidor contestó y la vertical es la misma: no se pudo (la revisión ya dijo por qué).
    else if (g.arranco && !recalculando && !giroElModelo) setGiro("fallo");
  }, [giro, recalculando, phase1.appliedAxis, loading, data, error]);
  const tuEdificio = (escalaYMaterial?: ReactNode) => (
    <TuEdificio
      medidas={medidas}
      onCambiarMedida={
        onCambiarMedida && (phase1.unidad?.opciones.length ?? 0) > 0
          ? () => {
              pedirElTamano();
              onCambiarMedida();
            }
          : undefined
      }
      onGirar={onGirar ? girar : undefined}
      girando={giro === "girando"}
      ocupado={recalculando || enCurso !== null}
      aviso={
        giro === "listo"
          ? "Listo, lo giramos: fijate en el 3D si ahora está bien parado."
          : giro === "fallo"
            ? "No se pudo girar: quedó como estaba."
            : null
      }
    >
      {escalaYMaterial}
    </TuEdificio>
  );

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  return (
    <div
      // Deja ver la barra del flujo (Volver / Continuar): es un modo de la
      // revisión, no una ventana encima.
      className={`fixed inset-x-0 top-[var(--flow-top-h)] print:top-0 z-[200] flex-col bg-base-100 print:bg-white print:bottom-0 ${
        oculto ? "hidden" : "flex"
      }`}
      aria-hidden={oculto}
      style={{ bottom: "var(--flow-bar-h, 0rem)" }}
      aria-label="Revisar y armar: modo Armado"
    >
      {/*
        A8: al imprimir sale SÓLO la hoja de impresión (va directo en <body>):
        veredicto, lo que hay que revisar, la lista de piezas y una foto de la
        maqueta. Antes salía la columna de la pantalla, sin visor ni veredicto y
        con los colores del tema oscuro.
      */}
      {!oculto && (
        <style>{`
          @media print {
            @page { margin: 14mm 12mm; size: A4 portrait; }
            :root { color-scheme: light !important; }
            html, body { background: #fff !important; color: #111 !important; }
            .hoja-impresion { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
            body > *:not(.hoja-impresion) { display: none !important; }
            /* Las líneas de fondo del tema (capas fijas de body) tapaban la hoja al imprimir. */
            body::before, body::after { content: none !important; display: none !important; }
            .hoja-impresion { display: block !important; }
          }
        `}</style>
      )}
      {!oculto &&
        displayData &&
        typeof document !== "undefined" &&
        createPortal(
          <HojaDeImpresion
            proyecto={projectName}
            escala={scale}
            verificacion={verificacion}
            totales={displayData.totals}
            secciones={Object.values(displayData.elevations).map((e) => ({
              titulo: e.label,
              piezas: (e.panel_ids ?? []).map((id) => panelMap.get(id)).filter(Boolean) as AssemblyPanel[],
            }))}
            imagen={imagenImpresion}
            alLado={alLado}
          />,
          document.body,
        )}

      {/* ── Header ──────────────────────────────────────────────────────── */}
      {/* A10: en el celular, sólo el conmutador y los dos botones (el título se cortaba). */}
      <header className="assembly-no-print flex items-center gap-2 sm:gap-3 px-2 sm:px-5 py-1.5 sm:py-3 border-b border-base-300/40 bg-base-100/95 backdrop-blur shrink-0 z-10">
        <SelectorModo modo="armado" onCambiar={(m) => m === "modelo" && onClose()} />
        <div className="hidden sm:flex items-center gap-2 text-primary">
          <Package className="w-5 h-5" />
          <span className="font-bold text-base">Instructivo de armado</span>
        </div>
        {/* F: "Proyecto", sin nombre, parecía un botón y no decía nada. */}
        {projectName !== SIN_NOMBRE && (
          <span className="hidden min-w-0 max-w-[14rem] shrink-[100] cursor-default select-text truncate text-xs text-base-content/60 md:block" title={projectName}>
            Archivo: {projectName}
          </span>
        )}

        <div className="ml-auto flex items-center gap-1 sm:gap-2">
          {displayData && (
            <div className="hidden lg:block">
              <TotalsStrip totals={displayData.totals} />
            </div>
          )}
          <div className="w-px h-5 bg-base-300/60 mx-1 hidden sm:block" />
          {/* A6: dice qué hace y, al terminar, qué cambió. */}
          {avisoActualizado && (
            <span role="status" className="text-[11px] text-base-content/70 hidden md:inline max-w-[16rem] truncate" title={avisoActualizado}>
              {avisoActualizado}
            </span>
          )}
          {/* Acción secundaria y discreta (el dueño no decidió sacarla): sólo un
              ícono con su explicación al pasar el mouse, lejos de Imprimir. */}
          <span
            className="tooltip tooltip-bottom mr-2 max-sm:mr-0"
            data-tip="Volver a verificar · cada cambio ya se recalcula solo: sirve si algo quedó trabado o se cortó la conexión"
          >
            <button
              type="button"
              className="btn btn-ghost btn-sm btn-square text-base-content/50 hover:text-base-content max-sm:min-h-10 max-sm:w-10"
              onClick={actualizar}
              disabled={actualizando !== null || loading}
              title="Volver a verificar: cada cambio ya se recalcula solo; sirve si algo quedó trabado o se cortó la conexión."
              aria-label="Volver a verificar"
            >
              {actualizando ? (
                <span className="loading loading-spinner loading-xs" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
            </button>
          </span>
          <button
            type="button"
            className="btn btn-primary btn-sm gap-1.5 max-sm:min-h-10"
            onClick={imprimir}
            data-tour="armado-imprimir"
            disabled={preparandoImpresion || !displayData}
            title="Imprimir una hoja con el veredicto, lo que hay que revisar y la lista de piezas"
            aria-label="Imprimir"
          >
            {preparandoImpresion ? (
              <span className="loading loading-spinner loading-xs" />
            ) : (
              <Printer className="w-3.5 h-3.5" />
            )}
            <span className="hidden sm:inline">Imprimir</span>
          </button>
        </div>
      </header>

      {/* ── Body ──────────────────────────────────────────────────────── */}
      {/* C2: en pantallas angostas el visor va ARRIBA y la lista abajo (antes la
          lista ocupaba todo el ancho y el visor quedaba en cero). */}
      <div className="flex flex-col md:flex-row flex-1 min-h-0 overflow-hidden">

        {/* 3D Viewer panel — hidden on print */}
        <div data-tour="armado-visor" className={`assembly-3d-panel assembly-no-print relative min-w-0 ${
            // B5: en el celular, la mitad de abajo es para el veredicto y los avisos.
            pasoAPaso ? "h-[46vh]" : "portrait:h-[27dvh] portrait:min-h-[170px] landscape:h-[46vh]"
          } shrink-0 border-b md:h-auto! md:min-h-0! md:shrink md:flex-1 md:border-b-0 md:border-r border-base-300/30`}>
          {/*
            Con datos ya cargados, re-verificar no tapa nada: puede tardar ~20 s
            en un modelo grande, y desmontar el visor perdía la cámara y la
            selección en cada acción. El cartel completo es sólo para la primera
            carga.
          */}
          {loading && !displayData && (
            // Espera con etapa, tiempo y frase según el tamaño (lista de arreglos B6).
            <EsperaProceso
              variante="superpuesta"
              titulo="Calculando el instructivo de armado…"
              detalle="Medimos cada unión entre piezas para saber si la maqueta encaja."
              medida={{ superficies: phase1.preSplitFaceCount || phase1.faces.length }}
              frases={FRASES_INSTRUCTIVO}
              demora={SEGUNDOS_DEMORA_LARGA}
            />
          )}
          {(loading || giro === "girando") && displayData && (
            <div className="absolute top-14 left-3 z-20 flex items-center gap-2 rounded-lg bg-base-100/90 border border-base-300/50 px-2.5 py-1.5 shadow-lg backdrop-blur-md">
              <span className="loading loading-spinner loading-xs text-primary" />
              <span className="text-xs text-base-content/70">{giro === "girando" ? "Girando…" : "Verificando…"}</span>
            </div>
          )}

          {!loading && !data && !error && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 text-center px-8">
              <Package className="w-16 h-16 text-base-content/15" />
              <div>
                <p className="font-semibold text-base-content/60 mb-1">Sin datos</p>
                <p className="text-sm text-base-content/40">Hacé click en "Actualizar" para cargar el instructivo</p>
              </div>
            </div>
          )}

          {error && !loading && !displayData && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 text-center px-8">
              {esEsperaAgotada(error) ? (
                <p className="font-semibold text-base-content">Todavía se está calculando</p>
              ) : (
                <p className="text-error font-semibold">Error al cargar</p>
              )}
              <p className="text-sm text-base-content/70 max-w-lg">{error}</p>
              <button type="button" className={`btn btn-outline btn-sm ${esEsperaAgotada(error) ? "" : "btn-error"}`} onClick={onReload}>
                Reintentar
              </button>
            </div>
          )}

          {displayData && (
            <ErrorBoundary
              fallback={(reset) => (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-center px-8">
                  <p className="text-error font-semibold">No se pudo dibujar el armado 3D</p>
                  <p className="text-sm text-base-content/50">
                    Podés seguir usando la lista de piezas a la derecha.
                  </p>
                  <button type="button" className="btn btn-outline btn-sm" onClick={reset}>
                    Reintentar
                  </button>
                </div>
              )}
            >
              <InteractiveAssemblyViewer
                className="absolute inset-0"
                steps={assemblySteps}
                pieces={piezasDibujables}
                viewerSchema={displayData.viewerSchema}
                slabThicknessM={slabThicknessM}
                acetato={piezasAcetato}
                partesDelModelo={partesDelModelo}
                pausado={oculto}
                warnings={assemblyWarnings}
                verificacion={verificacion}
                problemaActivo={focoArmado}
                colorPorEstado={colorPorEstado}
                onAbrirNudo={(id) => seleccionar(claveNudo(id))}
                onSalirDelLugar={salirDelLugar}
                onElegirPieza={alternarPanel}
                registrarCaptura={registrarCaptura}
                ordenVerTerminada={ordenTerminada}
                onPasoAPaso={setPasoAPaso}
                // Con el panel corrido, su tarjeta no se ve: el botón va también al lado de la pieza.
                accionDePieza={panelBajado && irAModelo ? { texto: TEXTO_IR_A_MODELO, onClick: irAModelo } : undefined}
              />
            </ErrorBoundary>
          )}
        </div>

        {/* ── Guide panel (right side / print full-width) ──────────────── */}
        {/*
          A6: UNA sola barra de desplazamiento para toda la columna. Antes la
          lista de lugares tenía la suya (55 % de la pantalla) y lo que venía
          debajo (el cartel de aberturas) quedaba pegado al borde, como si
          tapara los botones de la ficha abierta.
        */}
        <aside
          ref={listaRef}
          onScroll={(e) => setPanelBajado(e.currentTarget.scrollTop > 40)}
          className="assembly-content w-full md:w-[420px] lg:w-[480px] flex flex-col bg-base-50 print:w-full print:max-w-full flex-1 min-h-0 md:flex-none md:shrink-0 md:border-l border-base-300/30 print:border-none overflow-y-auto custom-scrollbar print:overflow-visible">

          {/*
            Chequeo de ensamble del backend. Con avisos, las piezas en conflicto
            ya salen pintadas en rojo en el visor y cada choque lleva un
            marcador; acá se listan con su magnitud. Sin avisos, el cartel verde
            es la señal de que se puede mandar a cortar.
          */}
          {/* A10: pegado arriba de la lista: en el celular quedaba escondido bajo el visor. */}
          <div className="assembly-no-print sticky top-0 z-20 shrink-0">
          {comparacion && (
            <div
              role="status"
              data-testid="que-cambio"
              className="flex items-start gap-2 px-3 py-2 border-b border-base-300/30 bg-base-100 shadow-sm"
            >
              <div className="flex-1 text-[13px] leading-snug">
                <p className="text-xs text-base-content/75">{comparacion.etiqueta}</p>
                <p>
                  <QuePaso q={comparacion.q} />
                </p>
              </div>
              {onDeshacerAccion && (
                <button
                  type="button"
                  className={`btn btn-sm min-h-10 ${comparacion.q.empeoro ? "btn-warning" : "btn-outline"}`}
                  onClick={() => void deshacer()}
                >
                  Deshacer
                </button>
              )}
              <button
                type="button"
                className="btn btn-xs btn-ghost btn-square max-sm:min-h-10 max-sm:w-10"
                onClick={() => setComparacion(null)}
                aria-label="Cerrar"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}
          {/* B5: en el celular, el veredicto queda fijo al deslizar. */}
          {panelBajado && unico && giro !== "girando" && (
            <div
              data-testid="veredicto-fijo"
              className="absolute inset-x-0 top-full border-b border-base-300/50 bg-base-100 px-3 py-1.5 shadow-md md:hidden"
            >
              <p className={`text-sm font-semibold leading-snug ${COLOR_DEL_VEREDICTO[unico.nivel]}`}>
                {unico.fraseSola}
                {enCurso && <span className="font-normal text-base-content/75"> · Recalculando…</span>}
              </p>
              {selectedPanelId && irAModelo && (
                <button type="button" className="btn btn-outline btn-sm mt-1 min-h-11" onClick={irAModelo}>
                  {selectedPanelId} · {TEXTO_IR_A_MODELO}
                </button>
              )}
            </div>
          )}
          </div>

          {!enCurso && !loading && (
            <AvisoPlaca elegida={placaMm} calculada={verificacion?.espesorPlacaMm} />
          )}

          {(errorAccion || (error && displayData)) && (
            <div className="assembly-no-print shrink-0 flex items-start gap-2 px-3 py-2 border-b border-base-300/30 bg-error/5">
              <AlertTriangle className="w-3.5 h-3.5 text-error shrink-0 mt-0.5" />
              <span className="flex-1 text-[11px] leading-snug text-error/90">
                {errorAccion ?? error}
                {accionFallida && onDeshacerAccion && (
                  <span className="block mt-0.5">
                    El cambio quedó aplicado en la revisión: podés reintentar o deshacerlo.
                  </span>
                )}
              </span>
              <button type="button" className="btn btn-xs btn-ghost" onClick={onReload}>
                Reintentar
              </button>
              {accionFallida && onDeshacerAccion && (
                <button type="button" className="btn btn-xs btn-ghost" onClick={() => void deshacer()}>
                  Deshacer
                </button>
              )}
            </div>
          )}

          {/* Sin reporte no hay veredicto debajo del cual ir: lo que se sacó se dice igual. */}
          {displayData && !verificacion && cartelCortar}
          {!verificacion && <div className="shrink-0 space-y-2 px-2 pb-2">{tarjetaElegida}{tuEdificio()}</div>}

          {displayData && verificacion !== undefined && (
            <div className="assembly-no-print shrink-0">
              <VerificacionPanel
                verificacion={verificacion}
                seleccion={seleccion}
                onSeleccionar={seleccionar}
                onElegirPieza={handleSelectPanel}
                piezaElegida={selectedPanelId}
                onAplicar={
                  onAplicarAccion
                    ? (a, clave, indice) => void aplicarAccion(a, clave, indice)
                    : undefined
                }
                enCurso={enCurso ? { clave: enCurso.clave, indice: enCurso.indice } : null}
                efectos={efectos ?? null}
                // B17: deshacer desde la lista también deja sin efecto el cartel del resultado.
                onQuitarCorreccion={
                  onQuitarCorreccion &&
                  ((par) => {
                    volverArriba.current.pedido = true;
                    setComparacion(null);
                    onQuitarCorreccion(par);
                  })
                }
                onQuitarEdicion={
                  onQuitarEdicion &&
                  ((e) => {
                    volverArriba.current.pedido = true;
                    setComparacion(null);
                    onQuitarEdicion(e);
                  })
                }
                onQuitarSinAplicar={
                  onQuitarSinAplicar &&
                  ((x) => {
                    volverArriba.current.pedido = true;
                    setComparacion(null);
                    onQuitarSinAplicar(x);
                  })
                }
                scrollPropio={false}
                alLado={alLado}
                pregunta={cartelCortar}
                piezasEnDuda={preguntaPendiente ? firmaPregunta.split(",").length : 0}
                onIrALaPregunta={mirarLaPregunta}
                // El primer lugar debajo del veredicto.
                edificio={(escalaYMaterial) => (
                  <>
                    {tarjetaElegida}
                    {tuEdificio(escalaYMaterial)}
                  </>
                )}
                girando={giro === "girando"}
                onRecuperar={onSacarPiezas ? recuperarPiezas : undefined}
                ocupado={loading}
                datosDePieza={datosDePieza}
                sinBajar={volverArriba}
                arregloIA={
                  arregloIA && onAplicarAccion && verificacion ? (
                    <ArregloConIA
                      servicio={arregloIA}
                      veredicto={verificacion.veredicto}
                      ocupado={enCurso !== null}
                      onAplicar={(a) => void aplicarAccion(a, CLAVE_ARREGLO_IA, 0)}
                    />
                  ) : null
                }
                archivo={projectName}
                avisoEscala={avisoEscala}
                onCambiarEscala={
                  onAplicarAccion
                    ? (d) =>
                        void aplicarAccion(
                          {
                            tipo: "cambiar_escala",
                            etiqueta: `Escala ${formatPrintScaleRatio(d)}`,
                            aplicar: { scale_denom: d },
                          },
                          CLAVE_ESCALA,
                          0,
                        )
                    : undefined
                }
                onCambiarPlaca={
                  onAplicarAccion
                    ? (mm) =>
                        void aplicarAccion(
                          {
                            tipo: "cambiar_placa",
                            etiqueta: `Placa de ${mm} mm`,
                            aplicar: { espesor_placa_mm: mm },
                          },
                          CLAVE_ESCALA,
                          0,
                        )
                    : undefined
                }
              />
            </div>
          )}

          {displayData && verificacion === undefined && (
            assemblyWarnings.length > 0 ? (
              <div className="shrink-0 border-b border-base-300/30 bg-error/5">
                <div className="flex items-center gap-2 px-3 pt-2.5 pb-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-error shrink-0" />
                  <span className="text-xs font-semibold text-error">
                    {assemblyWarnings.length} problema
                    {assemblyWarnings.length !== 1 ? "s" : ""} de ensamble
                  </span>
                </div>
                <ul className="px-3 pb-2.5 space-y-1">
                  {assemblyWarnings.map((w, i) => (
                    <li
                      key={`${w.type}-${w.pieces.join("-")}-${i}`}
                      className="flex items-baseline gap-2 text-[11px] leading-snug"
                    >
                      <span className="font-semibold text-error/90 shrink-0">
                        {warningTypeLabel(w.type)}
                      </span>
                      {w.pieces.length > 0 && (
                        <span className="font-mono text-base-content/70 shrink-0">
                          {w.pieces.join(" · ")}
                        </span>
                      )}
                      {/*
                        Qué puede hacer el usuario. Un choque por escala lo
                        resuelve él bajando la escala; uno por una junta que no
                        resolvimos, no: pedirle algo ahí sería cargarle un
                        problema nuestro.
                      */}
                      {warningAdvice(w.cause).action && (
                        <span className="text-warning/80 shrink-0">
                          {warningAdvice(w.cause).action}
                        </span>
                      )}
                      {warningAdvice(w.cause).owner === "nosotros" && (
                        <span className="text-base-content/40 shrink-0">
                          lo estamos viendo
                        </span>
                      )}
                      <span
                        className="text-base-content/50 tabular-nums ml-auto shrink-0"
                        title={
                          w.message ||
                          "La medida es una cota inferior de la penetración: puede ser mayor."
                        }
                      >
                        {formatWarningMeasure(w.measureMm)}
                        {w.toleranceMm != null && (
                          <span className="text-base-content/35">
                            {" "}(tol. {String(w.toleranceMm).replace(".", ",")} mm)
                          </span>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : hayCorte ? (
              <div className="assembly-no-print shrink-0 flex items-center gap-2 px-3 py-2 border-b border-base-300/30 bg-success/5">
                <CheckCircle2 className="w-3.5 h-3.5 text-success shrink-0" />
                <span className="text-xs font-medium text-success">Ensamble verificado</span>
              </div>
            ) : (
              /*
                Sin la geometría recortada no hay con qué verificar el encaje.
                Dibujar el modelo está bien; dejar que el usuario concluya que
                encaja, no: un cartel verde acá diría algo que no se comprobó.
              */
              <div className="assembly-no-print shrink-0 flex items-start gap-2 px-3 py-2 border-b border-base-300/30 bg-warning/5">
                <HelpCircle className="w-3.5 h-3.5 text-warning shrink-0 mt-0.5" />
                <span className="text-xs text-warning/90 leading-snug">
                  <b className="font-medium">Encaje sin verificar.</b>{" "}
                  <span className="text-base-content/60">
                    Se está mostrando el modelo, no las piezas ya recortadas.
                  </span>
                </span>
              </div>
            )
          )}

          {/*
            De dónde salió la geometría. Va aparte del bloque de arriba porque
            con choques presentes ese bloque tapa el cartel de "sin verificar", y
            esto es justamente lo que explica las piezas que se ven de más.
          */}
          {piezasSinRecortar > 0 && (
            <div className="assembly-no-print shrink-0 flex items-start gap-2 px-3 py-2 border-b border-base-300/30 bg-warning/5">
              <AlertTriangle className="w-3.5 h-3.5 text-warning shrink-0 mt-0.5" />
              <span className="text-xs text-warning/90 leading-snug">
                <b className="font-medium">
                  {piezasSinRecortar} de {assemblyPieces.length} piezas sin contorno de
                  corte.
                </b>{" "}
                <span className="text-base-content/60">
                  {hayCorte
                    ? "No se dibujan: el backend no mandó su contorno, y mostrarlas con la malla del modelo sería dibujar algo que no se corta."
                    : "Se dibujan con la malla del modelo: un muro macizo aparece como sus dos caras, así que vas a ver placas de más y medidas mayores que las que se cortan."}
                </span>
              </span>
            </div>
          )}

          {/*
            Avisos de la topología: entre ellos, decisiones de junta que se
            descartaron al reconstruir la lista (las decisiones viajan por índice
            posicional, y editar el modelo puede correrlas). Antes eso recortaba
            un muro ajeno en silencio.
          */}
          {(avisoAberturas || acetato.length > 0 || !vanosAbiertos) && (
            <div
              className="assembly-no-print shrink-0 flex items-start gap-2 border-b border-base-300/30 bg-info/10 px-3 py-2"
            >
              <Layers className="w-3.5 h-3.5 text-info shrink-0 mt-0.5" />
              <div className="flex-1 space-y-1.5">
                {/* §6.20 y B7: en una o dos líneas, qué es y que es opcional. */}
                {vanosAbiertos && !aberturasPlegado && (
                  <p className="text-[11px] leading-snug text-base-content/85">
                    <b className="font-semibold text-info">Aberturas abiertas.</b> Las ventanas y puertas
                    salen como hueco. Lo que tu modelo tiene adentro
                    {cantidadAcetato != null && cantidadAcetato > 0
                      ? ` (${cantidadAcetato === 1 ? "1 elemento" : `${cantidadAcetato} elementos`}: vidrios, hojas)`
                      : " (vidrios, hojas)"}{" "}
                    va en un archivo aparte por si querés cortarlo en acetato: es opcional.
                  </p>
                )}
                {vanosAbiertos && aberturasPlegado && (
                  <p className="text-[11px] leading-snug text-base-content/75">
                    <b className="font-semibold text-info">Aberturas abiertas</b> · vidrios en archivo aparte
                    (opcional)
                  </p>
                )}
                {!vanosAbiertos && pedidasCerrar > 0 && (
                  <p className="text-[11px] leading-snug text-base-content/85">
                    <b className="font-semibold text-info">Aberturas cerradas, como elegiste.</b>{" "}
                    {pedidasCerrar === 1 ? "1 abertura sale" : `${pedidasCerrar} aberturas salen`} cortadas en la placa con su
                    muro.
                  </p>
                )}
                {!vanosAbiertos && aberturasCerradas === null && (
                  <p className="text-[11px] leading-snug text-base-content/85">
                    <b className="font-semibold text-info">Aberturas cerradas, como elegiste.</b> Lo que hay en
                    los vanos se corta en la placa con su muro.
                  </p>
                )}
                {avisoSinReporte && (
                  <p className="text-xs leading-snug text-base-content/85">
                    <b className="font-semibold text-warning">Aberturas que salen cerradas.</b> <TextoConDetalle texto={avisoSinReporte} />
                  </p>
                )}
                {onAplicarAccion && (
                  <label className="flex items-center gap-2 text-[11px] text-base-content/80 cursor-pointer select-none w-fit">
                    <input
                      type="checkbox"
                      className="toggle toggle-xs"
                      checked={!vanosAbiertos}
                      disabled={enCurso !== null}
                      onChange={() =>
                        void aplicarAccion(
                          vanosAbiertos
                            ? {
                                tipo: "vanos_abiertos",
                                etiqueta: "Cerrar las aberturas",
                                aplicar: { vanos_abiertos: false },
                              }
                            : {
                                tipo: "vanos_abiertos",
                                etiqueta: "Abrir las aberturas, carpintería en acetato",
                                aplicar: { vanos_abiertos: true },
                              },
                          CLAVE_VANOS,
                          0,
                        )
                      }
                    />
                    Cerrar las aberturas (los vidrios se cortan en la placa con su muro)
                    {enCurso?.clave === CLAVE_VANOS && (
                      <span className="inline-flex items-center gap-1 text-base-content/55">
                        <span className="loading loading-spinner loading-xs" />
                        Recalculando…
                      </span>
                    )}
                  </label>
                )}
              </div>
              {vanosAbiertos && (
                <button
                  type="button"
                  className="btn btn-ghost btn-xs btn-square"
                  aria-label={aberturasPlegado ? "Mostrar la explicación" : "Achicar el cartel"}
                  title={aberturasPlegado ? "Mostrar la explicación" : "Achicar el cartel"}
                  onClick={() => setAberturasPlegado((v) => !v)}
                >
                  {aberturasPlegado ? <ChevronDown className="w-3 h-3" /> : <X className="w-3 h-3" />}
                </button>
              )}
            </div>
          )}

          {onAplicarAccion && (cantidadEscaleras > 0 || !cortarEscaleras) && (
            <div className="assembly-no-print shrink-0 border-b border-base-300/30 px-3 py-2">
              <label className="flex w-fit cursor-pointer select-none items-center gap-2 text-[11px] text-base-content/80">
                <input
                  type="checkbox"
                  className="toggle toggle-xs"
                  checked={cortarEscaleras}
                  disabled={enCurso !== null}
                  onChange={() =>
                    void aplicarAccion(
                      {
                        tipo: "cortar_escaleras",
                        etiqueta: cortarEscaleras ? "No cortar las escaleras" : "Cortar las escaleras",
                        aplicar: { cortar_escaleras: !cortarEscaleras },
                      },
                      CLAVE_ESCALERAS,
                      0,
                    )
                  }
                />
                Cortar las escaleras (dos zancas y cada peldaño aparte)
                {enCurso?.clave === CLAVE_ESCALERAS && (
                  <span className="inline-flex items-center gap-1 text-base-content/55">
                    <span className="loading loading-spinner loading-xs" />
                    Recalculando…
                  </span>
                )}
              </label>
            </div>
          )}

          {carasAlineadas.length > 0 && (
            <div className="assembly-no-print shrink-0 flex flex-wrap items-center gap-1.5 border-b border-base-300/30 px-3 py-2">
              <span
                className="text-[11px] text-base-content/60"
                title="Por omisión cada placa va en el medio de su muro"
              >
                Placas alineadas a una cara:
              </span>
              {carasAlineadas.map(({ grupo, cara }) => {
                const etiqueta = etiquetaDeGrupo(grupo);
                const clave = `${CLAVE_CARAS}${grupo}`;
                return (
                  <button
                    key={grupo}
                    type="button"
                    disabled={enCurso !== null || !onAplicarAccion}
                    title="Volver a ponerla en el medio de su muro"
                    onClick={() =>
                      void aplicarAccion(
                        {
                          tipo: "alinear_cara",
                          etiqueta: `Volver ${etiqueta} al medio`,
                          aplicar: { caras: { [grupo]: null } },
                        },
                        clave,
                        0,
                      )
                    }
                    className="btn btn-xs btn-ghost gap-1 font-mono"
                  >
                    {enCurso?.clave === clave ? (
                      <span className="loading loading-spinner loading-xs" />
                    ) : (
                      <X className="w-3 h-3" />
                    )}
                    {etiqueta} · {cara}
                  </button>
                );
              })}
            </div>
          )}

          {avisos.length > 0 && (
            // Plegado: con la verificación los avisos de generación son largos
            // (fusiones automáticas, piezas finas) y empujaban la lista de
            // lugares para mirar fuera de la vista.
            <details className="shrink-0 border-b border-base-300/30 bg-base-200/30 px-3 py-2 group">
              <summary className="flex items-center gap-2 cursor-pointer list-none">
                <HelpCircle className="w-3.5 h-3.5 text-base-content/60 shrink-0" />
                {/* B2: no son errores del modelo (ésos están arriba): es cómo se lo interpretó. */}
                <span className="text-xs font-semibold text-base-content/80">
                  Cómo se interpretó tu modelo ({avisos.length})
                </span>
                {!verificacion?.loQueFalta.length && (
                  <span className="rounded bg-base-300/40 px-1 text-[9px] font-semibold text-base-content/60">
                    No impide armar
                  </span>
                )}
                <ChevronRight className="w-3 h-3 text-base-content/50 ml-auto transition-transform group-open:rotate-90" />
              </summary>
              <ul className="space-y-1 pt-1">
                {avisos.map((w, i) => (
                  <li key={i} className="text-[11px] leading-snug text-base-content/75">
                    <TextoConDetalle texto={w} />
                  </li>
                ))}
              </ul>
            </details>
          )}

          {displayData && verificacion && (
            <div className="assembly-no-print flex flex-wrap items-center gap-1 border-b border-base-300/30 bg-base-100 px-3 py-1.5 shrink-0">
              <button
                type="button"
                className="btn btn-sm btn-ghost min-h-10 gap-1.5"
                onClick={() => setColorPorEstado((v) => !v)}
                data-tour="armado-color"
                aria-pressed={colorPorEstado}
                title={colorPorEstado ? "Volver a ver la madera; los problemas siguen marcados" : "Pintar cada pieza según si encaja"}
              >
                <Palette className="w-3.5 h-3.5" />
                {colorPorEstado ? "Color: estado" : "Color: madera"}
              </button>
            </div>
          )}
          {displayData && verificacion && colorPorEstado && <ReferenciaDeColores />}

          {/* Content */}
          <div data-tour="armado-piezas" className="px-3 py-3 space-y-2 print:space-y-3">
            {/* F: con 139 tarjetas abiertas el panel medía 25 pantallas de rueda. */}
            {displayData && (
              <button
                type="button"
                className="btn btn-sm btn-outline assembly-no-print min-h-10 w-full justify-start gap-2"
                aria-expanded={verLista}
                onClick={() => setListaAbierta(!verLista)}
              >
                <ChevronRight className={`h-4 w-4 transition-transform ${verLista ? "rotate-90" : ""}`} />
                Lista de piezas ({displayData.panels.length})
              </button>
            )}
            {displayData && verLista && (
              <div className="assembly-no-print flex items-center gap-1">
                <button
                  type="button"
                  className={`btn btn-sm min-h-10 gap-1 ${view === "elevations" ? "btn-primary" : "btn-ghost"}`}
                  onClick={() => setView("elevations")}
                >
                  <Layers className="w-3 h-3" />
                  Por cara
                </button>
                <button
                  type="button"
                  className={`btn btn-sm min-h-10 gap-1 ${view === "table" ? "btn-primary" : "btn-ghost"}`}
                  onClick={() => setView("table")}
                >
                  <Square className="w-3 h-3" />
                  Tabla completa
                </button>
              </div>
            )}

            {/* Loading / error inside sidebar */}
            {loading && !displayData && (
              <div className="flex flex-col items-center justify-center h-40 gap-3">
                <span className="loading loading-spinner loading-md text-primary" />
                <p className="text-sm text-base-content/50">Cargando…</p>
              </div>
            )}

            {!loading && error && !displayData && (
              <div className="flex flex-col items-center justify-center h-40 gap-3 text-center">
                <p className={`text-sm font-semibold ${esEsperaAgotada(error) ? "text-base-content" : "text-error"}`}>{error}</p>
                <button type="button" className="btn btn-outline btn-error btn-sm" onClick={onReload}>
                  Reintentar
                </button>
              </div>
            )}

            {!loading && !data && !error && (
              <div className="flex flex-col items-center justify-center h-40 gap-3 text-center">
                <Package className="w-10 h-10 text-base-content/20" />
                <p className="text-sm text-base-content/50">Cargá el instructivo para ver las piezas</p>
                <button type="button" className="btn btn-primary btn-sm" onClick={onReload}>
                  Cargar instructivo
                </button>
              </div>
            )}

            {displayData && verLista && view === "elevations" &&
              Object.entries(displayData.elevations).map(([key, elev]) => (
                <ElevationSection
                  key={key}
                  label={elev.label}
                  panelIds={elev.panel_ids}
                  panelMap={panelMap}
                  selectedId={selectedPanelId}
                  onSelect={alternarPanel}
                  escala={scale}
                  objetosDe={objetosDePieza}
                />
              ))
            }

            {displayData && verLista && view === "table" && (
              <div className="assembly-no-print">
                <DimensionsTable
                  panels={displayData.panels ?? []}
                  selectedId={selectedPanelId}
                  onSelect={alternarPanel}
                  escala={scale}
                />
              </div>
            )}

          </div>
          {/* B5: en el celular nada decía que el panel sigue. Se va al empezar a deslizar. */}
          {displayData && unico && !panelBajado && (
            <div className="assembly-no-print sticky bottom-0 z-20 h-0 shrink-0 md:hidden">
              <button
                type="button"
                data-testid="hay-mas-abajo"
                className="absolute inset-x-0 bottom-0 flex min-h-11 items-center justify-center gap-1.5 border-t border-base-300 bg-base-100 px-3 text-sm font-semibold"
                onClick={bajarALoImportante}
              >
                {loQueSigue}
                <ChevronDown className="h-4 w-4 shrink-0" />
              </button>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
