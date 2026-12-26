import { VERSION_DEL_SERVIDOR } from "@/core/version-servidor";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import PaymentScreen, { type PaymentScreenProps } from "@/components/PaymentScreen";
import Precios from "@/components/Precios";
import ProbetaCard from "@/components/ProbetaCard";
import StepIndicator from "@/components/StepIndicator";
import { leerConfigDePago, PAGO_POR_DEFECTO, usePago } from "@/core/pago";
import * as api from "@/services/api";
import { cargarConfigDePago, estadoDelPago, iniciarPago } from "@/services/pago";

const respuesta = (status: number, body: unknown) =>
  ({ ok: status < 400, status, json: async () => body }) as Response;

beforeEach(() => usePago.setState({ ...PAGO_POR_DEFECTO, leida: false }));
afterEach(() => vi.restoreAllMocks());

const props = (p: Partial<PaymentScreenProps> = {}): PaymentScreenProps => ({
  conSesion: true,
  onIniciar: vi.fn(async () => null),
  onPago: vi.fn(async () => {}),
  reutilizables: [],
  onReutilizar: vi.fn(async () => {}),
  onCodigo: vi.fn(async () => {}),
  onListo: vi.fn(),
  onCancel: vi.fn(),
  onAcceptTerms: vi.fn(async () => {}),
  ...p,
});

describe("configuración del cobro", () => {
  it("está apagado si el backend no dice lo contrario", async () => {
    expect(leerConfigDePago(null).activo).toBe(false);
    expect(leerConfigDePago({ activo: "1" }).activo).toBe(false);
    vi.spyOn(api, "apiFetch").mockRejectedValue(new Error("sin red"));
    await cargarConfigDePago();
    expect(usePago.getState()).toMatchObject({ activo: false, leida: true });
  });

  it("toma del backend si se cobra y cuánto", async () => {
    vi.spyOn(api, "apiFetch").mockResolvedValue(
      respuesta(200, { activo: true, monto: 35000, moneda: "ARS", dias: 30, cambios_de_modelo: 1 }),
    );
    await cargarConfigDePago();
    expect(usePago.getState()).toEqual({
      activo: true, monto: 35000, moneda: "ARS", dias: 30, cambiosDeModelo: 1, leida: true,
    });
    render(<StepIndicator current="payment" />);
    expect(screen.getByText("Pago y descarga")).toBeTruthy();
  });
});

describe("pedidos", () => {
  const modelo = { file_id: "f", original_filename: "casa.obj" };

  it("el navegador no manda ningún monto", async () => {
    const pedido = vi.spyOn(api, "apiFetch").mockResolvedValue(respuesta(200, { pagado: false, preference_id: "p1" }));
    expect(await iniciarPago(modelo, "tok")).toBe("p1");
    expect(JSON.parse(String(pedido.mock.calls[0][1]?.body))).toEqual({
      proyecto_id: "f",
      original_filename: "casa.obj",
    });
  });

  it("lee el pago vigente y los que se pueden usar", async () => {
    vi.spyOn(api, "apiFetch").mockResolvedValue(
      respuesta(200, { pagado: null, reutilizables: [{ pago_id: "x", nombre: "casa.obj", vence: null, cambios_que_quedan: 2 }] }),
    );
    expect(await estadoDelPago(modelo, "tok")).toEqual({
      pagado: null,
      reutilizables: [{ pagoId: "x", nombre: "casa.obj", vence: null, cambiosQueQuedan: 2 }],
    });
  });

  it("un 402 al generar se distingue de cualquier otro error", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) =>
      url.endsWith("/api/version")
        ? respuesta(200, { version: VERSION_DEL_SERVIDOR })
        : respuesta(402, { detail: { code: "pago_requerido" } })));
    await expect(api.generateProjectFiles({ file_id: "f" } as never)).rejects.toBeInstanceOf(api.PagoRequeridoError);
    vi.unstubAllGlobals();
  });
});

describe("pantalla de pago", () => {
  it("sin sesión pide ingresar y no deja pagar", () => {
    render(<PaymentScreen {...props({ conSesion: false })} />);
    expect(screen.getByText("$30.000 ARS")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Ingresar" })).toBeTruthy();
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("sólo genera si el backend confirma el pago", async () => {
    const onPago = vi.fn().mockRejectedValueOnce(new Error("El monto pagado no coincide con el precio."));
    const p = props({ onPago });
    render(<PaymentScreen {...p} />);
    const volver = () =>
      window.dispatchEvent(
        new MessageEvent("message", {
          origin: window.location.origin,
          data: { type: "mp_payment_result", status: "approved", paymentId: "12" },
        }),
      );
    volver();
    expect(await screen.findByText("El monto pagado no coincide con el precio.")).toBeTruthy();
    expect(p.onListo).not.toHaveBeenCalled();
    onPago.mockResolvedValueOnce(undefined);
    volver();
    await waitFor(() => expect(p.onListo).toHaveBeenCalledOnce());
  });

  it("ofrece usar un pago vigente para el modelo corregido", async () => {
    const p = props({ reutilizables: [{ pagoId: "x", nombre: "casa.obj", vence: null, cambiosQueQuedan: 1 }] });
    render(<PaymentScreen {...p} />);
    fireEvent.click(screen.getByRole("button", { name: "Usar este pago" }));
    await waitFor(() => expect(p.onListo).toHaveBeenCalledOnce());
    expect(p.onReutilizar).toHaveBeenCalledWith("x");
  });

  it("si no se guardan los términos, no se prepara el pago", async () => {
    const p = props({ onAcceptTerms: vi.fn().mockRejectedValue(new Error("Sin conexión")) });
    render(<PaymentScreen {...p} />);
    fireEvent.click(screen.getByRole("checkbox"));
    expect(await screen.findByText("Sin conexión")).toBeTruthy();
    expect(p.onIniciar).not.toHaveBeenCalled();
  });
});

describe("precios y probeta", () => {
  it("tres opciones, sin nada por mes", () => {
    const { container } = render(<Precios />);
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual([
      "Revisar",
      "Una maqueta",
      "Estudios y facultades",
    ]);
    expect(container.textContent).toContain("$30.000");
    expect(container.textContent).not.toMatch(/\bmes\b|ilimitad/i);
  });

  it("la probeta se baja sin cuenta ni modelo, también con el cobro prendido", async () => {
    usePago.setState({ activo: true });
    const pedir = vi.spyOn(api, "fetchProbeta").mockRejectedValue(new Error("corte"));
    render(<ProbetaCard compacta />);
    fireEvent.click(screen.getByRole("button", { name: "Descargar probeta" }));
    await waitFor(() => expect(pedir).toHaveBeenCalledWith({}, undefined));
  });
});
