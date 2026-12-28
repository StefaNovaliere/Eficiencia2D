import type { Pendientes } from "@/core/planchas-corte";
import { conComaDecimal, listaCorta, recortarLista, type PorSacar } from "@/core/planchas-corte";
import type { PiezaSacada } from "@/core/piezas-sacadas";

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

/** Lo que sacó la persona, por su código: "A4 y A16", o "algo del modelo" si no se sabe. */
export function nombresDeSacadas(piezas: PiezaSacada[]): string {
  const codigos = piezas.filter((p) => p.conCodigo).map((p) => p.nombre);
  if (codigos.length === 0) return piezas.length === 1 ? "una parte del modelo" : `${piezas.length} partes del modelo`;
  return codigos.length === piezas.length ? listaCorta(codigos) : `${codigos.slice(0, 12).join(", ")} y ${piezas.length - Math.min(codigos.length, 12)} más`;
}

/** «Falta desde que la sacaste vos: A4», con «Recuperar»: no es un error del modelo. */
function FaltaPorSacar({ x, onRecuperar }: { x: PorSacar; onRecuperar?: (piezas: PiezaSacada[]) => void }) {
  const una = x.piezas.length === 1;
  const cuales = nombresDeSacadas(x.piezas);
  return (
    <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm" data-testid="falta-por-sacar">
      <span>
        {x.todo ? "" : "Una parte falta por eso: "}
        {una ? "La sacaste vos" : "Las sacaste vos"}: <b>{cuales}</b>. {una ? "Si la querías, recuperala" : "Si las querías, recuperalas"}
        {onRecuperar ? "." : " en Planchas."}
      </span>
      {onRecuperar && (
        <button
          type="button"
          className="btn btn-outline btn-sm h-10 min-h-10 [@media(pointer:coarse)]:h-11"
          onClick={() => onRecuperar(x.piezas)}
        >
          Recuperar {cuales}
        </button>
      )}
    </span>
  );
}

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
  onRecuperar,
}: {
  p: Pendientes;
  onRevisar: () => void;
  onAbrirNudo?: (grupos: number[]) => void;
  onVerPiezasAfuera?: () => void;
  /** Volver a poner lo que la persona sacó. Sin esto, se dice dónde se hace. */
  onRecuperar?: (piezas: PiezaSacada[]) => void;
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
                {recortarLista(conComaDecimal(t))}
              </span>
            ))}
          {f.accion == null && (f.detalle?.length ?? 0) > DETALLES && (
            <span className="block text-xs">y {f.detalle!.length - DETALLES} más, en la revisión.</span>
          )}
          {/* Si habla de los botones de la revisión («Ver», «acá arriba»), se dice dónde es. */}
          {f.porSacar && <FaltaPorSacar x={f.porSacar} onRecuperar={onRecuperar} />}
          {/* Lo que falta porque lo sacó no se arregla en el modelo 3D. */}
          {f.queHacer && !f.porSacar?.todo && (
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
          {listaCorta(p.afuera.map((x) => x.id))}.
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
