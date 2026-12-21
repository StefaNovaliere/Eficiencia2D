/**
 * Textos de espera: cuánto lleva y qué tan largo puede ser, según el tamaño del modelo.
 *
 * El backend NO manda progreso, así que acá no hay porcentajes ni etapas inventadas:
 * sólo el tiempo transcurrido (medido en el navegador) y una frase orientativa por
 * tamaño. Las referencias salen de medir el backend local (21/12):
 *   - subir y procesar: 31 KB / 750 superficies ≈ 1 s; 0,5 MB / 9.500 ≈ 11 s;
 *     1 MB / 16.000 ≈ 21 s (más la carga de la pantalla siguiente);
 *   - instructivo: de unos segundos a ~1,5 min; planchas y descarga: hasta ~1,5 min.
 * Segunda ronda (21/12): armar las planchas de una casa chica tarda ~35 s, y más en
 * modelos grandes: "unos segundos" no corresponde (ver `FRASES_PLANCHAS`).
 */

export type TamanoModelo = "chico" | "mediano" | "grande";

export interface MedidaDelModelo {
  /** Peso del archivo, si todavía no se procesó. */
  bytes?: number | null;
  /** Superficies (caras) del modelo, si ya se procesó. Manda sobre `bytes`. */
  superficies?: number | null;
}

/** Hasta acá es chico / mediano; por encima, grande. */
const UMBRAL_SUPERFICIES = { chico: 3000, mediano: 12000 } as const;
const UMBRAL_BYTES = { chico: 200_000, mediano: 800_000 } as const;

export function tamanoDelModelo(m: MedidaDelModelo | null | undefined): TamanoModelo | null {
  if (!m) return null;
  if (typeof m.superficies === "number" && m.superficies > 0) {
    if (m.superficies <= UMBRAL_SUPERFICIES.chico) return "chico";
    if (m.superficies <= UMBRAL_SUPERFICIES.mediano) return "mediano";
    return "grande";
  }
  if (typeof m.bytes === "number" && m.bytes > 0) {
    if (m.bytes <= UMBRAL_BYTES.chico) return "chico";
    if (m.bytes <= UMBRAL_BYTES.mediano) return "mediano";
    return "grande";
  }
  return null;
}

/** Frases por omisión. Cada pantalla puede pasar las suyas. */
export const FRASES_POR_TAMANO: Record<TamanoModelo, string> = {
  chico: "Con un modelo chico como este suele tardar unos segundos.",
  mediano: "Con un modelo de este tamaño puede tardar alrededor de un minuto.",
  grande: "Con modelos grandes como este puede tardar un par de minutos.",
};

/** Armar las planchas (acomodar las piezas y volver a medir el armado). */
export const FRASES_PLANCHAS: Record<TamanoModelo, string> = {
  chico: "Suele tardar entre medio minuto y un minuto.",
  mediano: "Con un modelo de este tamaño suele tardar entre medio minuto y un par de minutos.",
  grande: "Con modelos grandes como este puede tardar varios minutos.",
};

/** Calcular el instructivo de armado (medir cada unión). */
export const FRASES_INSTRUCTIVO: Record<TamanoModelo, string> = {
  chico: "Con un modelo chico suele tardar menos de un minuto.",
  mediano: "Con un modelo de este tamaño suele tardar entre medio minuto y un par de minutos.",
  grande: "Con modelos grandes como este puede tardar varios minutos.",
};

/** Esperas largas (planchas, instructivo): el aviso de demora llega más tarde. */
export const SEGUNDOS_DEMORA_LARGA: Record<TamanoModelo | "desconocido", number> = {
  chico: 120,
  mediano: 240,
  grande: 480,
  desconocido: 300,
};

const FRASE_SIN_TAMANO = "Puede tardar desde unos segundos hasta un par de minutos, según el modelo.";

/** A partir de cuántos segundos se avisa que está tardando más de lo habitual. */
export const SEGUNDOS_DEMORA: Record<TamanoModelo | "desconocido", number> = {
  chico: 45,
  mediano: 120,
  grande: 240,
  desconocido: 180,
};

export const FRASE_DEMORA =
  "Está tardando más de lo habitual, pero sigue trabajando. No cierres esta pestaña.";

export function fraseOrientativa(
  tamano: TamanoModelo | null,
  segundos: number,
  frases?: Partial<Record<TamanoModelo, string>>,
  demora: Record<TamanoModelo | "desconocido", number> = SEGUNDOS_DEMORA,
): string {
  const limite = demora[tamano ?? "desconocido"];
  if (segundos >= limite) return FRASE_DEMORA;
  if (!tamano) return FRASE_SIN_TAMANO;
  return frases?.[tamano] ?? FRASES_POR_TAMANO[tamano];
}

/** "8 s", "1 min 05 s". */
export function formatearTranscurrido(segundos: number): string {
  const s = Math.max(0, Math.floor(segundos));
  if (s < 60) return `${s} s`;
  const min = Math.floor(s / 60);
  const resto = s % 60;
  return `${min} min ${String(resto).padStart(2, "0")} s`;
}

/**
 * Peso legible, en unidades decimales como el explorador de archivos: "31 KB",
 * "569 KB", "1,0 MB". Por debajo de 1 MB, en KB (antes, un archivo de 31 KB decía "0.0 MB").
 */
export function formatearPeso(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "";
  if (bytes < 1000) return `${Math.round(bytes)} B`;
  if (bytes < 1_000_000) return `${Math.max(1, Math.round(bytes / 1000))} KB`;
  const mb = bytes / 1_000_000;
  const decimales = mb < 10 ? 1 : 0;
  return `${mb.toLocaleString("es-AR", { maximumFractionDigits: decimales, minimumFractionDigits: decimales })} MB`;
}
