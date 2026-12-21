import { readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import EncuentrosAMano from "@/components/EncuentrosAMano";

afterEach(cleanup);

it("sin nada elegido a mano no se muestra", () => {
  const { container } = render(<EncuentrosAMano cantidad={0} onVolver={() => {}} />);
  expect(container.innerHTML).toBe("");
});

it("avisa lo elegido a mano y deja volver a lo automático", () => {
  const onVolver = vi.fn();
  render(<EncuentrosAMano cantidad={3} onVolver={onVolver} />);
  screen.getByText(/En 3 encuentros está elegido a mano/);
  fireEvent.click(screen.getByRole("button", { name: "Volver a lo automático" }));
  expect(onVolver).toHaveBeenCalledTimes(1);
});

it("Modelo no vuelve a preguntar qué pared se acorta", () => {
  const codigo = readFileSync("src/components/ReviewScreen.tsx", "utf8");
  expect(codigo).not.toMatch(/Cuál se acorta|Acortar las otras/);
});
