// Los modelos de ejemplo del inicio. Ver public/demo/README.md.

export interface Ejemplo {
  ruta: string;
  /** Nombre con el que entra al flujo (y el del .zip). */
  nombre: string;
  escala: number;
}

/** El principal: 5 plantas en L, para ver que el programa se banca algo grande. */
export const EDIFICIO: Ejemplo = { ruta: "/demo/edificio.obj", nombre: "edificio_en_L.obj", escala: 50 };

/** La casa que se cortó en láser y encajó entera en el primer armado real. No modificar el archivo. */
export const CASA: Ejemplo = { ruta: "/demo/casa.obj", nombre: "casa_moderna.obj", escala: 50 };

/** «Probar con un ejemplo» en la portada: la misma casa del recorrido. Subir la abre sola. */
export const EJEMPLO_DE_LA_PORTADA = "/home?ejemplo=casa";
