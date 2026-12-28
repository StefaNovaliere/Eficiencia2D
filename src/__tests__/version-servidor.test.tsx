// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";

let ruta = "/review";
vi.mock("next/navigation", () => ({ usePathname: () => ruta, useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: null, isLoadingAuth: false, isAuthenticated: false, isAdmin: false }) }));
vi.mock("@/context/ProjectContext", () => ({ useProjectContext: () => ({ nestingData: null, setNestingData: vi.fn() }) }));
vi.mock("@/components/command/CommandPalette", () => ({ default: () => null }));
vi.mock("@/components/shell/FlowBottomBar", () => ({ default: () => <div>barra de abajo</div> }));
vi.mock("@/components/tour/Recorrido", () => ({ default: () => null }));

import AppShell from "@/components/AppShell";
import { evaluarVersion, useServidor, VERSION_DEL_SERVIDOR } from "@/core/version-servidor";
import { invalidateApiBaseUrl } from "@/services/api-base";
import { fetchProbeta, generateProjectFiles } from "@/services/api";

/** Un servidor de mentira: qué contesta a /api/version, y qué otras rutas se le pidieron. */
function servidor(version: () => Response | Promise<Response>) {
  const pedidas: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const camino = new URL(url).pathname;
    if (camino === "/api/version") return version();
    // El saludo de `resolveApiBaseUrl` ("/") no es un pedido de archivos.
    if (camino !== "/") pedidas.push(camino);
    return new Response(JSON.stringify({ zip_base64: "UEs=", activo: false }), { status: 200 });
  }));
  return pedidas;
}
const json = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status });
const VIEJO = () => json({ detail: "Not Found" }, 404);
const AL_DIA = () => json({ version: VERSION_DEL_SERVIDOR, commit: null, desde: null });

beforeEach(() => {
  ruta = "/review";
  invalidateApiBaseUrl();
  useServidor.setState({ estado: "mirando" });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("la versión del servidor", () => {
  it("un servidor viejo (404), otra versión, más nueva o sin número no coinciden", () => {
    expect(evaluarVersion(200, { version: VERSION_DEL_SERVIDOR })).toBe("coincide");
    expect(evaluarVersion(404, { detail: "Not Found" })).toBe("no-coincide");
    for (const v of [VERSION_DEL_SERVIDOR - 1, VERSION_DEL_SERVIDOR + 1, String(VERSION_DEL_SERVIDOR), null, undefined])
      expect(evaluarVersion(200, { version: v })).toBe("no-coincide");
    expect(evaluarVersion(200, null)).toBe("no-coincide");
    expect(evaluarVersion(502, null)).toBe("sin-respuesta");
  });

  it.each([
    ["viejo", VIEJO, /Estamos actualizando/],
    ["de otra versión", () => json({ version: VERSION_DEL_SERVIDOR + 1 }), /Estamos actualizando/],
    ["que se está reiniciando", () => json({}, 502), /No pudimos conectarnos/],
    ["que no contesta", () => Promise.reject(new TypeError("Failed to fetch")), /No pudimos conectarnos/],
  ])("con un servidor %s no se pide ningún archivo para cortar", async (_n, version, texto) => {
    const pedidas = servidor(version);
    await expect(generateProjectFiles({ file_id: "x" } as never)).rejects.toThrow(texto);
    await expect(fetchProbeta()).rejects.toThrow(texto);
    expect(pedidas).toEqual([]);
  });

  it("con el servidor al día se piden los archivos, y se vuelve a preguntar cada vez", async () => {
    let contesta: () => Response = AL_DIA;
    const pedidas = servidor(() => contesta());
    await generateProjectFiles({ file_id: "x" } as never);
    expect(pedidas).toEqual(["/api/generate"]);
    contesta = VIEJO;
    await expect(generateProjectFiles({ file_id: "x" } as never)).rejects.toThrow(/Estamos actualizando/);
    expect(pedidas).toEqual(["/api/generate"]);
  });

  it.each(["/home", "/review", "/nesting", "/payment"])("en %s, si no coincide, va el aviso en lugar de la pantalla", async (r) => {
    ruta = r;
    servidor(VIEJO);
    render(<AppShell><p>Arma: podés cortar</p></AppShell>);
    await screen.findByTestId("servidor-sin-actualizar");
    expect(screen.queryByText("Arma: podés cortar")).toBeNull();
    expect(screen.queryByText("barra de abajo")).toBeNull();
  });

  it("si coincide, o no se pudo saber, la pantalla sigue; en la portada ni se pregunta", async () => {
    servidor(AL_DIA);
    const { rerender } = render(<AppShell><p>pantalla</p></AppShell>);
    await waitFor(() => expect(useServidor.getState().estado).toBe("coincide"));
    expect(screen.getByText("pantalla")).toBeTruthy();
    servidor(() => json({}, 502));
    ruta = "/nesting";
    rerender(<AppShell><p>pantalla</p></AppShell>);
    await waitFor(() => expect(useServidor.getState().estado).toBe("sin-respuesta"));
    expect(screen.getByText("pantalla")).toBeTruthy();
    useServidor.setState({ estado: "no-coincide" });
    ruta = "/";
    rerender(<AppShell><p>pantalla</p></AppShell>);
    expect(await screen.findByText("pantalla")).toBeTruthy();
  });
});
