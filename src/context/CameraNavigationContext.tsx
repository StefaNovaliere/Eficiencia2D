"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useAuth } from "@/context/AuthContext";
import { useSettings } from "@/context/SettingsContext";
import {
  applyCameraNavigationToControls,
  CAMERA_NAVIGATION_STORAGE_KEY,
  DEFAULT_CAMERA_NAVIGATION_STYLE,
  getManualCameraNavigationStyle,
  isCameraNavigationStyle,
  type CameraNavigationStyle,
  type OrbitControlsLike,
} from "@/core/camera-navigation";
import {
  guardarDeteccion,
  guardarProgramaOrigen,
  leerDeteccion,
  leerProgramaOrigen,
  navegacionEfectiva,
  programaPorId,
  type DeteccionDelArchivo,
  type ProgramaDeOrigen,
  type ProgramaId,
} from "@/core/programa-origen";

interface CameraNavigationContextType {
  navigationStyle: CameraNavigationStyle;
  handleChange: (style: CameraNavigationStyle) => Promise<void>;
  applyToControls: (controls: OrbitControlsLike) => void;
  isSaving: boolean;
  /**
   * Programa del que viene el modelo: el que la persona eligió a mano
   * ("cambiar"), si no el detectado en el archivo, si no null.
   */
  programaOrigen: ProgramaDeOrigen | null;
  /** Corrección a mano (se recuerda; null = volver a lo detectado). */
  elegirProgramaOrigen: (id: ProgramaId | null) => void;
  /** Lo que se detectó en el encabezado del archivo cargado. */
  programaDetectado: ProgramaDeOrigen | null;
  /** Unidad que declara el archivo ("en metros"), sólo para mostrarla. */
  unidadDelArchivo: string | null;
  /** ¿El origen lo eligió la persona (y no salió del archivo)? */
  origenElegidoAMano: boolean;
  /** La pantalla de subir avisa qué leyó del archivo nuevo (null = nada). */
  registrarDeteccion: (d: DeteccionDelArchivo | null) => void;
  /** El modo vino del programa de origen (no lo eligió a mano): se dice a la vista. */
  navegacionPorOrigen: ProgramaDeOrigen | null;
}

const CameraNavigationContext = createContext<
  CameraNavigationContextType | undefined
>(undefined);

function readStyleFromSettings(
  preferencias: Record<string, unknown> | null | undefined,
): CameraNavigationStyle | null {
  const raw = preferencias?.navegacion_camara;
  return isCameraNavigationStyle(raw) ? raw : null;
}

export function CameraNavigationProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useAuth();
  const { settings, updateSettings } = useSettings();
  /** Modo elegido a mano (cuenta o este dispositivo); null = nunca eligió. */
  const [manual, setManual] = useState<CameraNavigationStyle | null>(null);
  const [origenId, setOrigenId] = useState<ProgramaId | null>(null);
  const [deteccion, setDeteccion] = useState<DeteccionDelArchivo | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  // Hidratar desde localStorage (invitados) o preferencias de cuenta.
  useEffect(() => {
    const fromAccount = readStyleFromSettings(
      settings?.preferencias_interfaz as Record<string, unknown> | null | undefined,
    );
    setManual(fromAccount ?? getManualCameraNavigationStyle());
    setOrigenId(leerProgramaOrigen());
    setDeteccion(leerDeteccion());
    setHydrated(true);
  }, [settings?.preferencias_interfaz]);

  const programaElegido = programaPorId(origenId);
  const programaDetectado = programaPorId(deteccion?.programa);
  const programaOrigen = programaElegido ?? programaDetectado;
  const { estilo: navigationStyle, porOrigen } = navegacionEfectiva(manual, programaOrigen);

  const elegirProgramaOrigen = useCallback((id: ProgramaId | null) => {
    setOrigenId(id);
    guardarProgramaOrigen(id);
  }, []);

  const registrarDeteccion = useCallback((d: DeteccionDelArchivo | null) => {
    setDeteccion(d);
    guardarDeteccion(d);
  }, []);

  const applyToControls = useCallback(
    (controls: OrbitControlsLike) => {
      applyCameraNavigationToControls(controls, navigationStyle);
    },
    [navigationStyle],
  );

  const handleChange = useCallback(
    async (style: CameraNavigationStyle) => {
      // Elegir el mismo modo que puso el programa de origen también cuenta
      // como elección a mano (queda fijo aunque después cambie el origen).
      if (style === manual) return;

      setManual(style);

      try {
        localStorage.setItem(CAMERA_NAVIGATION_STORAGE_KEY, style);
      } catch {
        /* quota / private mode */
      }

      // TODO: Guardar preferencia en Supabase
      // UPDATE configuraciones_usuario
      // SET preferencias_interfaz = jsonb_set(
      //   COALESCE(preferencias_interfaz, '{}'::jsonb),
      //   '{navegacion_camara}',
      //   to_jsonb(:style::text),
      //   true
      // )
      // WHERE user_id = auth.uid();
      //
      // En el cliente (REST /api/settings/me):
      // await updateSettings({
      //   preferencias_interfaz: {
      //     ...settings?.preferencias_interfaz,
      //     navegacion_camara: style,
      //   },
      // });

      if (!isAuthenticated) return;

      setIsSaving(true);
      try {
        await updateSettings({
          preferencias_interfaz: {
            ...(settings?.preferencias_interfaz ?? {}),
            navegacion_camara: style,
          },
        });
      } catch {
        // localStorage ya guardó el fallback para este dispositivo
      } finally {
        setIsSaving(false);
      }
    },
    [manual, isAuthenticated, settings?.preferencias_interfaz, updateSettings],
  );

  const value = useMemo(
    () => ({
      navigationStyle: hydrated ? navigationStyle : DEFAULT_CAMERA_NAVIGATION_STYLE,
      handleChange,
      applyToControls,
      isSaving,
      programaOrigen,
      elegirProgramaOrigen,
      programaDetectado,
      unidadDelArchivo: deteccion?.unidad ?? null,
      origenElegidoAMano: programaElegido !== null,
      registrarDeteccion,
      navegacionPorOrigen: hydrated ? porOrigen : null,
    }),
    [
      hydrated,
      navigationStyle,
      handleChange,
      applyToControls,
      isSaving,
      programaOrigen,
      elegirProgramaOrigen,
      programaDetectado,
      deteccion,
      programaElegido,
      registrarDeteccion,
      porOrigen,
    ],
  );

  return (
    <CameraNavigationContext.Provider value={value}>
      {children}
    </CameraNavigationContext.Provider>
  );
}

export function useCameraNavigation() {
  const ctx = useContext(CameraNavigationContext);
  if (!ctx) {
    throw new Error(
      "useCameraNavigation debe usarse dentro de CameraNavigationProvider",
    );
  }
  return ctx;
}
