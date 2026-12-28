/**
 * Programa de origen (patrón Strategy): una estrategia por programa con la
 * misma interfaz; se DETECTA del encabezado del .obj (no se pregunta), la
 * persona lo puede corregir ("cambiar"), la guía de exportación es un enlace,
 * el aviso de otro formato y la navegación del visor según el origen.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import {
  CAMERA_NAVIGATION_PRESETS,
  CAMERA_NAVIGATION_STORAGE_KEY,
  DEFAULT_CAMERA_NAVIGATION_STYLE,
  isCameraNavigationStyle,
} from "@/core/camera-navigation";
import {
  BYTES_DEL_ENCABEZADO,
  DETECCION_ORIGEN_STORAGE_KEY,
  EXTENSIONES_ACEPTADAS,
  OPCIONES_DEL_SELECTOR,
  PROGRAMAS,
  PROGRAMA_ORIGEN_STORAGE_KEY,
  REGLAS_COMUNES,
  esObj,
  extensionDe,
  leerEncabezado,
  navegacionEfectiva,
  programaPorEncabezado,
  unidadPorEncabezado,
  programaParaArchivo,
  programaPorExtension,
  programaPorId,
  type ProgramaId,
} from "@/core/programa-origen";

// ── Mocks para la pantalla de subir ─────────────────────────────────────────
const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), usePathname: () => "/home" }));
vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({ token: null, isAuthenticated: false, isLoadingAuth: false }),
}));
vi.mock("@/context/SettingsContext", () => ({
  useSettings: () => ({ settings: null, updateSettings: vi.fn() }),
}));
vi.mock("@/components/SavedProjectsPicker", () => ({ default: () => null }));
const uploadModelFile = vi.fn();
vi.mock("@/services/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/api")>();
  return { ...actual, uploadModelFile: (...a: unknown[]) => uploadModelFile(...a) };
});
type Ctx = Record<string, unknown>;
let ctx: Ctx;
vi.mock("@/context/ProjectContext", () => ({ useProjectContext: () => ctx }));

import UploadForm from "@/components/UploadForm";
import FlowBottomBar from "@/components/shell/FlowBottomBar";
import CameraNavigationSelect from "@/components/CameraNavigationSelect";
import { CameraNavigationProvider } from "@/context/CameraNavigationContext";

function Harness() {
  const [scale, setScale] = useState(100);
  const [file, setFile] = useState<File | null>(null);
  ctx = {
    file,
    setFile,
    projectFileName: null,
    setProjectFileName: vi.fn(),
    scale,
    setScale,
    setFileId: vi.fn(),
    setPreviewObj: vi.fn(),
    setPhase1Result: vi.fn(),
    phase1Result: null,
    fileId: null,
    nestingData: null,
    resetProject: vi.fn(),
    isLoadingSession: false,
    applyRestoredState: vi.fn(),
  };
  return (
    <CameraNavigationProvider>
      <UploadForm />
      <FlowBottomBar />
      <CameraNavigationSelect variant="settings" />
    </CameraNavigationProvider>
  );
}

function elegirArchivo(nombre: string, contenido = "") {
  const f = new File([contenido], nombre);
  fireEvent.change(document.getElementById("file-input")!, { target: { files: [f] } });
  return f;
}

/** Elige un .obj y espera a que se lea su encabezado. */
async function elegirObj(contenido: string, nombre = "casa.obj") {
  await act(async () => {
    elegirArchivo(nombre, contenido);
  });
  // La lectura es asíncrona (Blob.text / FileReader).
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

const SKETCHUP = "# Alias OBJ Model File\n# Exported from SketchUp, (c) 2000-2012 Trimble Navigation Limited\n# File units = meters\n\nmtllib x.mtl\n";
const BLENDER_4 = "# Blender 4.1.0\n# www.blender.org\nmtllib casa.mtl\no Muro\n";

const chips = () => within(screen.getByRole("group", { name: "Programa de origen" }));
const navegacion = () => screen.getByRole("button", { name: /Navegación del mouse en el visor/ });

beforeEach(() => {
  cleanup();
  localStorage.clear();
  push.mockReset();
  // Elegir un .obj lo sube solo; acá no importa lo que conteste, sino lo que se lee del archivo.
  uploadModelFile.mockReset().mockRejectedValue(new Error("sin servidor"));
});

// ── Estrategias (funciones puras) ───────────────────────────────────────────

describe("Estrategias: misma interfaz para todos los programas", () => {
  it("cada estrategia tiene todo lo de la interfaz y un modo de navegación que existe", () => {
    for (const [id, p] of Object.entries(PROGRAMAS)) {
      expect(p.id).toBe(id);
      expect(p.nombre).toBeTruthy();
      expect(isCameraNavigationStyle(p.navegacion)).toBe(true);
      expect(Array.isArray(p.opcionesACuidar)).toBe(true);
      expect(typeof p.avisoDeFormato).toBe("function");
      // Quien exporta tiene pasos; quien no, dice por qué (límites).
      if (p.exportaObj === "no") expect(p.limites.length).toBeGreaterThan(0);
      else expect(p.pasosParaExportar.length).toBeGreaterThan(0);
    }
  });

  it("la pregunta ofrece los programas pedidos, con Otro / no sé, y todas sus variantes existen", () => {
    expect(OPCIONES_DEL_SELECTOR.map((o) => o.etiqueta)).toEqual([
      "Blender", "SketchUp", "Rhino", "Revit", "Archicad", "Otro / no sé",
    ]);
    for (const o of OPCIONES_DEL_SELECTOR) for (const v of o.variantes) expect(programaPorId(v.id)).not.toBeNull();
  });

  it("los textos salen de la guía de exportación", () => {
    expect(PROGRAMAS.blender.pasosParaExportar.join(" ")).toContain("Wavefront (.obj)");
    expect(PROGRAMAS.blender.opcionesACuidar.join(" ")).toContain("Apply Modifiers");
    // 26/12: "sin triangular" dejó de ser una regla (las dos maquetas ya cortadas estaban trianguladas).
    expect(Object.values(PROGRAMAS).flatMap((p) => p.opcionesACuidar).join(" ")).not.toMatch(/triang/i);
    expect(PROGRAMAS["sketchup-pro"].opcionesACuidar.join(" ")).toContain("Export Two-Sided Faces");
    expect(PROGRAMAS.rhino.opcionesACuidar.join(" ")).toContain("As OBJ objects");
    expect(PROGRAMAS.revit.exportaObj).toEqual({ desde: "2022" });
    expect(PROGRAMAS.archicad.opcionesACuidar).toContain("Unidad de dibujo: 1 metro.");
    expect(REGLAS_COMUNES).toHaveLength(2); // 28/12: la del terreno pasó al cartel `SoloLoQueCortas`.
  });

  it("SketchUp Free no exporta .obj, y es el único con límites", () => {
    expect(PROGRAMAS["sketchup-free"].exportaObj).toBe("no");
    expect(PROGRAMAS["sketchup-free"].limites[0]).toMatch(/no exporta \.obj/);
    const conLimites = Object.values(PROGRAMAS).filter((p) => p.limites.length > 0).map((p) => p.id);
    expect(conLimites).toEqual(["sketchup-free"]);
  });

  it("navegación: Blender y Revit tienen modo propio; los demás, el Estándar", () => {
    expect(PROGRAMAS.blender.navegacion).toBe("blender");
    expect(PROGRAMAS.revit.navegacion).toBe("revit");
    for (const id of ["sketchup-pro", "sketchup-free", "rhino", "archicad", "otro"] as ProgramaId[]) {
      expect(PROGRAMAS[id].navegacion).toBe(DEFAULT_CAMERA_NAVIGATION_STYLE);
    }
  });

  it("extensiones: normaliza y adivina el programa por su archivo de trabajo", () => {
    expect(extensionDe("Casa.SKP")).toBe(".skp");
    expect(extensionDe("skp")).toBe(".skp");
    expect(extensionDe("sin_extension.")).toBe("");
    expect(esObj("modelo.OBJ")).toBe(true);
    expect(esObj("modelo.obj.stl")).toBe(false);
    expect(programaPorExtension("casa.skp")?.id).toBe("sketchup-pro");
    expect(programaPorExtension("casa.blend")?.id).toBe("blender");
    expect(programaPorExtension("casa.3dm")?.id).toBe("rhino");
    expect(programaPorExtension("casa.rvt")?.id).toBe("revit");
    expect(programaPorExtension("casa.pln")?.id).toBe("archicad");
    for (const ext of [".stl", ".dae", ".fbx", ".gltf", ".glb", ".ifc"]) {
      expect(programaPorExtension(ext)).toBeNull();
    }
  });

  it("programaParaArchivo: respeta lo elegido si reconoce la extensión", () => {
    const free = PROGRAMAS["sketchup-free"];
    expect(programaParaArchivo("casa.skp", free).id).toBe("sketchup-free");
    expect(programaParaArchivo("casa.skp", PROGRAMAS.blender).id).toBe("sketchup-pro");
    expect(programaParaArchivo("casa.stl", PROGRAMAS.rhino).id).toBe("rhino");
    expect(programaParaArchivo("casa.stl", null).id).toBe("otro");
  });

  it("avisoDeFormato: archivo de trabajo, STL y formato de un programa que no exporta", () => {
    const skp = PROGRAMAS["sketchup-pro"].avisoDeFormato(".skp");
    expect(skp.texto).toMatch(/archivo de trabajo de SketchUp Pro o Go/);
    expect(skp.texto).toMatch(/Exportalo a \.obj/);
    expect(skp.mostrarPasos).toBe(true);

    const stl = PROGRAMAS.otro.avisoDeFormato("modelo.stl");
    expect(stl.titulo).toBe("Ese archivo es .stl, no .obj");
    expect(stl.texto).toMatch(/no conserva los objetos/);

    const free = PROGRAMAS["sketchup-free"].avisoDeFormato(".stl");
    expect(free.mostrarPasos).toBe(false);
    expect(free.texto).toMatch(/Hace falta SketchUp Go o Pro/);
    expect(free.texto.match(/no conserva los objetos/g)).toHaveLength(1);

    const mtl = PROGRAMAS.blender.avisoDeFormato(".mtl");
    expect(mtl.texto).toMatch(/sólo tiene los materiales/);
    expect(mtl.mostrarPasos).toBe(false);
  });

  it("el campo de archivo deja elegir los formatos que sabemos explicar", () => {
    for (const ext of [".obj", ".skp", ".blend", ".3dm", ".rvt", ".pln", ".stl", ".dae", ".fbx", ".gltf", ".glb", ".ifc"]) {
      expect(EXTENSIONES_ACEPTADAS).toContain(ext);
    }
  });

  it("programaPorEncabezado: cada estrategia se reconoce por la firma de su exportador", () => {
    expect(programaPorEncabezado(SKETCHUP)?.id).toBe("sketchup-pro"); // no Free: Free no exporta .obj
    expect(programaPorEncabezado(BLENDER_4)?.id).toBe("blender");
    expect(programaPorEncabezado("# Blender v2.93.0 OBJ File: 'x.blend'\n# www.blender.org\n")?.id).toBe("blender");
    expect(programaPorEncabezado("# Rhino\n\nmtllib a.mtl\n")?.id).toBe("rhino");
    expect(programaPorEncabezado("# Exported from Autodesk Revit 2024\n")?.id).toBe("revit");
    expect(programaPorEncabezado("# GRAPHISOFT ArchiCAD 26 OBJ export\n")?.id).toBe("archicad");
    expect(programaPorEncabezado("# Archicad\n")?.id).toBe("archicad");
    expect(programaPorEncabezado("# Alias OBJ Model File\n")).toBeNull();
    expect(programaPorEncabezado("v 0 0 0\nf 1 2 3\n")).toBeNull();
    expect(programaPorEncabezado("")).toBeNull();
    // Comentarios escritos a mano que sólo nombran un programa: no cuentan.
    expect(programaPorEncabezado("# metros | X Y Z de Blender -> X Z -Y\no Losa\n")).toBeNull();
    expect(programaPorEncabezado("# metros | Y arriba | -Z adelante\no Losa_PB\n")).toBeNull();
    // La firma tiene que estar en un comentario, no en el nombre de un objeto.
    expect(programaPorEncabezado("o Blender 4\nv 0 0 0\n")).toBeNull();
    // Sólo SketchUp Pro/Go y los que exportan .obj tienen firmas.
    expect(PROGRAMAS["sketchup-free"].firmasDelArchivo).toEqual([]);
    expect(PROGRAMAS.otro.firmasDelArchivo).toEqual([]);
  });

  it("unidadPorEncabezado: lo que declara el archivo, sólo para mostrar", () => {
    expect(unidadPorEncabezado(SKETCHUP)).toBe("en metros");
    expect(unidadPorEncabezado("# File units = centimeters\n")).toBe("en centímetros");
    expect(unidadPorEncabezado("# File units = millimeters\n")).toBe("en milímetros");
    expect(unidadPorEncabezado("# File units = inches\n")).toBe("en pulgadas");
    expect(unidadPorEncabezado(BLENDER_4)).toBeNull();
    expect(unidadPorEncabezado("# File units = parsecs\n")).toBeNull();
  });

  it("leerEncabezado lee sólo el principio del archivo", async () => {
    const grande = new File([SKETCHUP + "v 0 0 0\n".repeat(200_000)], "grande.obj");
    const slice = vi.spyOn(grande, "slice");
    const texto = await leerEncabezado(grande);
    expect(slice).toHaveBeenCalledWith(0, BYTES_DEL_ENCABEZADO);
    expect(texto.length).toBeLessThanOrEqual(BYTES_DEL_ENCABEZADO);
    expect(programaPorEncabezado(texto)?.id).toBe("sketchup-pro");
  });

  it("navegacionEfectiva: lo elegido a mano manda; si no, el origen; si no, el de siempre", () => {
    expect(navegacionEfectiva("cad", PROGRAMAS.blender)).toEqual({ estilo: "cad", porOrigen: null });
    expect(navegacionEfectiva(null, PROGRAMAS.blender)).toEqual({ estilo: "blender", porOrigen: PROGRAMAS.blender });
    expect(navegacionEfectiva(null, PROGRAMAS.rhino)).toEqual({ estilo: DEFAULT_CAMERA_NAVIGATION_STYLE, porOrigen: null });
    expect(navegacionEfectiva(null, null).estilo).toBe(DEFAULT_CAMERA_NAVIGATION_STYLE);
  });
});

// ── Pantalla de subir ───────────────────────────────────────────────────────

describe("Subir: no se pregunta de qué programa viene", () => {
  it("la pantalla tiene el archivo y la escala; ni pregunta de programa ni bloque de unidad", async () => {
    render(<Harness />);
    expect(screen.queryByText("¿De qué programa viene tu modelo?")).not.toBeInTheDocument();
    expect(screen.queryByText("¿En qué unidad dibujaste el modelo?")).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Programa de origen" })).not.toBeInTheDocument();
    expect(screen.getByText("¿A qué escala querés la maqueta?")).toBeInTheDocument();
    expect(screen.queryByTestId("guia-exportar")).not.toBeInTheDocument();
    await act(async () => void elegirArchivo("casa.obj"));
    expect(screen.getByRole("button", { name: "Continuar" })).toBeEnabled();
  });

  it("detecta SketchUp en el archivo: lo dice en una línea y no cambia la navegación (no hay modo SketchUp)", async () => {
    render(<Harness />);
    await elegirObj(SKETCHUP);
    expect(screen.getByTestId("linea-programa-origen")).toHaveTextContent("Parece exportado desde SketchUp · cambiar");
    expect(navegacion()).toHaveAccessibleName("Navegación del mouse en el visor: Estándar");
    // Lo detectado no es una elección a mano.
    expect(localStorage.getItem(PROGRAMA_ORIGEN_STORAGE_KEY)).toBeNull();
    expect(JSON.parse(localStorage.getItem(DETECCION_ORIGEN_STORAGE_KEY)!)).toEqual({ programa: "sketchup-pro", unidad: "en metros" });
  });

  it("detecta Blender: navegación ajustada, sin tocar la elegida a mano", async () => {
    render(<Harness />);
    await elegirObj(BLENDER_4);
    expect(screen.getByTestId("linea-programa-origen")).toHaveTextContent("Parece exportado desde Blender · navegación ajustada · cambiar");
    expect(navegacion()).toHaveAccessibleName("Navegación del mouse en el visor: Blender · por tu programa de origen");
    expect(localStorage.getItem(CAMERA_NAVIGATION_STORAGE_KEY)).toBeNull();
  });

  it("sin firma: no se pregunta nada y queda el Estándar", async () => {
    render(<Harness />);
    await elegirObj("# metros | X Y Z de Blender -> X Z -Y\no Losa\nv 0 0 0\n");
    expect(screen.queryByTestId("linea-programa-origen")).not.toBeInTheDocument();
    expect(screen.queryByTestId("pregunta-programa")).not.toBeInTheDocument();
    expect(navegacion()).toHaveAccessibleName("Navegación del mouse en el visor: Estándar");
  });

  it("un archivo nuevo sin firma borra lo detectado en el anterior", async () => {
    render(<Harness />);
    await elegirObj(BLENDER_4);
    await elegirObj("v 0 0 0\n", "otra.obj");
    expect(screen.queryByTestId("linea-programa-origen")).not.toBeInTheDocument();
    expect(navegacion()).toHaveAccessibleName(/Estándar$/);
    expect(localStorage.getItem(DETECCION_ORIGEN_STORAGE_KEY)).toBeNull();
  });

  it("“cambiar” abre el selector; lo corregido le gana a lo detectado y se recuerda", async () => {
    render(<Harness />);
    await elegirObj(SKETCHUP);
    fireEvent.click(screen.getByRole("button", { name: "cambiar" }));
    expect(chips().getByRole("button", { name: "SketchUp" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(chips().getByRole("button", { name: "Blender" }));
    expect(screen.queryByTestId("pregunta-programa")).not.toBeInTheDocument();
    expect(screen.getByTestId("linea-programa-origen")).toHaveTextContent("Programa de origen: Blender (lo elegiste vos) · navegación ajustada");
    expect(navegacion()).toHaveAccessibleName(/Blender · por tu programa de origen/);
    expect(localStorage.getItem(PROGRAMA_ORIGEN_STORAGE_KEY)).toBe("blender");
    // Volver a lo detectado.
    fireEvent.click(screen.getByRole("button", { name: "cambiar" }));
    fireEvent.click(screen.getByRole("button", { name: "Usar lo que dice el archivo (SketchUp)" }));
    expect(screen.getByTestId("linea-programa-origen")).toHaveTextContent("Parece exportado desde SketchUp");
    expect(localStorage.getItem(PROGRAMA_ORIGEN_STORAGE_KEY)).toBeNull();
  });

  it("lo corregido se recuerda al volver", () => {
    localStorage.setItem(PROGRAMA_ORIGEN_STORAGE_KEY, "revit");
    render(<Harness />);
    expect(navegacion()).toHaveAccessibleName(/Revit · por tu programa de origen/);
  });

  it("quien ya eligió un modo de navegación a mano lo conserva", async () => {
    localStorage.setItem(CAMERA_NAVIGATION_STORAGE_KEY, "cad");
    render(<Harness />);
    await elegirObj(BLENDER_4);
    expect(navegacion()).toHaveAccessibleName("Navegación del mouse en el visor: CAD");
    expect(screen.getByTestId("linea-programa-origen")).toHaveTextContent("Parece exportado desde Blender · cambiar");
    expect(screen.getByTestId("linea-programa-origen")).not.toHaveTextContent("navegación ajustada");
  });

  it("cambiar el modo a mano después del origen deja el elegido", async () => {
    render(<Harness />);
    await elegirObj(BLENDER_4);
    fireEvent.click(navegacion());
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${CAMERA_NAVIGATION_PRESETS.tinkercad.label}`) }));
    expect(navegacion()).toHaveAccessibleName("Navegación del mouse en el visor: TinkerCAD");
    expect(localStorage.getItem(CAMERA_NAVIGATION_STORAGE_KEY)).toBe("tinkercad");
  });
});

describe("Subir: guía de exportación (enlace)", () => {
  it("el enlace abre el selector con los pasos; elegir es sólo para leer", () => {
    render(<Harness />);
    expect(screen.queryByTestId("guia-abierta")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /¿Cómo exporto mi modelo a \.obj\?/ }));
    const selector = within(screen.getByRole("group", { name: "Programa para ver cómo exportar" }));
    fireEvent.click(selector.getByRole("button", { name: "Blender" }));
    expect(screen.getByTestId("guia-exportar")).toHaveTextContent("Archivo → Exportar → Wavefront (.obj).");
    expect(screen.getByTestId("guia-exportar")).toHaveTextContent("Apply Modifiers");
    // No fija el origen ni cambia la navegación.
    expect(navegacion()).toHaveAccessibleName("Navegación del mouse en el visor: Estándar");
    expect(localStorage.getItem(PROGRAMA_ORIGEN_STORAGE_KEY)).toBeNull();
    expect(screen.queryByTestId("linea-programa-origen")).not.toBeInTheDocument();
  });

  it("SketchUp distingue Pro/Go de Free y Free dice sin vueltas que no exporta .obj", () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: /¿Cómo exporto mi modelo a \.obj\?/ }));
    const selector = within(screen.getByRole("group", { name: "Programa para ver cómo exportar" }));
    fireEvent.click(selector.getByRole("button", { name: "SketchUp" }));
    expect(screen.getByTestId("guia-exportar")).toHaveTextContent("Export Two-Sided Faces");
    fireEvent.click(screen.getByRole("button", { name: "Free (en el navegador)" }));
    expect(screen.getByTestId("guia-limites")).toHaveTextContent("no exporta .obj");
  });
});

describe("Subir: otro formato", () => {
  it(".skp: explica cómo exportar desde SketchUp y NO sube nada (ni fija el origen)", async () => {
    render(<Harness />);
    elegirArchivo("casa.skp");
    const aviso = screen.getByTestId("aviso-otro-formato");
    expect(aviso).toHaveTextContent("Ese archivo es .skp, no .obj");
    expect(aviso).toHaveTextContent("archivo de trabajo de SketchUp Pro o Go");
    expect(aviso).toHaveTextContent("Archivo → Exportar → Modelo 3D.");
    expect(localStorage.getItem(PROGRAMA_ORIGEN_STORAGE_KEY)).toBeNull();
    const continuar = screen.getByRole("button", { name: "Continuar" });
    expect(continuar).toBeDisabled();
    await act(async () => {
      fireEvent.click(continuar);
    });
    expect(uploadModelFile).not.toHaveBeenCalled();
  });

  it(".stl: dice por qué no sirve; con SketchUp Free como origen, que hace falta Go o Pro", () => {
    localStorage.setItem(PROGRAMA_ORIGEN_STORAGE_KEY, "sketchup-free");
    render(<Harness />);
    elegirArchivo("casa.stl");
    const aviso = screen.getByTestId("aviso-otro-formato");
    expect(aviso).toHaveTextContent("no conserva los objetos");
    expect(aviso).toHaveTextContent("Hace falta SketchUp Go o Pro");
    expect(uploadModelFile).not.toHaveBeenCalled();
  });

  it("arrastrar otro formato también avisa; después un .obj lo borra", async () => {
    render(<Harness />);
    const zona = screen.getByText(/Arrastrá tu archivo/).closest("div.border-dashed")!;
    fireEvent.drop(zona, { dataTransfer: { files: [new File([""], "casa.blend")] } });
    expect(screen.getByTestId("aviso-otro-formato")).toHaveTextContent("archivo de trabajo de Blender");
    await act(async () => void elegirArchivo("casa.obj"));
    expect(screen.queryByTestId("aviso-otro-formato")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continuar" })).toBeEnabled();
  });
});
