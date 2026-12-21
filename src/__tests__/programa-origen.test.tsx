/**
 * Programa de origen (patrón Strategy): una estrategia por programa con la
 * misma interfaz; pantalla de subir con la pregunta, la guía, el aviso de
 * otro formato y la navegación del visor según el origen.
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
  EXTENSIONES_ACEPTADAS,
  OPCIONES_DE_LA_PREGUNTA,
  PROGRAMAS,
  PROGRAMA_ORIGEN_STORAGE_KEY,
  REGLAS_COMUNES,
  esObj,
  extensionDe,
  navegacionEfectiva,
  programaParaArchivo,
  programaPorExtension,
  programaPorId,
  type ProgramaId,
} from "@/core/programa-origen";

// ── Mocks para la pantalla de subir ─────────────────────────────────────────
const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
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
      <CameraNavigationSelect variant="settings" />
    </CameraNavigationProvider>
  );
}

function elegirArchivo(nombre: string) {
  const f = new File([""], nombre);
  fireEvent.change(document.getElementById("file-input")!, { target: { files: [f] } });
}

const chips = () => within(screen.getByRole("group", { name: "Programa de origen" }));
const navegacion = () => screen.getByRole("button", { name: /Navegación del mouse en el visor/ });

beforeEach(() => {
  cleanup();
  localStorage.clear();
  push.mockReset();
  uploadModelFile.mockReset();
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
    expect(OPCIONES_DE_LA_PREGUNTA.map((o) => o.etiqueta)).toEqual([
      "Blender", "SketchUp", "Rhino", "Revit", "Archicad", "Otro / no sé",
    ]);
    for (const o of OPCIONES_DE_LA_PREGUNTA) for (const v of o.variantes) expect(programaPorId(v.id)).not.toBeNull();
  });

  it("los textos salen de la guía de exportación", () => {
    expect(PROGRAMAS.blender.pasosParaExportar.join(" ")).toContain("Wavefront (.obj)");
    expect(PROGRAMAS.blender.opcionesACuidar.join(" ")).toContain("Triangulated Mesh");
    expect(PROGRAMAS["sketchup-pro"].opcionesACuidar.join(" ")).toContain("Export Two-Sided Faces");
    expect(PROGRAMAS.rhino.opcionesACuidar.join(" ")).toContain("As OBJ objects");
    expect(PROGRAMAS.revit.exportaObj).toEqual({ desde: "2022" });
    expect(PROGRAMAS.archicad.opcionesACuidar).toContain("Unidad de dibujo: 1 metro.");
    expect(REGLAS_COMUNES).toHaveLength(3);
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

  it("navegacionEfectiva: lo elegido a mano manda; si no, el origen; si no, el de siempre", () => {
    expect(navegacionEfectiva("cad", PROGRAMAS.blender)).toEqual({ estilo: "cad", porOrigen: null });
    expect(navegacionEfectiva(null, PROGRAMAS.blender)).toEqual({ estilo: "blender", porOrigen: PROGRAMAS.blender });
    expect(navegacionEfectiva(null, PROGRAMAS.rhino)).toEqual({ estilo: DEFAULT_CAMERA_NAVIGATION_STYLE, porOrigen: null });
    expect(navegacionEfectiva(null, null).estilo).toBe(DEFAULT_CAMERA_NAVIGATION_STYLE);
  });
});

// ── Pantalla de subir ───────────────────────────────────────────────────────

describe("Subir: ¿de qué programa viene tu modelo?", () => {
  it("sin tocar la pregunta no hay guía ni avisos, y se puede subir el .obj de una", () => {
    render(<Harness />);
    expect(screen.getByText("¿De qué programa viene tu modelo?")).toBeInTheDocument();
    expect(screen.queryByTestId("guia-exportar")).not.toBeInTheDocument();
    elegirArchivo("casa.obj");
    expect(screen.getByRole("button", { name: "Continuar →" })).toBeEnabled();
  });

  it("al elegir Blender aparece cómo exportar, con las reglas comunes, y el visor pasa a Blender", () => {
    render(<Harness />);
    expect(navegacion()).toHaveAccessibleName(/Estándar$/);
    fireEvent.click(chips().getByRole("button", { name: "Blender" }));
    const guia = screen.getByTestId("guia-exportar");
    expect(guia).toHaveTextContent("Archivo → Exportar → Wavefront (.obj).");
    expect(guia).toHaveTextContent("Triangulated Mesh");
    expect(guia).toHaveTextContent("Caras de un solo lado");
    expect(navegacion()).toHaveAccessibleName("Navegación del mouse en el visor: Blender · por tu programa de origen");
    expect(localStorage.getItem(PROGRAMA_ORIGEN_STORAGE_KEY)).toBe("blender");
    // La elección por origen NO cuenta como elegida a mano.
    expect(localStorage.getItem(CAMERA_NAVIGATION_STORAGE_KEY)).toBeNull();
    // La guía se pliega.
    fireEvent.click(screen.getByRole("button", { name: /Cómo exportar a \.obj desde Blender/ }));
    expect(screen.queryByTestId("guia-exportar")).not.toBeInTheDocument();
  });

  it("SketchUp distingue Pro/Go de Free y Free dice sin vueltas que no exporta .obj", () => {
    render(<Harness />);
    fireEvent.click(chips().getByRole("button", { name: "SketchUp" }));
    expect(screen.getByTestId("guia-exportar")).toHaveTextContent("Export Two-Sided Faces");
    fireEvent.click(screen.getByRole("button", { name: "Free (en el navegador)" }));
    expect(screen.getByTestId("guia-limites")).toHaveTextContent("no exporta .obj");
    expect(screen.getByRole("button", { name: /SketchUp Free no exporta \.obj/ })).toBeInTheDocument();
  });

  it("quien ya eligió un modo a mano lo conserva", () => {
    localStorage.setItem(CAMERA_NAVIGATION_STORAGE_KEY, "cad");
    render(<Harness />);
    fireEvent.click(chips().getByRole("button", { name: "Revit" }));
    expect(navegacion()).toHaveAccessibleName("Navegación del mouse en el visor: CAD");
    expect(screen.getByTestId("nota-navegacion")).toHaveTextContent("seguís con la navegación que elegiste (“CAD”)");
  });

  it("cambiar el modo a mano después del origen deja el elegido", () => {
    render(<Harness />);
    fireEvent.click(chips().getByRole("button", { name: "Blender" }));
    fireEvent.click(navegacion());
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${CAMERA_NAVIGATION_PRESETS.tinkercad.label}`) }));
    expect(navegacion()).toHaveAccessibleName("Navegación del mouse en el visor: TinkerCAD");
    expect(localStorage.getItem(CAMERA_NAVIGATION_STORAGE_KEY)).toBe("tinkercad");
    fireEvent.click(chips().getByRole("button", { name: "Revit" }));
    expect(navegacion()).toHaveAccessibleName("Navegación del mouse en el visor: TinkerCAD");
  });

  it("la elección se recuerda al volver", () => {
    localStorage.setItem(PROGRAMA_ORIGEN_STORAGE_KEY, "revit");
    render(<Harness />);
    expect(chips().getByRole("button", { name: "Revit" })).toHaveAttribute("aria-pressed", "true");
    expect(navegacion()).toHaveAccessibleName(/Revit · por tu programa de origen/);
  });
});

describe("Subir: otro formato", () => {
  it(".skp: explica, preselecciona SketchUp y NO sube nada", async () => {
    render(<Harness />);
    elegirArchivo("casa.skp");
    const aviso = screen.getByTestId("aviso-otro-formato");
    expect(aviso).toHaveTextContent("Ese archivo es .skp, no .obj");
    expect(aviso).toHaveTextContent("archivo de trabajo de SketchUp Pro o Go");
    expect(aviso).toHaveTextContent("Archivo → Exportar → Modelo 3D.");
    expect(chips().getByRole("button", { name: "SketchUp" })).toHaveAttribute("aria-pressed", "true");
    const continuar = screen.getByRole("button", { name: "Continuar →" });
    expect(continuar).toBeDisabled();
    await act(async () => {
      fireEvent.click(continuar);
    });
    expect(uploadModelFile).not.toHaveBeenCalled();
  });

  it(".stl: dice por qué no sirve; con SketchUp Free elegido, que hace falta Go o Pro", () => {
    render(<Harness />);
    fireEvent.click(chips().getByRole("button", { name: "SketchUp" }));
    fireEvent.click(screen.getByRole("button", { name: "Free (en el navegador)" }));
    elegirArchivo("casa.stl");
    const aviso = screen.getByTestId("aviso-otro-formato");
    expect(aviso).toHaveTextContent("no conserva los objetos");
    expect(aviso).toHaveTextContent("Hace falta SketchUp Go o Pro");
    expect(uploadModelFile).not.toHaveBeenCalled();
  });

  it("arrastrar otro formato también avisa; después un .obj lo borra", () => {
    render(<Harness />);
    const zona = screen.getByText(/Arrastra tu archivo aquí/).closest("div.border-dashed")!;
    fireEvent.drop(zona, { dataTransfer: { files: [new File([""], "casa.blend")] } });
    expect(screen.getByTestId("aviso-otro-formato")).toHaveTextContent("archivo de trabajo de Blender");
    elegirArchivo("casa.obj");
    expect(screen.queryByTestId("aviso-otro-formato")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continuar →" })).toBeEnabled();
  });
});
