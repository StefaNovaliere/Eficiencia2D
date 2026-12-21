import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import GroupList from "@/components/GroupList";
import { nombreVisible, type GeometryGroup } from "@/core/group-classifier";

// §7.7 (21/12): el backend manda `groups[].etiqueta_visible` ("Pared - Sur #2")
// para mostrar; `label` ("Pared Vertical - Sur #2") sigue siendo el identificador.

afterEach(cleanup);

const grupo = (id: number, label: string, etiquetaVisible?: string): GeometryGroup => ({
  id,
  label,
  etiquetaVisible,
  category: "wall",
  faceIndices: [0],
  totalArea: 1,
  centroid: { x: 0, y: 0, z: 0 },
  orientation: "Sur",
  representativeNormal: { x: 0, y: 0, z: 1 },
});

describe("etiqueta_visible (§7.7)", () => {
  it("se muestra la visible; sin ella (backend anterior), el label", () => {
    expect(nombreVisible(grupo(1, "Pared Vertical - Sur #2", "Pared - Sur #2"))).toBe("Pared - Sur #2");
    expect(nombreVisible(grupo(1, "Pared Vertical - Sur #2"))).toBe("Pared Vertical - Sur #2");
    expect(nombreVisible(grupo(1, "Pared Vertical - Sur #2", "  "))).toBe("Pared Vertical - Sur #2");
    expect(nombreVisible(null)).toBe("");
  });

  it("la lista de capas muestra el nombre visible", () => {
    const f = vi.fn();
    render(
      <GroupList
        groups={[grupo(2, "Pared Vertical - Sur #2", "Pared - Sur #2"), grupo(3, "Piso Horizontal #1", "Losa #1")]}
        selectedGroupIds={new Set()}
        hiddenGroupIds={new Set()}
        categoryOverrides={new Map()}
        visibleCategories={new Set(["wall", "floor", "discard"])}
        onSelectGroup={f}
        onToggleGroup={f}
        onHideGroup={f}
        onShowGroup={f}
        onShowAllHidden={f}
        onChangeCategory={f}
      />,
    );
    expect(screen.getAllByText("Pared - Sur #2").length).toBeGreaterThan(0);
    expect(screen.queryByText("Pared Vertical - Sur #2")).toBeNull();
  });
});
