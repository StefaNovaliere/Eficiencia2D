"use client";

import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Bot, X } from "lucide-react";
import GuidedTour from "./GuidedTour";
import {
  REVIEW_TOUR_STEPS,
  hasSeenReviewTour,
  markReviewTourSeen,
} from "@/core/guided-tour";
import { useAuth } from "@/context/AuthContext";
import { completarFirstTime, fetchFirstTime } from "@/services/users";
import { FLOW_BAR_SLOT_ID } from "@/components/shell/flowBarSlot";

export interface ReviewTourProps {
  /** Incrementar para relanzar el tour (Command Palette → «Tutorial guiado»). */
  launchNonce?: number;
}

/**
 * Tour guiado de la pantalla de Revisión. La PRIMERA vez (según el backend
 * `first_time`, o localStorage si no hay sesión) se ofrece el recorrido; al
 * salir o terminarlo se llama a `PATCH /api/users/me/first-time` con
 * `first_time: false`. Después queda disponible desde el Command Palette.
 *
 * La invitación vive DENTRO de la barra de abajo (al lado del buscador), así no tapa
 * los botones Anterior/Siguiente ni el panel (B15). Cerrarla ("Ahora no" o la X) la
 * recuerda: no vuelve a aparecer en este navegador y, con sesión, tampoco en otros.
 */
export default function ReviewTour({ launchNonce = 0 }: ReviewTourProps) {
  const { token } = useAuth();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  /** Evita invitar antes de saber si el backend ya marcó el onboarding. */
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function decideInvite() {
      // Ya la cerró o vio el tour en este navegador: no se vuelve a ofrecer.
      if (hasSeenReviewTour()) {
        if (!cancelled) setReady(true);
        return;
      }
      if (token) {
        try {
          const { first_time } = await fetchFirstTime(token);
          if (!cancelled && first_time) setInviteOpen(true);
        } catch {
          // Fallback local si el endpoint falla (offline, 5xx, etc.).
          if (!cancelled && !hasSeenReviewTour()) setInviteOpen(true);
        }
      } else if (!hasSeenReviewTour()) {
        if (!cancelled) setInviteOpen(true);
      }
      if (!cancelled) setReady(true);
    }

    void decideInvite();
    return () => {
      cancelled = true;
    };
  }, [token]);

  // Relanzado explícito desde la palette: directo al tour, sin invitación.
  useEffect(() => {
    if (launchNonce > 0) {
      setInviteOpen(false);
      setTourOpen(true);
    }
  }, [launchNonce]);

  const persistCompleted = useCallback(async () => {
    markReviewTourSeen();
    if (!token) return;
    try {
      await completarFirstTime(token);
    } catch {
      /* El tour ya terminó en UI; el backend se reintentará en otra visita. */
    }
  }, [token]);

  const acceptInvite = () => {
    setInviteOpen(false);
    setTourOpen(true);
  };

  const declineInvite = () => {
    setInviteOpen(false);
    // Recordar que la cerró (antes, con sesión, volvía en cada visita). El tour
    // sigue disponible desde el buscador → «Tutorial guiado».
    void persistCompleted();
  };

  const handleTourClose = (_completed: boolean) => {
    setTourOpen(false);
    // Salir o terminar: ambos marcan first_time = false.
    void persistCompleted();
  };

  if (tourOpen) {
    return (
      <GuidedTour
        steps={REVIEW_TOUR_STEPS}
        onClose={handleTourClose}
      />
    );
  }

  if (!ready || !inviteOpen || typeof document === "undefined") return null;

  const slot = document.getElementById(FLOW_BAR_SLOT_ID);

  if (slot) {
    // Versión chica, en la barra: no flota sobre nada.
    return createPortal(
      <div
        className="ml-2 flex shrink-0 items-center gap-1 rounded-full border border-primary/30 bg-primary/10 pl-1 lg:pl-2.5 pr-1 py-0.5 text-xs animate-[fadeIn_0.2s_ease]"
        role="region"
        aria-label="Invitación al tour"
      >
        <span className="hidden lg:inline text-base-content/75 whitespace-nowrap">¿Primera vez en el visor?</span>
        <button
          type="button"
          onClick={acceptInvite}
          aria-label="Ver el tour"
          className="btn btn-primary btn-xs rounded-full h-6 min-h-6 px-2 gap-1"
        >
          <Bot size={13} className="shrink-0" />
          {/* En celular sólo el ícono: la barra no tiene lugar y tapaba "Continuar". */}
          <span className="hidden sm:inline">Ver el tour</span>
        </button>
        <button
          type="button"
          onClick={declineInvite}
          aria-label="Ahora no"
          title="Ahora no (queda en el buscador: «Tutorial guiado»)"
          className="btn btn-ghost btn-xs btn-circle h-6 min-h-6 w-6 text-base-content/60"
        >
          <X size={13} />
        </button>
      </div>,
      slot,
    );
  }

  // Sin barra (oculta o en otra pantalla): tarjeta chica arriba a la derecha.
  return createPortal(
    <div className="fixed top-16 right-3 z-[400] max-w-xs pointer-events-none">
      <div className="pointer-events-auto relative flex items-start gap-3 rounded-2xl border border-primary/25 bg-base-100/95 pl-3 pr-8 py-2.5 shadow-2xl shadow-primary/10 backdrop-blur-md animate-[fadeIn_0.2s_ease]">
        <button
          type="button"
          onClick={declineInvite}
          aria-label="Cerrar"
          className="absolute top-1.5 right-1.5 btn btn-ghost btn-xs btn-circle text-base-content/60"
        >
          <X size={13} />
        </button>
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary">
          <Bot size={15} />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-base-content leading-tight">
            ¿Primera vez en el visor?
          </p>
          <p className="text-xs text-base-content/55 mt-0.5">
            Te mostramos lo esencial de la barra y el visor, con clicks guiados.
          </p>
          <div className="flex items-center gap-1.5 mt-2">
            <button
              type="button"
              onClick={declineInvite}
              className="btn btn-ghost btn-xs rounded-lg text-base-content/60"
            >
              Ahora no
            </button>
            <button
              type="button"
              onClick={acceptInvite}
              className="btn btn-primary btn-xs rounded-lg"
            >
              Ver el tour
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
