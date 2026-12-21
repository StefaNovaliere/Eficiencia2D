/**
 * Programa de origen del modelo (patrón Strategy).
 *
 * Quien viene de Blender, SketchUp, Rhino, Revit o Archicad no tiene por qué
 * conocer este programa: le decimos cómo exportar a .obj desde el suyo, qué
 * opciones cuidar, qué hacer si sube su archivo de trabajo, y el visor 3D
 * navega como su programa cuando hay un modo parecido.
 *
 * Cada programa es una ESTRATEGIA con la misma interfaz (`ProgramaDeOrigen`).
 * El resto de la app sólo habla con la interfaz: no hay `if (programa === …)`
 * fuera de este archivo. Para sumar un programa: escribir su estrategia con
 * `definirPrograma`, agregarla a `PROGRAMAS` y, si va en la pregunta de la
 * pantalla de subir, a `OPCIONES_DE_LA_PREGUNTA`.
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
  /** Pasos cortos, en orden. Vacío si no exporta .obj. */
  pasosParaExportar: string[];
  opcionesACuidar: string[];
  /** Modo de navegación del visor que le resulta natural (`camera-navigation.ts`). */
  navegacion: CameraNavigationStyle;
  /** Extensiones de su archivo de trabajo (".skp"). */
  extensionesPropias: string[];
  /** Lo que el programa NO puede garantizar con lo que este origen entrega. */
  limites: string[];
  avisoDeFormato(extension: string): AvisoDeFormato;
}

/** Las tres reglas que valen para todos los programas (una línea cada una). */
export const REGLAS_COMUNES: readonly string[] = [
  "Objetos separados y con nombre: cada muro, losa, techo y vidrio como un objeto propio (no unir todo en una sola malla).",
  "Sin triangular: dejá las caras como están.",
  "Caras de un solo lado: no exportes cada cara dos veces (frente y dorso).",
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

type DatosDePrograma = Omit<ProgramaDeOrigen, "avisoDeFormato"> &
  Partial<Pick<ProgramaDeOrigen, "avisoDeFormato">>;

/**
 * Arma una estrategia con el comportamiento por defecto de `avisoDeFormato`
 * (una estrategia puede traer el suyo). El aviso depende de los DATOS de la
 * estrategia (sus extensiones, si exporta .obj), no de cuál programa es.
 */
export function definirPrograma(datos: DatosDePrograma): ProgramaDeOrigen {
  const programa: ProgramaDeOrigen = {
    ...datos,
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
    "Dejá SIN marcar “Triangulated Mesh”.",
    "Dejá marcado “Apply Modifiers”.",
    "Cada objeto de Blender sale como un objeto del .obj: mantené muros, losas y vidrios como objetos separados.",
  ],
  navegacion: "blender",
  extensionesPropias: [".blend"],
  limites: [],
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
    "Dejá SIN marcar “Triangulate All Faces”.",
    "Dejá SIN marcar “Export Two-Sided Faces”.",
    "Dejá sin marcar “Export Edges”.",
    "Unidades: “Model Units”.",
  ],
  // No hay un modo "SketchUp" en el visor: queda el Estándar.
  navegacion: DEFAULT_CAMERA_NAVIGATION_STYLE,
  extensionesPropias: [".skp"],
  limites: [],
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
});

export const RHINO = definirPrograma({
  id: "rhino",
  nombre: "Rhino",
  exportaObj: "si",
  pasosParaExportar: ["Archivo → Exportar selección (o Guardar como) → OBJ."],
  opcionesACuidar: [
    "“Export Rhino object names”: elegí “As OBJ objects”.",
    "Exportá como malla poligonal (no NURBS).",
    "El eje lo podés dejar como está.",
  ],
  navegacion: DEFAULT_CAMERA_NAVIGATION_STYLE,
  extensionesPropias: [".3dm"],
  limites: [],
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
 * Opciones de la pregunta "¿De qué programa viene tu modelo?". Una opción con
 * más de una variante (SketchUp) muestra después cuál de ellas; la primera es
 * la que se elige al tocar el botón.
 */
export interface OpcionDePregunta {
  etiqueta: string;
  variantes: { id: ProgramaId; etiqueta: string }[];
}

export const OPCIONES_DE_LA_PREGUNTA: readonly OpcionDePregunta[] = [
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
  return OPCIONES_DE_LA_PREGUNTA.find((o) => o.variantes.some((v) => v.id === id));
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

// ── Recordar la elección (sólo en este dispositivo) ─────────────────────────
// No va en el estado guardado del proyecto: sumarle un campo cambiaría su formato.

export const PROGRAMA_ORIGEN_STORAGE_KEY = "e2d_programa_origen";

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
