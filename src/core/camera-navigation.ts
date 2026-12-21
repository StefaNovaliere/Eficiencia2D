import { MOUSE, TOUCH } from "three";

/** Estilos de navegación de cámara disponibles en el visor 3D. */
export type CameraNavigationStyle =
  | "blender"
  | "cad"
  | "touchpad"
  | "tinkercad"
  | "revit";

/** Orden en el menú: primero el que anda con cualquier mouse o touchpad. */
export const CAMERA_NAVIGATION_STYLES: CameraNavigationStyle[] = [
  "touchpad",
  "blender",
  "cad",
  "tinkercad",
  "revit",
];

/**
 * V1 (prueba del 21/12): quien entra por primera vez arranca con el modo que
 * anda en cualquier notebook (girar con el botón izquierdo). El id sigue siendo
 * `touchpad` para no cambiar lo guardado; en pantalla se llama "Estándar".
 * Quien ya eligió un modo lo conserva (está en localStorage o en su cuenta).
 */
export const DEFAULT_CAMERA_NAVIGATION_STYLE: CameraNavigationStyle = "touchpad";

export const CAMERA_NAVIGATION_STORAGE_KEY = "e2d_camera_navigation";

/** Icono semántico para cada acción (mapeado a Lucide en la UI). */
export type NavigationCommandIcon =
  | "rotate"
  | "pan"
  | "zoom"
  | "mouse-middle"
  | "mouse-right"
  | "mouse-left"
  | "shift"
  | "pinch"
  | "touch";

export interface NavigationCommandHint {
  icon: NavigationCommandIcon;
  label: string;
}

export interface CameraNavigationConfig {
  mouseButtons: {
    LEFT: number | null;
    MIDDLE: number | null;
    RIGHT: number | null;
  };
  touches: {
    ONE: number;
    TWO: number;
  };
  minPolarAngle: number;
  maxPolarAngle: number;
  enableRotate: boolean;
  enablePan: boolean;
  enableZoom: boolean;
  screenSpacePanning: boolean;
}

export interface CameraNavigationPreset {
  id: CameraNavigationStyle;
  label: string;
  /** Una línea: qué hace cada botón (se lee en el menú). */
  summary: string;
  commands: NavigationCommandHint[];
  /** Ayuda breve de la primera vez, con mouse. */
  ayuda: string;
  config: CameraNavigationConfig;
}

/** Ayuda breve de la primera vez con el dedo (igual en todos los modos). */
export const AYUDA_TACTIL = "Arrastrá con un dedo para girar · pellizcá para acercar · dos dedos para mover";

/** Límites de órbita completa (sin restricción vertical). */
const FULL_ORBIT_POLAR = { minPolarAngle: 0.02, maxPolarAngle: Math.PI - 0.02 };

/** Revit: mantiene la maqueta sobre el horizonte (sin voltearla). */
const REVIT_POLAR = {
  minPolarAngle: 0.08,
  maxPolarAngle: Math.PI / 2 - 0.08,
};

const SELECCION: NavigationCommandHint = {
  icon: "mouse-left",
  label: "Elegir una pieza: clic izquierdo sin mover (Shift o Ctrl + clic suma otra)",
};
const RUEDA_ZOOM: NavigationCommandHint = { icon: "zoom", label: "Acercar o alejar: girar la rueda" };

/**
 * Diccionario de presets de navegación.
 *
 * OrbitControls intercambia acciones con Shift (y Ctrl/Cmd) automáticamente:
 * - botón en ROTATE + Shift → desplazar
 * - botón en PAN + Shift → girar
 *
 * V1: en TODOS los modos se puede girar sin el botón del medio (clic derecho
 * o izquierdo arrastrando). "Rueda apretada" = arrastrar con el botón del medio.
 */
export const CAMERA_NAVIGATION_PRESETS: Record<
  CameraNavigationStyle,
  CameraNavigationPreset
> = {
  touchpad: {
    id: "touchpad",
    label: "Estándar",
    summary: "Izquierdo arrastrando: girar · Derecho o Shift + izquierdo: mover · Rueda: acercar",
    commands: [
      { icon: "rotate", label: "Girar: arrastrar con el botón izquierdo (o un dedo en el touchpad)" },
      { icon: "pan", label: "Mover: arrastrar con el botón derecho, Shift + izquierdo o la rueda apretada" },
      { icon: "zoom", label: "Acercar o alejar: girar la rueda (o dos dedos / pellizco en el touchpad)" },
      SELECCION,
    ],
    ayuda: "Arrastrá para girar · rueda para acercar · clic derecho para mover",
    config: {
      // El touchpad de una laptop emite eventos de MOUSE, no `touch`: mapear el
      // arrastre (LEFT) a órbita. La selección de la app es un clic SIN arrastre
      // (V2). `touches` cubre las pantallas táctiles.
      mouseButtons: { LEFT: MOUSE.ROTATE, MIDDLE: MOUSE.PAN, RIGHT: MOUSE.PAN },
      touches: { ONE: TOUCH.ROTATE, TWO: TOUCH.DOLLY_PAN },
      ...FULL_ORBIT_POLAR,
      enableRotate: true,
      enablePan: true,
      enableZoom: true,
      screenSpacePanning: true,
    },
  },

  blender: {
    id: "blender",
    label: "Blender",
    summary: "Rueda apretada o derecho arrastrando: girar · Shift + rueda apretada: mover · Rueda: acercar",
    commands: [
      { icon: "rotate", label: "Girar: arrastrar con la rueda apretada (botón del medio) o con el botón derecho" },
      { icon: "shift", label: "Mover: Shift + arrastrar con la rueda apretada o con el botón derecho" },
      RUEDA_ZOOM,
      SELECCION,
    ],
    ayuda: "Arrastrá con la rueda apretada o el clic derecho para girar · rueda para acercar · Shift para mover",
    config: {
      mouseButtons: { LEFT: null, MIDDLE: MOUSE.ROTATE, RIGHT: MOUSE.ROTATE },
      touches: { ONE: TOUCH.ROTATE, TWO: TOUCH.DOLLY_PAN },
      ...FULL_ORBIT_POLAR,
      enableRotate: true,
      enablePan: true,
      enableZoom: true,
      screenSpacePanning: true,
    },
  },

  cad: {
    id: "cad",
    label: "CAD",
    summary: "Rueda apretada: mover · Derecho arrastrando o Shift + rueda apretada: girar · Rueda: acercar",
    commands: [
      { icon: "pan", label: "Mover: arrastrar con la rueda apretada (botón del medio)" },
      { icon: "rotate", label: "Girar: arrastrar con el botón derecho, o Shift + rueda apretada" },
      RUEDA_ZOOM,
      SELECCION,
    ],
    ayuda: "Arrastrá con el clic derecho para girar · rueda para acercar · rueda apretada para mover",
    config: {
      mouseButtons: { LEFT: null, MIDDLE: MOUSE.PAN, RIGHT: MOUSE.ROTATE },
      touches: { ONE: TOUCH.PAN, TWO: TOUCH.DOLLY_ROTATE },
      ...FULL_ORBIT_POLAR,
      enableRotate: true,
      enablePan: true,
      enableZoom: true,
      screenSpacePanning: true,
    },
  },

  tinkercad: {
    id: "tinkercad",
    label: "TinkerCAD",
    summary: "Derecho arrastrando: girar · Rueda apretada o Shift + derecho: mover · Rueda: acercar",
    commands: [
      { icon: "rotate", label: "Girar: arrastrar con el botón derecho" },
      { icon: "pan", label: "Mover: arrastrar con la rueda apretada, o Shift + botón derecho" },
      RUEDA_ZOOM,
      SELECCION,
    ],
    ayuda: "Arrastrá con el clic derecho para girar · rueda para acercar · rueda apretada para mover",
    config: {
      mouseButtons: { LEFT: null, MIDDLE: MOUSE.PAN, RIGHT: MOUSE.ROTATE },
      touches: { ONE: TOUCH.ROTATE, TWO: TOUCH.DOLLY_PAN },
      ...FULL_ORBIT_POLAR,
      enableRotate: true,
      enablePan: true,
      enableZoom: true,
      screenSpacePanning: true,
    },
  },

  revit: {
    id: "revit",
    label: "Revit",
    summary: "Rueda apretada: mover · Derecho arrastrando o Shift + rueda apretada: girar · No se da vuelta",
    commands: [
      { icon: "pan", label: "Mover: arrastrar con la rueda apretada (botón del medio)" },
      { icon: "rotate", label: "Girar: arrastrar con el botón derecho, o Shift + rueda apretada" },
      { icon: "rotate", label: "El modelo nunca queda patas para arriba" },
      RUEDA_ZOOM,
      SELECCION,
    ],
    ayuda: "Arrastrá con el clic derecho para girar · rueda para acercar · rueda apretada para mover",
    config: {
      mouseButtons: { LEFT: null, MIDDLE: MOUSE.PAN, RIGHT: MOUSE.ROTATE },
      touches: { ONE: TOUCH.ROTATE, TWO: TOUCH.DOLLY_PAN },
      ...REVIT_POLAR,
      enableRotate: true,
      enablePan: true,
      enableZoom: true,
      screenSpacePanning: true,
    },
  },
};

/** V1: ¿se puede girar en este modo sin el botón del medio? (lo exige la prueba). */
export function giraSinBotonDelMedio(style: CameraNavigationStyle): boolean {
  const { LEFT, RIGHT } = CAMERA_NAVIGATION_PRESETS[style].config.mouseButtons;
  return LEFT === MOUSE.ROTATE || RIGHT === MOUSE.ROTATE;
}

export function isCameraNavigationStyle(value: unknown): value is CameraNavigationStyle {
  return (
    typeof value === "string" &&
    (CAMERA_NAVIGATION_STYLES as string[]).includes(value)
  );
}

/**
 * Modo elegido A MANO en este dispositivo (el menú sólo escribe la clave al
 * elegir). null = nunca eligió: puede mandar el programa de origen.
 */
export function getManualCameraNavigationStyle(): CameraNavigationStyle | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(CAMERA_NAVIGATION_STORAGE_KEY);
    return isCameraNavigationStyle(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function getStoredCameraNavigationStyle(): CameraNavigationStyle {
  if (typeof window === "undefined") return DEFAULT_CAMERA_NAVIGATION_STYLE;
  try {
    const raw = localStorage.getItem(CAMERA_NAVIGATION_STORAGE_KEY);
    return isCameraNavigationStyle(raw) ? raw : DEFAULT_CAMERA_NAVIGATION_STYLE;
  } catch {
    return DEFAULT_CAMERA_NAVIGATION_STYLE;
  }
}

/** Subconjunto de OrbitControls que mutamos al cambiar el preset. */
export interface OrbitControlsLike {
  mouseButtons: { LEFT: number | null; MIDDLE: number | null; RIGHT: number | null };
  touches: { ONE: number; TWO: number };
  minPolarAngle: number;
  maxPolarAngle: number;
  enableRotate: boolean;
  enablePan: boolean;
  enableZoom: boolean;
  screenSpacePanning: boolean;
}

/** Aplica un preset directamente al controlador de cámara (OrbitControls). */
export function applyCameraNavigationToControls(
  controls: OrbitControlsLike,
  style: CameraNavigationStyle,
): void {
  const { config } = CAMERA_NAVIGATION_PRESETS[style];
  controls.mouseButtons = { ...config.mouseButtons };
  controls.touches = { ...config.touches };
  controls.minPolarAngle = config.minPolarAngle;
  controls.maxPolarAngle = config.maxPolarAngle;
  controls.enableRotate = config.enableRotate;
  controls.enablePan = config.enablePan;
  controls.enableZoom = config.enableZoom;
  controls.screenSpacePanning = config.screenSpacePanning;
}
