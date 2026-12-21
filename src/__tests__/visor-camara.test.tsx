/**
 * Visor 3D, modo Modelo: arreglos de la prueba de herramientas del 21/12
 * (V1 botones por modo, V2 clic vs arrastre, V3/V9 encuadre sobre el área
 * visible, V4 fuera de vista, V5 sensibilidad, V6 indicadores, V9 barra).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import * as THREE from "three";
import { MOUSE } from "three";
import {
  CAMERA_NAVIGATION_PRESETS,
  CAMERA_NAVIGATION_STYLES,
  CAMERA_NAVIGATION_STORAGE_KEY,
  DEFAULT_CAMERA_NAVIGATION_STYLE,
  getStoredCameraNavigationStyle,
  giraSinBotonDelMedio,
} from "@/core/camera-navigation";
import {
  UMBRAL_CLIC_PX,
  abrirMenuTrasClicDerecho,
  cajaFueraDeVista,
  camaraParaEncuadre,
  encuadreEnAreaVisible,
  esClicSinArrastre,
  factorDeZoomRueda,
  insetsDeChrome,
  puntoFueraDeVista,
  VELOCIDAD_GIRO,
} from "@/core/visor-camara";
import { hayMasALaDerecha } from "@/components/toolbar/BottomToolbar";

vi.mock("@/context/CameraNavigationContext", () => ({
  useCameraNavigation: () => ({ navigationStyle: "touchpad" }),
}));
import VisorAyudas, { AYUDA_VISOR_STORAGE_KEY } from "@/components/VisorAyudas";

describe("V1 — botones por modo de navegación", () => {
  beforeEach(() => localStorage.clear());

  it("quien entra por primera vez gira con el botón izquierdo", () => {
    expect(DEFAULT_CAMERA_NAVIGATION_STYLE).toBe("touchpad");
    expect(getStoredCameraNavigationStyle()).toBe("touchpad");
    const { mouseButtons } = CAMERA_NAVIGATION_PRESETS.touchpad.config;
    expect(mouseButtons).toEqual({ LEFT: MOUSE.ROTATE, MIDDLE: MOUSE.PAN, RIGHT: MOUSE.PAN });
    expect(CAMERA_NAVIGATION_PRESETS.touchpad.label).toBe("Estándar");
    expect(CAMERA_NAVIGATION_STYLES[0]).toBe("touchpad");
  });

  it("quien ya eligió un modo lo conserva", () => {
    localStorage.setItem(CAMERA_NAVIGATION_STORAGE_KEY, "blender");
    expect(getStoredCameraNavigationStyle()).toBe("blender");
  });

  it("en todos los modos se puede girar sin el botón del medio", () => {
    for (const st of CAMERA_NAVIGATION_STYLES) expect(giraSinBotonDelMedio(st)).toBe(true);
  });

  it("mapa de botones de cada modo", () => {
    const b = (st: keyof typeof CAMERA_NAVIGATION_PRESETS) => CAMERA_NAVIGATION_PRESETS[st].config.mouseButtons;
    expect(b("blender")).toEqual({ LEFT: null, MIDDLE: MOUSE.ROTATE, RIGHT: MOUSE.ROTATE });
    expect(b("cad")).toEqual({ LEFT: null, MIDDLE: MOUSE.PAN, RIGHT: MOUSE.ROTATE });
    expect(b("tinkercad")).toEqual({ LEFT: null, MIDDLE: MOUSE.PAN, RIGHT: MOUSE.ROTATE });
    expect(b("revit")).toEqual({ LEFT: null, MIDDLE: MOUSE.PAN, RIGHT: MOUSE.ROTATE });
  });

  it("los rótulos dicen qué botón hace qué (no 'Órbita con rueda')", () => {
    for (const st of CAMERA_NAVIGATION_STYLES) {
      const p = CAMERA_NAVIGATION_PRESETS[st];
      expect(p.summary).not.toMatch(/Órbita con rueda/);
      expect(p.summary).toMatch(/girar/);
      expect(p.summary).toMatch(/mover/);
      expect(p.ayuda.length).toBeGreaterThan(10);
    }
    expect(CAMERA_NAVIGATION_PRESETS.blender.summary).toMatch(/Rueda apretada/);
  });
});

describe("V2 — un arrastre no selecciona", () => {
  it("clic sin movimiento elige; arrastre no", () => {
    const a = { x: 100, y: 100 };
    expect(esClicSinArrastre(a, { x: 102, y: 101 })).toBe(true);
    expect(esClicSinArrastre(a, { x: 100 + UMBRAL_CLIC_PX.mouse + 1, y: 100 })).toBe(false);
    expect(esClicSinArrastre(a, { x: 140, y: 100 })).toBe(false);
    expect(esClicSinArrastre(null, a)).toBe(false);
  });

  it("con el dedo el umbral es más generoso", () => {
    const a = { x: 0, y: 0 };
    expect(esClicSinArrastre(a, { x: 8, y: 0 }, "touch")).toBe(true);
    expect(esClicSinArrastre(a, { x: 8, y: 0 }, "mouse")).toBe(false);
    expect(esClicSinArrastre(a, { x: 30, y: 0 }, "touch")).toBe(false);
  });

  it("el menú del clic derecho no se abre después de arrastrar", () => {
    expect(abrirMenuTrasClicDerecho({ x: 5, y: 5 }, { x: 6, y: 5 })).toBe(true);
    expect(abrirMenuTrasClicDerecho({ x: 5, y: 5 }, { x: 80, y: 5 })).toBe(false);
  });
});

describe("V5 — sensibilidad", () => {
  it("un paso de rueda acerca ~12 % y el opuesto aleja lo mismo", () => {
    expect(factorDeZoomRueda(-100)).toBeCloseTo(0.88, 5);
    expect(factorDeZoomRueda(100)).toBeCloseTo(1 / 0.88, 5);
    expect(factorDeZoomRueda(0)).toBe(1);
  });

  it("el touchpad (pasitos chicos) va suave; cada evento está acotado", () => {
    expect(factorDeZoomRueda(-4)).toBeGreaterThan(0.99);
    expect(factorDeZoomRueda(-5000)).toBeCloseTo(0.88 ** 2, 5);
  });

  it("Firefox manda líneas: 3 líneas ≈ un paso", () => {
    expect(factorDeZoomRueda(-3, 1)).toBeCloseTo(0.88 ** 0.99, 3);
  });

  it("girar es menos nervioso: 180 px en 800 px ≈ 45°", () => {
    const grados = ((2 * Math.PI * 180) / 800) * VELOCIDAD_GIRO * (180 / Math.PI);
    expect(grados).toBeGreaterThan(35);
    expect(grados).toBeLessThan(55);
  });
});

describe("V3 / V9 — encuadre sobre el área visible", () => {
  it("en un celular en vertical hace falta alejarse más (manda el ancho)", () => {
    const horizontal = encuadreEnAreaVisible({ radio: 10, fovDeg: 50, ancho: 1200, alto: 800 });
    const vertical = encuadreEnAreaVisible({ radio: 10, fovDeg: 50, ancho: 390, alto: 700 });
    expect(vertical.distancia).toBeGreaterThan(horizontal.distancia * 1.5);
  });

  it("la esfera entra entera en el cuadro en vertical", () => {
    const enc = encuadreEnAreaVisible({ radio: 10, fovDeg: 50, ancho: 390, alto: 700 });
    const cam = new THREE.PerspectiveCamera(50, 390 / 700, 0.1, 1e4);
    const { posicion, pivote } = camaraParaEncuadre(new THREE.Vector3(), new THREE.Vector3(1, 0.6, 1), enc, 50, 700);
    cam.position.copy(posicion);
    cam.lookAt(pivote);
    cam.updateMatrixWorld();
    // Los puntos de la esfera a los costados de la vista quedan dentro del cuadro.
    const derecha = new THREE.Vector3(1, 0, -1).normalize().multiplyScalar(10);
    for (const p of [derecha, derecha.clone().negate()]) {
      const ndc = p.clone().project(cam);
      expect(Math.abs(ndc.x)).toBeLessThan(1);
    }
  });

  it("la barra de arriba corre el centro del modelo hacia abajo", () => {
    const canvas = { left: 0, top: 0, right: 1000, bottom: 800 };
    const barra = { left: 16, top: 16, right: 984, bottom: 96 };
    const boton = { left: 900, top: 600, right: 980, bottom: 640 };
    const ins = insetsDeChrome(canvas, [barra, boton]);
    expect(ins).toEqual({ top: 96, right: 0, bottom: 0, left: 0 });
    const enc = encuadreEnAreaVisible({ radio: 5, fovDeg: 50, ancho: 1000, alto: 800, insets: ins });
    expect(enc.corrimientoPx).toEqual({ x: 0, y: 48 });
    const sin = encuadreEnAreaVisible({ radio: 5, fovDeg: 50, ancho: 1000, alto: 800 });
    expect(enc.distancia).toBeGreaterThan(sin.distancia);

    const cam = new THREE.PerspectiveCamera(50, 1000 / 800, 0.1, 1e4);
    const { posicion, pivote } = camaraParaEncuadre(new THREE.Vector3(), new THREE.Vector3(0, 0, 1), enc, 50, 800);
    cam.position.copy(posicion);
    cam.lookAt(pivote);
    cam.updateMatrixWorld();
    const ndc = new THREE.Vector3().project(cam);
    const yPx = ((-ndc.y + 1) / 2) * 800;
    expect(yPx).toBeCloseTo(400 + 48, 0);
  });

  it("un panel que tapa un costado corre el centro hacia el otro lado", () => {
    const canvas = { left: 0, top: 0, right: 1000, bottom: 800 };
    const panel = { left: 0, top: 0, right: 300, bottom: 800 };
    expect(insetsDeChrome(canvas, [panel]).left).toBe(300);
  });

  it("un punto detrás de la cámara o fuera del cuadro está fuera de vista", () => {
    const cam = new THREE.PerspectiveCamera(50, 1, 0.1, 1000);
    cam.position.set(0, 0, 10);
    cam.lookAt(0, 0, 0);
    expect(puntoFueraDeVista(cam, new THREE.Vector3(0, 0, 0))).toBe(false);
    expect(puntoFueraDeVista(cam, new THREE.Vector3(0, 0, 20))).toBe(true);
    expect(puntoFueraDeVista(cam, new THREE.Vector3(50, 0, 0))).toBe(true);
  });
});

describe("V4 — el modelo fuera de la vista", () => {
  it("avisa sólo si no asoma nada de la caja", () => {
    const cam = new THREE.PerspectiveCamera(50, 1, 0.1, 1000);
    cam.position.set(0, 0, 10);
    cam.lookAt(0, 0, 0);
    const min = { x: -1, y: -1, z: -1 };
    const max = { x: 1, y: 1, z: 1 };
    expect(cajaFueraDeVista(cam, min, max)).toBe(false);
    cam.position.set(100, 0, 10);
    cam.lookAt(100, 0, 0);
    expect(cajaFueraDeVista(cam, min, max)).toBe(true);
  });
});

describe("VisorAyudas (V1 ayuda, V4 Ver todo, V6 indicadores)", () => {
  beforeEach(() => localStorage.clear());
  afterEach(cleanup);

  it("Ver todo siempre visible; aviso de fuera de vista con su botón", () => {
    const verTodo = vi.fn();
    const { rerender } = render(<VisorAyudas onVerTodo={verTodo} fueraDeVista={false} activos={[]} />);
    fireEvent.click(screen.getByRole("button", { name: /Ver todo/ }));
    expect(verTodo).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/quedó fuera de la vista/)).toBeNull();
    rerender(<VisorAyudas onVerTodo={verTodo} fueraDeVista activos={[]} />);
    expect(screen.getByText(/quedó fuera de la vista/)).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /Ver todo/ })).toHaveLength(2);
  });

  it("muestra lo que está prendido y lo apaga de un clic", () => {
    const apagar = vi.fn();
    render(
      <VisorAyudas
        onVerTodo={() => {}}
        fueraDeVista={false}
        activos={[{ id: "xray", label: "Rayos X", onApagar: apagar }]}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Apagar Rayos X" }));
    expect(apagar).toHaveBeenCalled();
  });

  it("la ayuda de la primera vez se descarta y no vuelve", () => {
    const { unmount } = render(<VisorAyudas onVerTodo={() => {}} fueraDeVista={false} activos={[]} />);
    expect(screen.getByText(/Arrastrá para girar/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Cerrar la ayuda/ }));
    expect(screen.queryByText(/Arrastrá para girar/)).toBeNull();
    expect(localStorage.getItem(AYUDA_VISOR_STORAGE_KEY)).toBe("1");
    unmount();
    render(<VisorAyudas onVerTodo={() => {}} fueraDeVista={false} activos={[]} />);
    expect(screen.queryByText(/Arrastrá para girar/)).toBeNull();
  });
});

describe("V9 — la barra muestra que desliza", () => {
  it("sólo si queda algo escondido a la derecha", () => {
    expect(hayMasALaDerecha(0, 300, 600)).toBe(true);
    expect(hayMasALaDerecha(300, 300, 600)).toBe(false);
    expect(hayMasALaDerecha(0, 600, 600)).toBe(false);
  });
});
