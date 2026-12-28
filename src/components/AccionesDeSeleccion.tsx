"use client";

import type { ReactNode } from "react";
import { Copy, RotateCcw, Trash2 } from "lucide-react";

/** "las 59 parecidas" / "la parecida". */
export const textoElegirParecidas = (n: number) => (n === 1 ? "Elegir la parecida" : `Elegir las ${n} parecidas`);

/**
 * Lo que se puede hacer con lo elegido en el modo Modelo, a la vista arriba del panel: sumar
 * las parecidas, sacarlas de la maqueta o recuperarlas. Antes, sacar varias estaba sólo en el
 * menú del botón derecho. Nada se saca solo: elegir y sacar son dos toques distintos.
 */
export default function AccionesDeSeleccion({
  parecidas,
  seCortan,
  sacadas,
  descartadas,
  onElegirParecidas,
  onSacar,
  onRecuperar,
  onCortarComo,
}: {
  /** Cuántas piezas parecidas quedan sin elegir (0: el botón no aparece). */
  parecidas: number;
  /** De lo elegido: cuántas entran hoy a la maqueta. */
  seCortan: number;
  /** De lo elegido: cuántas sacó la persona. */
  sacadas: number;
  /** De lo elegido: cuántas ya venían descartadas al leer el modelo. */
  descartadas: number;
  onElegirParecidas: () => void;
  onSacar: () => void;
  onRecuperar: () => void;
  onCortarComo: (como: "wall" | "floor") => void;
}) {
  const cuantas = (n: number) => (seCortan + sacadas + descartadas === 1 ? "" : ` (${n})`);
  return (
    <div className="mt-2.5 flex flex-wrap gap-2" role="group" aria-label="Qué hacer con lo elegido">
      {parecidas > 0 && (
        <Boton principal onClick={onElegirParecidas} titulo="Suma a lo elegido las piezas de la misma clase y casi la misma medida. No saca nada.">
          <Copy size={15} /> {textoElegirParecidas(parecidas)}
        </Boton>
      )}
      {seCortan > 0 && (
        <Boton onClick={onSacar} titulo="No se cortan. Quedan en el modelo y las podés recuperar.">
          <Trash2 size={15} /> Sacar de la maqueta{cuantas(seCortan)}
        </Boton>
      )}
      {sacadas > 0 && (
        <Boton onClick={onRecuperar} titulo="Vuelven a cortarse, como venían en el modelo.">
          <RotateCcw size={15} /> Recuperar{cuantas(sacadas)}
        </Boton>
      )}
      {descartadas > 0 && (
        <>
          <Boton onClick={() => onCortarComo("wall")}>Cortar como pared{cuantas(descartadas)}</Boton>
          <Boton onClick={() => onCortarComo("floor")}>Cortar como piso{cuantas(descartadas)}</Boton>
        </>
      )}
    </div>
  );
}

function Boton({
  principal = false,
  onClick,
  titulo,
  children,
}: {
  principal?: boolean;
  onClick: () => void;
  titulo?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={titulo}
      className={`btn btn-sm min-h-10 gap-1.5 pointer-coarse:min-h-11 ${principal ? "btn-primary" : "btn-outline"}`}
    >
      {children}
    </button>
  );
}
