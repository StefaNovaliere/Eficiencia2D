"use client";

/**
 * La pregunta por el eje vertical (contrato §7.18), con el edificio a la vista: el backend
 * no está seguro de cuál es la vertical y una maqueta acostada se corta entera mal.
 * Se queda hasta que contesten «Sí»; girar no la cierra, así se ve cómo quedó.
 */
export default function EstaParado({
  ocupado,
  insistir,
  onSi,
  onGirar,
}: {
  ocupado: boolean;
  /** Quiso seguir sin contestar: se marca la pregunta. */
  insistir?: boolean;
  onSi: () => void;
  onGirar: () => void;
}) {
  return (
    <div
      role="group"
      aria-labelledby="esta-parado"
      data-testid="esta-parado"
      className={`absolute left-1/2 top-16 z-50 w-[min(24rem,calc(100%-1.5rem))] -translate-x-1/2 rounded-lg border bg-base-100 p-4 shadow-xl ${
        insistir ? "border-error" : "border-warning"
      }`}
    >
      <p id="esta-parado" className="font-bold text-base-content">
        ¿El edificio está parado?
      </p>
      <p className="mt-1 text-sm leading-relaxed text-base-content/70" role={insistir ? "alert" : undefined}>
        {insistir
          ? "Contestá esto para seguir: si está acostado, todas las piezas salen mal."
          : "El archivo no dice cuál es la vertical y no nos quedó claro. Mirá el dibujo antes de seguir."}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary btn-sm min-h-11" disabled={ocupado} onClick={onSi}>
          Sí, está parado
        </button>
        <button type="button" className="btn btn-outline btn-sm min-h-11" disabled={ocupado} onClick={onGirar}>
          No, giralo
        </button>
      </div>
    </div>
  );
}
