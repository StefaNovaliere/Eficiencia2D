// ============================================================================
// Guardado del proyecto en este navegador, para que recargar no lo pierda.
//
// Lo liviano (ids, escala, material, respuestas, correcciones) va SIEMPRE a
// `sessionStorage`. Lo pesado (la geometría) va donde entre: `sessionStorage` si
// es chico; si no, la base del navegador. Lo liviano dice dónde quedó lo pesado,
// y se escribe después: nunca apunta a un modelo que no terminó de guardarse.
// Si lo pesado no entra en ningún lado, `guardar` devuelve `false`: hay que avisar.
// ============================================================================

import type { BaseDeModelos } from "@/core/base-del-navegador";

export const CLAVE_SESION = "e2d_pending_session";
export const CLAVE_MODELO = "e2d_pending_model";

/** Hasta este largo el modelo va a `sessionStorage` (admite unos 5 millones): deja lugar para lo liviano. */
const TOPE_EN_SESION = 2_000_000;
/** Un navegador que no contesta cuenta como que no se pudo. */
const ESPERA_MS = 8_000;
/** Un modelo de una pestaña que ya se cerró se borra pasados estos días. */
const DIAS_GUARDADO = 7;

export type AlmacenDeSesion = Pick<Storage, "getItem" | "setItem" | "removeItem">;

type Lugar = { donde: "sesion" } | { donde: "base"; clave: string };

export type Leido<L, P> =
  | { estado: "nada" }
  | { estado: "completo"; liviano: L; pesado: P }
  /** Está lo liviano, pero el modelo no: hay que decirlo. */
  | { estado: "sin-modelo"; liviano: L };

export interface Guardado<L, P> {
  /** `true`: quedó todo guardado. `false`: si recarga, se pierde. `null`: lo reemplazó otro guardado o se cerró el proyecto. */
  guardar(liviano: L, pesado: P): Promise<boolean | null>;
  leer(): Promise<Leido<L, P>>;
  borrar(): void;
}

function conTope<T>(promesa: Promise<T>): Promise<T> {
  return new Promise((listo, fallo) => {
    const t = setTimeout(() => fallo(new Error("El navegador no contestó.")), ESPERA_MS);
    promesa.then(listo, fallo).finally(() => clearTimeout(t));
  });
}

export function crearGuardado<L extends { fileId: string }, P extends { phase1Result: unknown; previewObj: string }>(
  /** Función y no el almacén: con las cookies bloqueadas, nombrarlo ya da error. */
  sesion: () => AlmacenDeSesion,
  base: BaseDeModelos,
): Guardado<L, P> {
  /** Lo último que quedó guardado, para no volver a escribir la geometría en cada clic. */
  let ultimo: { fileId: string; pesado: P; lugar: Lugar } | null = null;
  let enCurso: Promise<unknown> | null = null;
  let turno = 0;
  /** Cambia al cerrar el proyecto: lo que estaba a medio guardar no vuelve a aparecer. */
  let epoca = 0;

  const quitar = (clave: string) => {
    try {
      sesion().removeItem(clave);
    } catch {
      /* Sin almacén no hay nada que quitar. */
    }
  };
  const quitarDeLaBase = (clave: string) => void base.borrar(clave).catch(() => {});

  const escribirLiviano = (liviano: L, modelo: Lugar | null): boolean => {
    try {
      sesion().setItem(CLAVE_SESION, JSON.stringify({ ...liviano, modelo }));
      return true;
    } catch {
      return false;
    }
  };

  const enSesion = (texto: string): Lugar | null => {
    try {
      sesion().setItem(CLAVE_MODELO, texto);
      return { donde: "sesion" };
    } catch {
      return null;
    }
  };

  const enBase = async (texto: string): Promise<Lugar | null> => {
    const clave = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    let vencido = false;
    try {
      const escritura = base.guardar(clave, texto);
      // Si termina después de vencida la espera, nadie lo va a buscar.
      escritura.then(() => vencido && quitarDeLaBase(clave)).catch(() => {});
      await conTope(escritura);
      return { donde: "base", clave };
    } catch {
      vencido = true;
      return null;
    }
  };

  const escribir = async (liviano: L, pesado: P): Promise<boolean | null> => {
    const { fileId } = liviano;
    const anterior = ultimo;
    const delMismo = anterior?.fileId === fileId;
    if (
      delMismo &&
      anterior.pesado.phase1Result === pesado.phase1Result &&
      anterior.pesado.previewObj === pesado.previewObj &&
      escribirLiviano(liviano, anterior.lugar)
    ) {
      return true;
    }
    // Sin un modelo ya guardado al que apuntar, lo liviano va primero: si lo pesado tarda o falla, eso ya está.
    if (!delMismo) escribirLiviano(liviano, null);

    let texto: string | null = null;
    try {
      texto = JSON.stringify({ fileId, ...pesado });
    } catch {
      /* Más grande que el texto más largo que admite el navegador. */
    }
    const dejarAnterior = (lugar: Lugar | null) => {
      if (anterior?.lugar.donde === "base") quitarDeLaBase(anterior.lugar.clave);
      if (lugar?.donde !== "sesion") quitar(CLAVE_MODELO);
    };

    if (texto != null) {
      const orden = texto.length <= TOPE_EN_SESION ? (["sesion", "base"] as const) : (["base", "sesion"] as const);
      const desde = epoca;
      for (const donde of orden) {
        const lugar = donde === "sesion" ? enSesion(texto) : await enBase(texto);
        if (desde !== epoca) {
          if (lugar?.donde === "base") quitarDeLaBase(lugar.clave);
          return null;
        }
        if (!lugar) continue;
        if (lugar.donde === "base") quitar(CLAVE_MODELO);
        if (escribirLiviano(liviano, lugar)) {
          dejarAnterior(lugar);
          ultimo = { fileId, pesado, lugar };
          return true;
        }
        if (lugar.donde === "base") quitarDeLaBase(lugar.clave);
        else quitar(CLAVE_MODELO);
      }
    }
    // El modelo de antes ya no corresponde a estas correcciones: no se lo deja apuntado.
    escribirLiviano(liviano, null);
    dejarAnterior(null);
    ultimo = null;
    return false;
  };

  const limpiarViejos = async (propia: string | null) => {
    const limite = Date.now() - DIAS_GUARDADO * 24 * 3600 * 1000;
    for (const clave of await base.claves()) {
      if (clave !== propia && parseInt(clave, 10) < limite) await base.borrar(clave);
    }
  };

  /** Lo liviano tal como está guardado; `null` si no hay o no se entiende. */
  const leerLiviano = (): (L & Partial<P> & { modelo?: Lugar | null }) | null => {
    try {
      const leido = JSON.parse(sesion().getItem(CLAVE_SESION) ?? "null");
      return leido?.fileId ? leido : null;
    } catch {
      return null;
    }
  };

  return {
    async guardar(liviano, pesado) {
      const mio = ++turno;
      const desde = epoca;
      while (enCurso) await enCurso;
      if (mio !== turno || desde !== epoca) return null;
      const escritura = escribir(liviano, pesado);
      enCurso = escritura;
      try {
        return await escritura;
      } finally {
        enCurso = null;
      }
    },

    async leer() {
      const leido = leerLiviano();
      if (!leido) {
        quitar(CLAVE_SESION);
        quitar(CLAVE_MODELO);
        void limpiarViejos(null).catch(() => {});
        return { estado: "nada" };
      }
      const { modelo = null, phase1Result, previewObj, ...resto } = leido;
      const liviano = resto as unknown as L;
      void limpiarViejos(modelo?.donde === "base" ? modelo.clave : null).catch(() => {});

      // Una sesión de antes de separar lo pesado trae todo junto.
      if (phase1Result) {
        return { estado: "completo", liviano, pesado: { phase1Result, previewObj: previewObj ?? "" } as P };
      }
      try {
        const texto =
          modelo?.donde === "sesion"
            ? sesion().getItem(CLAVE_MODELO)
            : modelo?.donde === "base"
              ? await conTope(base.leer(modelo.clave))
              : null;
        const m = JSON.parse(texto ?? "null");
        // El modelo tiene que ser el de estas correcciones: nunca se mezclan dos proyectos.
        if (modelo && m?.phase1Result && m.fileId === liviano.fileId) {
          const pesado = { phase1Result: m.phase1Result, previewObj: m.previewObj ?? "" } as P;
          ultimo = { fileId: liviano.fileId, pesado, lugar: modelo };
          return { estado: "completo", liviano, pesado };
        }
      } catch {
        /* No se pudo leer: es lo mismo que si no estuviera. */
      }
      return { estado: "sin-modelo", liviano };
    },

    borrar() {
      epoca++;
      const claves = new Set<string>();
      for (const lugar of [ultimo?.lugar, leerLiviano()?.modelo]) {
        if (lugar?.donde === "base") claves.add(lugar.clave);
      }
      ultimo = null;
      quitar(CLAVE_SESION);
      quitar(CLAVE_MODELO);
      claves.forEach(quitarDeLaBase);
    },
  };
}

/** Aviso mientras el modelo no se pudo guardar en este navegador. */
export function textoSinGuardar(conCuenta: boolean): string {
  return `Este modelo no se pudo guardar en el navegador. Si recargás o cerrás la página, vas a tener que ${
    conCuenta ? "abrirlo de nuevo desde «Mis proyectos guardados»." : "subirlo y corregirlo de nuevo."
  }`;
}

/** Aviso cuando se recargó la página y el modelo no estaba. No promete lo que no se puede devolver. */
export function textoModeloPerdido(nombre: string | null, conCuenta: boolean): string {
  return `Se recargó la página y ${nombre ? `«${nombre}»` : "tu modelo"} no había quedado guardado en este navegador. ${
    conCuenta
      ? "Abrilo desde «Mis proyectos guardados»: ahí están tus correcciones. Si no aparece, subilo de nuevo."
      : "Subilo de nuevo: la escala y el material siguen como los tenías, pero las correcciones hay que volver a hacerlas."
  }`;
}
