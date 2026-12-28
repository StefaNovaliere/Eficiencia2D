/**
 * Textos de las herramientas del modo Modelo: qué hacer al activarlas y qué pasó
 * (o por qué no pasó nada) al usarlas. Una sola fuente para la barra, el buscador
 * (Ctrl K) y los atajos de teclado, así dicen lo mismo.
 */

export type HerramientaActiva =
  | "cursor"
  | "box"
  | "cut"
  | "measure"
  | "markLine"
  | "rib"
  | "angle";

/** Para cuando el archivo se leyó con la vertical equivocada. */
export const TEXTO_GIRAR_EDIFICIO = "Girar el edificio: está acostado o de punta";

export const TEXTO_NO_SE_DIVIDE =
  "Dividir: elegí una pieza que hayas formado con Unir (las paredes del modelo no se dividen acá).";

/** "2 piezas pasan a Piso", "1 pieza se descarta (no se corta)". */
export function avisoReclasificar(n: number, plantilla: string): string {
  const plural = n === 1 ? "" : "n";
  const quien = n === 1 ? "1 pieza" : `${n} piezas`;
  return `${quien} ${plantilla.replaceAll("{n}", plural)}. Ctrl+Z lo deshace.`;
}

/** Lo elegido en Modelo son partes del modelo; sólo son «piezas» si todas tienen su código (`conCodigo`). */
const partesOPiezas = (n: number, conCodigo: number) =>
  `${n} ${conCodigo === n ? (n === 1 ? "pieza" : "piezas") : n === 1 ? "parte del modelo" : "partes del modelo"}`;

/** Al sacar o recuperar lo elegido en Modelo: qué pasó y cómo se vuelve atrás. */
export const avisoSacadas = (n: number, conCodigo = 0) =>
  n === 1
    ? `${partesOPiezas(n, conCodigo)} salió de la maqueta: no se corta. La podés recuperar cuando quieras.`
    : `${partesOPiezas(n, conCodigo)} salieron de la maqueta: no se cortan. Las podés recuperar cuando quieras.`;
export const avisoRecuperadas = (n: number, conCodigo = 0) =>
  `${partesOPiezas(n, conCodigo)} ${n === 1 ? "vuelve" : "vuelven"} a cortarse.`;

/** Resultado de la selección por área. */
export function avisoSeleccionArea(n: number, descartadasAfuera = 0): string {
  if (n === 0) return "No había piezas dentro del recuadro: probá arrastrar sobre el modelo.";
  const base = n === 1 ? "1 pieza seleccionada" : `${n} piezas seleccionadas`;
  if (descartadasAfuera <= 0) return `${base}.`;
  const d = descartadasAfuera;
  return `${base} (no se tomaron ${d} descartada${d === 1 ? "" : "s"}).`;
}

/**
 * Línea de instrucciones que se muestra sobre el visor mientras la herramienta
 * está activa. `tactil`: sin mouse (no hay "pasar por encima").
 */
export function instruccionHerramienta(
  tool: HerramientaActiva,
  opciones: {
    tactil?: boolean;
    medirForma?: "line" | "rect";
    marcaForma?: "straight" | "freehand" | "rect" | "circle";
    corteForma?: "rect" | "circle" | "line";
    medirPrimerPunto?: boolean;
    cortePendiente?: boolean;
    anguloModo?: "line" | "panels";
  } = {},
): string | null {
  const t = textoHerramienta(tool, opciones);
  // Con el dedo no hay Esc: para salir está el botón "Salir" de la misma línea.
  return t && opciones.tactil ? t.replace(/ Esc para salir\.$/, "").replace(" Esc lo descarta.", "") : t;
}

function textoHerramienta(
  tool: HerramientaActiva,
  opciones: Parameters<typeof instruccionHerramienta>[1] & object,
): string | null {
  const tocá = opciones.tactil ? "Tocá" : "Hacé clic en";
  switch (tool) {
    case "cursor":
      return null;
    case "box":
      return opciones.tactil
        ? "Arrastrá el dedo para dibujar un recuadro: se eligen las piezas que queden adentro."
        : "Arrastrá para dibujar un recuadro: se eligen las piezas que queden adentro. Esc para salir.";
    case "measure": {
      const area = opciones.medirForma === "rect";
      if (opciones.medirPrimerPunto) {
        return area
          ? `${tocá} la esquina opuesta del rectángulo para ver el área.`
          : `${tocá} el segundo punto para ver la distancia.`;
      }
      return area
        ? `${tocá} una esquina del rectángulo en una pared o piso (o arrastrá). Esc para salir.`
        : `${tocá} dos puntos del modelo para medir la distancia (o arrastrá). Esc para salir.`;
    }
    case "cut":
      if (opciones.cortePendiente) {
        return "Ajustá las medidas en el panel y tocá «Aplicar el corte», o volvé a hacer clic en el recuadro naranja. Esc lo descarta.";
      }
      return opciones.corteForma === "line"
        ? `Elegí una pared. ${tocá} el inicio y arrastrá hasta el final del corte.`
        : `Elegí una pared y arrastrá sobre ella el ${opciones.corteForma === "circle" ? "círculo" : "rectángulo"} a quitar. Ves la vista previa antes de aplicar.`;
    case "markLine":
      return opciones.marcaForma === "freehand"
        ? "Elegí una pared y dibujá arrastrando: la línea se graba en rojo (no corta). Esc para salir."
        : "Elegí una pared y arrastrá sobre ella: la marca se graba en rojo (no corta). Esc para salir.";
    case "rib":
      return "Acercá el mouse a la junta entre una pared y un piso (se ve mejor con Rayos X) y hacé clic para colocar el nervio. Esc para salir.";
    case "angle":
      return opciones.anguloModo === "panels"
        ? `${tocá} dos piezas para ver el ángulo entre ellas. Esc para salir.`
        : `${tocá} tres puntos (el del medio es el vértice) para medir un ángulo. Esc para salir.`;
  }
}
