"use client";

import type { ReactNode } from "react";
import { Copy, RotateCcw, Trash2 } from "lucide-react";

/** `n` cuenta también la que ya está elegida: es lo que después dice «N piezas elegidas». */
export const textoMismaMedida = (n: number) => `Elegir las ${n} de la misma medida`;

/**
 * Lo que se puede hacer con lo elegido en el modo Modelo, a la vista arriba del panel: sumar
 * las parecidas, sacarlas de la maqueta o recuperarlas. Antes, sacar varias estaba sólo en el
 * menú del botón derecho. Nada se saca solo: elegir y sacar son dos toques distintos.
 */
export default function AccionesDeSeleccion({
  mismaMedida,
  seCortan,
  sacadas,
  descartadas,
  onElegirParecidas,
  onSacar,
  onRecuperar,
  onCortarComo,
}: {
  /** Cuántas quedarían elegidas, contando ésta (0: no hay otras, y el botón no aparece). */
  mismaMedida: number;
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
      {mismaMedida > 0 && (
        <Boton
          principal
          onClick={onElegirParecidas}
          titulo="Suma a lo elegido las piezas de la misma clase y la misma medida (hasta un 5 % de diferencia). Las de otra medida quedan sin elegir. No saca nada."
        >
          <Copy size={15} className="shrink-0" /> {textoMismaMedida(mismaMedida)}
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
      className={`btn btn-sm h-auto min-h-10 gap-1.5 leading-tight pointer-coarse:min-h-11 max-sm:flex-[1_1_40%] max-sm:px-2 ${principal ? "btn-primary" : "btn-outline"}`}
    >
      {children}
    </button>
  );
}
