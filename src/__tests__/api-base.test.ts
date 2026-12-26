import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const DEFAULT_LOCAL = "http://localhost:8081";
const REMOTE = "https://api.example.com";

function healthOk() {
  return { ok: true, status: 200 };
}

describe("fetchWithApiFallback", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("NEXT_PUBLIC_API_URL", REMOTE);
    delete process.env.NEXT_PUBLIC_LOCAL_API_URL;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("usa local cuando responde", async () => {
    const fetchMock = vi.fn().mockResolvedValue(healthOk());
    vi.stubGlobal("fetch", fetchMock);

    const { fetchWithApiFallback } = await import("@/services/api-base");
    const res = await fetchWithApiFallback("/api/upload", { method: "POST" });

    expect(res.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      `${DEFAULT_LOCAL}/`,
      expect.objectContaining({ method: "GET" }),
    );
    expect(fetchMock).toHaveBeenCalledWith(
      `${DEFAULT_LOCAL}/api/upload`,
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("publicada, no busca un backend en la computadora de quien visita", async () => {
    const fetchMock = vi.fn().mockResolvedValue(healthOk());
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("window", { location: { hostname: "eficiencia2d.vercel.app" } });

    const { fetchWithApiFallback } = await import("@/services/api-base");
    await fetchWithApiFallback("/api/upload", { method: "POST" });

    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual([`${REMOTE}/api/upload`]);
  });

  it("si se cortó por tardar, dice que sigue calculando y no repite el pedido", async () => {
    vi.stubGlobal("window", { location: { hostname: "www.eficiencia2d.com.ar" } });
    vi.useFakeTimers();
    const fetchMock = vi.fn().mockImplementation(async () => {
      vi.setSystemTime(Date.now() + 600_000);
      throw new TypeError("Failed to fetch"); // el 504 del nginx, sin CORS
    });
    vi.stubGlobal("fetch", fetchMock);
    const { fetchWithApiFallback, EsperaAgotadaError, esEsperaAgotada } = await import("@/services/api-base");
    const e = await fetchWithApiFallback("/api/verificacion", { method: "POST" }).catch((x) => x);
    vi.useRealTimers();
    expect(e).toBeInstanceOf(EsperaAgotadaError);
    expect(e.message).toContain("ya pasaron 10 minutos");
    expect(e.message).toContain("el servidor lo sigue calculando");
    expect(e.message).not.toContain("backend");
    expect(esEsperaAgotada(e.message)).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("si falla enseguida, sigue diciendo que no hay servidor", async () => {
    vi.stubGlobal("window", { location: { hostname: "www.eficiencia2d.com.ar" } });
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    const { fetchWithApiFallback } = await import("@/services/api-base");
    await expect(fetchWithApiFallback("/api/verificacion", { method: "POST" })).rejects.toThrow("No se pudo conectar al servidor");
  });

  it("cae al remoto si local no responde", async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValue(healthOk());

    vi.stubGlobal("fetch", fetchMock);

    const { fetchWithApiFallback } = await import("@/services/api-base");
    const res = await fetchWithApiFallback("/api/upload", { method: "POST" });

    expect(res.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      `${DEFAULT_LOCAL}/`,
      expect.objectContaining({ method: "GET" }),
    );
    expect(fetchMock).toHaveBeenCalledWith(
      `${REMOTE}/api/upload`,
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("lanza error claro si ningún backend responde", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    vi.stubGlobal("fetch", fetchMock);

    const { fetchWithApiFallback } = await import("@/services/api-base");

    await expect(fetchWithApiFallback("/api/upload")).rejects.toThrow(
      /No se pudo conectar al servidor/,
    );
  });

  it("clona FormData al reintentar tras fallo de red", async () => {
    const file = new File(["data"], "test.obj", { type: "text/plain" });
    const formData = new FormData();
    formData.append("file", file);

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(healthOk())
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(healthOk())
      .mockResolvedValueOnce(healthOk());

    vi.stubGlobal("fetch", fetchMock);

    const { fetchWithApiFallback } = await import("@/services/api-base");
    await fetchWithApiFallback("/api/upload", { method: "POST", body: formData });

    const uploadCalls = fetchMock.mock.calls.filter(
      ([url]) => String(url).endsWith("/api/upload"),
    );
    expect(uploadCalls).toHaveLength(2);
    expect(uploadCalls[1][1]?.body).toBeInstanceOf(FormData);
    expect(uploadCalls[1][1]?.body).not.toBe(formData);
  });

  it("adjunta Authorization Bearer cuando hay token JWT", async () => {
    const fetchMock = vi.fn().mockResolvedValue(healthOk());
    vi.stubGlobal("fetch", fetchMock);

    const { fetchWithApiFallback } = await import("@/services/api-base");
    await fetchWithApiFallback(
      "/api/users/me/projects",
      { method: "POST" },
      { token: "jwt-test" },
    );

    const uploadCall = fetchMock.mock.calls.find(([url]) =>
      String(url).endsWith("/api/users/me/projects"),
    );
    const headers = uploadCall?.[1]?.headers as Headers;
    expect(headers.get("Authorization")).toBe("Bearer jwt-test");
  });
});

describe("resolveApiBaseUrl", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("NEXT_PUBLIC_API_URL", REMOTE);
    delete process.env.NEXT_PUBLIC_LOCAL_API_URL;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("prioriza local cuando responde el health check", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(healthOk()));

    const { resolveApiBaseUrl } = await import("@/services/api-base");
    expect(await resolveApiBaseUrl()).toBe(DEFAULT_LOCAL);
  });
});

describe("con NEXT_PUBLIC_LOCAL_API_URL definido", () => {
  const LOCAL = "http://localhost:8195";
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_API_URL", REMOTE);
    vi.stubEnv("NEXT_PUBLIC_LOCAL_API_URL", LOCAL);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("no hace control de salud y va siempre al local", async () => {
    const fetchMock = vi.fn().mockResolvedValue(healthOk());
    vi.stubGlobal("fetch", fetchMock);
    const { fetchWithApiFallback } = await import("@/services/api-base");
    await fetchWithApiFallback("/api/upload", { method: "POST" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe(`${LOCAL}/api/upload`);
  });

  it("si el local no contesta NO cae a producción: da el error claro", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    vi.stubGlobal("fetch", fetchMock);
    const { fetchWithApiFallback } = await import("@/services/api-base");
    await expect(fetchWithApiFallback("/api/upload")).rejects.toThrow(
      /No se pudo conectar al servidor/,
    );
    for (const [url] of fetchMock.mock.calls) {
      expect(String(url).startsWith(REMOTE)).toBe(false);
    }
  });
});
