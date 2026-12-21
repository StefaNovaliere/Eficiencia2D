"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import StepIndicator, { type FlowStep } from "@/components/StepIndicator";
import { useUIStore } from "@/stores/uiStore";

const PASO_POR_RUTA: Record<string, FlowStep> = {
  "/review": "review",
  "/nesting": "nesting",
  "/payment": "payment",
};

/**
 * Encabezado de las pantallas de trabajo: marca y tubo de progreso. Reserva su alto con
 * `--flow-top-h` (globals.css); con el celular de costado se esconde y ese alto queda para
 * el dibujo. El logo no es un enlace: salir por ahí se salteaba el guardado de "Volver".
 */
export default function CabeceraFlujo() {
  const pathname = usePathname() ?? "";
  const sinPasos = useUIStore((s) => s.sinPasos);
  const paso = Object.entries(PASO_POR_RUTA).find(([ruta]) => pathname.startsWith(ruta))?.[1];

  useEffect(() => {
    const raiz = document.documentElement;
    raiz.setAttribute("data-con-cabecera", "");
    return () => raiz.removeAttribute("data-con-cabecera");
  }, []);

  return (
    <header className="e2d-cabecera-flujo print:hidden fixed inset-x-0 top-0 z-50 flex h-[var(--flow-top-h)] items-center gap-5 border-b border-base-300 bg-base-100 px-4 md:gap-12 md:px-7">
      <img src="/images/logoFaviconE2d.svg" alt="Eficiencia2D" width={72} height={32} className="h-6 w-auto shrink-0 md:h-8 e2d-logo-glow" />
      {paso && !sinPasos && <StepIndicator current={paso} className="max-w-5xl pt-1" />}
    </header>
  );
}
