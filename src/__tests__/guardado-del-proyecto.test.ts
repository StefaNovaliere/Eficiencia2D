import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CLAVE_MODELO,
  CLAVE_SESION,
  crearGuardado,
  textoModeloPerdido,
  textoSinGuardar,
  type AlmacenDeSesion,
} from "@/core/guardado-del-proyecto";
import { baseDelNavegador, type BaseDeModelos } from "@/core/base-del-navegador";

/** `sessionStorage` de mentira, con el lugar que se le diga (en letras). */
function sesionDe(lugar = 5_000_000) {
  const m = new Map<string, string>();
  const almacen: AlmacenDeSesion = {
    getItem: (k) => m.get(k) ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => {
      let usado = v.length;
      for (const [otra, valor] of m) if (otra !== k) usado += valor.length;
      if (usado > lugar) throw new DOMException("lleno", "QuotaExceededError");
      m.set(k, v);
    },
  };
  return { m, almacen: () => almacen };
}

function baseQueAnda() {
  const m = new Map<string, string>();
  const base: BaseDeModelos = {
    leer: async (k) => m.get(k) ?? null,
    guardar: vi.fn(async (k, v) => void m.set(k, v)),
    borrar: async (k) => void m.delete(k),
    claves: async () => [...m.keys()],
  };
  return { m, base };
}
const falla = async () => {
  throw new DOMException("lleno", "QuotaExceededError");
};
const baseLlena: BaseDeModelos = { leer: falla, guardar: falla, borrar: falla, claves: falla };

type Liviano = { fileId: string; scale: number };
type Pesado = { phase1Result: { caras: string }; previewObj: string };
const abrir = (s: ReturnType<typeof sesionDe>, b: BaseDeModelos) => crearGuardado<Liviano, Pesado>(s.almacen, b);

const liviano = { fileId: "f1", scale: 50 };
const modelo = (letras: number): Pesado => ({ phase1Result: { caras: "x".repeat(letras) }, previewObj: "o" });
const GRANDE = 9_000_000;

afterEach(() => vi.useRealTimers());

describe("guardado del proyecto en el navegador (A2)", () => {
  it("un modelo chico va a la sesión y vuelve al recargar, sin tocar la base", async () => {
    const s = sesionDe();
    const { base } = baseQueAnda();
    const chico = modelo(400_000);
    expect(await abrir(s, base).guardar(liviano, chico)).toBe(true);
    expect(base.guardar).not.toHaveBeenCalled();
    expect(await abrir(s, base).leer()).toEqual({ estado: "completo", liviano, pesado: chico });
  });

  it("uno que no entra en la sesión va a la base y vuelve al recargar", async () => {
    const s = sesionDe();
    const { m, base } = baseQueAnda();
    const grande = modelo(GRANDE);
    expect(await abrir(s, base).guardar(liviano, grande)).toBe(true);
    expect(m.size).toBe(1);
    expect(s.m.get(CLAVE_SESION)!.length).toBeLessThan(500);
    expect(await abrir(s, base).leer()).toEqual({ estado: "completo", liviano, pesado: grande });
  });

  it("si la base está llena, no existe o no contesta, lo dice, y lo liviano queda igual", async () => {
    vi.useFakeTimers();
    const muda: BaseDeModelos = { ...baseLlena, guardar: () => new Promise(() => {}) };
    // jsdom no trae IndexedDB: `baseDelNavegador` es la que no existe.
    for (const base of [baseLlena, baseDelNavegador, muda]) {
      const s = sesionDe();
      const entro = abrir(s, base).guardar(liviano, modelo(GRANDE));
      await vi.advanceTimersByTimeAsync(10_000);
      expect(await entro).toBe(false);
      expect(JSON.parse(s.m.get(CLAVE_SESION)!)).toMatchObject(liviano);
      expect(await abrir(s, base).leer()).toEqual({ estado: "sin-modelo", liviano });
    }
  });

  it("sin base, uno mediano igual entra en la sesión", async () => {
    const s = sesionDe();
    const mediano = modelo(3_000_000);
    expect(await abrir(s, baseLlena).guardar(liviano, mediano)).toBe(true);
    expect(await abrir(s, baseLlena).leer()).toMatchObject({ estado: "completo", pesado: mediano });
  });

  it("si el modelo no le deja lugar a lo liviano, el modelo se corre", async () => {
    const chico = modelo(1000);
    const s = sesionDe(1080);
    const { m, base } = baseQueAnda();
    expect(await abrir(s, base).guardar(liviano, chico)).toBe(true);
    expect(m.size).toBe(1);
    expect(s.m.has(CLAVE_MODELO)).toBe(false);
  });

  it("con el almacén de sesión bloqueado también avisa", async () => {
    const bloqueado = () => {
      throw new DOMException("bloqueado", "SecurityError");
    };
    const { m, base } = baseQueAnda();
    const g = crearGuardado<Liviano, Pesado>(bloqueado, base);
    expect(await g.leer()).toEqual({ estado: "nada" });
    expect(await g.guardar(liviano, modelo(10))).toBe(false);
    expect(m.size).toBe(0);
    expect(() => g.borrar()).not.toThrow();
  });

  it("una corrección no vuelve a escribir la geometría, y un modelo recalculado reemplaza al anterior", async () => {
    const s = sesionDe();
    const { m, base } = baseQueAnda();
    const g = abrir(s, base);
    const grande = modelo(GRANDE);
    await g.guardar(liviano, grande);
    await g.guardar({ ...liviano, scale: 100 }, { ...grande });
    expect(base.guardar).toHaveBeenCalledTimes(1);
    const otro = modelo(GRANDE + 1);
    await g.guardar({ ...liviano, scale: 100 }, otro);
    await vi.waitFor(() => expect(m.size).toBe(1));
    expect(await abrir(s, base).leer()).toEqual({ estado: "completo", liviano: { ...liviano, scale: 100 }, pesado: otro });
  });

  it("si el modelo recalculado no entra, no deja apuntado el de antes", async () => {
    const s = sesionDe();
    const { m, base } = baseQueAnda();
    const g = abrir(s, base);
    await g.guardar(liviano, modelo(GRANDE));
    vi.mocked(base.guardar).mockImplementation(falla);
    expect(await g.guardar({ ...liviano, scale: 20 }, modelo(GRANDE + 1))).toBe(false);
    expect(m.size).toBe(0);
    expect(await abrir(s, base).leer()).toEqual({ estado: "sin-modelo", liviano: { ...liviano, scale: 20 } });
  });

  it("cerrar el proyecto borra también lo de la base, y lo que se estaba guardando no vuelve", async () => {
    const s = sesionDe();
    const { m, base } = baseQueAnda();
    await abrir(s, base).guardar(liviano, modelo(GRANDE));
    abrir(s, base).borrar(); // recién recargada: la clave sale de lo guardado
    await vi.waitFor(() => expect(m.size).toBe(0));
    expect(s.m.size).toBe(0);

    const g = abrir(s, base);
    const aMedias = g.guardar(liviano, modelo(GRANDE));
    g.borrar();
    expect(await aMedias).toBeNull();
    await vi.waitFor(() => expect(m.size).toBe(0));
    expect(s.m.size).toBe(0);
  });

  it("nunca junta las correcciones de un proyecto con el modelo de otro", async () => {
    const s = sesionDe();
    const { base } = baseQueAnda();
    await abrir(s, base).guardar(liviano, modelo(10));
    s.m.set(CLAVE_SESION, s.m.get(CLAVE_SESION)!.replace("f1", "f2"));
    expect(await abrir(s, base).leer()).toMatchObject({ estado: "sin-modelo" });
  });

  it("lee una sesión guardada por la versión anterior, con todo junto", async () => {
    const s = sesionDe();
    const viejo = modelo(10);
    s.m.set(CLAVE_SESION, JSON.stringify({ ...liviano, ...viejo }));
    expect(await abrir(s, baseLlena).leer()).toEqual({ estado: "completo", liviano, pesado: viejo });
  });

  it("algo ilegible cuenta como que no hay nada", async () => {
    const s = sesionDe();
    s.m.set(CLAVE_SESION, "{roto");
    expect(await abrir(s, baseLlena).leer()).toEqual({ estado: "nada" });
    expect(s.m.size).toBe(0);
  });

  it("borra los modelos de pestañas cerradas hace más de una semana, no los recientes", async () => {
    const { m, base } = baseQueAnda();
    const reciente = `${Date.now() - 86_400_000}-b`;
    m.set(`${Date.now() - 8 * 86_400_000}-a`, "viejo").set(reciente, "nuevo");
    await abrir(sesionDe(), base).leer();
    await vi.waitFor(() => expect([...m.keys()]).toEqual([reciente]));
  });

  it("los textos dicen qué se pierde y qué no", () => {
    expect(textoSinGuardar(false)).toMatch(/subirlo y corregirlo de nuevo/);
    expect(textoSinGuardar(true)).toMatch(/Mis proyectos guardados/);
    expect(textoModeloPerdido("casa.obj", false)).toMatch(/«casa\.obj».*correcciones hay que volver a hacerlas/);
    expect(textoModeloPerdido(null, true)).toMatch(/Mis proyectos guardados/);
  });
});
