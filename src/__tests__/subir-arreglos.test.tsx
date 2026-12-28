/**
 * Pantalla Subir después de la tercera prueba de uso (27/12) y el cartel "Subí sólo lo que
 * vas a cortar con láser". El proyecto de mentira tiene estado de verdad: `resetProject`
 * vuelve la escala y el material a los de fábrica, como el real.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";

const push = vi.fn();
let pathname = "/home";
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), usePathname: () => pathname }));
vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ token: null, isAuthenticated: false, isLoadingAuth: false }) }));
vi.mock("@/context/SettingsContext", () => ({ useSettings: () => ({ settings: null, updateSettings: vi.fn() }) }));
vi.mock("@/components/SavedProjectsPicker", () => ({ default: () => null }));

const uploadModelFile = vi.fn();
const uploadDemoObj = vi.fn();
const elegirUnidad = vi.fn();
const confirmarUnidad = vi.fn();
vi.mock("@/services/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/services/api")>()),
  uploadModelFile: (...a: unknown[]) => uploadModelFile(...a),
  uploadDemoObj: (...a: unknown[]) => uploadDemoObj(...a),
  elegirUnidad: (...a: unknown[]) => elegirUnidad(...a),
  confirmarUnidad: (...a: unknown[]) => confirmarUnidad(...a),
}));

type Ctx = Record<string, unknown>;
let ctx: Ctx;
vi.mock("@/context/ProjectContext", () => ({ useProjectContext: () => ctx }));

import UploadForm from "@/components/UploadForm";
import AppHomePage from "@/app/home/page";
import FlowBottomBar from "@/components/shell/FlowBottomBar";
import { CameraNavigationProvider } from "@/context/CameraNavigationContext";
import { PROGRAMAS, REGLAS_COMUNES } from "@/core/programa-origen";
import { usePago } from "@/core/pago";
import { RevisarArchivoError } from "@/services/api";
import { useUIStore } from "@/stores/uiStore";

const UNIDAD = {
  unidad: "cm", dudosa: false, elegida: false, largoM: 12,
  opciones: [
    { unidad: "cm", nombre: "centímetros", largoM: 12 },
    { unidad: "in", nombre: "pulgadas", largoM: 30.48 },
  ],
};
const modelo = (unidad: object = UNIDAD, k = 1) => ({
  faces: [{ vertices: [{ x: 0, y: 0, z: 0 }, { x: 12 * k, y: 6 * k, z: 8 * k }], normal: { x: 0, y: 1, z: 0 }, innerLoops: [] }],
  appliedAxis: "Y", groups: [], warnings: [], preSplitFaceCount: 1, stem: "casa", unidad,
});
const ELEGIDA = { ...UNIDAD, elegida: true };

let resets = 0;
function Pantalla({ cargado, escala = 100, placa = 3, extra }: { cargado?: object; escala?: number; placa?: number; extra?: object }) {
  const [file, setFile] = useState<File | null>(null);
  const [scale, setScale] = useState(escala);
  const [placaMm, setPlacaMm] = useState(placa);
  const [phase1Result, setPhase1Result] = useState<object | null>(cargado ?? null);
  const [fileId, setFileId] = useState<string | null>(cargado ? "f1" : null);
  const [projectFileName, setProjectFileName] = useState<string | null>(cargado ? "casa.obj" : null);
  ctx = {
    file, setFile, scale, setScale, placaMm, setPlacaMm, phase1Result, setPhase1Result, fileId, setFileId,
    projectFileName, setProjectFileName, setPreviewObj: vi.fn(), nestingData: null, isLoadingSession: false, ...extra,
    applyRestoredState: vi.fn(),
    resetProject: () => {
      resets += 1;
      setFile(null); setScale(100); setPlacaMm(3); setPhase1Result(null); setFileId(null); setProjectFileName(null);
    },
  };
  return (
    <CameraNavigationProvider>
      <UploadForm />
      <FlowBottomBar />
    </CameraNavigationProvider>
  );
}

const elegirArchivo = (nombre: string) =>
  fireEvent.change(document.getElementById("file-input")!, { target: { files: [new File(["v 0 0 0"], nombre)] } });
const continuar = () => screen.getByRole("button", { name: "Continuar" });
const cuantas = (texto: string) => document.body.textContent!.split(texto).length - 1;
const antes = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  pathname = "/home";
  resets = 0;
  for (const f of [push, uploadModelFile, elegirUnidad, confirmarUnidad]) f.mockReset();
  useUIStore.setState({ flowNav: {} });
  usePago.setState({ activo: false });
});
afterEach(cleanup);

describe("«Probar con un ejemplo», desde la portada", () => {
  const entrar = (url: string) => window.history.replaceState(null, "", url);
  beforeEach(() => {
    uploadDemoObj.mockReset().mockResolvedValue({ file_id: "d1", topology: modelo(), preview_obj: "" });
    confirmarUnidad.mockResolvedValue(ELEGIDA);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, text: async () => "v 0 0 0" }));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    entrar("/");
  });

  it("abre sola la casa chica, una vez, y pasa a la revisión", async () => {
    entrar("/home?ejemplo=casa");
    const { rerender, unmount } = render(<Pantalla />);
    await vi.waitFor(() => expect(push).toHaveBeenCalledWith("/review"));
    rerender(<Pantalla />);
    expect(uploadDemoObj).toHaveBeenCalledTimes(1);
    expect(uploadDemoObj.mock.calls[0][1]).toBe("casa_moderna.obj");
    // Al volver o al recargar no se abre de nuevo.
    expect(window.location.search).toBe("");
    unmount();
    render(<Pantalla />);
    await act(async () => {});
    expect(uploadDemoObj).toHaveBeenCalledTimes(1);
  });

  it("espera a saber si había un proyecto, y nunca lo pisa", async () => {
    entrar("/home?ejemplo=casa");
    const { rerender } = render(<Pantalla extra={{ isLoadingSession: true }} />);
    await act(async () => {});
    expect(uploadDemoObj).not.toHaveBeenCalled();
    rerender(<Pantalla />);
    await vi.waitFor(() => expect(uploadDemoObj).toHaveBeenCalledTimes(1));
    cleanup();
    for (const p of [{ cargado: modelo(ELEGIDA) }, { extra: { modeloPerdido: { nombre: "casa.obj" } } }]) {
      entrar("/home?ejemplo=casa");
      render(<Pantalla {...p} />);
      await act(async () => {});
      cleanup();
    }
    entrar("/home");
    render(<Pantalla />);
    await act(async () => {});
    expect(uploadDemoObj).toHaveBeenCalledTimes(1);
  });
});

describe("Cartel «Es mejor subir sólo lo que vas a cortar con láser»", () => {
  it("dice lo que pidió el dueño, con los ocho dibujitos y sin decir qué está bien o mal", () => {
    render(<Pantalla />);
    const cartel = screen.getByRole("region", { name: "Es mejor subir sólo lo que vas a cortar con láser" });
    expect(cartel).toHaveTextContent(
      "Todo lo que esté en el archivo se convierte en piezas. Con un archivo limpio sale mejor, pero no es obligatorio: si algo lo vas a hacer con otro material, o no va en la maqueta, conviene sacarlo antes de exportar.",
    );
    const lista = within(cartel).getByRole("list", { name: "Fijate si querés cortar:" });
    const items = within(lista).getAllByRole("listitem");
    expect(items.map((i) => i.textContent)).toEqual([
      "lamas y parasoles", "barandas", "escaleras", "marcos y vidrios", "muebles", "terreno", "árboles", "personas y autos",
    ]);
    for (const i of items) {
      const svg = i.querySelector("svg")!;
      expect(svg).toHaveAttribute("aria-hidden", "true");
      expect(svg).toHaveAttribute("stroke", "currentColor");
    }
    expect(cartel.innerHTML).not.toMatch(/success|error|warning/);
  });

  it("es el único lugar con las reglas: ni la ayuda ni el aviso de otro formato las repiten", () => {
    render(<Pantalla />);
    expect(document.body.textContent).not.toMatch(/borrá lo que no es el edificio/);
    const unaVez = () => {
      for (const r of REGLAS_COMUNES) expect(cuantas(r)).toBe(1);
      expect(cuantas("Es mejor subir sólo lo que vas a cortar con láser")).toBe(1);
    };
    unaVez();
    fireEvent.click(screen.getByRole("button", { name: /¿Cómo exporto mi modelo a \.obj\?/ }));
    unaVez();
    fireEvent.click(within(screen.getByTestId("guia-abierta")).getByRole("button", { name: "Blender" }));
    unaVez();
    elegirArchivo("casa.skp");
    unaVez();
  });

  it("cada programa que exporta dice primero cómo dejar afuera lo que no se corta", () => {
    for (const p of Object.values(PROGRAMAS)) {
      if (p.exportaObj === "no") expect(p.dejarAfuera).toBeNull();
      else if (p.id === "rhino") expect(p.dejarAfuera).toMatch(/Exportar selección/);
      // Sin nombres de menú que nadie comprobó.
      else expect(p.dejarAfuera).toMatch(/^Guardá una copia del archivo, borrá ahí lo que no vas a cortar con láser y exportá esa copia\.$/);
    }
    render(<Pantalla />);
    fireEvent.click(screen.getByRole("button", { name: /¿Cómo exporto mi modelo a \.obj\?/ }));
    fireEvent.click(within(screen.getByTestId("guia-abierta")).getByRole("button", { name: "Revit" }));
    expect(within(screen.getByTestId("guia-exportar")).getAllByRole("listitem")[0]).toHaveTextContent(/^Guardá una copia/);
  });
});

describe("Lo que hay que ver al abrir", () => {
  it("G3 y G7: SketchUp Free y «No necesitás cuenta» están a la vista, sin abrir nada", () => {
    render(<Pantalla />);
    expect(screen.getByText(/SketchUp Free \(el del navegador\) no exporta \.obj: hace falta SketchUp Go o Pro/)).toBeInTheDocument();
    expect(screen.getByText("No necesitás cuenta")).toBeInTheDocument();
  });

  it("con el cobro prendido no promete de más", () => {
    usePago.setState({ activo: true });
    render(<Pantalla />);
    expect(screen.getByText("No necesitás cuenta para revisar tu modelo")).toBeInTheDocument();
  });

  it("el material va pegado a la escala, antes de cualquier explicación", () => {
    render(<Pantalla />);
    const escala = screen.getByRole("group", { name: "Escala de la maqueta" });
    const material = screen.getByRole("group", { name: "Material y espesor" });
    const explicacion = screen.getByText(/Lo que importa es el espesor/);
    expect(antes(escala, material) && antes(material, explicacion)).toBe(true);
    expect(within(material).getAllByRole("button")).toHaveLength(4);
  });

  it("G5: los dos ejemplos juntos, con el mismo aspecto y el chico primero", () => {
    render(<Pantalla />);
    for (const grupo of screen.getAllByRole("group", { name: /ejemplo/ })) {
      const botones = within(grupo).getAllByRole("button");
      expect(botones).toHaveLength(2);
      expect(botones[0]).toHaveTextContent(/Casa chica.*ya la cortamos en láser y encajó/i);
      expect(botones[1]).toHaveTextContent(/Edificio de cinco plantas/);
      expect(botones[0].className).toBe(botones[1].className);
    }
    // Uno en la barra (computadora) y otro en la pantalla (celular).
    expect(screen.getAllByRole("group", { name: /ejemplo/ })).toHaveLength(2);
  });
});

describe("A3: «Empezar de cero»", () => {
  it("pregunta antes de borrar, y se puede decir que no", () => {
    render(<Pantalla cargado={modelo(ELEGIDA)} />);
    fireEvent.click(screen.getByRole("button", { name: "Empezar de cero" }));
    expect(resets).toBe(0);
    expect(screen.getByText("Se borra el modelo y lo que corregiste. ¿Seguro?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "No, dejarlo" }));
    expect(resets).toBe(0);
    expect(screen.getByTestId("proyecto-cargado")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Empezar de cero" }));
    fireEvent.click(screen.getByRole("button", { name: "Sí, borrar todo" }));
    expect(resets).toBe(1);
    expect(screen.queryByTestId("proyecto-cargado")).not.toBeInTheDocument();
  });

  it("no tiene la misma pinta que «Subir otro archivo»", () => {
    render(<Pantalla cargado={modelo(ELEGIDA)} />);
    expect(screen.getByRole("button", { name: "Empezar de cero" }).className).not.toBe(
      screen.getByRole("button", { name: /Subir otro archivo/ }).className,
    );
  });
});

describe("A4: subir otro archivo encima", () => {
  it("conserva la escala y el material, y lo dice", async () => {
    uploadModelFile.mockResolvedValue({ file_id: "f2", preview_obj: "", topology: modelo() });
    render(<Pantalla cargado={modelo(ELEGIDA)} escala={50} placa={1} />);
    fireEvent.click(screen.getByRole("button", { name: /Subir otro archivo/ }));
    await act(async () => { elegirArchivo("otra.obj"); });
    expect([ctx.scale, ctx.placaMm, ctx.fileId]).toEqual([50, 1, "f2"]);
    const linea = screen.getByText("Dejamos lo que habías elegido: 1:50 y Cartón gris 1 mm.");
    expect(linea).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "1:100" }));
    expect(screen.queryByText(/Dejamos lo que habías elegido/)).not.toBeInTheDocument();
  });

  it("al terminar de subirlo queda la tarjeta sola, sin el formulario de reemplazo", async () => {
    uploadModelFile.mockResolvedValue({ file_id: "f2", preview_obj: "", topology: modelo() });
    render(<Pantalla cargado={modelo(ELEGIDA)} escala={50} placa={2} />);
    fireEvent.click(screen.getByRole("button", { name: /Subir otro archivo/ }));
    await act(async () => { elegirArchivo("otra.obj"); });
    expect(screen.getByTestId("tamano-del-edificio")).toBeInTheDocument();
    expect(screen.queryByText("El archivo nuevo reemplaza al modelo cargado.")).not.toBeInTheDocument();
    expect([ctx.scale, ctx.placaMm]).toEqual([50, 2]);
  });
});

describe("D4: «Continuar» apagado dice qué falta", () => {
  const pista = () => screen.queryByTestId("falta-para-seguir");

  it("sin archivo, sin la medida y sin la posición", async () => {
    render(<Pantalla />);
    expect(pista()).toHaveTextContent("Elegí un archivo .obj para seguir");
    expect(continuar()).toHaveAccessibleDescription("Elegí un archivo .obj para seguir");
    uploadModelFile.mockRejectedValueOnce(new RevisarArchivoError([], [
      { eje: "Y", propuesta: true, imagen: "data:," }, { eje: "Z", propuesta: false, imagen: "data:," },
    ]));
    await act(async () => { elegirArchivo("casa.obj"); });
    expect(continuar()).toBeDisabled();
    expect(pista()).toHaveTextContent("Elegí cómo va parado tu edificio para seguir");
    cleanup();
    render(<Pantalla cargado={modelo()} />);
    expect(continuar()).toBeDisabled();
    expect(pista()).toHaveTextContent("Contestá cuánto mide tu edificio para seguir");
  });

  it("la barra no la muestra si se puede seguir o si está trabajando", () => {
    for (const nav of [{ canNext: true }, { canNext: false, nextBusy: true }, { canNext: false, backBusy: true }]) {
      cleanup();
      useUIStore.setState({ flowNav: { onNext: () => {}, hint: "2 clasificaciones modificadas", ...nav } });
      render(<FlowBottomBar />);
      expect(pista()).toBeNull();
    }
  });
});

describe("D3: contestar cuánto mide no salta a la revisión", () => {
  const revisar = async (boton: RegExp) => {
    render(<Pantalla cargado={modelo()} escala={50} placa={2} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: boton })); });
    expect(push).not.toHaveBeenCalled();
    expect(screen.queryByTestId("tamano-del-edificio")).not.toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Escala de la maqueta" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Material y espesor" })).toBeInTheDocument();
    expect([ctx.scale, ctx.placaMm]).toEqual([50, 2]);
    expect(continuar()).toBeEnabled();
    return screen.getByTestId("proyecto-cargado");
  };

  it("confirmando la que se había leído", async () => {
    confirmarUnidad.mockResolvedValueOnce(ELEGIDA);
    const tarjeta = await revisar(/^12 m/);
    expect(tarjeta).toHaveTextContent("A 1:50, la maqueta mide unos 24 × 16 cm de planta y 12 cm de alto");
    expect(tarjeta).toHaveTextContent("El edificio mide 12 × 8 m de planta y 6 m de alto");
    expect(resets).toBe(0);
    fireEvent.click(continuar());
    expect(push).toHaveBeenCalledWith("/review");
  });

  it("eligiendo otra", async () => {
    elegirUnidad.mockResolvedValueOnce({ file_id: "f1", preview_obj: "", topology: modelo({ ...ELEGIDA, unidad: "in", largoM: 30.48 }, 2.54) });
    const tarjeta = await revisar(/^30 m/);
    expect(tarjeta).toHaveTextContent("El edificio mide 30,5 × 20,3 m de planta");
  });
});

it("si falla al cambiar la medida, el error se ve también con el modelo cargado", async () => {
  elegirUnidad.mockRejectedValueOnce(new Error("No se pudo conectar al servidor."));
  render(<Pantalla cargado={modelo()} />);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^30 m/ })); });
  expect(screen.getByRole("alert")).toHaveTextContent("No se pudo conectar al servidor.");
  expect(screen.getByTestId("tamano-del-edificio")).toBeInTheDocument();
});

describe("Barra de abajo", () => {
  it("un solo botón que brilla: el de seguir", () => {
    pathname = "/nesting";
    useUIStore.setState({ flowNav: { onNext: () => {}, nextLabel: "Generar y descargar", secondaryLabel: "Editar planchas", onSecondary: () => {} } });
    const { container } = render(<FlowBottomBar />);
    const brillan = [...container.querySelectorAll(".e2d-btn-neon")];
    expect(brillan.map((b) => b.textContent)).toEqual(["Generar y descargar"]);
    const segunda = screen.getByRole("button", { name: "Editar planchas" });
    expect(segunda).not.toHaveAttribute("data-tono");
    expect(segunda.className).not.toMatch(/primary|secondary|accent/);
  });

  it("E8: no hay cómo esconder el botón principal, tampoco si había quedado escondido de antes", async () => {
    localStorage.setItem("e2dFlowBarCollapsed", "1");
    vi.resetModules();
    const { useUIStore: tienda } = await import("@/stores/uiStore");
    expect(tienda.getState().flowBarCollapsed).toBe(false);
    for (const ruta of ["/review", "/nesting"]) {
      cleanup();
      pathname = ruta;
      useUIStore.setState({ flowNav: { onNext: () => {}, nextLabel: "Generar y descargar" } });
      render(<CameraNavigationProvider><FlowBottomBar /></CameraNavigationProvider>);
      expect(screen.queryByRole("button", { name: /(Ocultar|Mostrar) barra/ })).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Generar y descargar" })).toBeInTheDocument();
    }
  });
});

describe("Costuras con la revisión", () => {
  it("«Cambiar la medida» desde la revisión abre la pregunta sola, una vez", () => {
    sessionStorage.setItem("e2d-abrir-tamano", "1");
    const { unmount } = render(<Pantalla cargado={modelo(ELEGIDA)} />);
    expect(screen.getByTestId("tamano-del-edificio")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Dejarlo como está" }));
    expect(screen.queryByTestId("tamano-del-edificio")).toBeNull();
    unmount();
    render(<Pantalla cargado={modelo(ELEGIDA)} />);
    expect(screen.queryByTestId("tamano-del-edificio")).toBeNull();
  });

  it("si el modelo se perdió al recargar, lo dice arriba de todo", () => {
    render(<Pantalla extra={{ modeloPerdido: { nombre: "casa.obj" } }} />);
    const aviso = screen.getByRole("alert");
    expect(aviso).toHaveTextContent(/«casa\.obj» no había quedado guardado/);
    expect(antes(aviso, document.getElementById("file-input")!)).toBe(true);
    cleanup();
    // Con otro modelo ya cargado no tiene sentido.
    render(<Pantalla cargado={modelo(ELEGIDA)} extra={{ modeloPerdido: { nombre: "casa.obj" } }} />);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("si no se pudo guardar, se avisa dentro de la tarjeta del modelo cargado", () => {
    render(<Pantalla cargado={modelo(ELEGIDA)} extra={{ sinGuardar: true }} />);
    expect(within(screen.getByTestId("proyecto-cargado")).getByRole("alert")).toHaveTextContent(/no se pudo guardar en el navegador/);
  });

  it("lo de la cuenta no se repite abajo", () => {
    render(<Pantalla />);
    const pagina = () => { cleanup(); render(<CameraNavigationProvider><AppHomePage /></CameraNavigationProvider>); };
    pagina();
    expect(cuantas("No necesitás cuenta")).toBe(1);
    expect(document.body.textContent).toContain("Creá una cuenta si querés guardar tus proyectos y seguir desde otro dispositivo.");
    usePago.setState({ activo: true });
    pagina();
    expect(cuantas("No necesitás cuenta")).toBe(1);
    expect(document.body.textContent).toContain("Hace falta una cuenta para descargar los archivos de corte y para guardar tus proyectos.");
  });
});
