import type { Pendientes } from "@/core/planchas-corte";
import { conComaDecimal, listaDeNombres } from "@/core/planchas-corte";

const COLOR_VEREDICTO: Record<Pendientes["nivel"], string> = {
  arma: "text-success",
  mirar: "text-warning",
  no_arma: "text-error",
  sin_medir: "text-warning",
};

/** El color de la frase del veredicto, igual en Planchas, en el aviso final y en la Descarga. */
export const colorVeredicto = (p: Pick<Pendientes, "nivel">) => COLOR_VEREDICTO[p.nivel];

/** Cuántos renglones de detalle se leen acá; todos están en la revisión. */
const DETALLES = 3;
const DE_LA_REVISION = /«|acá arriba|más abajo/i;

const LINK = "link link-primary ml-1 text-xs";

/**
 * Lo que hay que saber antes de cortar, sin recortar nada: los renglones de
 * «Primero, esto», los demás encuentros, lo que la persona cambió a mano y las
 * piezas que no entran. El veredicto va arriba y lo pone cada pantalla.
 */
export default function RenglonesPendientes({
  p,
  onRevisar,
  onAbrirNudo,
  onVerPiezasAfuera,
}: {
  p: Pendientes;
  onRevisar: () => void;
  onAbrirNudo?: (grupos: number[]) => void;
  onVerPiezasAfuera?: () => void;
}) {
  // Un encuentro que ya es un renglón de arriba no se repite.
  const dichos = new Set(p.importantes.map((f) => conComaDecimal(f.titulo)));
  const encuentros = p.encuentros.filter((e) => !dichos.has(e.titulo));
  const primeros = encuentros.slice(0, 8);
  return (
    <>
      {p.importantes.map((f, i) => (
        <li key={`${f.tipo}:${i}`} data-testid="renglon-importante">
          <b className="font-semibold">{conComaDecimal(f.titulo)}</b>
          <button
            type="button"
            className={LINK}
            onClick={() => (onAbrirNudo && f.grupos?.length ? onAbrirNudo(f.grupos) : onRevisar())}
          >
            Ver en la revisión
          </button>
          {/* Cuáles son. Con una acción, el detalle habla de su botón, que acá no está. */}
          {f.accion == null &&
            f.detalle?.slice(0, DETALLES).map((t, k) => (
              <span key={k} className="block text-xs">
                {conComaDecimal(t)}
              </span>
            ))}
          {f.accion == null && (f.detalle?.length ?? 0) > DETALLES && (
            <span className="block text-xs">y {f.detalle!.length - DETALLES} más, en la revisión.</span>
          )}
          {/* Si habla de los botones de la revisión («Ver», «acá arriba»), se dice dónde es. */}
          {f.queHacer && (
            <span className="block text-xs text-base-content/70">
              {DE_LA_REVISION.test(f.queHacer) && "En la revisión: "}
              {conComaDecimal(f.queHacer)}
            </span>
          )}
        </li>
      ))}
      {primeros.length > 0 && (
        <li>
          <span className="text-xs font-semibold text-base-content/70">
            {encuentros.length === 1 ? "Un encuentro entre piezas" : `${encuentros.length} encuentros entre piezas`}:
          </span>
          <ul className="ml-4 list-disc space-y-0.5 text-xs">
            {primeros.map((e, i) => (
              <li key={i} className={e.estado === "no_arma" ? "text-error" : ""}>
                {e.titulo}
                {onAbrirNudo && e.grupos.length > 0 && (
                  <button type="button" className="link link-primary ml-1" onClick={() => onAbrirNudo(e.grupos)}>
                    Ver
                  </button>
                )}
              </li>
            ))}
            {encuentros.length > primeros.length && (
              <li>
                y {encuentros.length - primeros.length} más.
                <button type="button" className={LINK} onClick={onRevisar}>
                  Ver todos en la revisión
                </button>
              </li>
            )}
          </ul>
        </li>
      )}
      {p.aMano.length > 0 && (
        <li data-testid="cambios-a-mano">
          <span className="text-xs font-semibold text-base-content/70">Lo que cambiaste a mano:</span>
          <ul className="space-y-0.5">
            {p.aMano.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </li>
      )}
      {p.afuera.length > 0 && (
        <li className="text-warning">
          {p.afuera.length === 1 ? "1 pieza no entra" : `${p.afuera.length} piezas no entran`} en la plancha y{" "}
          <b>no {p.afuera.length === 1 ? "va" : "van"} a salir en los archivos</b>:{" "}
          {listaDeNombres(p.afuera.map((x) => x.id))}.
          {onVerPiezasAfuera && (
            <button type="button" className={LINK} onClick={onVerPiezasAfuera}>
              Ver en la plancha
            </button>
          )}
        </li>
      )}
    </>
  );
}
