/**
 * Medidas del modelo subido, para que el usuario confirme que se leyó bien
 * (lista de arreglos B1).
 *
 * El `.obj` no guarda unidades. El backend las deduce del espesor de los muros y del
 * tamaño que da cada una, y si no está claro lo dice (`unidad.dudosa`, contrato §7.17).
 * También avisa en `warnings` con "OBJ escalado x<factor>". Las caras
 * de la topología ya vienen en METROS de edificio. La escala de la maqueta (1:50,
 * 1:100) es otra cosa y la elige el usuario.
 */

import type { Phase1Result } from "./pipeline";
import type { Face3D } from "./types";

export type UnidadDetectada = "metros" | "centimetros" | "milimetros" | "ajustada";

export interface MedidasEdificio {
  /** Lado mayor y menor de la planta, en metros. */
  planta: [number, number];
  /** Altura, en metros. */
  alto: number;
}

/**
 * Caja que envuelve el modelo, en metros. Las caras llegan SIEMPRE paradas, con la altura en Y, tenga el archivo la vertical
 * que tenga (`applied_axis` dice cuál era). Hasta el 27/12 con un archivo en Z se tomaba la Z y el alto salía mal.
 */
export function medidasDelEdificio(faces: readonly Face3D[] | null | undefined): MedidasEdificio | null {
  if (!faces || faces.length === 0) return null;
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (const f of faces) {
    for (const v of f.vertices) {
      if (v.x < minX) minX = v.x;
      if (v.x > maxX) maxX = v.x;
      if (v.y < minY) minY = v.y;
      if (v.y > maxY) maxY = v.y;
      if (v.z < minZ) minZ = v.z;
      if (v.z > maxZ) maxZ = v.z;
    }
  }
  if (!Number.isFinite(minX)) return null;
  const dx = maxX - minX, dy = maxY - minY, dz = maxZ - minZ;
  return { planta: [Math.max(dx, dz), Math.min(dx, dz)], alto: dy };
}

/** Unidad que dedujo el backend, leyendo su aviso de escalado. */
export function unidadDetectada(warnings: readonly string[] | null | undefined): UnidadDetectada {
  const aviso = (warnings ?? []).find((w) => /OBJ escalado x/i.test(w));
  if (!aviso) return "metros";
  const m = /escalado x([0-9.eE+-]+)/i.exec(aviso);
  const factor = m ? Number(m[1]) : NaN;
  if (Math.abs(factor - 0.01) < 1e-9) return "centimetros";
  if (Math.abs(factor - 0.001) < 1e-9) return "milimetros";
  return "ajustada";
}

/** "en milímetros": lo que dice el backend y, si es anterior al §7.17, su aviso de escalado. */
export function textoUnidad(p: Pick<Phase1Result, "unidad" | "warnings"> | null | undefined): string {
  const u = p?.unidad;
  const nombre = u?.opciones.find((o) => o.unidad === u.unidad)?.nombre;
  return nombre ? `en ${nombre}` : NOMBRE_UNIDAD[unidadDetectada(p?.warnings)];
}

/**
 * ¿Falta que la persona diga cuánto mide el edificio? Se pregunta siempre, también si el
 * backend está seguro, y sin respuesta no se revisa ni se corta. Con un backend anterior
 * al §7.17 (sin `unidad`) no hay qué preguntar.
 */
export function faltaElTamano(p: Pick<Phase1Result, "unidad"> | null | undefined): boolean {
  const u = p?.unidad;
  return Boolean(u && !u.elegida && (u.dudosa || u.opciones.length > 0));
}

/** "16 m": el lado más largo del edificio, para elegir. */
export function textoLargo(m: number): string {
  return `${num(m, m < 10 ? 1 : 0)} m`;
}

/** "8,1 m": el alto, siempre con un decimal, que es lo que distingue uno de dos pisos. */
export function textoAlto(m: number): string {
  return `${num(m, m < 100 ? 1 : 0)} m`;
}

export const NOMBRE_UNIDAD: Record<UnidadDetectada, string> = {
  metros: "en metros",
  centimetros: "en centímetros",
  milimetros: "en milímetros",
  ajustada: "en una unidad que no reconocimos (lo llevamos a unos 20 m)",
};

function num(v: number, decimales: number): string {
  return v.toLocaleString("es-AR", { maximumFractionDigits: decimales, minimumFractionDigits: 0 });
}

/** "12,4 × 8 m de planta y 7,2 m de alto". */
export function textoMedidasEdificio(m: MedidasEdificio): string {
  return `${num(m.planta[0], 1)} × ${num(m.planta[1], 1)} m de planta y ${num(m.alto, 1)} m de alto`;
}

/** Lo mismo, en la maqueta a 1:`escala`, en centímetros. */
export function textoMedidasMaqueta(m: MedidasEdificio, escala: number): string {
  const cm = (metros: number) => num((metros / Math.max(escala, 1)) * 100, 1);
  return `${cm(m.planta[0])} × ${cm(m.planta[1])} cm de planta y ${cm(m.alto)} cm de alto`;
}

/** Lado más largo de la maqueta a partir del cual se pregunta si está bien: no entra en una mesa. */
export const MAQUETA_ENORME_CM = 150;
/** Y por debajo del cual es más chica que una pieza que se pueda manejar. */
export const MAQUETA_DIMINUTA_CM = 3;

/** D2: "¿Seguro? Así la maqueta mediría 4,7 m de largo…", o `null` si la medida es de maqueta. No frena. */
export function avisoMedidaMaqueta(m: MedidasEdificio, escala: number): string | null {
  const esAlto = m.alto > m.planta[0];
  const cm = (Math.max(m.planta[0], m.alto) / Math.max(escala, 1)) * 100;
  if (cm >= MAQUETA_DIMINUTA_CM && cm <= MAQUETA_ENORME_CM) return null;
  const medida = cm > MAQUETA_ENORME_CM ? `${num(cm / 100, 1)} m` : cm < 1 ? `${num(cm * 10, 1)} mm` : `${num(cm, 1)} cm`;
  return `¿Seguro? Así la maqueta mediría ${medida} de ${esAlto ? "alto" : "largo"}. Fijate la medida del edificio o la escala.`;
}

/**
 * ¿La medida parece de otra unidad? (E2). Un edificio de menos de 2 m o de más de
 * 500 m de lado casi seguro se leyó mal; también si el backend tuvo que "ajustar"
 * un tamaño que no reconoció.
 */
export function medidaSospechosa(m: MedidasEdificio, unidad: UnidadDetectada): boolean {
  const lado = Math.max(m.planta[0], m.alto);
  return unidad === "ajustada" || lado < 2 || lado > 500;
}
