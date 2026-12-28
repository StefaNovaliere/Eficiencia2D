import type { ReactNode } from "react";
import { REGLAS_COMUNES } from "@/core/programa-origen";

/** Lo que conviene pensar si se corta o no. Dibujos de un trazo, todos iguales: ninguno dice qué está bien. */
const PARA_FIJARSE: readonly { nombre: string; trazo: ReactNode }[] = [
  { nombre: "lamas y parasoles", trazo: <path d="M3 4h18M3 20h18M6 4v16M10 4v16M14 4v16M18 4v16" /> },
  { nombre: "barandas", trazo: <path d="M3 8h18M3 20h18M5 8v12M12 8v12M19 8v12M5 14h14" /> },
  { nombre: "escaleras", trazo: <path d="M3 20h4v-4h4v-4h4V8h4V4h2" /> },
  { nombre: "marcos y vidrios", trazo: <path d="M4 3h16v18H4zM12 3v18M4 12h16" /> },
  { nombre: "muebles", trazo: <path d="M7 3v18M7 13h10v8M7 13h10" /> },
  { nombre: "terreno", trazo: <path d="M2 19c4 0 4-9 8-9s4 5 7 5 3-3 5-3M2 21h20" /> },
  { nombre: "árboles", trazo: <path d="M12 21v-8M12 15a5.5 5.5 0 1 1 0-11 5.5 5.5 0 0 1 0 11zM8 21h8" /> },
  {
    nombre: "personas y autos",
    trazo: <path d="M5 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM5 8v7M3 11h4M5 15l-2 5M5 15l2 5M10 18v-4l2-3h6l3 3v4zM13 18a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM18 18a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z" />,
  },
];

/**
 * Qué va en el archivo y cómo exportarlo: el ÚNICO lugar donde se dice (pedido del dueño, 28/12).
 * Es un consejo, no un requisito: un archivo sin limpiar se procesa igual.
 * La ayuda de cada programa no lo repite. Va en Subir, siempre a la vista.
 */
export default function SoloLoQueCortas() {
  return (
    <section aria-labelledby="solo-lo-que-cortas" data-testid="solo-lo-que-cortas" className="rounded-lg border border-base-content/40 px-3 py-2 leading-snug">
      <h3 id="solo-lo-que-cortas" className="font-bold text-base-content">
        Es mejor subir sólo lo que vas a cortar con láser
      </h3>
      <p className="mt-0.5 text-sm leading-snug text-base-content/85">
        Todo lo que esté en el archivo se convierte en piezas. Con un archivo limpio sale mejor, pero no es obligatorio: si algo lo vas a hacer con
        otro material, o no va en la maqueta, conviene sacarlo antes de exportar.
      </p>
      <p id="fijate-si-queres-cortar" className="mt-1.5 text-[13px] font-semibold">
        Fijate si querés cortar:
      </p>
      <ul aria-labelledby="fijate-si-queres-cortar" className="mt-1 grid grid-cols-2 gap-x-2 gap-y-1 sm:grid-cols-4">
        {PARA_FIJARSE.map(({ nombre, trazo }) => (
          <li key={nombre} className="flex min-h-[1.875rem] items-center gap-1.5 text-xs leading-tight">
            <svg
              viewBox="0 0 24 24"
              width={22}
              height={22}
              fill="none"
              stroke="currentColor"
              strokeWidth={1.5}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              className="shrink-0"
            >
              {trazo}
            </svg>
            {nombre}
          </li>
        ))}
      </ul>
      <ul aria-label="Al exportar" className="mt-1.5 border-t border-base-300 pt-1.5 text-[13px] text-base-content/85">
        {REGLAS_COMUNES.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
    </section>
  );
}
