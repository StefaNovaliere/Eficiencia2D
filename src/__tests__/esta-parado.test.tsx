import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import EstaParado from "@/components/EstaParado";
import { usePreguntaDelEje } from "@/core/use-pregunta-del-eje";

afterEach(cleanup);
beforeEach(() => window.localStorage.clear());

describe("¿Está parado? (contrato §7.18)", () => {
  it("pregunta con las dos salidas y girar no cuenta como contestar", () => {
    const onSi = vi.fn();
    const onGirar = vi.fn();
    render(<EstaParado ocupado={false} onSi={onSi} onGirar={onGirar} />);
    fireEvent.click(screen.getByRole("button", { name: "No, giralo" }));
    expect(onGirar).toHaveBeenCalledTimes(1);
    expect(onSi).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Sí, está parado" }));
    expect(onSi).toHaveBeenCalledTimes(1);
  });

  it("si quiere seguir sin contestar, dice por qué hace falta", () => {
    render(<EstaParado ocupado={false} insistir onSi={() => {}} onGirar={() => {}} />);
    expect(screen.getByRole("alert").textContent).toMatch(/todas las piezas salen mal/);
  });

  it("sigue preguntando después de girar, hasta el sí, y no vuelve a preguntar por ese archivo", () => {
    const h = renderHook(({ d }) => usePreguntaDelEje("f1", d), { initialProps: { d: true as boolean | undefined } });
    expect(h.result.current.preguntar).toBe(true);
    h.rerender({ d: false });
    expect(h.result.current.preguntar).toBe(true);
    act(() => h.result.current.confirmar());
    expect(h.result.current.preguntar).toBe(false);
    h.unmount();
    expect(renderHook(() => usePreguntaDelEje("f1", true)).result.current.preguntar).toBe(false);
    expect(renderHook(() => usePreguntaDelEje("f2", true)).result.current.preguntar).toBe(true);
  });

  it("sin duda, o con un backend anterior, no pregunta", () => {
    expect(renderHook(() => usePreguntaDelEje("f3", false)).result.current.preguntar).toBe(false);
    expect(renderHook(() => usePreguntaDelEje("f3", undefined)).result.current.preguntar).toBe(false);
  });
});
