// Catálogo de planes: lo usan los cupones del panel de administración. La app ya no
// vende suscripciones (21/12): se paga por maqueta, ver `src/core/pago.ts`.

import { apiFetch } from "@/services/api";

export interface Plan {
  /** Id estable del plan (string; suele ser el id numérico del backend). */
  id: string;
  /** Id numérico para cupones y suscripción (`plan_id` en la API). */
  plan_id: number;
  /** Slug legible (`gratis` | `pro` | `estudio` | …). */
  slug: string;
  nombre: string;
  /** Precio del período en la moneda dada (0 = gratis). */
  precio_mensual: number;
  moneda: string;
  periodo: "mes" | "año";
  descripcion: string;
  features: string[];
  /** Plan recomendado (badge + resaltado). */
  destacado?: boolean;
  /** Orden de aparición (asc). */
  orden?: number;
}

// ---------------------------------------------------------------------------
// Normalizadores tolerantes (aceptan snake_case del backend futuro).
// ---------------------------------------------------------------------------
function toStringArray(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((x) => String(x)).filter((s) => s.trim() !== "");
  }
  return [];
}

export function normalizePlan(raw: unknown): Plan | null {
  if (!raw || typeof raw !== "object") return null;
  const p = raw as Record<string, unknown>;
  const id = p.id ?? p.slug;
  const nombre = p.nombre ?? p.name ?? p.titulo;
  if (id == null || nombre == null || String(nombre).trim() === "") return null;

  const precio = Number(p.precio_mensual ?? p.precio ?? p.price ?? 0);
  const periodoRaw = String(p.periodo ?? p.period ?? "mes");
  const idStr = String(id);
  const numericId = Number(p.plan_id ?? idStr);
  const planId = Number.isFinite(numericId) ? numericId : 0;

  return {
    id: idStr,
    plan_id: planId,
    slug: String(p.slug ?? idStr),
    nombre: String(nombre),
    precio_mensual: Number.isFinite(precio) ? precio : 0,
    moneda: String(p.moneda ?? p.currency ?? "ARS"),
    periodo: periodoRaw === "año" || periodoRaw === "anio" ? "año" : "mes",
    descripcion: String(p.descripcion ?? p.description ?? ""),
    features: toStringArray(p.features ?? p.beneficios),
    destacado: Boolean(p.destacado ?? p.recomendado ?? p.featured ?? false),
    orden: p.orden != null ? Number(p.orden) : undefined,
  };
}

export function normalizePlanesList(raw: unknown): Plan[] {
  const list = Array.isArray(raw)
    ? raw
    : raw && typeof raw === "object"
      ? ((raw as Record<string, unknown>).planes ??
          (raw as Record<string, unknown>).items ??
          (raw as Record<string, unknown>).data)
      : null;

  if (!Array.isArray(list)) return [];
  const planes = list
    .map(normalizePlan)
    .filter((x): x is Plan => x != null);
  planes.sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0));
  return planes;
}

/** Trae el catálogo de planes. Vacío si el backend no responde. */
export async function getPlanes(): Promise<Plan[]> {
  try {
    const res = await apiFetch("/api/planes");
    if (res.ok) return normalizePlanesList(await res.json());
  } catch {
    /* sin backend */
  }
  return [];
}
