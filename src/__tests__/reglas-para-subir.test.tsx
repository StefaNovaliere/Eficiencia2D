import { afterEach, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { ReglasParaSubir } from "@/components/PreguntaProgramaOrigen";

afterEach(cleanup);

it("las tres reglas están a la vista, en orden y sin pedir que rehagan el modelo", () => {
  render(<ReglasParaSubir />);
  const items = screen.getAllByRole("listitem").map((li) => li.textContent);
  expect(items).toHaveLength(3);
  expect(items[0]).toMatch(/página que convierte/);
  expect(items[1]).toMatch(/terreno, árboles, autos/);
  expect(items[2]).toMatch(/Export Two-Sided Faces/);
  // Las dos maquetas ya cortadas estaban trianguladas: no es una regla.
  expect(items.join(" ")).not.toMatch(/triang/i);
});
