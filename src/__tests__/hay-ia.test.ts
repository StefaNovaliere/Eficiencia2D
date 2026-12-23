import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useHayIA } from "@/hooks/useHayIA";

afterEach(() => vi.unstubAllGlobals());
const responde = (status: number, cuerpo: unknown) => new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } });
const PRENDIDA = { activa: true, requiere_sesion: false };

describe("useHayIA", () => {
  it("si el backend no contesta la primera vez, vuelve a preguntar y el botón aparece", async () => {
    let veces = 0;
    vi.stubGlobal("fetch", vi.fn(async () => {
      veces += 1;
      if (veces === 1) return responde(503, {});
      return responde(200, PRENDIDA);
    }));
    const { result } = renderHook(() => useHayIA(null));
    expect(result.current).toBe(false);
    await waitFor(() => expect(result.current).toBe(true), { timeout: 5000 });
  }, 8000);

  it("si contesta que está apagada, no insiste", async () => {
    const f = vi.fn(async () => responde(200, { activa: false, requiere_sesion: true }));
    vi.stubGlobal("fetch", f);
    const { result } = renderHook(() => useHayIA(null));
    await new Promise((r) => setTimeout(r, 2600));
    expect(result.current).toBe(false);
    expect(f).toHaveBeenCalledTimes(1);
  }, 6000);
});
