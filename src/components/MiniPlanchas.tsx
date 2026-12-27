"use client";

import { useMemo } from "react";
import type { NestingPreviewData } from "@/core/pipeline";
import { trazosDePieza } from "@/core/plancha-edicion";
import { resultadosDePlanchas } from "@/core/planchas-corte";
import { contornosDePieza } from "@/core/relleno-pieza";
import { getNestingCanvasColors } from "@/theme/viewer-palettes";

const MAXIMO = 4;
const c = getNestingCanvasColors("neon");

/** Las planchas de verdad, en chico, apoyadas en el tapete (pantalla de descarga). */
export default function MiniPlanchas({ nesting }: { nesting: NestingPreviewData }) {
  const { widthM: w, heightM: h } = nesting.config;
  const todas = useMemo(() => resultadosDePlanchas(nesting).flatMap((r) => r.sheets), [nesting]);
  const dibujos = useMemo(
    () =>
      todas.slice(0, MAXIMO).map((s) =>
        s.panels
          .map((p) => {
            const contornos = contornosDePieza(trazosDePieza(p, { x: 0, y: 0, alto: h }), p.panel.isMark === true);
            return contornos
              ? contornos.map((k) => `M${k.map((q) => `${(q.x * 1000).toFixed(1)} ${(q.y * 1000).toFixed(1)}`).join("L")}Z`).join("")
              : `M${p.x * 1000} ${(h - p.y - p.effectiveH) * 1000}h${p.effectiveW * 1000}v${p.effectiveH * 1000}h${-p.effectiveW * 1000}Z`;
          })
          .join(""),
      ),
    [todas, h],
  );
  if (todas.length === 0) return null;
  return (
    <div>
      <div className={`grid gap-4 ${dibujos.length > 1 ? "grid-cols-2" : ""}`} aria-hidden="true">
        {dibujos.map((d, i) => (
          <svg key={i} viewBox={`0 0 ${w * 1000} ${h * 1000}`} className="block h-auto max-h-[34dvh] w-full">
            <rect width="100%" height="100%" fill={c.sheetBg} />
            <path d={d} fill={c.wall} fillRule="evenodd" stroke={c.flexStroke} strokeWidth={1.2} vectorEffect="non-scaling-stroke" />
          </svg>
        ))}
      </div>
      {todas.length > MAXIMO && <p className="mt-2 text-sm">y {todas.length - MAXIMO} más</p>}
    </div>
  );
}
