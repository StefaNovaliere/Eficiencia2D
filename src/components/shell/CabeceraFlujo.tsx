"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import StepIndicator, { STEPS, type FlowStep } from "@/components/StepIndicator";
import { useProjectContext } from "@/context/ProjectContext";
import { useUIStore } from "@/stores/uiStore";

const PASO_POR_RUTA: Record<string, FlowStep> = {
  "/review": "review",
  "/nesting": "nesting",
  "/payment": "payment",
};

const RUTA: Record<FlowStep, string> = { upload: "/home", review: "/review", nesting: "/nesting", payment: "/payment" };
const orden = (p: FlowStep) => STEPS.findIndex((s) => s.key === p);

/**
 * Encabezado de las pantallas de trabajo: marca y tubo de progreso. Reserva su alto con
 * `--flow-top-h` (globals.css); con el celular de costado se esconde y ese alto queda para
 * el dibujo. El logo no es un enlace: salir por ahí se salteaba el guardado de "Volver".
 */
export default function CabeceraFlujo() {
  const pathname = usePathname() ?? "";
  const paso = Object.entries(PASO_POR_RUTA).find(([ruta]) => pathname.startsWith(ruta))?.[1];

  const router = useRouter();
  const nav = useUIStore((s) => s.flowNav);
  const { nestingData, setNestingData } = useProjectContext();

  // Volver de Planchas descarta el armado de las planchas (se rehace al seguir). Saltando dos pasos hay que
  // hacer lo mismo, pero recién al salir: si se borra antes, Planchas manda sola a la revisión.
  const descartarPlanchas = useRef(false);
  useEffect(
    () => () => {
      if (!descartarPlanchas.current) return;
      descartarPlanchas.current = false;
      setNestingData(null);
    },
    [pathname, setNestingData],
  );

  /** El paso de al lado es el mismo «Volver» de la barra de abajo, que guarda antes de salir. */
  const volverA = (destino: FlowStep) => {
    if (!paso || !nav.onBack || nav.backBusy || nav.nextBusy) return undefined;
    // A Planchas sólo se vuelve si están armadas: si no, «Volver» va a la revisión.
    if (destino === "nesting" && !nestingData) return undefined;
    if (orden(paso) - orden(destino) === 1) return nav.onBack;
    return () => {
      descartarPlanchas.current = true;
      router.push(RUTA[destino]);
    };
  };

  useEffect(() => {
    const raiz = document.documentElement;
    raiz.setAttribute("data-con-cabecera", "");
    return () => raiz.removeAttribute("data-con-cabecera");
  }, []);

  return (
    <header className="e2d-cabecera-flujo print:hidden fixed inset-x-0 top-0 z-50 flex h-[var(--flow-top-h)] items-center gap-5 border-b border-base-300 bg-base-100 px-4 md:gap-12 md:px-7">
      <img src="/images/logoFaviconE2d.svg" alt="Eficiencia2D" width={72} height={32} className="h-6 w-auto shrink-0 md:h-8 e2d-logo-glow" />
      {paso && <StepIndicator current={paso} volverA={volverA} className="max-w-5xl pt-1" />}
    </header>
  );
}
