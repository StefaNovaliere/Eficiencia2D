import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import AvisosDeSubida from "@/components/AvisosDeSubida";
import { lanzarSiHayQueRevisar, RevisarArchivoError } from "@/services/api";

afterEach(cleanup);

describe("avisos al subir (contrato §7.20)", () => {
  it("dice qué pasa, cómo se corrige y que puede seguir", () => {
    render(
      <AvisosDeSubida
        avisos={[{ id: "caras_dobles", titulo: "Cada cara está dos veces", texto: "En SketchUp, al exportar, destildá «Export Two-Sided Faces»." }]}
      />,
    );
    const caja = screen.getByTestId("avisos-de-subida");
    expect(caja.textContent).toContain("Cada cara está dos veces");
    expect(caja.textContent).toContain("destildá");
    expect(caja.textContent).toContain("seguir con éste");
  });

  it("sin avisos, o con un backend anterior, no muestra nada", () => {
    const { container } = render(<><AvisosDeSubida avisos={[]} /><AvisosDeSubida avisos={undefined} /></>);
    expect(container.firstChild).toBeNull();
  });
});

describe("la respuesta antes de procesar", () => {
  it("se vuelve una pregunta y no un error del servidor; sin avisos, sigue de largo", () => {
    const avisos = [{ id: "muy_grande", titulo: "El archivo mide 298 m de largo. ¿Quedó el terreno?", texto: "…" }];
    expect(() => lanzarSiHayQueRevisar({ revisar_archivo: true, avisos_de_subida: avisos })).toThrow(RevisarArchivoError);
    expect(() => lanzarSiHayQueRevisar({ file_id: "x", topology: {} })).not.toThrow();
  });

  it("trae las dos posiciones cuando no está clara la vertical (§7.18); con un backend anterior, ninguna", () => {
    const posiciones = [{ eje: "Y", propuesta: true, imagen: "data:," }, { eje: "Z", propuesta: false, imagen: "data:," }];
    const leer = (d: Record<string, unknown>) => {
      try {
        lanzarSiHayQueRevisar(d);
      } catch (e) {
        return (e as RevisarArchivoError).posiciones;
      }
    };
    expect(leer({ revisar_archivo: true, avisos_de_subida: [], posiciones })).toEqual(posiciones);
    expect(leer({ revisar_archivo: true, avisos_de_subida: [] })).toEqual([]);
  });
});
