"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, Info, XCircle } from "lucide-react";
import { TEXTO_MARCA_FILA, type FilaImportante, type MarcaDeFila } from "@/core/lo-importante";
import { comaDecimal } from "@/core/revision-resumen";
import type { AccionProblema } from "@/core/verificacion";

export const CLAVE_LO_IMPORTANTE = "importante:";

/** Lo que entra en dos líneas en el panel de 480 px, mientras no se puede medir; con un botón al lado, menos. */
const ENTRA = 85;
const ENTRA_CON_BOTON = 55;

const GRAVES: ReadonlyArray<FilaImportante["tipo"]> = ["piso", "pared", "no_arma"];
/** No es algo que esté mal: es algo que no va a estar en la caja de piezas. */
const PARA_SABER: ReadonlyArray<FilaImportante["tipo"]> = ["no_se_corta", "sacadas"];

const MARCA: Record<MarcaDeFila, string> = {
  impide: "bg-error/15 text-error",
  corregir: "bg-warning/25 text-base-content",
  sin_comprobar: "bg-warning/15 text-base-content",
  mirar: "bg-base-300/60 text-base-content/85",
  no_impide: "bg-base-300/60 text-base-content/85",
};

const BOTON = "btn btn-sm min-h-10 max-sm:min-h-11";

interface Props {
  seleccion: string | null;
  onSeleccionar?: (clave: string | null) => void;
  onAplicar?: (accion: AccionProblema, clave: string, indice: number) => void;
  /** Volver a cortar lo que la persona sacó. */
  onRecuperar?: (grupos: number[]) => void;
  /** «Quitar las N»: el botón que saca de una vez las correcciones que no se aplicaron. */
  quitarSinAplicar?: ReactNode;
  enCurso: { clave: string; indice: number } | null;
  ocupado?: boolean;
  /** Cerrar los huecos es lo único que falta: su botón es el principal. */
  soloHuecos?: boolean;
}

/** Un renglón: título, marca y botón; debajo, en dos líneas, qué hacer; el resto, a un toque. */
function Fila({ f, seleccion, onSeleccionar, onAplicar, onRecuperar, quitarSinAplicar, enCurso, ocupado = false, soloHuecos = false }: Props & { f: FilaImportante }) {
  const [todo, setTodo] = useState(false);
  const grave = GRAVES.includes(f.tipo);
  const Icono = grave ? XCircle : PARA_SABER.includes(f.tipo) ? Info : AlertTriangle;
  // `m:3:1` (un lugar de un aviso) es la fila `m:3`.
  const donde = f.lugares.findIndex((l) => seleccion === l || seleccion?.startsWith(`${l}:`));
  const clave = `${CLAVE_LO_IMPORTANTE}${f.tipo}`;
  // Escaleras y columnas: los motivos ocupaban media pantalla. Va el título, y «Ver cuáles».
  const cerrada = f.tipo === "no_se_corta" && !todo;
  /** Lo que hay que leer antes de tocar el botón va primero: nunca queda detrás de «más». */
  const ojo = f.accion?.aviso ?? null;
  const queHacer = ojo ? f.queHacer.replace(ojo, "").trim() : f.queHacer;
  const detalle = (f.detalle ?? []).filter((t) => t !== ojo);

  const ver = f.lugares.length > 0 && onSeleccionar && (
    <button
      type="button"
      className={`${BOTON} btn-outline shrink-0`}
      aria-label={`Ver en el 3D: ${f.titulo}`}
      onClick={() => onSeleccionar(f.lugares[(donde + 1) % f.lugares.length])}
    >
      {donde < 0 ? "Ver" : f.lugares.length > 1 ? `Siguiente (${donde + 1} de ${f.lugares.length})` : "Ver de nuevo"}
    </button>
  );
  const arreglar =
    f.accion && onAplicar ? (
      <button
        type="button"
        // Los huecos pueden ser a propósito: su botón no compite con lo que hay que corregir.
        className={`${BOTON} h-auto shrink-0 whitespace-normal px-2.5 py-1 text-left leading-tight sm:max-w-44 ${
          f.tipo === "huecos" && !soloHuecos ? "btn-outline" : "btn-primary"
        }`}
        disabled={enCurso !== null}
        onClick={() => onAplicar(f.accion!, clave, 0)}
      >
        {enCurso?.clave === clave ? (
          <>
            <span className="loading loading-spinner loading-xs" /> Recalculando…
          </>
        ) : (
          f.accion.etiqueta
        )}
      </button>
    ) : f.recuperar && f.recuperar.length > 0 && onRecuperar ? (
      <button type="button" className={`${BOTON} btn-outline shrink-0`} disabled={ocupado || enCurso !== null} onClick={() => onRecuperar(f.recuperar!)}>
        {f.recuperar.length === 1 ? "Recuperarla" : "Recuperarlas"}
      </button>
    ) : f.tipo === "sin_aplicar" ? (
      quitarSinAplicar
    ) : null;

  const largo = [ojo ?? "", ...detalle, queHacer].join(" ").length;
  // «más» sólo si de verdad hay algo cortado: por la cuenta de letras salía también cuando ya se leía todo.
  const cuerpo = useRef<HTMLDivElement>(null);
  const [cortado, setCortado] = useState<boolean | null>(null);
  useEffect(() => {
    const el = cuerpo.current;
    if (!el || todo) return;
    const medir = () => el.clientHeight > 0 && setCortado(el.scrollHeight > el.clientHeight + 1);
    medir();
    if (typeof ResizeObserver === "undefined") return;
    const ojoAlAncho = new ResizeObserver(medir);
    ojoAlAncho.observe(el);
    return () => ojoAlAncho.disconnect();
  }, [todo, cerrada, largo]);
  const hayMas = todo || (cortado ?? largo > (arreglar ? ENTRA_CON_BOTON : ENTRA));
  // Cuáles son va antes de qué hacer sólo si es un dato corto: «A6 y A7», «En A16 · Norte».
  const cuales = !f.accion && detalle.length === 1 && detalle[0].length <= 60 ? detalle[0] : null;

  const cabeza = (
    <p className="min-w-0 flex-1 text-[13px] font-semibold leading-snug">
      {comaDecimal(f.titulo)}
      {f.marca && (
        <span data-marca={f.marca} className={`ml-1.5 inline-block whitespace-nowrap rounded px-1 align-baseline text-xs font-semibold ${MARCA[f.marca]}`}>
          {TEXTO_MARCA_FILA[f.marca]}
        </span>
      )}
    </p>
  );
  const texto = !cerrada && (
    <div className={`flex min-w-0 flex-1 items-end gap-1 text-xs leading-snug text-base-content/80 ${arreglar ? "max-sm:basis-full" : ""}`}>
      <div ref={cuerpo} className={`min-w-0 flex-1 ${todo ? "" : "line-clamp-2"}`}>
        {ojo && <span className="text-base-content">Ojo: {comaDecimal(ojo)} </span>}
        {cuales && <span className="text-base-content/90">{comaDecimal(cuales)}. </span>}
        <b className="font-semibold">Qué hacer:</b> {queHacer}
        {/* Plegado va corrido, para que el corte en dos líneas cuente bien. */}
        {!cuales && !todo && detalle.length > 0 && <span> {comaDecimal(detalle.join(" "))}</span>}
        {!cuales && todo && detalle.length > 0 && (
          <ul className="mt-0.5 space-y-0.5 text-base-content/85">
            {detalle.map((t, i) => (
              <li key={i}>{comaDecimal(t)}</li>
            ))}
          </ul>
        )}
      </div>
      {hayMas && f.tipo !== "no_se_corta" && (
        <button
          type="button"
          // Se ve de una línea y se toca en 40 px.
          className="link relative shrink-0 after:absolute after:-inset-x-2 after:-inset-y-3 after:content-['']"
          aria-expanded={todo}
          aria-label={`${todo ? "Menos" : "Más"} sobre: ${f.titulo}`}
          onClick={() => setTodo((x) => !x)}
        >
          {todo ? "menos" : "más"}
        </button>
      )}
    </div>
  );

  const icono = <Icono className={`mt-0.5 h-4 w-4 shrink-0 ${grave ? "text-error" : Icono === Info ? "text-info" : "text-warning"}`} />;
  if (f.tipo === "no_se_corta")
    return (
      <li data-fila={f.tipo} className="flex items-start gap-2">
        {icono}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            {cabeza}
            <button type="button" className={`${BOTON} btn-outline shrink-0`} aria-expanded={todo} onClick={() => setTodo((x) => !x)}>
              {todo ? "Cerrar" : "Ver cuáles"}
            </button>
          </div>
          {todo && (
            <div className="mt-1 space-y-1">
              {texto}
              {ver}
            </div>
          )}
        </div>
      </li>
    );
  return (
    <li data-fila={f.tipo} className="flex items-start gap-2">
      {icono}
      {arreglar ? (
        // Con dos botones, van al lado de «Qué hacer»: el título usa todo el ancho.
        <div className="min-w-0 flex-1">
          {cabeza}
          <div className="mt-0.5 flex items-start gap-2 max-sm:flex-wrap">
            {texto}
            {ver}
            {arreglar}
          </div>
        </div>
      ) : (
        <>
          <div className="min-w-0 flex-1">
            {cabeza}
            <div className="mt-0.5">{texto}</div>
          </div>
          {ver}
        </>
      )}
    </li>
  );
}

/** Lo que importa, primero y sin plegar: qué pasa, si impide armar, qué hacer y un botón (§7.22). */
export default function LoImportante({
  filas,
  titulo = "Primero, esto",
  aparte,
  pie,
  ...resto
}: Props & {
  filas: FilaImportante[];
  titulo?: string;
  /** Al lado del título: cuántos avisos menores hay más abajo. */
  aparte?: ReactNode;
  /** Lo que se puede hacer con todo el recuadro, después del último renglón. */
  pie?: ReactNode;
}) {
  if (filas.length === 0) return null;
  return (
    <section className="mx-2 mt-1.5 rounded-lg border border-base-content/25 bg-base-100 p-2" aria-label="Lo importante" data-testid="lo-importante">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 pb-1">
        <h4 className="text-sm font-bold">{titulo}</h4>
        {aparte}
      </div>
      <ol className="space-y-1.5">
        {filas.map((f) => (
          <Fila key={f.tipo} f={f} {...resto} />
        ))}
      </ol>
      {pie}
    </section>
  );
}
