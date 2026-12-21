"use client";

import type { Column } from "@/core/reinforcements";

const PASO_M = 0.1;

function Campo({
  etiqueta,
  valor,
  onCommit,
}: {
  etiqueta: string;
  valor: number;
  onCommit: (n: number) => void;
}) {
  const texto = valor.toFixed(2).replace(".", ",");
  return (
    <label className="flex items-center gap-1.5">
      <span className="text-[10px] text-base-content/50 w-16 shrink-0">{etiqueta}</span>
      <input
        type="text"
        inputMode="decimal"
        aria-label={etiqueta}
        key={texto}
        defaultValue={texto}
        className="input input-xs input-bordered w-20 font-mono text-[11px] rounded-lg"
        onBlur={(e) => {
          const n = Number(e.target.value.trim().replace(",", "."));
          if (!Number.isFinite(n) || n <= 0) {
            e.target.value = texto;
            return;
          }
          if (Math.abs(n - valor) > 1e-6) onCommit(n);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        }}
      />
      <span className="text-[10px] text-base-content/40">m</span>
    </label>
  );
}

/**
 * Medidas editables de una columna agregada a mano (alto, lado de la sección) y
 * botones para correrla de a 10 cm. Los ejes son los del visor: X en rojo, Z en
 * azul. Cada cambio entra en deshacer (lo maneja `onSet` / `onMove`).
 */
export default function ColumnaEditor({
  column,
  onMove,
  onSet,
}: {
  column: Column;
  onMove: (dx: number, dz: number) => void;
  onSet: (cambio: { heightM?: number; sizeM?: number }) => void;
}) {
  const btn = "btn btn-xs h-7 min-h-7 px-2 rounded-lg font-mono";
  return (
    <div className="pl-1 space-y-1">
      <Campo etiqueta="Alto" valor={column.heightM} onCommit={(heightM) => onSet({ heightM })} />
      <Campo etiqueta="Lado" valor={column.sizeM} onCommit={(sizeM) => onSet({ sizeM })} />
      <div className="flex flex-wrap items-center gap-1">
        <span className="text-[10px] text-base-content/50 w-16 shrink-0">Mover 10 cm</span>
        <button type="button" className={`${btn} text-error`} onClick={() => onMove(-PASO_M, 0)} title="Correr hacia −X (eje rojo)">
          X−
        </button>
        <button type="button" className={`${btn} text-error`} onClick={() => onMove(PASO_M, 0)} title="Correr hacia +X (eje rojo)">
          X+
        </button>
        <button type="button" className={`${btn} text-info`} onClick={() => onMove(0, -PASO_M)} title="Correr hacia −Z (eje azul)">
          Z−
        </button>
        <button type="button" className={`${btn} text-info`} onClick={() => onMove(0, PASO_M)} title="Correr hacia +Z (eje azul)">
          Z+
        </button>
      </div>
    </div>
  );
}
