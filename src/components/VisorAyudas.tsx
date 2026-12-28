"use client";

/**
 * Ayudas que flotan sobre el visor 3D del modo Modelo (prueba del 21/12):
 * - V1: ayuda breve de la primera vez (cómo girar, acercar y mover), descartable.
 * - V4: botón "Ver todo" siempre a mano y aviso si el modelo quedó fuera de la vista.
 * - V6: qué está prendido (Rayos X, Plano de corte), con su apagado de un clic.
 */
import { useEffect, useState } from "react";
import { Maximize, X } from "lucide-react";
import { useCameraNavigation } from "@/context/CameraNavigationContext";
import { AYUDA_TACTIL, CAMERA_NAVIGATION_PRESETS } from "@/core/camera-navigation";

export const AYUDA_VISOR_STORAGE_KEY = "e2d_ayuda_visor_vista";

export function ayudaVisorYaVista(): boolean {
  try {
    return localStorage.getItem(AYUDA_VISOR_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function esPantallaTactil(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(pointer: coarse)").matches;
}

export interface EstadoActivo {
  id: string;
  label: string;
  onApagar: () => void;
}

export interface VisorAyudasProps {
  onVerTodo: () => void;
  fueraDeVista: boolean;
  activos: EstadoActivo[];
  /** No mostrar nada (p. ej. modo caminar o el visor en pausa). */
  oculto?: boolean;
}

export default function VisorAyudas({ onVerTodo, fueraDeVista, activos, oculto = false }: VisorAyudasProps) {
  const { navigationStyle } = useCameraNavigation();
  const [ayudaVisible, setAyudaVisible] = useState(false);
  const [tactil, setTactil] = useState(false);

  useEffect(() => {
    setAyudaVisible(!ayudaVisorYaVista());
    setTactil(esPantallaTactil());
  }, []);

  const cerrarAyuda = () => {
    setAyudaVisible(false);
    try {
      localStorage.setItem(AYUDA_VISOR_STORAGE_KEY, "1");
    } catch {
      /* modo privado */
    }
  };

  if (oculto) return null;
  const ayuda = tactil ? AYUDA_TACTIL : CAMERA_NAVIGATION_PRESETS[navigationStyle].ayuda;

  return (
    <>
      {/* Columna derecha, arriba del cubo de vistas: Ver todo + lo que está prendido. */}
      <div
        data-viewer-chrome
        data-sin-encuadre
        data-testid="visor-ayudas"
        className="absolute right-3 bottom-[156px] z-30 flex flex-col items-end gap-1.5 pointer-events-none"
      >
        {activos.map((a) => (
          <button
            key={a.id}
            type="button"
            onClick={a.onApagar}
            className="pointer-events-auto inline-flex items-center gap-1 h-8 pl-2.5 pr-1.5 rounded-full text-xs font-medium bg-primary/15 text-primary border border-primary/30 backdrop-blur-md shadow hover:bg-primary/25"
            title={`Apagar ${a.label}`}
            aria-label={`Apagar ${a.label}`}
          >
            {a.label}
            <X size={13} className="opacity-80" />
          </button>
        ))}
        <button
          type="button"
          onClick={onVerTodo}
          className="pointer-events-auto inline-flex items-center gap-1.5 h-9 px-3 rounded-full text-xs font-medium bg-base-100/90 text-base-content border border-base-300/60 backdrop-blur-md shadow-lg hover:bg-base-200"
          title="Ver el modelo entero (tecla Z)"
        >
          <Maximize size={14} />
          Ver todo
        </button>
      </div>

      {/* V4: el modelo salió entero del cuadro. */}
      {fueraDeVista && (
        <div
          data-viewer-chrome
        data-sin-encuadre
          role="status"
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-30 pointer-events-auto flex items-center gap-2 px-3 py-2 rounded-full bg-base-100/95 border border-warning/40 shadow-lg text-xs text-base-content/85"
        >
          <span>El modelo quedó fuera de la vista</span>
          <button type="button" className="btn btn-xs btn-primary rounded-full" onClick={onVerTodo}>
            Ver todo
          </button>
        </div>
      )}

      {/* V1: ayuda breve de la primera vez. */}
      {ayudaVisible && !fueraDeVista && (
        <div
          data-viewer-chrome
        data-sin-encuadre
          role="note"
          className="absolute left-1/2 -translate-x-1/2 bottom-14 max-sm:left-3 max-sm:translate-x-0 max-sm:bottom-12 z-30 pointer-events-auto max-w-[calc(100%-1.5rem)] max-sm:max-w-[calc(100%-10rem)] flex items-center gap-2 pl-3 pr-1.5 py-1.5 rounded-2xl bg-base-100/95 border border-base-300/60 shadow-lg text-xs text-base-content/85"
        >
          <span className="leading-snug">{ayuda}</span>
          <button
            type="button"
            className="btn btn-ghost btn-xs rounded-full shrink-0 pointer-coarse:min-h-11 pointer-coarse:px-3"
            onClick={cerrarAyuda}
            aria-label="Cerrar la ayuda"
          >
            Entendido
          </button>
        </div>
      )}
    </>
  );
}
