"use client";

import { AlertTriangle, Check, Eye, Trash2, Waves } from "lucide-react";
import type { GroupCurvature } from "@/core/pipeline";
import {
  FLEX_METHODS,
  FLEX_METHOD_LABEL,
  FLEX_SPACING_MAX_M,
  FLEX_SPACING_MIN_M,
  defaultFlexSpec,
  isAuxetic,
  upsertFlexSpec,
  type FlexMethod,
  type FlexSpec,
  type KerfDirection,
} from "@/core/flex-bending";
import { describirCurvado, estadoCurvado } from "@/core/flex-aplicar";

/** Método sugerido según la curvatura detectada por el backend. */
function suggestedMethod(curvature?: GroupCurvature): FlexMethod {
  return curvature?.kind === "double" ? "auxetic_rotating" : "kerf";
}

/**
 * Panel por-componente para superficies curvas (kerf / auxético).
 *
 * El curvado CAMBIA LO QUE SE CORTA (abre ranuras en la pieza), así que es una
 * acción explícita: elegir un patrón sólo arma una VISTA PREVIA (`draft`) que se
 * dibuja en el visor; "Aplicar el curvado" la guarda (con deshacer) y "Quitar el
 * curvado" la saca. El preview es esquemático; las ranuras reales las genera el
 * backend (CONTRATO_kerf_auxetico.md).
 */
export default function FlexControls({
  groupId,
  label,
  coplanarWarning = false,
  curvature,
  applied,
  draft,
  onDraftChange,
  onApply,
  onRemove,
}: {
  groupId: number;
  label: string;
  coplanarWarning?: boolean;
  curvature?: GroupCurvature;
  /** Curvados ya aplicados en el proyecto (todas las piezas). */
  applied: FlexSpec[];
  /** Vista previa en curso (de cualquier pieza; sólo se usa si es de ésta). */
  draft: FlexSpec | null;
  onDraftChange: (spec: FlexSpec | null) => void;
  onApply: (spec: FlexSpec) => void;
  onRemove: (groupId: number) => void;
}) {
  const estado = estadoCurvado(applied, draft, groupId);
  // Lo que muestran los controles: la vista previa, o lo aplicado.
  const spec =
    estado.tipo === "vista_previa" || estado.tipo === "aplicado" ? estado.spec : null;
  const spacingMm = spec ? Math.round(spec.spacingM * 1000 * 2) / 2 : 0;
  const spacingLabel = spec && isAuxetic(spec.method) ? "celdas" : "ranuras";

  const preview = (next: FlexSpec | null) => onDraftChange(next);

  function setMethod(value: string) {
    if (value === "none") {
      // Sin patrón: si había uno aplicado, se quita con el botón (no al elegir).
      preview(null);
      return;
    }
    const method = value as FlexMethod;
    const base = defaultFlexSpec(groupId, method);
    preview({ ...base, spacingM: spec?.spacingM ?? base.spacingM });
  }

  function setSpacingMm(mm: number) {
    if (!spec) return;
    preview(upsertFlexSpec([], { ...spec, spacingM: mm / 1000 })[0]);
  }

  function setDirection(direction: KerfDirection) {
    if (!spec) return;
    preview({ ...spec, direction });
  }

  return (
    <div className="px-4 py-3 border-b border-base-300/30 space-y-3" data-testid="flex-controls">
      <p className="text-[11px] font-semibold uppercase tracking-widest text-base-content/45 flex items-center gap-1.5 min-w-0">
        <Waves size={12} className="text-info shrink-0" />
        <span className="truncate">Curvar · {label}</span>
      </p>

      {estado.tipo === "aplicado" && (
        <div className="rounded-lg border border-info/40 bg-info/10 px-2.5 py-2 text-xs text-base-content/85 space-y-1.5">
          <p className="font-semibold text-info flex items-center gap-1.5">
            <Check size={13} /> Esta pieza tiene curvado
          </p>
          <p>{describirCurvado(estado.spec)}. Las ranuras se cortan en la plancha.</p>
          <button
            type="button"
            className="btn btn-xs btn-outline btn-error gap-1"
            onClick={() => {
              onDraftChange(null);
              onRemove(groupId);
            }}
          >
            <Trash2 size={12} /> Quitar el curvado
          </button>
        </div>
      )}

      {curvature?.curved && estado.tipo === "sin_curvado" && (
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-info bg-info/10 rounded-lg px-2 py-1">
          <span>
            Curvo · {curvature.kind === "double" ? "doble" : "simple"} curvatura
            {curvature.bendRadiusM ? ` · r≈${(curvature.bendRadiusM * 100).toFixed(0)} cm` : ""}
          </span>
          <button
            type="button"
            className="btn btn-xs btn-info btn-outline ml-auto"
            onClick={() => preview(defaultFlexSpec(groupId, suggestedMethod(curvature)))}
          >
            Ver sugerido: {curvature.kind === "double" ? "auxético" : "kerf"}
          </button>
        </div>
      )}

      {coplanarWarning && (
        <div className="flex items-start gap-1.5 text-[11px] text-warning bg-warning/10 rounded-lg px-2 py-1.5">
          <AlertTriangle size={13} className="shrink-0 mt-0.5" />
          <span>
            Estas paredes no están en el mismo plano: el patrón se dibuja sobre un panel
            que abarca un lado entero. Conviene curvar cada pared por separado.
          </span>
        </div>
      )}

      <div className="flex flex-col gap-1">
        <label className="text-xs text-base-content/60" htmlFor={`flex-metodo-${groupId}`}>
          Patrón de flexión
        </label>
        <select
          id={`flex-metodo-${groupId}`}
          className="select select-bordered select-sm w-full"
          value={spec?.method ?? "none"}
          onChange={(e) => setMethod(e.target.value)}
        >
          <option value="none">Ninguno (plano)</option>
          {FLEX_METHODS.map((m) => (
            <option key={m} value={m}>
              {FLEX_METHOD_LABEL[m]}
            </option>
          ))}
        </select>
      </div>

      {spec && spec.method === "kerf" && (
        <div className="flex flex-col gap-1">
          <span className="text-xs text-base-content/60">Dirección de las ranuras</span>
          <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-base-200/60 self-start">
            {(["vertical", "horizontal"] as const).map((d) => (
              <button
                key={d}
                type="button"
                className={`px-2.5 py-1 rounded-md text-xs font-medium capitalize transition-colors ${
                  (spec.direction ?? "vertical") === d
                    ? "bg-primary/15 text-primary"
                    : "text-base-content/60 hover:bg-base-200"
                }`}
                onClick={() => setDirection(d)}
              >
                {d}
              </button>
            ))}
          </div>
          <span className="text-[10px] text-base-content/45 leading-snug">
            La pieza se dobla alrededor de las ranuras.
          </span>
        </div>
      )}

      {spec && (
        <div className="flex flex-col gap-1">
          <div className="text-xs text-base-content/60 flex items-center justify-between gap-2">
            <label htmlFor={`flex-espaciado-${groupId}`}>Distancia entre {spacingLabel}</label>
            <span className="font-mono text-base-content/80 shrink-0">{spacingMm} mm</span>
          </div>
          <input
            id={`flex-espaciado-${groupId}`}
            type="range"
            className="range range-primary range-xs w-full"
            min={FLEX_SPACING_MIN_M * 1000}
            max={FLEX_SPACING_MAX_M * 1000}
            step={0.5}
            value={spacingMm}
            onChange={(e) => setSpacingMm(Number(e.target.value))}
          />
          <span className="text-[10px] text-base-content/45 leading-snug">
            En mm sobre la plancha. Más distancia, ranura más ancha: se quita más material.
          </span>
        </div>
      )}

      {estado.tipo === "vista_previa" && (
        <div className="rounded-lg border border-warning/40 bg-warning/10 px-2.5 py-2 text-xs space-y-2">
          <p className="flex items-center gap-1.5 font-semibold text-warning">
            <Eye size={13} /> Vista previa: todavía no se aplicó
          </p>
          <p className="text-base-content/75 leading-snug">
            {estado.reemplaza
              ? "Reemplaza el curvado que tiene la pieza."
              : "Al aplicarlo, la pieza se corta con estas ranuras."}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn btn-xs btn-primary gap-1"
              onClick={() => {
                onApply(estado.spec);
                onDraftChange(null);
              }}
            >
              <Check size={12} /> Aplicar el curvado
            </button>
            <button type="button" className="btn btn-xs btn-ghost" onClick={() => onDraftChange(null)}>
              Descartar la vista previa
            </button>
          </div>
        </div>
      )}

      <p className="text-[10px] text-base-content/45 leading-snug">
        El dibujo es aproximado: las ranuras reales las arma el servidor al generar las
        planchas. <strong>El control de armado no evalúa el curvado</strong>: revisá a mano
        que la pieza doblada encaje.
      </p>
    </div>
  );
}
