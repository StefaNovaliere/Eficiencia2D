import { afterEach, describe, it, expect, beforeEach, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";

// ── Mocks: router, sesión, pedidos y proyecto ────────────────────────────────
const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), usePathname: () => "/home" }));
vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({ token: null, isAuthenticated: false, isLoadingAuth: false }),
}));
vi.mock("@/components/SavedProjectsPicker", () => ({ default: () => null }));
vi.mock("@/context/SettingsContext", () => ({
  useSettings: () => ({ settings: null, updateSettings: vi.fn() }),
}));

const uploadModelFile = vi.fn();
const elegirUnidad = vi.fn();
const confirmarUnidad = vi.fn();
vi.mock("@/services/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/api")>();
  return {
    ...actual,
    uploadModelFile: (...a: unknown[]) => uploadModelFile(...a),
    elegirUnidad: (...a: unknown[]) => elegirUnidad(...a),
    confirmarUnidad: (...a: unknown[]) => confirmarUnidad(...a),
    uploadDemoObj: vi.fn(),
  };
});

type Ctx = Record<string, unknown>;
let ctx: Ctx;
vi.mock("@/context/ProjectContext", () => ({ useProjectContext: () => ctx }));

import { RevisarArchivoError, uploadDemoObj } from "@/services/api";
import UploadForm from "@/components/UploadForm";
import { CASA, EJEMPLO_DE_LA_PORTADA } from "@/core/ejemplos";
import FlowBottomBar from "@/components/shell/FlowBottomBar";
import { CameraNavigationProvider } from "@/context/CameraNavigationContext";

const PHASE1 = {
  faces: [
    { vertices: [{ x: 0, y: 0, z: 0 }, { x: 12, y: 6, z: 8 }], normal: { x: 0, y: 1, z: 0 }, innerLoops: [] },
  ],
  appliedAxis: "Y",
  groups: new Array(232).fill({}),
  warnings: ["OBJ escalado x0.01 (heurística de unidades a metros)."],
  preSplitFaceCount: 746,
  stem: "casa",
};

/** Contexto mínimo con estado real para `scale` y `file`. */
function Harness({ initial }: { initial: Ctx }) {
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
    setPlacaMm: vi.fn(),
    phase1Result: null,
    fileId: null,
    nestingData: null,
    resetProject: vi.fn(),
    isLoadingSession: false,
    applyRestoredState: vi.fn(),
    ...initial,
  };
  return (
    <CameraNavigationProvider>
      <UploadForm />
      <FlowBottomBar />
    </CameraNavigationProvider>
  );
}

beforeEach(() => {
  cleanup();
  localStorage.clear();
  push.mockReset();
  uploadModelFile.mockReset();
});

describe("Subir: escala de la maqueta y unidad (B1)", () => {
  it("pregunta la escala de la MAQUETA con 1:50 y 1:100 a la vista, y nada de la unidad", () => {
    render(<Harness initial={{}} />);
    expect(screen.queryByText(/Escala de importación/)).not.toBeInTheDocument();
    expect(screen.queryByText(/dibujado en centímetros, elegí/)).not.toBeInTheDocument();
    expect(screen.getByText("¿A qué escala querés la maqueta?")).toBeInTheDocument();
    // La unidad no se pregunta ni se explica antes de subir: se lee y se muestra después.
    expect(screen.queryByText("¿En qué unidad dibujaste el modelo?")).not.toBeInTheDocument();

    const b50 = screen.getByRole("button", { name: "1:50" });
    const b100 = screen.getByRole("button", { name: "1:100" });
    expect(b100).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(b50);
    expect(b50).toHaveAttribute("aria-pressed", "true");
    expect(ctx.scale).toBe(50);

    fireEvent.change(screen.getByLabelText("Otra escala"), { target: { value: "25" } });
    expect(ctx.scale).toBe(25);
    expect(screen.getByRole("button", { name: "1:50" })).toHaveAttribute("aria-pressed", "false");
  });

  it("muestra el peso en KB, no '0.0 MB'", () => {
    render(<Harness initial={{}} />);
    const f = new File(["x".repeat(31_092)], "casa.obj", { type: "text/plain" });
    fireEvent.change(document.getElementById("file-input")!, { target: { files: [f] } });
    expect(screen.getByText("31 KB")).toBeInTheDocument();
    expect(screen.queryByText(/0\.0 MB/)).not.toBeInTheDocument();
  });
});

describe("Subir: cuánto mide el edificio (contrato §7.17)", () => {
  const UNIDAD = {
    unidad: "cm", dudosa: true, elegida: false, largoM: 59,
    opciones: [
      { unidad: "mm", nombre: "milímetros", largoM: 5.9 },
      { unidad: "cm", nombre: "centímetros", largoM: 59 },
      { unidad: "in", nombre: "pulgadas", largoM: 149.8 },
    ],
  };
  const cargado = (unidad: object) => ({ phase1Result: { ...PHASE1, unidad }, fileId: "f1", projectFileName: "casa.obj" });

  it("si está dudosa, pregunta por el tamaño y no deja seguir sin contestar", () => {
    render(<Harness initial={cargado(UNIDAD)} />);
    expect(screen.getByTestId("tamano-del-edificio")).toHaveTextContent("¿Cuánto mide tu edificio?");
    expect(screen.getByRole("button", { name: /^5,9 m/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^150 m/ })).toBeInTheDocument();
    expect(screen.queryByText("Dejarlo como está")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Continuar/ })).toBeDisabled();
    // Nadie contestó: ni una opción marcada ni la medida dicha como cierta.
    for (const b of screen.getAllByRole("button", { name: /metros\)|pulgadas\)/ })) expect(b).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByText(/El edificio mide/)).not.toBeInTheDocument();
  });

  it("al elegir, el backend vuelve a leer el archivo y se sigue a la revisión", async () => {
    push.mockClear();
    elegirUnidad.mockResolvedValueOnce({
      file_id: "f1", preview_obj: "", topology: { ...PHASE1, unidad: { ...UNIDAD, unidad: "mm", dudosa: false, elegida: true, largoM: 5.9 } },
    });
    render(<Harness initial={cargado(UNIDAD)} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^5,9 m/ })); });
    expect(elegirUnidad.mock.calls[0][0]).toMatchObject({ file_id: "f1", unidad: "mm" });
    expect(push).toHaveBeenCalledWith("/review");
  });

  it("pregunta SIEMPRE, también si el backend está seguro, y no adelanta su respuesta (27/12)", () => {
    // Una casa en pulgadas se leía en centímetros sin dudar: cada piso daba 1,20 m de alto.
    render(<Harness initial={cargado({ ...UNIDAD, dudosa: false })} />);
    expect(screen.getByTestId("tamano-del-edificio")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Continuar/ })).toBeDisabled();
    for (const b of screen.getAllByRole("button", { name: /metros\)|pulgadas\)/ })) expect(b).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByText(/El edificio mide/)).not.toBeInTheDocument();
    // El alto de cada opción sale del modelo (6 m de alto leído en 59 de largo).
    expect(screen.getByRole("button", { name: /^59 m de largo y 6 m de alto/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^150 m de largo y 15,2 m de alto/ })).toBeInTheDocument();
  });

  it("con una sola medida posible también pregunta", () => {
    render(<Harness initial={cargado({ ...UNIDAD, dudosa: false, opciones: [UNIDAD.opciones[1]] })} />);
    expect(screen.getByTestId("tamano-del-edificio")).toHaveTextContent("¿Ninguna se parece?");
    expect(screen.getByRole("button", { name: /Continuar/ })).toBeDisabled();
  });

  it("al subir un archivo no pasa a la revisión sin contestar", async () => {
    uploadModelFile.mockResolvedValue({
      file_id: "f1", preview_obj: "", topology: { ...PHASE1, unidad: { ...UNIDAD, dudosa: false } },
    });
    render(<Harness initial={{}} />);
    const f = new File(["v 0 0 0"], "casa.obj", { type: "text/plain" });
    fireEvent.change(document.getElementById("file-input")!, { target: { files: [f] } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Continuar/ })); });
    expect(push).not.toHaveBeenCalled();
  });

  it("si confirma la que se había leído, no se pierde nada de lo corregido", async () => {
    const elegida = { ...UNIDAD, dudosa: false, elegida: true };
    elegirUnidad.mockReset();
    confirmarUnidad.mockResolvedValueOnce(elegida);
    render(<Harness initial={cargado({ ...UNIDAD, dudosa: false })} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^59 m/ })); });
    expect(confirmarUnidad.mock.calls[0][0]).toMatchObject({ file_id: "f1", unidad: "cm" });
    expect(elegirUnidad).not.toHaveBeenCalled();
    expect(ctx.resetProject).not.toHaveBeenCalled();
    expect(ctx.setPhase1Result).toHaveBeenCalledWith({ ...PHASE1, unidad: elegida });
    expect(push).toHaveBeenCalledWith("/review");
  });

  it("la casa de ejemplo es nuestra: no se pregunta", async () => {
    const topology = { ...PHASE1, unidad: { ...UNIDAD, dudosa: false } };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, text: async () => "v 0 0 0" }));
    vi.mocked(uploadDemoObj).mockResolvedValue({ file_id: "f9", preview_obj: "", topology } as never);
    confirmarUnidad.mockReset();
    confirmarUnidad.mockResolvedValueOnce({ ...topology.unidad, elegida: true });
    const setPhase1Result = vi.fn();
    render(<Harness initial={{ setPhase1Result }} />);
    await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: /Probar con un ejemplo/ })[0]); });
    expect(confirmarUnidad.mock.calls[0][0]).toMatchObject({ file_id: "f9", unidad: "cm" });
    expect(setPhase1Result.mock.calls[0][0].unidad.elegida).toBe(true);
    expect(push).toHaveBeenCalledWith("/review");
    vi.unstubAllGlobals();
  });

  it("un archivo con Z para arriba muestra su alto de verdad: las caras llegan paradas (27/12)", () => {
    const c = cargado(UNIDAD);
    const alto = (eje: string) => {
      cleanup();
      render(<Harness initial={{ ...c, phase1Result: { ...(c.phase1Result as object), appliedAxis: eje } }} />);
      return screen.getByTestId("tamano-del-edificio").textContent;
    };
    expect(alto("Z")).toMatch(/de alto/);
    expect(alto("Z")).toBe(alto("Y"));
  });

  it("después de contestar se puede cambiar", () => {
    render(<Harness initial={cargado({ ...UNIDAD, dudosa: false, elegida: true })} />);
    expect(screen.queryByTestId("tamano-del-edificio")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Continuar/ })).toBeEnabled();
    fireEvent.click(screen.getByText("¿No mide eso? Cambiar el tamaño"));
    expect(screen.getByTestId("tamano-del-edificio")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Dejarlo como está"));
    expect(screen.queryByTestId("tamano-del-edificio")).not.toBeInTheDocument();
  });
});

describe("Subir: medida de control (E2)", () => {
  it("si el modelo da diminuto, pregunta si está en otra unidad", () => {
    const chico = {
      ...PHASE1,
      warnings: [],
      faces: [{ vertices: [{ x: 0, y: 0, z: 0 }, { x: 0.04, y: 0.02, z: 0.03 }], normal: { x: 0, y: 1, z: 0 }, innerLoops: [] }],
    };
    render(<Harness initial={{ phase1Result: chico, fileId: "f1", projectFileName: "casa.obj" }} />);
    expect(screen.getByTestId("medida-sospechosa")).toHaveTextContent("¿Puede ser que tu modelo esté en otra unidad?");
  });

  it("al subir un modelo con medida absurda no pasa solo a la revisión", async () => {
    const chico = {
      ...PHASE1,
      warnings: [],
      faces: [{ vertices: [{ x: 0, y: 0, z: 0 }, { x: 0.04, y: 0.02, z: 0.03 }], normal: { x: 0, y: 1, z: 0 }, innerLoops: [] }],
    };
    uploadModelFile.mockResolvedValue({ file_id: "f1", topology: chico, preview_obj: "" });
    render(<Harness initial={{}} />);
    const f = new File(["v 0 0 0"], "casa.obj", { type: "text/plain" });
    fireEvent.change(document.getElementById("file-input")!, { target: { files: [f] } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Continuar/ }));
    });
    expect(push).not.toHaveBeenCalled();
  });
});

describe("Subir: ¿cómo va parado? (contrato §7.18, 27/12)", () => {
  const POSICIONES = [
    { eje: "Y" as const, propuesta: true, imagen: "data:image/png;base64,AAAA" },
    { eje: "Z" as const, propuesta: false, imagen: "data:image/png;base64,BBBB" },
  ];
  const subir = async () => {
    render(<Harness initial={{}} />);
    fireEvent.change(document.getElementById("file-input")!, { target: { files: [new File(["v 0 0 0"], "casa.obj")] } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Continuar/ })); });
  };
  const seguir = async () => act(async () => { fireEvent.click(screen.getByRole("button", { name: /Continuar|Seguir con este archivo/ })); });
  const LISTO = { file_id: "f1", topology: PHASE1, preview_obj: "", nombre: "casa.obj" };

  beforeEach(() => uploadModelFile.mockReset());

  it("muestra las dos posiciones sin haber procesado, primero la propuesta y ninguna elegida", async () => {
    uploadModelFile.mockRejectedValueOnce(new RevisarArchivoError([], POSICIONES));
    await subir();
    expect(uploadModelFile.mock.calls[0].slice(3)).toEqual([true, null]);
    expect(screen.getByRole("group", { name: "¿Cómo va parado tu edificio?" })).toBeInTheDocument();
    expect(screen.getAllByRole("img", { name: /posición/ }).map((i) => i.getAttribute("src"))).toEqual(POSICIONES.map((p) => p.imagen));
    const botones = screen.getAllByRole("button", { name: /Es ésta/ });
    expect(botones[0]).toHaveTextContent("la que nos parece");
    expect(botones[1]).not.toHaveTextContent("la que nos parece");
    for (const b of botones) expect(b).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: /Continuar/ })).toBeDisabled();
    expect(push).not.toHaveBeenCalled();
  });

  it("procesa UNA vez, con la que eligió, y permite arrepentirse antes", async () => {
    uploadModelFile.mockRejectedValueOnce(new RevisarArchivoError([], POSICIONES)).mockResolvedValueOnce(LISTO);
    await subir();
    fireEvent.click(screen.getByRole("button", { name: /posición 1/ }));
    fireEvent.click(screen.getByRole("button", { name: /posición 2/ }));
    expect(uploadModelFile).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: /posición 2/ })).toHaveAttribute("aria-pressed", "true");
    await seguir();
    expect(uploadModelFile).toHaveBeenCalledTimes(2);
    expect(uploadModelFile.mock.calls[1].slice(3)).toEqual([false, "Z"]);
    expect(push).toHaveBeenCalledWith("/review");
  });

  it("si además hay algo para corregir, se ven las dos cosas y hace falta elegir", async () => {
    uploadModelFile.mockRejectedValueOnce(new RevisarArchivoError([{ id: "muy_grande", titulo: "¿Quedó el terreno?", texto: "…" }], POSICIONES));
    await subir();
    expect(screen.getByText("¿Quedó el terreno?")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Seguir con este archivo" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: /posición 1/ }));
    expect(screen.getByRole("button", { name: "Seguir con este archivo" })).toBeEnabled();
  });

  it("si falla al procesar, no pierde lo que ya contestó", async () => {
    uploadModelFile
      .mockRejectedValueOnce(new RevisarArchivoError([], POSICIONES))
      .mockRejectedValueOnce(new Error("No se pudo conectar al servidor."))
      .mockResolvedValueOnce(LISTO);
    await subir();
    fireEvent.click(screen.getByRole("button", { name: /posición 1/ }));
    await seguir();
    expect(screen.getByText("No se pudo conectar al servidor.")).toBeInTheDocument();
    await seguir();
    expect(uploadModelFile.mock.calls[2].slice(3)).toEqual([false, "Y"]);
  });

  it("con otro archivo se olvida la respuesta del anterior", async () => {
    uploadModelFile.mockRejectedValueOnce(new RevisarArchivoError([], POSICIONES)).mockResolvedValueOnce(LISTO);
    await subir();
    fireEvent.click(screen.getByRole("button", { name: /posición 2/ }));
    fireEvent.change(document.getElementById("file-input")!, { target: { files: [new File(["v 1 1 1"], "otra.obj")] } });
    expect(screen.queryByTestId("elegir-posicion")).not.toBeInTheDocument();
    await seguir();
    expect(uploadModelFile.mock.calls[1].slice(3)).toEqual([true, null]);
  });
});

describe("Subir: espera y paso siguiente (B6, B11)", () => {
  it("reacciona al clic y NO vuelve a mostrar el formulario después de procesar", async () => {
    let resolver: (v: unknown) => void = () => {};
    uploadModelFile.mockReturnValue(new Promise((r) => (resolver = r)));
    render(<Harness initial={{}} />);
    const f = new File(["v 0 0 0"], "casa.obj", { type: "text/plain" });
    fireEvent.change(document.getElementById("file-input")!, { target: { files: [f] } });
    fireEvent.click(screen.getByRole("button", { name: /Continuar/ }));

    expect(screen.getByRole("status")).toHaveTextContent("Subiendo y procesando tu modelo");
    expect(screen.getByTestId("espera-tiempo")).toBeInTheDocument();

    await act(async () => {
      resolver({ file_id: "f1", topology: PHASE1, preview_obj: "", nombre: "casa.obj" });
    });
    expect(push).toHaveBeenCalledWith("/review");
    // Sigue la espera hasta que la revisión reemplaza la pantalla: sin formulario.
    expect(screen.getByRole("status")).toHaveTextContent("Modelo cargado. Abriendo la revisión");
    expect(screen.queryByText("¿A qué escala querés la maqueta?")).not.toBeInTheDocument();
  });

  it("si falla, vuelve el formulario con el error", async () => {
    uploadModelFile.mockRejectedValue(new Error("No se pudo conectar al servidor."));
    render(<Harness initial={{}} />);
    const f = new File(["v 0 0 0"], "casa.obj", { type: "text/plain" });
    fireEvent.change(document.getElementById("file-input")!, { target: { files: [f] } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Continuar/ }));
    });
    expect(screen.getByText("No se pudo conectar al servidor.")).toBeInTheDocument();
    expect(screen.getByText("¿A qué escala querés la maqueta?")).toBeInTheDocument();
  });

  it("con un modelo cargado: lo confirma, un solo 'Continuar' y reemplazar como opción chica", () => {
    render(
      <Harness initial={{ phase1Result: PHASE1, fileId: "f1", projectFileName: "casa.obj" }} />,
    );
    const card = screen.getByTestId("proyecto-cargado");
    expect(card).toHaveTextContent("Tu modelo ya está cargado");
    expect(card).toHaveTextContent("12 × 8 m de planta y 6 m de alto");
    expect(card).toHaveTextContent("en centímetros");
    expect(card).toHaveTextContent("A 1:100, la maqueta mide unos 12 × 8 cm de planta y 6 cm de alto");
    expect(screen.queryByTestId("medida-sospechosa")).not.toBeInTheDocument();
    // B5: nada de "componentes".
    expect(document.body.textContent).not.toMatch(/componentes/i);
    // Un único botón principal; el formulario de subida no está a la vista.
    expect(screen.getAllByRole("button", { name: /^Continuar/ })).toHaveLength(1);
    expect(screen.queryByText("¿A qué escala querés la maqueta?")).not.toBeInTheDocument();
    expect(screen.queryByText(/modelo de ejemplo/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Subir otro archivo/ }));
    expect(screen.getByText("El archivo nuevo reemplaza al modelo cargado.")).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole("button", { name: /^Continuar/ })[0]);
    expect(push).toHaveBeenCalledWith("/review");
    expect(screen.getByRole("status")).toHaveTextContent("Abriendo la revisión");
  });

  it("con un modelo cargado de SketchUp: lo dice en una línea con “cambiar” y muestra la unidad del archivo", () => {
    localStorage.setItem("e2d_origen_detectado", JSON.stringify({ programa: "sketchup-pro", unidad: "en metros" }));
    render(
      <Harness initial={{ phase1Result: { ...PHASE1, warnings: [] }, fileId: "f1", projectFileName: "casa.obj" }} />,
    );
    const card = screen.getByTestId("proyecto-cargado");
    expect(card).toHaveTextContent("(lo leímos en metros; según tu archivo, en metros)");
    expect(card).toHaveTextContent("Parece exportado desde SketchUp · cambiar");
    fireEvent.click(screen.getByRole("button", { name: "cambiar" }));
    expect(screen.getByTestId("pregunta-programa")).toHaveTextContent("¿De qué programa viene tu modelo?");
  });

  it("con un modelo cargado sin nada detectado: ni línea de programa ni unidad del archivo", () => {
    render(
      <Harness initial={{ phase1Result: PHASE1, fileId: "f1", projectFileName: "casa.obj" }} />,
    );
    expect(screen.queryByTestId("linea-programa-origen")).not.toBeInTheDocument();
    expect(screen.queryByTestId("unidad-del-archivo")).not.toBeInTheDocument();
  });
});

describe("«Probar con un ejemplo», desde la portada", () => {
  const entrar = (url: string) => window.history.replaceState(null, "", url);
  const demo = vi.mocked(uploadDemoObj);
  beforeEach(() => {
    demo.mockReset().mockRejectedValue(new Error("sin servidor"));
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, text: async () => "v 0 0 0" }));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    entrar("/");
  });

  it("abre sola la casa que se cortó, una vez; al recargar no se abre de nuevo", async () => {
    entrar(EJEMPLO_DE_LA_PORTADA);
    const { rerender } = render(<Harness initial={{}} />);
    await vi.waitFor(() => expect(demo).toHaveBeenCalledTimes(1));
    expect(demo.mock.calls[0][1]).toBe(CASA.nombre);
    expect(window.location.search).toBe("");
    rerender(<Harness initial={{}} />);
    cleanup();
    render(<Harness initial={{}} />);
    await act(async () => {});
    expect(demo).toHaveBeenCalledTimes(1);
  });

  it("espera a saber si había un proyecto, y no lo pisa", async () => {
    entrar(EJEMPLO_DE_LA_PORTADA);
    const { rerender } = render(<Harness initial={{ isLoadingSession: true }} />);
    await act(async () => {});
    expect(demo).not.toHaveBeenCalled();
    rerender(<Harness initial={{ phase1Result: PHASE1, fileId: "f1", projectFileName: "mia.obj" }} />);
    await act(async () => {});
    expect(demo).not.toHaveBeenCalled();
  });

  it("entrando a Subir por el camino de siempre no se abre nada", async () => {
    entrar("/home");
    render(<Harness initial={{}} />);
    await act(async () => {});
    expect(demo).not.toHaveBeenCalled();
  });
});
