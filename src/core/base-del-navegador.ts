// Los modelos que no entran en `sessionStorage` van a la base del navegador (IndexedDB).
// Sólo guarda y devuelve texto: qué se guarda y cuándo lo decide `guardado-del-proyecto.ts`.

/** Dónde se guarda lo pesado. Cada operación falla (rechaza) si no se pudo hacer: nunca lo calla. */
export interface BaseDeModelos {
  leer(clave: string): Promise<string | null>;
  guardar(clave: string, texto: string): Promise<void>;
  borrar(clave: string): Promise<void>;
  claves(): Promise<string[]>;
}

const NOMBRE = "eficiencia2d";
const TABLA = "modelos";

function abrir(): Promise<IDBDatabase> {
  return new Promise((listo, fallo) => {
    // En algunos modos privados ni siquiera se puede nombrar.
    const pedido = window.indexedDB.open(NOMBRE, 1);
    pedido.onupgradeneeded = () => pedido.result.createObjectStore(TABLA);
    pedido.onsuccess = () => listo(pedido.result);
    pedido.onerror = () => fallo(pedido.error);
  });
}

/** Una operación, con su conexión. Se da por hecha cuando termina la transacción: recién ahí quedó escrito. */
async function hacer<T>(modo: IDBTransactionMode, operacion: (tabla: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const base = await abrir();
  try {
    return await new Promise<T>((listo, fallo) => {
      const transaccion = base.transaction(TABLA, modo);
      const pedido = operacion(transaccion.objectStore(TABLA));
      transaccion.oncomplete = () => listo(pedido.result);
      transaccion.onabort = () => fallo(transaccion.error ?? pedido.error);
      transaccion.onerror = () => fallo(transaccion.error ?? pedido.error);
    });
  } finally {
    base.close();
  }
}

export const baseDelNavegador: BaseDeModelos = {
  leer: async (clave) => {
    const texto: unknown = await hacer("readonly", (t) => t.get(clave));
    return typeof texto === "string" ? texto : null;
  },
  guardar: async (clave, texto) => void (await hacer("readwrite", (t) => t.put(texto, clave))),
  borrar: async (clave) => void (await hacer("readwrite", (t) => t.delete(clave))),
  claves: async () => (await hacer("readonly", (t) => t.getAllKeys())).map(String),
};
