"use client";

import { useState } from "react";
import type { GrupoDeAvisos } from "@/core/avisos-agrupados";
import { claveAvisoModelo } from "@/core/verificacion";

const A_LA_VISTA = 12;

/** Los lugares de un aviso que se repite: cada número lleva a uno en el 3D, del más grande al más chico. */
export default function LugaresDelAviso({
  grupo,
  elegido,
  onElegir,
}: {
  grupo: GrupoDeAvisos;
  elegido: string | null;
  onElegir?: (clave: string) => void;
}) {
  const [todos, setTodos] = useState(false);
  const claves = grupo.avisos.flatMap((a) =>
    a.lugares.length > 1 ? a.lugares.map((_, k) => claveAvisoModelo(a.id, k)) : [claveAvisoModelo(a.id)],
  );
  if (claves.length < 2) return null;
  const enVista = todos ? claves : claves.slice(0, A_LA_VISTA);
  return (
    <div className="flex flex-wrap items-center gap-1 text-[10px] text-base-content/55" data-testid="lugares-del-aviso">
      <span>
        Se repite en {claves.length} lugares{grupo.avisos.length > 1 ? ", del más grande al más chico" : ""}:
      </span>
      {enVista.map((clave, k) => (
        <button
          key={clave}
          type="button"
          aria-pressed={clave === elegido}
          className={`btn btn-xs ${clave === elegido ? "btn-warning" : "btn-ghost"}`}
          onClick={() => onElegir?.(clave)}
        >
          {k + 1}
        </button>
      ))}
      {claves.length > enVista.length && (
        <button type="button" className="link" onClick={() => setTodos(true)}>
          Ver los {claves.length}
        </button>
      )}
    </div>
  );
}
