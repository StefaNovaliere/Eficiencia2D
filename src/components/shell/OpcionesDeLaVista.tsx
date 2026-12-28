"use client";

import { useEffect, useRef, useState } from "react";
import { MoreHorizontal, Route, Search } from "lucide-react";
import CameraNavigationSelect from "@/components/CameraNavigationSelect";
import Tecla from "@/components/toolbar/Tecla";
import { useUIStore } from "@/stores/uiStore";

/** El buscador de herramientas y acciones (Ctrl K). `largo`: con el texto entero siempre. */
export function BotonBuscar({ largo = false, onAbrir }: { largo?: boolean; onAbrir?: () => void }) {
  const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
  return (
    <button
      type="button"
      onClick={() => {
        onAbrir?.();
        useUIStore.getState().openPalette();
      }}
      data-tour="command-search"
      className="inline-flex h-[2.875rem] shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-base-300 px-3 text-sm text-base-content/70 transition-colors hover:text-base-content sm:px-3.5"
      aria-label="Buscar herramienta o acción"
    >
      <Search size={16} />
      {largo ? (
        <span>Buscar herramienta o acción…</span>
      ) : (
        // En celular sólo la lupa; el texto entero recién donde no empuja a los demás botones.
        <span className="hidden lg:inline">
          Buscar<span className="hidden 2xl:inline"> herramienta o acción…</span>
        </span>
      )}
      <span data-testid="atajo-buscar" className={`pointer-coarse:hidden ${largo ? "" : "hidden min-[1440px]:inline"}`}>
        <Tecla className="kbd-xs ml-0.5">{isMac ? "⌘" : "Ctrl"} K</Tecla>
      </span>
    </button>
  );
}

/**
 * En «Armado», cómo se mueve la vista y el buscador van juntos acá, a un clic: ocho de nueve
 * personas no los necesitaron y a 1280 px se encimaban. En «Modelo» siguen sueltos en la barra.
 */
export default function OpcionesDeLaVista() {
  const [abierto, setAbierto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!abierto) return;
    const afuera = (e: PointerEvent) => {
      if (!raiz.current?.contains(e.target as Node)) setAbierto(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAbierto(false);
    };
    // En la captura: aunque el visor o un cartel se queden con la tecla o con el toque, esto se cierra.
    window.addEventListener("pointerdown", afuera, true);
    window.addEventListener("keydown", escape, true);
    return () => {
      window.removeEventListener("pointerdown", afuera, true);
      window.removeEventListener("keydown", escape, true);
    };
  }, [abierto]);

  return (
    <div ref={raiz} className="relative shrink-0">
      <button
        type="button"
        className="btn btn-ghost h-[2.875rem] gap-1.5 whitespace-nowrap px-3 font-normal"
        aria-expanded={abierto}
        aria-label="Más opciones"
        onClick={() => setAbierto((v) => !v)}
      >
        <MoreHorizontal size={18} />
        <span className="hidden sm:inline">Más opciones</span>
      </button>
      {abierto && (
        <div
          role="group"
          aria-label="Más opciones"
          className="absolute bottom-full left-0 z-[70] mb-3 flex w-max max-w-[calc(100vw-5rem)] flex-col items-start gap-2 rounded-lg border border-base-300 bg-base-100 p-3 shadow-2xl"
        >
          <CameraNavigationSelect variant="toolbar-bottom" className="hidden lg:flex" onElegido={() => setAbierto(false)} />
          <BotonBuscar largo onAbrir={() => setAbierto(false)} />
          {/* Para volver a verlo sin adivinar cómo se llama en el buscador (G4). */}
          <button
            type="button"
            className="btn btn-ghost h-[2.875rem] gap-2 px-3 font-normal"
            onClick={() => {
              setAbierto(false);
              useUIStore.getState().iniciarRecorrido("entrada");
            }}
          >
            <Route size={16} /> Hacer el recorrido
          </button>
        </div>
      )}
    </div>
  );
}
