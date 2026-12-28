import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import DemoButton from "@/components/DemoButton";
import { CASA, EDIFICIO } from "@/core/ejemplos";

const leer = (ruta: string) => readFileSync(`public${ruta}`, "utf8");

describe("modelos de ejemplo", () => {
  it("existen los dos y son .obj con caras", () => {
    for (const e of [EDIFICIO, CASA]) expect(leer(e.ruta)).toMatch(/^f /m);
  });

  it("la casa es la que se cortó en láser: el archivo no cambia", () => {
    expect(createHash("sha256").update(leer(CASA.ruta)).digest("hex")).toBe("d43bf5ccf07b2eb682d4553debf8326c190b640b0201cee10e4a8ac2075cfda7");
  });

  it("cada opción abre lo suyo", () => {
    const edificio = vi.fn();
    const casa = vi.fn();
    render(<DemoButton onElegir={(e) => (e === CASA ? casa() : edificio())} />);
    fireEvent.click(screen.getByRole("button", { name: /Edificio de cinco plantas/ }));
    expect([edificio.mock.calls.length, casa.mock.calls.length]).toEqual([1, 0]);
    fireEvent.click(screen.getByRole("button", { name: /Casa chica/ }));
    expect(casa).toHaveBeenCalledOnce();
  });
});
