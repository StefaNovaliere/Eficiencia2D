/**
 * Programa de origen del modelo (patrón Strategy).
 *
 * Quien viene de Blender, SketchUp, Rhino, Revit o Archicad no tiene por qué
 * conocer este programa: le decimos cómo exportar a .obj desde el suyo, qué
 * opciones cuidar, qué hacer si sube su archivo de trabajo, y el visor 3D
 * navega como su programa cuando hay un modo parecido.
 *
 * No se le pregunta de qué programa viene: se DETECTA de las primeras líneas de
 * comentario del .obj (`firmasDelArchivo` de cada estrategia,
 * `programaPorEncabezado`). Si no se puede, no se pregunta nada. La persona puede
 * corregirlo después ("cambiar"), y lo corregido le gana a lo detectado.
 *
 * Cada programa es una ESTRATEGIA con la misma interfaz (`ProgramaDeOrigen`).
 * El resto de la app sólo habla con la interfaz: no hay `if (programa === …)`
 * fuera de este archivo. Para sumar un programa: escribir su estrategia con
 * `definirPrograma` (con sus firmas en el archivo), agregarla a `PROGRAMAS` y,
 * si va en el selector de programas, a `OPCIONES_DEL_SELECTOR`.
 *
 * Los textos salen de `GUIA_exportar_obj.md` del backend (verificada contra la
 * documentación de cada programa). No agregar menús ni opciones que no estén ahí.
 */

import {
  DEFAULT_CAMERA_NAVIGATION_STYLE,
  type CameraNavigationStyle,
} from "@/core/camera-navigation";

export type ProgramaId =
  | "blender"
  | "sketchup-pro"
  | "sketchup-free"
  | "rhino"
  | "revit"
  | "archicad"
  | "otro";

/** ¿El programa exporta .obj? `{ desde }` = sólo desde esa versión. */
export type ExportaObj = "si" | "no" | "depende" | { desde: string };

/** Lo que se le dice a quien intenta subir un archivo que no es .obj. */
export interface AvisoDeFormato {
  /** Extensión normalizada, con punto (".skp"). */
  extension: string;
  titulo: string;
  texto: string;
  /** ¿Se muestran después los pasos para exportar de la estrategia? */
  mostrarPasos: boolean;
}

/** La interfaz común de las estrategias. */
export interface ProgramaDeOrigen {
  id: ProgramaId;
  /** Nombre a la vista ("SketchUp Pro o Go"). */
  nombre: string;
  exportaObj: ExportaObj;
  /** Cómo dejar afuera lo que no se corta con láser. null si no exporta .obj. */
  dejarAfuera: string | null;
  /** Pasos cortos, en orden. Vacío si no exporta .obj. */
  pasosParaExportar: string[];
  opcionesACuidar: string[];
  /** Modo de navegación del visor que le resulta natural (`camera-navigation.ts`). */
  navegacion: CameraNavigationStyle;
  /** Extensiones de su archivo de trabajo (".skp"). */
  extensionesPropias: string[];
  /** Lo que el programa NO puede garantizar con lo que este origen entrega. */
  limites: string[];
  /**
   * Cómo se reconoce en el encabezado de un .obj que exportó: expresiones que se
   * prueban contra las líneas de comentario ("# Blender 4.1.0"). Sólo firmas del
   * exportador, no cualquier mención del nombre. Vacío = no se detecta.
   */
  firmasDelArchivo: RegExp[];
  avisoDeFormato(extension: string): AvisoDeFormato;
}

/**
 * Lo que hay que cuidar al exportar, en una línea cada una. Se muestran en UN solo lugar, el
 * cartel `SoloLoQueCortas`, que además dice qué sacar del archivo.
 */
export const REGLAS_COMUNES: readonly string[] = [
  "Exportá desde tu programa, no desde una página que convierte archivos.",
  "En SketchUp, al exportar, destildá «Export Two-Sided Faces».",
];

/** Normaliza "Casa.SKP", "skp" o ".skp" a ".skp". Sin extensión: "". */
export function extensionDe(nombreOExtension: string): string {
  const s = nombreOExtension.trim().toLowerCase();
  if (!s) return "";
  if (!s.includes(".")) return `.${s}`;
  const i = s.lastIndexOf(".");
  return i === s.length - 1 ? "" : s.slice(i);
}

export function esObj(nombre: string): boolean {
  return extensionDe(nombre) === ".obj";
}

/**
 * Formatos que no son el archivo de trabajo de ningún programa de la lista: el
 * texto es el mismo venga de donde venga.
 */
const TEXTO_POR_FORMATO: Record<string, string> = {
  ".stl":
    "El .stl no sirve acá: no conserva los objetos (muros, losas, vidrios), y sin eso no podemos separar las piezas.",
  ".mtl":
    "El .mtl sólo tiene los materiales, no la forma del modelo. Subí el .obj que se exportó junto con él.",
};
const OTROS_FORMATOS_3D = [".dae", ".fbx", ".gltf", ".glb", ".ifc", ".3ds", ".dwg", ".dxf"];
const TEXTO_OTRO_FORMATO = "Por ahora el programa lee sólo .obj.";

function textoGenerico(extension: string): string {
  return TEXTO_POR_FORMATO[extension] ?? TEXTO_OTRO_FORMATO;
}

/** Vale para cualquier programa: sin nombres de menú que nadie comprobó. */
const DEJAR_AFUERA_EN_GENERAL =
  "Guardá una copia del archivo, borrá ahí lo que no vas a cortar con láser y exportá esa copia.";

type DatosDePrograma = Omit<ProgramaDeOrigen, "avisoDeFormato" | "dejarAfuera"> &
  Partial<Pick<ProgramaDeOrigen, "avisoDeFormato" | "dejarAfuera">>;

/**
 * Arma una estrategia con el comportamiento por defecto de `avisoDeFormato`
 * (una estrategia puede traer el suyo). El aviso depende de los DATOS de la
 * estrategia (sus extensiones, si exporta .obj), no de cuál programa es.
 */
export function definirPrograma(datos: DatosDePrograma): ProgramaDeOrigen {
  const programa: ProgramaDeOrigen = {
    ...datos,
    dejarAfuera: datos.dejarAfuera ?? (datos.exportaObj === "no" ? null : DEJAR_AFUERA_EN_GENERAL),
    avisoDeFormato:
      datos.avisoDeFormato ??
      ((ext: string): AvisoDeFormato => {
        const extension = extensionDe(ext);
        const puedeExportar = programa.exportaObj !== "no";
        const propio = programa.extensionesPropias.includes(extension);
        const deTrabajo = `Ese es el archivo de trabajo de ${programa.nombre}; acá hace falta el .obj.`;
        // Si el programa no exporta .obj, sus límites ya dicen qué hace falta.
        const base = propio ? deTrabajo : puedeExportar ? textoGenerico(extension) : "";
        const cierre = puedeExportar
          ? extension === ".mtl"
            ? ""
            : ` Exportalo a .obj desde ${programa.nombre} así:`
          : ` ${programa.limites.join(" ")}`;
        return {
          extension,
          titulo: extension ? `Ese archivo es ${extension}, no .obj` : "Ese archivo no es .obj",
          texto: `${base}${cierre}`.trim(),
          mostrarPasos: puedeExportar && extension !== ".mtl",
        };
      }),
  };
  return programa;
}

// ── Estrategias ─────────────────────────────────────────────────────────────

export const BLENDER = definirPrograma({
  id: "blender",
  nombre: "Blender",
  exportaObj: "si",
  pasosParaExportar: ["Archivo → Exportar → Wavefront (.obj)."],
  opcionesACuidar: [
    "Dejá marcado “Apply Modifiers”.",
    "Cada objeto de Blender sale como un objeto del .obj.",
  ],
  navegacion: "blender",
  extensionesPropias: [".blend"],
  limites: [],
  firmasDelArchivo: [/^#\s*Blender\s+v?\d/im, /^#.*\bwww\.blender\.org\b/im],
});

export const SKETCHUP_PRO = definirPrograma({
  id: "sketchup-pro",
  nombre: "SketchUp Pro o Go",
  exportaObj: "si",
  pasosParaExportar: [
    "Archivo → Exportar → Modelo 3D.",
    "Elegí el tipo OBJ y tocá “Opciones”.",
  ],
  opcionesACuidar: [
    "Dejá SIN marcar “Export Two-Sided Faces”.",
    "Dejá sin marcar “Export Edges”.",
    "Unidades: “Model Units”.",
  ],
  // No hay un modo "SketchUp" en el visor: queda el Estándar.
  navegacion: DEFAULT_CAMERA_NAVIGATION_STYLE,
  extensionesPropias: [".skp"],
  limites: [],
  // Un .obj de SketchUp no dice si fue Pro o Go; Free no exporta .obj, así
  // que la firma es de esta estrategia (la de Free no tiene).
  firmasDelArchivo: [/^#.*\bExported from SketchUp\b/im, /^#\s*SketchUp\b/im],
});

export const SKETCHUP_FREE = definirPrograma({
  id: "sketchup-free",
  nombre: "SketchUp Free",
  exportaObj: "no",
  pasosParaExportar: [],
  opcionesACuidar: [],
  navegacion: DEFAULT_CAMERA_NAVIGATION_STYLE,
  extensionesPropias: [".skp"],
  limites: [
    "SketchUp Free (el del navegador) no exporta .obj: sólo STL, que acá no sirve porque no conserva los objetos. Hace falta SketchUp Go o Pro.",
  ],
  firmasDelArchivo: [],
});

export const RHINO = definirPrograma({
  id: "rhino",
  nombre: "Rhino",
  exportaObj: "si",
  dejarAfuera: "Seleccioná sólo lo que vas a cortar con láser: con «Exportar selección», lo demás queda afuera.",
  pasosParaExportar: ["Archivo → Exportar selección (o Guardar como) → OBJ."],
  opcionesACuidar: [
    "“Export Rhino object names”: elegí “As OBJ objects”.",
    "Exportá como malla poligonal (no NURBS).",
    "El eje lo podés dejar como está.",
  ],
  navegacion: DEFAULT_CAMERA_NAVIGATION_STYLE,
  extensionesPropias: [".3dm"],
  limites: [],
  firmasDelArchivo: [/^#\s*(?:Exported\s+(?:from|by)\s+)?Rhino(?:ceros)?\b/im],
});

export const REVIT = definirPrograma({
  id: "revit",
  nombre: "Revit",
  exportaObj: { desde: "2022" },
  pasosParaExportar: [
    "Abrí una vista 3D.",
    "Archivo → Exportar → Formatos CAD → OBJ.",
  ],
  opcionesACuidar: ["En versiones anteriores a 2022 hace falta un complemento."],
  navegacion: "revit",
  extensionesPropias: [".rvt", ".rfa"],
  limites: [],
  firmasDelArchivo: [/^#\s*(?:(?:Exported|Created)\s+(?:from|by|with)\s+)?(?:Autodesk\s+)?Revit\b/im],
});

export const ARCHICAD = definirPrograma({
  id: "archicad",
  nombre: "Archicad",
  exportaObj: "si",
  pasosParaExportar: [
    "Abrí la ventana 3D.",
    "Archivo → Guardar como → WaveFront (.obj).",
  ],
  opcionesACuidar: ["Unidad de dibujo: 1 metro."],
  navegacion: DEFAULT_CAMERA_NAVIGATION_STYLE,
  extensionesPropias: [".pln", ".pla"],
  limites: [],
  firmasDelArchivo: [/^#\s*(?:(?:Exported|Created)\s+(?:from|by|with)\s+)?(?:GRAPHISOFT\s+)?Archi\s?CAD\b/im],
});

export const OTRO = definirPrograma({
  id: "otro",
  nombre: "tu programa",
  exportaObj: "depende",
  pasosParaExportar: ["Buscá “Exportar” (o “Guardar como”) y elegí OBJ o Wavefront (.obj)."],
  opcionesACuidar: [],
  navegacion: DEFAULT_CAMERA_NAVIGATION_STYLE,
  extensionesPropias: [],
  limites: [],
  firmasDelArchivo: [],
});

/** Registro de estrategias, por id. */
export const PROGRAMAS: Readonly<Record<ProgramaId, ProgramaDeOrigen>> = {
  blender: BLENDER,
  "sketchup-pro": SKETCHUP_PRO,
  "sketchup-free": SKETCHUP_FREE,
  rhino: RHINO,
  revit: REVIT,
  archicad: ARCHICAD,
  otro: OTRO,
};

/**
 * Opciones del selector de programas (la guía de exportación y el "cambiar"
 * del programa detectado). Una opción con
 * más de una variante (SketchUp) muestra después cuál de ellas; la primera es
 * la que se elige al tocar el botón.
 */
export interface OpcionDePregunta {
  etiqueta: string;
  variantes: { id: ProgramaId; etiqueta: string }[];
}

export const OPCIONES_DEL_SELECTOR: readonly OpcionDePregunta[] = [
  { etiqueta: "Blender", variantes: [{ id: "blender", etiqueta: "Blender" }] },
  {
    etiqueta: "SketchUp",
    variantes: [
      { id: "sketchup-pro", etiqueta: "Pro o Go" },
      { id: "sketchup-free", etiqueta: "Free (en el navegador)" },
    ],
  },
  { etiqueta: "Rhino", variantes: [{ id: "rhino", etiqueta: "Rhino" }] },
  { etiqueta: "Revit", variantes: [{ id: "revit", etiqueta: "Revit" }] },
  { etiqueta: "Archicad", variantes: [{ id: "archicad", etiqueta: "Archicad" }] },
  { etiqueta: "Otro / no sé", variantes: [{ id: "otro", etiqueta: "Otro / no sé" }] },
];

export function opcionDe(id: ProgramaId): OpcionDePregunta | undefined {
  return OPCIONES_DEL_SELECTOR.find((o) => o.variantes.some((v) => v.id === id));
}

export function esProgramaId(v: unknown): v is ProgramaId {
  return typeof v === "string" && Object.prototype.hasOwnProperty.call(PROGRAMAS, v);
}

export function programaPorId(id: unknown): ProgramaDeOrigen | null {
  return esProgramaId(id) ? PROGRAMAS[id] : null;
}

/**
 * Adivina el programa por la extensión del archivo que intentaron subir. Sólo
 * reconoce archivos de trabajo (".skp" → SketchUp Pro o Go, que es el que puede
 * exportar). Un formato de intercambio (.stl, .fbx…) no dice de dónde viene: null.
 */
export function programaPorExtension(nombreOExtension: string): ProgramaDeOrigen | null {
  const ext = extensionDe(nombreOExtension);
  if (!ext) return null;
  return Object.values(PROGRAMAS).find((p) => p.extensionesPropias.includes(ext)) ?? null;
}

/**
 * Estrategia que explica un archivo que no es .obj. Si la que ya eligieron
 * reconoce la extensión (o la extensión no dice nada), se queda; si no, la que
 * adivina la extensión; si no, "otro".
 */
export function programaParaArchivo(
  nombre: string,
  elegido: ProgramaDeOrigen | null,
): ProgramaDeOrigen {
  const ext = extensionDe(nombre);
  if (elegido?.extensionesPropias.includes(ext)) return elegido;
  return programaPorExtension(ext) ?? elegido ?? OTRO;
}

// ── Detectar el programa en el archivo ──────────────────────────────────────

/** Cuánto del principio del archivo se lee para buscar la firma (no el archivo entero). */
export const BYTES_DEL_ENCABEZADO = 4096;

/** Las líneas de comentario ("# …") del encabezado, una por renglón. */
function comentariosDe(texto: string): string {
  return texto
    .split(/\r?\n/)
    .filter((l) => l.trimStart().startsWith("#"))
    .map((l) => l.trim())
    .join("\n");
}

/**
 * Programa que exportó el .obj, según su encabezado. Cada estrategia dice cómo
 * se reconoce (`firmasDelArchivo`); la primera que reconoce el texto gana.
 * Un comentario escrito a mano que sólo nombra un programa no cuenta. null =
 * no se sabe (y entonces no se pregunta nada).
 */
export function programaPorEncabezado(texto: string): ProgramaDeOrigen | null {
  const comentarios = comentariosDe(texto);
  if (!comentarios) return null;
  return (
    Object.values(PROGRAMAS).find((p) => p.firmasDelArchivo.some((re) => re.test(comentarios))) ?? null
  );
}

const UNIDADES_DEL_ENCABEZADO: readonly [RegExp, string][] = [
  [/^(?:m|meters?|metres?|metros?)$/i, "en metros"],
  [/^(?:cm|centimeters?|centimetres?|centímetros?|centimetros?)$/i, "en centímetros"],
  [/^(?:mm|millimeters?|millimetres?|milímetros?|milimetros?)$/i, "en milímetros"],
  [/^(?:in|inch|inches|pulgadas?)$/i, "en pulgadas"],
  [/^(?:ft|feet|foot|pies?)$/i, "en pies"],
];

/**
 * Unidad que declara el exportador ("# File units = meters", lo escribe
 * SketchUp). Sólo para mostrarla: lo que se manda al backend no cambia.
 */
export function unidadPorEncabezado(texto: string): string | null {
  const m = /^#\s*File units\s*[=:]\s*([A-Za-zÀ-ÿ]+)/im.exec(comentariosDe(texto));
  if (!m) return null;
  return UNIDADES_DEL_ENCABEZADO.find(([re]) => re.test(m[1]))?.[1] ?? null;
}

/** Lo que el principio del archivo dice de sí mismo. */
export interface DeteccionDelArchivo {
  programa: ProgramaId | null;
  /** "en metros", o null si no lo dice. */
  unidad: string | null;
}

export function detectarEnEncabezado(texto: string): DeteccionDelArchivo {
  return { programa: programaPorEncabezado(texto)?.id ?? null, unidad: unidadPorEncabezado(texto) };
}

/**
 * Lee sólo los primeros `BYTES_DEL_ENCABEZADO` bytes del archivo (`slice`: un
 * .obj puede pesar 50 MB y no hace falta cargarlo entero).
 */
export async function leerEncabezado(archivo: Blob): Promise<string> {
  const trozo = archivo.slice(0, BYTES_DEL_ENCABEZADO);
  if (typeof trozo.text === "function") return trozo.text();
  return new Promise((resolve, reject) => {
    const lector = new FileReader();
    lector.onload = () => resolve(String(lector.result ?? ""));
    lector.onerror = () => reject(lector.error);
    lector.readAsText(trozo);
  });
}

/** Extensiones que el campo de archivo deja elegir (para poder explicarlas). */
export const EXTENSIONES_ACEPTADAS: readonly string[] = Array.from(
  new Set([
    ".obj",
    ...Object.values(PROGRAMAS).flatMap((p) => p.extensionesPropias),
    ...Object.keys(TEXTO_POR_FORMATO),
    ...OTROS_FORMATOS_3D,
  ]),
);

/** Aclaración de "¿Exporta .obj?" cuando hace falta (sólo desde una versión). */
export function textoExportaObj(p: ProgramaDeOrigen): string | null {
  const e = p.exportaObj;
  if (typeof e === "object") return `Exporta .obj desde la versión ${e.desde}.`;
  return e === "no" ? "No exporta .obj." : null;
}

// ── Recordar (sólo en este dispositivo) ─────────────────────────────────────
// No va en el estado guardado del proyecto: sumarle un campo cambiaría su formato.

/** Programa que la persona eligió a mano ("cambiar"): le gana a lo detectado. */
export const PROGRAMA_ORIGEN_STORAGE_KEY = "e2d_programa_origen";
/** Lo detectado en el archivo del modelo cargado (para que siga al recargar). */
export const DETECCION_ORIGEN_STORAGE_KEY = "e2d_origen_detectado";

export function leerDeteccion(): DeteccionDelArchivo | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(DETECCION_ORIGEN_STORAGE_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw) as Partial<DeteccionDelArchivo>;
    return {
      programa: esProgramaId(d.programa) ? d.programa : null,
      unidad: typeof d.unidad === "string" ? d.unidad : null,
    };
  } catch {
    return null;
  }
}

export function guardarDeteccion(d: DeteccionDelArchivo | null): void {
  if (typeof window === "undefined") return;
  try {
    if (d && (d.programa || d.unidad)) localStorage.setItem(DETECCION_ORIGEN_STORAGE_KEY, JSON.stringify(d));
    else localStorage.removeItem(DETECCION_ORIGEN_STORAGE_KEY);
  } catch {
    /* modo privado / sin espacio */
  }
}

export function leerProgramaOrigen(): ProgramaId | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(PROGRAMA_ORIGEN_STORAGE_KEY);
    return esProgramaId(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function guardarProgramaOrigen(id: ProgramaId | null): void {
  if (typeof window === "undefined") return;
  try {
    if (id) localStorage.setItem(PROGRAMA_ORIGEN_STORAGE_KEY, id);
    else localStorage.removeItem(PROGRAMA_ORIGEN_STORAGE_KEY);
  } catch {
    /* modo privado / sin espacio */
  }
}

// ── Navegación según el origen ──────────────────────────────────────────────

/**
 * Modo de navegación del visor. El elegido a mano manda siempre; si no hay,
 * el del programa de origen; si no, el de siempre. `porOrigen` = el modo vino
 * del programa de origen y es distinto del de siempre (para decirlo a la vista).
 */
export function navegacionEfectiva(
  manual: CameraNavigationStyle | null,
  origen: ProgramaDeOrigen | null,
): { estilo: CameraNavigationStyle; porOrigen: ProgramaDeOrigen | null } {
  if (manual) return { estilo: manual, porOrigen: null };
  if (origen && origen.navegacion !== DEFAULT_CAMERA_NAVIGATION_STYLE) {
    return { estilo: origen.navegacion, porOrigen: origen };
  }
  return { estilo: DEFAULT_CAMERA_NAVIGATION_STYLE, porOrigen: null };
}
