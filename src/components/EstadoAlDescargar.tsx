import RenglonesPendientes, { colorVeredicto } from "@/components/RenglonesPendientes";
import type { Pendientes } from "@/core/planchas-corte";

const BORDE: Record<Pendientes["nivel"], string> = {
  arma: "border-base-300",
  mirar: "border-warning",
  no_arma: "border-error",
  sin_medir: "border-warning",
};

/** El resultado del control al lado de la descarga: la misma frase y los mismos renglones que antes de generar. */
export default function EstadoAlDescargar({
  p,
  onRevisar,
  onAbrirNudo,
  sinGuardar = null,
}: {
  p: Pendientes;
  /** El modelo no se pudo guardar en este navegador (`textoSinGuardar`). */
  sinGuardar?: string | null;
  onRevisar: () => void;
  onAbrirNudo?: (grupos: number[]) => void;
}) {
  return (
    <>
      {sinGuardar && (
        <p role="alert" className="mb-3 rounded-lg border-2 border-warning bg-base-100 px-5 py-3 text-left text-sm font-medium leading-snug">
          {sinGuardar}
        </p>
      )}
      <section className={`rounded-lg border-2 bg-base-100 px-5 py-4 text-left ${BORDE[p.nivel]}`} aria-label="Antes de cortar">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className={`min-w-0 flex-1 basis-56 font-bold ${colorVeredicto(p)}`}>{p.importantes.length > 0 ? p.frase : p.fraseSola}</p>
          <button type="button" className="btn btn-outline" onClick={onRevisar}>
            Volver a revisar
          </button>
        </div>
        {p.hayAlgo && (
          <ul className="mt-2 space-y-2 text-sm">
            <RenglonesPendientes p={p} onRevisar={onRevisar} onAbrirNudo={onAbrirNudo} />
          </ul>
        )}
      </section>
    </>
  );
}
