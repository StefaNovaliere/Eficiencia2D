"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { ArrowDown, ArrowLeft, ArrowRight } from "lucide-react";
import { useUIStore } from "@/stores/uiStore";
import CameraNavigationSelect from "@/components/CameraNavigationSelect";
import EsperaProceso, { TextoEsperaEnLinea } from "@/components/EsperaProceso";
import { FRASES_PLANCHAS, SEGUNDOS_DEMORA_LARGA } from "@/core/espera";
import { useProjectContext } from "@/context/ProjectContext";
import { veredictoUnico } from "@/core/revision-resumen";
import { FLOW_BAR_SLOT_ID } from "./flowBarSlot";
import OpcionesDeLaVista, { BotonBuscar } from "./OpcionesDeLaVista";

/** Alto de la barra; se publica como CSS var para que el contenido lo compense. */
const BAR_H = "clamp(3.5rem, 12dvh, 4.5rem)";
/** Lo que crece en pantallas angostas cuando hay un texto para leer: va en su línea, arriba de los botones (`max-md:h-9`). */
const LINEA_H = "2.25rem";
const ANGOSTA = "(max-width: 767px)";

/**
 * Barra de navegación del flujo.
 *
 * - Atrás / Continuar: en todo el flujo (review, nesting, payment).
 * - Navegación de cámara y buscador: sólo en /review. En modo Modelo, sueltos; en Armado,
 *   detrás de «Más opciones».
 * - Cada grupo mide lo que ocupa: nada se encima. Las cuentas para que entre todo a 1024 px
 *   (con la invitación al recorrido y los dos botones de seguir) son los cortes `xl` de acá.
 * - No se puede esconder: tapaba «Generar y descargar» (27/12). Un solo botón brilla, el
 *   de seguir; si está apagado, al lado dice qué falta. Si la revisión dice que todavía no se
 *   corta, sigue andando pero sin brillo y con el motivo al lado.
 */
export default function FlowBottomBar() {
  const pathname = usePathname() ?? "";
  const isEditablePreview = pathname.startsWith("/review");

  const nav = useUIStore((s) => s.flowNav);
  /** Modo Armado de la revisión: lo publica la pantalla. */
  const enArmado = useUIStore((s) => s.instructivoOpen) && isEditablePreview;
  const pista = nav.canNext === false && !nav.nextBusy && !nav.backBusy ? nav.hint : undefined;

  const { phase1Result, instructivoData } = useProjectContext();
  const verificacion = isEditablePreview ? instructivoData?.verificacion : null;
  /** B4: el título dice «Todavía no arma» o «Falta…: no la cortes todavía». */
  const motivo = useMemo(() => {
    if (!verificacion) return undefined;
    const v = veredictoUnico(verificacion);
    return v.nivel === "no_arma" ? "Todavía no arma" : v.falta ? v.frase : undefined;
  }, [verificacion]);
  const texto = pista ?? (nav.onNext && !nav.nextBusy && !nav.backBusy ? motivo : undefined);
  const superficies = phase1Result ? phase1Result.preSplitFaceCount || phase1Result.faces.length : null;
  // Desde la revisión, "Continuar" arma las planchas (el único paso que hoy marca ocupado).
  const esperaPorOmision = isEditablePreview
    ? {
        boton: "Armando planchas…",
        titulo: "Armando las planchas",
        detalle: "Ubicamos cada pieza en las planchas de corte.",
      }
    : { boton: "Preparando…", titulo: "Preparando el paso siguiente", detalle: undefined };

  const [angosta, setAngosta] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia?.(ANGOSTA);
    if (!mq) return;
    const ver = () => setAngosta(mq.matches);
    ver();
    mq.addEventListener?.("change", ver);
    return () => mq.removeEventListener?.("change", ver);
  }, []);
  const conLinea = angosta && Boolean(texto);
  useEffect(() => {
    document.documentElement.style.setProperty("--flow-bar-h", conLinea ? `calc(${BAR_H} + ${LINEA_H})` : BAR_H);
  }, [conLinea]);

  return (
    <div
      className={`fixed bottom-0 inset-x-0 z-50 h-[var(--flow-bar-h,4.5rem)] border-t border-base-300 bg-base-100 flex items-center justify-between gap-2 px-3 sm:gap-3 sm:px-6 ${
        texto ? "max-md:pt-9" : ""
      }`}
    >
      <div className={`flex flex-1 items-center gap-2 justify-start sm:gap-3 ${isEditablePreview ? "" : "min-w-0"}`}>
        {nav.onBack && (
          <button
            type="button"
            onClick={nav.onBack}
            disabled={nav.nextBusy || nav.backBusy}
            className="btn btn-outline h-[2.875rem] shrink-0 gap-1.5 whitespace-nowrap"
          >
            {nav.backBusy ? (
              <>
                <span className="loading loading-spinner loading-xs" />
                <span className="hidden sm:inline">Guardando…</span>
              </>
            ) : (
              <>
                <ArrowLeft size={15} />
                <span className="hidden sm:inline">{nav.backLabel ?? "Atrás"}</span>
              </>
            )}
          </button>
        )}
        {nav.ejemplos && nav.ejemplos.length > 0 && (
          // En celular no entran: ahí van en la pantalla (`DemoButton`).
          <div role="group" aria-label="Probar con un ejemplo" className="hidden items-center gap-2 md:flex">
            <span className="hidden max-w-[7.5rem] text-sm leading-tight lg:inline">¿No tenés un modelo? Probá un ejemplo:</span>
            {nav.ejemplos.map((e) => (
              <button
                key={e.titulo}
                type="button"
                onClick={e.onElegir}
                className="btn btn-outline h-[2.875rem] flex-col items-start justify-center gap-0 px-3 leading-tight"
              >
                <span className="whitespace-nowrap">{e.titulo}</span>
                <span className="whitespace-nowrap text-xs font-normal">{e.detalle}</span>
              </button>
            ))}
          </div>
        )}
        {enArmado && <OpcionesDeLaVista />}
        {isEditablePreview && !enArmado && (
          // Con menos de 1280 px, sólo el ícono (el nombre queda al pasar el mouse).
          <CameraNavigationSelect
            variant="toolbar-bottom"
            className="hidden shrink-0 lg:flex max-xl:[&_button[aria-haspopup]>span]:hidden"
          />
        )}
      </div>

      <div className="flex items-center gap-2 min-w-0">
        {isEditablePreview && !enArmado && <BotonBuscar />}
        <div id={FLOW_BAR_SLOT_ID} className="flex items-center min-w-0" />
      </div>

      <div className="flex flex-1 justify-end items-center gap-2 sm:gap-3 min-[1440px]:gap-5">
        {nav.onSecondary && nav.secondaryLabel && (
          // En celular no entra: esa acción está también en la pantalla.
          <button
            type="button"
            onClick={nav.onSecondary}
            disabled={nav.nextBusy || nav.backBusy}
            data-tour="flow-secondary"
            className="btn btn-outline h-[2.875rem] hidden shrink-0 whitespace-nowrap md:inline-flex"
          >
            {nav.secondaryLabel}
          </button>
        )}
        {texto && (
          // En pantallas angostas, una línea entera arriba de los botones: al lado quedaba una palabra por renglón.
          <p
            id="texto-de-la-barra"
            data-testid={pista ? "falta-para-seguir" : "motivo-sin-brillo"}
            className="max-w-[15rem] text-right text-sm font-medium leading-tight text-base-content max-md:absolute max-md:inset-x-0 max-md:top-0 max-md:flex max-md:h-9 max-md:max-w-none max-md:items-center max-md:justify-center max-md:px-3 max-md:text-center"
          >
            {texto}
          </p>
        )}
        {nav.onNext && (
          <button
            type="button"
            onClick={nav.onNext}
            data-tour="flow-next"
            aria-describedby={texto ? "texto-de-la-barra" : undefined}
            disabled={nav.canNext === false || nav.nextBusy}
            className={`${motivo ? "btn btn-outline h-[2.875rem] gap-2" : "e2d-btn-neon"} inline-flex shrink-0 whitespace-nowrap`}
          >
            {nav.nextBusy ? (
              <TextoEsperaEnLinea texto={nav.busyLabel ?? esperaPorOmision.boton} />
            ) : (
              <>
                <span>
                  {nav.nextLabel ?? "Continuar"}
                  {nav.nextLabelResto && <span className="max-xl:hidden"> {nav.nextLabelResto}</span>}
                </span>
                {nav.nextIcon === "bajar" ? <ArrowDown size={18} /> : <ArrowRight size={18} />}
              </>
            )}
          </button>
        )}
        {nav.nextBusy && (
          // Qué está pasando y cuánto puede tardar, sin tapar la barra (B6).
          <div className="fixed bottom-[calc(var(--flow-bar-h)+0.5rem)] right-3 z-50 max-w-sm rounded-2xl border border-primary/25 bg-base-100/95 px-4 py-3 shadow-2xl backdrop-blur-md">
            <EsperaProceso
              variante="compacta"
              titulo={nav.busyTitle ?? esperaPorOmision.titulo}
              detalle={nav.busyDetail ?? esperaPorOmision.detalle}
              medida={superficies ? { superficies } : null}
              frases={isEditablePreview ? FRASES_PLANCHAS : undefined}
              demora={isEditablePreview ? SEGUNDOS_DEMORA_LARGA : undefined}
            />
          </div>
        )}
      </div>
    </div>
  );
}
