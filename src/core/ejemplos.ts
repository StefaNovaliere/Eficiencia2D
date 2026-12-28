// Los modelos de ejemplo del inicio. Ver public/demo/README.md.

export interface Ejemplo {
  ruta: string;
  /** Nombre con el que entra al flujo (y el del .zip). */
  nombre: string;
  /** Cómo se ofrece. */
  titulo: string;
  detalle: string;
  escala: number;
}

/** 5 plantas en L, para ver que el programa se banca algo grande. Nunca se cortó de verdad: no decir que sí. */
export const EDIFICIO: Ejemplo = { ruta: "/demo/edificio.obj", nombre: "edificio_en_L.obj", titulo: "Edificio de cinco plantas", detalle: "para ver uno grande", escala: 50 };

/** La casa que se cortó en láser y encajó entera en el primer armado real. No modificar el archivo. */
export const CASA: Ejemplo = { ruta: "/demo/casa.obj", nombre: "casa_moderna.obj", titulo: "Casa chica", detalle: "ya la cortamos en láser y encajó", escala: 50 };

/** En el orden en que se ofrecen: primero la chica. */
export const EJEMPLOS: readonly Ejemplo[] = [CASA, EDIFICIO];
