import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { consejoDePlaca, nombrePlaca } from "@/core/placa";
import { textoMaterial } from "@/core/planchas-corte";
import AvisoPlaca from "@/components/AvisoPlaca";
import { SelectorPlaca } from "@/components/SelectorPlaca";
import VerificacionPanel from "@/components/VerificacionPanel";
import { parseVerificacion } from "@/core/verificacion";
import { buildRecomputePayload, opcionesDeArmado, topologySignature } from "@/services/api";
import { restoreProjectState } from "@/services/project-state";
import bordes from "./fixtures/verificacion-bordes-prueba-app-50.json";

afterEach(cleanup);

// CONTRATO §7.11: espesor de la placa, 2 o 3 mm.
describe("espesor de la placa", () => {
  const base = {
    fileId: "f", originalFilename: "m.obj", axis: "Y" as const, minAreaM2: 1,
    merges: [], splits: [], overrides: {}, scaleDenom: 50, wallWallDecisions: {},
  };

  it("3 mm no se manda; 2 mm va en todos los pedidos", () => {
    expect(opcionesDeArmado(true, {}, 3, true)).toEqual({});
    expect(opcionesDeArmado(true, {}, 2, true)).toEqual({ espesor_placa_mm: 2 });
    expect(buildRecomputePayload({ ...base, placaMm: 3 })).not.toHaveProperty("espesor_placa_mm");
    expect(buildRecomputePayload({ ...base, placaMm: 2 }).espesor_placa_mm).toBe(2);
  });

  it("cambiar la placa vuelve a pedir la topología", () => {
    expect(topologySignature({ ...base, placaMm: 2 })).not.toBe(topologySignature({ ...base, placaMm: 3 }));
  });

  it("se guarda con el proyecto; uno viejo o con un valor raro es de 3 mm", () => {
    expect(restoreProjectState({ espesor_placa_mm: 2, vanos_abiertos: true })?.placaMm).toBe(2);
    expect(restoreProjectState({ vanos_abiertos: true })?.placaMm).toBe(3);
    expect(restoreProjectState({ espesor_placa_mm: 2.5, vanos_abiertos: true })?.placaMm).toBe(3);
  });

  it("se elige al subir, con lo que mide en el edificio", () => {
    const onChange = vi.fn();
    render(<SelectorPlaca value={3} onChange={onChange} escala={50} />);
    expect(screen.getByText("10 cm de edificio")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "MDF 2 mm" }));
    expect(onChange).toHaveBeenCalledWith(2);
  });

  it("se cambia desde la revisión y muestra la que usó el motor", () => {
    const v = parseVerificacion({ ...bordes.antes, espesor_placa_mm: 2 })!;
    const onCambiarPlaca = vi.fn();
    render(<VerificacionPanel verificacion={v} onAplicar={vi.fn()} onCambiarPlaca={onCambiarPlaca} />);
    const s = screen.getByLabelText("Espesor de la placa") as HTMLSelectElement;
    expect(s.value).toBe("2");
    fireEvent.change(s, { target: { value: "3" } });
    expect(onCambiarPlaca).toHaveBeenCalledWith(3);
  });

  it("hasta 1,5 mm es cartón gris; el material sale del espesor", () => {
    expect([3, 2, 1.5, 1].map(nombrePlaca)).toEqual(["MDF 3 mm", "MDF 2 mm", "Cartón gris 1,5 mm", "Cartón gris 1 mm"]);
    expect(textoMaterial(1.5)).toBe("Cartón gris de 1,5 mm");
    expect(restoreProjectState({ espesor_placa_mm: 1.5, vanos_abiertos: true })?.placaMm).toBe(1.5);
    expect(opcionesDeArmado(true, {}, 1, true)).toEqual({ espesor_placa_mm: 1 });
  });

  it("recomienda otra placa sólo cuando ésa no va con la escala", () => {
    expect(consejoDePlaca(3, 50)).toBeNull();
    expect(consejoDePlaca(3, 100)).toBeNull();
    expect(consejoDePlaca(1, 200)).toBeNull();
    expect(consejoDePlaca(3, 200)).toMatch(/60 cm de edificio.*Para esa escala conviene Cartón gris 1 mm/);
    expect(consejoDePlaca(1, 50)).toMatch(/5 cm de edificio.*huecos.*conviene MDF 3 mm/);
    expect(consejoDePlaca(3, 500)).toMatch(/Conviene otra escala/);
  });

  // Un servidor sin actualizar ignora el campo y contesta con 3 mm.
  it("avisa si el servidor calculó con otra placa que la elegida", () => {
    const { container, rerender } = render(<AvisoPlaca elegida={2} calculada={3} />);
    expect(screen.getByRole("alert").textContent).toMatch(/Elegiste placa de 2 mm.*para 3 mm/);
    rerender(<AvisoPlaca elegida={2} calculada={2} />);
    expect(container.textContent).toBe("");
    rerender(<AvisoPlaca elegida={3} calculada={undefined} />);
    expect(container.textContent).toBe("");
  });
});
