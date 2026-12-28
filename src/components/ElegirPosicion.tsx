import type { PosicionDelEdificio } from "@/core/pipeline";

/**
 * «¿Cómo va parado tu edificio?», con las dos posiciones dibujadas y ANTES de procesar (contrato §7.18): girarlo después
 * obligaba a calcular todo de nuevo. Ninguna viene marcada: la primera es la que propone el programa, y elige la persona.
 */
export default function ElegirPosicion({
  posiciones,
  elegida,
  onElegir,
}: {
  posiciones: PosicionDelEdificio[] | null | undefined;
  elegida: "Y" | "Z" | null;
  onElegir: (eje: "Y" | "Z") => void;
}) {
  if (!posiciones?.length) return null;
  return (
    <section tabIndex={-1} role="group" aria-labelledby="elegir-posicion" data-testid="elegir-posicion" className="rounded-lg border border-warning p-4 outline-none">
      <p id="elegir-posicion" className="font-bold text-base-content">
        ¿Cómo va parado tu edificio?
      </p>
      <p className="mt-1 text-sm leading-relaxed text-base-content/70">
        El archivo no dice cuál es la vertical y no nos quedó claro. Elegí el dibujo en el que está apoyado en el piso: con el otro, todas
        las piezas salen mal.
      </p>
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {posiciones.map((p, i) => {
          const activa = elegida === p.eje;
          return (
            <button
              key={p.eje}
              type="button"
              aria-pressed={activa}
              onClick={() => onElegir(p.eje)}
              className={`overflow-hidden rounded-lg border-2 text-left ${
                activa ? "border-primary" : "border-base-300 hover:border-base-content/60"
              }`}
            >
              <img src={p.imagen} alt={`El edificio en la posición ${i + 1}`} width={480} height={360} className="block h-auto w-full" />
              <span className={`block px-3 py-2.5 text-sm font-semibold ${activa ? "bg-primary text-primary-content" : "text-base-content"}`}>
                {activa ? "Elegida" : "Es ésta"}
                {p.propuesta && !activa && <span className="font-normal text-base-content/60"> · la que nos parece</span>}
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-sm text-base-content/60" role="status">
        {elegida ? "Seguí con «Continuar», abajo." : "Elegí una para poder seguir."}
      </p>
    </section>
  );
}
