"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { X } from "lucide-react";
import {
  NOMBRE_DEL_RECORRIDO,
  recorridoDeLaPantalla,
  yaVioElRecorrido,
  type AlcanceDelRecorrido,
} from "@/core/guided-tour";
import { useAuth } from "@/context/AuthContext";
import { fetchFirstTime } from "@/services/users";
import { useUIStore } from "@/stores/uiStore";
import { FLOW_BAR_SLOT_ID } from "@/components/shell/flowBarSlot";

const TEXTO: Record<AlcanceDelRecorrido, string> = {
  entrada: "Hacer el recorrido",
  herramientas: "Recorrer las herramientas",
  planchas: "Recorrer las planchas",
};

/**
 * «¿Primera vez? Hacer el recorrido», con cualquier modelo y con palabras. Cada pantalla ofrece
 * el suyo una sola vez; después queda en el buscador. Para el de entrada, con sesión, manda lo
 * que diga el servidor (`first_time`).
 *
 * Vive DENTRO de la barra de abajo: así no tapa nada (B15). En celular la cruz no entra: el
 * botón abre la oferta, que tiene su «Ahora no».
 */
export default function InvitacionAlRecorrido({ onAhoraNo }: { onAhoraNo: (a: AlcanceDelRecorrido) => void }) {
  const { token } = useAuth();
  const ruta = usePathname() ?? "";
  const enArmado = useUIStore((s) => s.instructivoOpen);
  const listo = useUIStore((s) => s.armadoEnCurso !== null);
  const alcance = recorridoDeLaPantalla(ruta, enArmado);
  const [ofrecer, setOfrecer] = useState<AlcanceDelRecorrido | null>(null);

  useEffect(() => {
    if (!alcance || yaVioElRecorrido(alcance)) {
      setOfrecer(null);
      return;
    }
    if (!token || alcance !== "entrada") {
      setOfrecer(alcance);
      return;
    }
    let vigente = true;
    setOfrecer(null);
    fetchFirstTime(token)
      .then(({ first_time }) => vigente && setOfrecer(first_time ? alcance : null))
      // Sin respuesta del servidor alcanza con lo que recuerda este navegador.
      .catch(() => vigente && setOfrecer(alcance));
    return () => {
      vigente = false;
    };
  }, [alcance, token]);

  // El de entrada explica el resultado: mientras se calcula no hay qué mostrar.
  if (!ofrecer || ofrecer !== alcance || (alcance === "entrada" && !listo)) return null;
  const barra = document.getElementById(FLOW_BAR_SLOT_ID);
  if (!barra) return null;

  const empezar = () => {
    const chica = window.matchMedia?.("(max-width: 639px)").matches ?? false;
    const s = useUIStore.getState();
    if (chica) s.ofrecerRecorrido(alcance);
    else s.iniciarRecorrido(alcance);
  };

  return createPortal(
    <div
      className="flex min-w-0 items-center rounded-lg border border-base-300 sm:pl-1"
      role="region"
      aria-label={`¿Primera vez? ${NOMBRE_DEL_RECORRIDO[alcance]}`}
    >
      <button
        type="button"
        onClick={empezar}
        className="min-h-11 rounded-md px-2 text-xs font-semibold leading-tight hover:bg-base-200 max-sm:max-w-[5.75rem] max-sm:px-1.5 sm:min-h-10 sm:text-sm lg:whitespace-nowrap"
      >
        <span className="hidden font-normal text-base-content/75 xl:inline">¿Primera vez?</span>{" "}
        <span className="underline underline-offset-2">{TEXTO[alcance]}</span>
      </button>
      <button
        type="button"
        onClick={() => {
          setOfrecer(null);
          onAhoraNo(alcance);
        }}
        aria-label="Ahora no"
        title={alcance === "entrada" ? "Ahora no (queda en «Más opciones»)" : "Ahora no (queda en el buscador: «recorrido»)"}
        className="btn btn-ghost btn-sm btn-square hidden min-h-10 w-9 sm:inline-flex"
      >
        <X size={15} />
      </button>
    </div>,
    barra,
  );
}
