// «¿No mide eso? Cambiar la medida», desde la revisión: Subir se abre con la pregunta del
// tamaño ya abierta. Viaja por la pestaña y no por la dirección porque de la revisión se sale
// por su propio camino, que primero guarda.

const CLAVE = "e2d-abrir-tamano";

export function pedirElTamano(): void {
  try {
    sessionStorage.setItem(CLAVE, "1");
  } catch {
    /* sin almacenamiento: Subir abre igual, con su botón «Cambiar el tamaño» */
  }
}

/** ¿Se llegó a Subir para cambiar la medida? Vale una sola vez. */
export function sePidioElTamano(): boolean {
  try {
    const si = sessionStorage.getItem(CLAVE) === "1";
    sessionStorage.removeItem(CLAVE);
    return si;
  } catch {
    return false;
  }
}
