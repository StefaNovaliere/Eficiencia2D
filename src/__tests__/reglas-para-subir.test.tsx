import { afterEach, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import SoloLoQueCortas from "@/components/SoloLoQueCortas";

afterEach(cleanup);

it("lo que hay que cuidar al exportar está en el cartel, sin pedir que rehagan el modelo", () => {
  render(<SoloLoQueCortas />);
  const items = within(screen.getByRole("list", { name: "Al exportar" })).getAllByRole("listitem").map((li) => li.textContent);
  expect(items).toHaveLength(2);
  expect(items[0]).toMatch(/página que convierte/);
  expect(items[1]).toMatch(/Export Two-Sided Faces/);
  // Las dos maquetas ya cortadas estaban trianguladas: no es una regla.
  expect(items.join(" ")).not.toMatch(/triang/i);
});
