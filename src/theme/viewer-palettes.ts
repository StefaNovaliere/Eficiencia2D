/**
 * Paletas del visor 3D por tema.
 *
 * EDITÁ LOS HEX EN `VIEWER_PALETTES` ABAJO.
 * Con el tema activo en la app (p. ej. Neón), al guardar deberías ver el
 * cambio al instante en el modelo (fondo / paredes / pisos).
 */

export type ThemeId =
  | "neon"
  | "light"
  | "dark"
  | "aqua"
  | "valentine"
  | "sunset"
  | "halloween";

/** Colores del visor 3D: fondo + modelo + luces. */
export interface ViewerPalette {
  /** Fondo del canvas 3D. */
  background: string;
  isDark: boolean;
  /** Paredes del modelo. */
  wall: string;
  /** Pisos del modelo. */
  floor: string;
  /** Componentes descartados. */
  discard: string;
  /** Aristas / wireframe. */
  edge: string;
  edgeOpacity: number;
  /** Selección / acento del visor. */
  highlight: string;
  leaderPrimary: string;
  leaderSecondary: string;
  ambientLight: number;
  keyLight: number;
  fillLight: number;
  gizmoLabel: string;
}

/**
 * Paleta completa por tema.
 * Editá acá para personalizar fondo y colores del modelo.
 */
export const VIEWER_PALETTES: Record<ThemeId, ViewerPalette> = {
  /**
   * Tapete de corte (tema por defecto, id "neon"): fondo verde de tapete y la maqueta en
   * color MDF. `wall` y `floor` se distinguen por LUMINOSIDAD (accesible con daltonismo).
   */
  neon: {
    background: "#12352e",
    isDark: true,
    wall: "#c9a877",
    floor: "#8a6b47",
    discard: "#5e7f74",
    edge: "#0b231e",
    edgeOpacity: 0.75,
    highlight: "#19e3ff",
    leaderPrimary: "#19e3ff",
    leaderSecondary: "#ff4fd0",
    ambientLight: 0.85,
    keyLight: 0.95,
    fillLight: 0.45,
    gizmoLabel: "#eff5ef",
  },

  /**
   * Claro — UI neutra.
   * Fondo gris frío; paredes plata; piso sage (verde arquitectónico).
   */
  light: {
    background: "#eef0f4",
    isDark: false,
    wall: "#B0B5BE",
    floor: "#5F7D68",
    discard: "#8A929E",
    edge: "#0f1419",
    edgeOpacity: 0.58,
    highlight: "#d97706",
    leaderPrimary: "#d97706",
    leaderSecondary: "#2563eb",
    ambientLight: 0.55,
    keyLight: 0.72,
    fillLight: 0.38,
    gizmoLabel: "#1e293b",
  },

  /**
   * Oscuro — base cálida.
   * Fondo carbón cálido; paredes piedra; piso madera/terracota.
   */
  dark: {
    background: "#12100e",
    isDark: true,
    wall: "#A8A49E",
    floor: "#C48A5A",
    discard: "#7A7F88",
    edge: "#e8ecf0",
    edgeOpacity: 0.38,
    highlight: "#fbbf24",
    leaderPrimary: "#fbbf24",
    leaderSecondary: "#60a5fa",
    ambientLight: 0.85,
    keyLight: 0.72,
    fillLight: 0.4,
    gizmoLabel: "#fafaf9",
  },

  /**
   * Aqua — primary cian `#09ecf3` / sky.
   * Fondo aqua suave; paredes azul-gris; piso teal profundo.
   */
  aqua: {
    background: "#d4f1f5",
    isDark: false,
    wall: "#8AADB8",
    floor: "#1F7A8C",
    discard: "#7A9098",
    edge: "#0c2a32",
    edgeOpacity: 0.55,
    highlight: "#0284c7",
    leaderPrimary: "#0284c7",
    leaderSecondary: "#0d9488",
    ambientLight: 0.55,
    keyLight: 0.72,
    fillLight: 0.38,
    gizmoLabel: "#0f3d47",
  },

  /**
   * Valentine — primary rosa `#e96d7b`.
   * Fondo blush; paredes gris rosado; piso malva.
   */
  valentine: {
    background: "#fde8eb",
    isDark: false,
    wall: "#C4A8B0",
    floor: "#9B4D6C",
    discard: "#9A848C",
    edge: "#3b1524",
    edgeOpacity: 0.55,
    highlight: "#db2777",
    leaderPrimary: "#db2777",
    leaderSecondary: "#7c3aed",
    ambientLight: 0.55,
    keyLight: 0.72,
    fillLight: 0.38,
    gizmoLabel: "#4a1528",
  },

  /**
   * Sunset — primary naranja `#ff865b`.
   * Fondo melocotón; paredes arena; piso terracota.
   */
  sunset: {
    background: "#ffedd5",
    isDark: false,
    wall: "#C4B5A5",
    floor: "#B4532A",
    discard: "#9A8B7C",
    edge: "#3b1f0e",
    edgeOpacity: 0.55,
    highlight: "#c2410c",
    leaderPrimary: "#c2410c",
    leaderSecondary: "#b45309",
    ambientLight: 0.55,
    keyLight: 0.72,
    fillLight: 0.38,
    gizmoLabel: "#431407",
  },

  /**
   * Halloween — primary naranja `#f28c18`.
   * Fondo noche cálida; paredes piedra; piso calabaza/ámbar.
   */
  halloween: {
    background: "#1a140f",
    isDark: true,
    wall: "#9A8F82",
    floor: "#D97706",
    discard: "#6B6358",
    edge: "#fef3c7",
    edgeOpacity: 0.4,
    highlight: "#f97316",
    leaderPrimary: "#f97316",
    leaderSecondary: "#fbbf24",
    ambientLight: 0.85,
    keyLight: 0.72,
    fillLight: 0.4,
    gizmoLabel: "#fafaf9",
  },
};

/** Metadatos UI del selector de tema (swatch + preview del modelo). */
export const THEMES: {
  id: ThemeId;
  label: string;
  swatch: string;
  preview: { bg: string; wall: string; floor: string };
}[] = [
  {
    id: "dark",
    label: "Oscuro",
    swatch: "#1f2937",
    preview: {
      bg: VIEWER_PALETTES.dark.background,
      wall: VIEWER_PALETTES.dark.wall,
      floor: VIEWER_PALETTES.dark.floor,
    },
  },
  {
    id: "neon",
    label: "Tapete",
    swatch: "#12352e",
    preview: {
      bg: VIEWER_PALETTES.neon.background,
      wall: VIEWER_PALETTES.neon.wall,
      floor: VIEWER_PALETTES.neon.floor,
    },
  },
  {
    id: "light",
    label: "Claro",
    swatch: "#ffffff",
    preview: {
      bg: VIEWER_PALETTES.light.background,
      wall: VIEWER_PALETTES.light.wall,
      floor: VIEWER_PALETTES.light.floor,
    },
  },
  {
    id: "aqua",
    label: "Aqua",
    swatch: "#09ecf3",
    preview: {
      bg: VIEWER_PALETTES.aqua.background,
      wall: VIEWER_PALETTES.aqua.wall,
      floor: VIEWER_PALETTES.aqua.floor,
    },
  },
  {
    id: "valentine",
    label: "Valentine",
    swatch: "#e96d7b",
    preview: {
      bg: VIEWER_PALETTES.valentine.background,
      wall: VIEWER_PALETTES.valentine.wall,
      floor: VIEWER_PALETTES.valentine.floor,
    },
  },
  {
    id: "sunset",
    label: "Sunset",
    swatch: "#ff865b",
    preview: {
      bg: VIEWER_PALETTES.sunset.background,
      wall: VIEWER_PALETTES.sunset.wall,
      floor: VIEWER_PALETTES.sunset.floor,
    },
  },
  {
    id: "halloween",
    label: "Halloween",
    swatch: "#f28c18",
    preview: {
      bg: VIEWER_PALETTES.halloween.background,
      wall: VIEWER_PALETTES.halloween.wall,
      floor: VIEWER_PALETTES.halloween.floor,
    },
  },
];

export function getViewerPalette(theme: ThemeId): ViewerPalette {
  return VIEWER_PALETTES[theme] ?? VIEWER_PALETTES.light;
}

/** Clave estable de contenido: cambia si editás hex (útil para HMR / materiales). */
export function viewerPaletteKey(palette: ViewerPalette): string {
  return [
    palette.background,
    palette.wall,
    palette.floor,
    palette.discard,
    palette.edge,
    palette.edgeOpacity,
    palette.highlight,
    palette.leaderPrimary,
    palette.leaderSecondary,
    palette.ambientLight,
    palette.keyLight,
    palette.fillLight,
    palette.gizmoLabel,
    palette.isDark ? "1" : "0",
  ].join("|");
}

export function getViewerBackground(theme: ThemeId): string {
  return getViewerPalette(theme).background;
}

function hexToRgba(hex: string, alpha: number): string {
  const h = hex.replace("#", "");
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

/** Colores del canvas de nesting derivados de la paleta del tema. */
export interface ColoresDePlanchas {
  wall: string;
  floor: string;
  sheetBg: string;
  sheetStroke: string;
  labelText: string;
  flexStroke: string;
  /** Lo que el láser no toca ("no sale"). */
  omitir: string;
  /** Halo de lo elegido. */
  seleccion: string;
  /**
   * Con materiales a la vista (tapete): la placa y las piezas en color MDF, líneas oscuras
   * encima, y la cuadrícula con su regla en centímetros reales detrás.
   */
  tapete?: { pieza: string; linea: string; cuadricula: string; cuadriculaFina: string; regla: string };
}

export function getNestingCanvasColors(theme: ThemeId): ColoresDePlanchas {
  const palette = getViewerPalette(theme);
  if (theme === "neon") {
    return {
      wall: "#d8b988",
      floor: "#c9a877",
      sheetBg: "#a98559",
      sheetStroke: "#7b5f3c",
      labelText: "#eff5ef",
      flexStroke: "#0b231e",
      omitir: "#6d5333",
      seleccion: "#19e3ff",
      tapete: {
        pieza: "#d8b988",
        linea: "#0b231e",
        cuadricula: "rgba(175,200,188,0.2)",
        cuadriculaFina: "rgba(175,200,188,0.08)",
        regla: "#afc8bc",
      },
    };
  }
  return {
    wall: palette.wall,
    floor: palette.floor,
    sheetBg: hexToRgba(palette.background, palette.isDark ? 0.97 : 0.94),
    sheetStroke: palette.edge,
    labelText: palette.isDark ? "#cbd5e1" : "#334155",
    /**
     * Trazo del patrón de flexión (kerf/auxético). Debe CONTRASTAR con la
     * plancha: sobre plancha oscura un casi-negro es invisible, así que se
     * invierte por tema. No confundir con el rojo de grabado (`#dc2626`), que
     * es semántica de taller y no cambia.
     */
    flexStroke: palette.isDark ? "#e8eef5" : "#111827",
    omitir: "#94a3b8",
    seleccion: "#f59e0b",
  };
}

/** Colores del visor de armado y del dibujo de cada encuentro. */
export interface ColoresDeArmado {
  fondo: string;
  grilla: string;
  grillaSeccion: string;
  /** Estado de cada pieza o unión según la verificación. */
  ok: string;
  revisar: string;
  no_arma: string;
  /** Nadie comprobó que encaje: nunca puede confundirse con `ok`. */
  sin_verificar: string;
  /** La pieza del paso actual (no puede parecerse a ningún estado) y su contorno. */
  destacada: string;
  contorno: string;
}

const ARMADO_COMUN: ColoresDeArmado = {
  fondo: "#1a1d24",
  grilla: "#334155",
  grillaSeccion: "#475569",
  ok: "#22c55e",
  revisar: "#eab308",
  no_arma: "#ef4444",
  sin_verificar: "#8b7fb8",
  destacada: "#fbbf24",
  contorno: "#fb923c",
};

const ARMADO_TAPETE: ColoresDeArmado = {
  fondo: "#12352e",
  grilla: "#1f4a40",
  grillaSeccion: "#356457",
  ok: "#2fc977",
  revisar: "#ffe100",
  no_arma: "#ff2fc4",
  sin_verificar: "#a7a9b4",
  destacada: "#19e3ff",
  contorno: "#c9f9ff",
};

/**
 * Color de una pieza en el visor de armado. `null` = la madera de la placa.
 *
 * La madera significa "encaja": con el color en MDF sólo lo que encaja queda en
 * madera; lo que no arma, lo que hay que mirar y lo que nadie comprobó se ven
 * siempre. Con el color por estado, lo que encaja va en verde.
 */
export function colorDePieza(
  c: ColoresDeArmado,
  estado: "ok" | "revisar" | "no_arma" | "sin_verificar" | null,
  porEstado: boolean,
): string | null {
  const e = estado ?? "sin_verificar";
  return e === "ok" && !porEstado ? null : (c[e] ?? c.sin_verificar);
}

export function getColoresDeArmado(theme: ThemeId | null): ColoresDeArmado {
  return theme === "neon" ? ARMADO_TAPETE : ARMADO_COMUN;
}
