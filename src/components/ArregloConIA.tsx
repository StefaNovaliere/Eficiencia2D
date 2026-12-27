"use client";

import { useEffect, useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import {
  aplicarElegidos,
  ArregloPerdidoError,
  arregloGuardado,
  guardarArreglo,
  huella,
  IAOcupadaError,
  type ArregloIA,
  type CambioDelModelo,
  type PasoArregloIA,
  type PropuestaIA,
  type ServicioArregloIA,
} from "@/core/arreglo-ia";
import type { AccionProblema, Veredicto } from "@/core/verificacion";

export const CLAVE_ARREGLO_IA = "arreglo-ia";

export const VEREDICTOS: Record<Veredicto, string> = { listo: "lista para cortar", revisar: "para revisar", no_arma: "no arma" };
const dolares = (n: number) => `US$ ${n.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const reloj = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

const CORTES: Record<string, string> = {
  gasto: "Se llegó al tope de gasto antes de terminar.",
  tiempo: "Se llegó al tope de tiempo antes de terminar.",
};

const QUE_CAMBIA: Record<CambioDelModelo["que"], string> = {
  cortar: "Cortar",
  no_cortar: "No cortar",
  dejar_afuera: "Dejar afuera a propósito",
  piso: "Es piso, no pared:",
  pared: "Es pared, no piso:",
  completar: "Completar hasta donde llega tu modelo:",
};

/** El instructivo en pocas frases. Las escribe la IA; cuántos avisos junta cada una y cuáles se resuelven, el motor. */
function EnPocasPalabras({ p }: { p: PropuestaIA }) {
  if (p.resumen.length === 0) return null;
  return (
    <div className="rounded-md bg-base-200/60 p-2">
      <p className="pb-1 text-[11px] text-base-content/60">El instructivo en pocas palabras, según la IA</p>
      <ul className="space-y-1.5">
        {p.resumen.map((f, i) => (
          <li key={i}>
            {f.texto}
            <details className="text-[11px] text-base-content/65">
              <summary className="cursor-pointer">
                {f.avisos.length === 1 ? "1 aviso" : `${f.avisos.length} avisos`}
                {f.seResuelven > 0 &&
                  (f.seResuelven === f.avisos.length
                    ? "; con todos los cambios de abajo, resuelto"
                    : `; con todos los cambios de abajo se ${f.seResuelven === 1 ? "resuelve 1" : `resuelven ${f.seResuelven}`}`)}
              </summary>
              <ul className="ml-3 list-disc">
                {f.avisos.map((a, k) => (
                  <li key={k}>{a}</li>
                ))}
              </ul>
            </details>
          </li>
        ))}
      </ul>
      {p.sinResumir > 0 && (
        <p className="pt-1 text-[11px] text-base-content/65">
          Además hay {p.sinResumir === 1 ? "1 aviso que estas frases no nombran" : `${p.sinResumir} avisos que estas frases no nombran`}: están en la lista completa.
        </p>
      )}
    </div>
  );
}

/** Lo que la IA cambiaría de la lectura del modelo; el usuario marca lo que acepta. */
function Revision({
  p,
  elegidos,
  onElegir,
  fijo,
}: {
  p: PropuestaIA;
  elegidos: Set<string>;
  onElegir: (id: string) => void;
  fijo: boolean;
}) {
  const bajan = p.medidas.filter((m) => m.despues < m.antes);
  const suben = p.medidas.filter((m) => m.despues > m.antes);
  const enPalabras = (ms: PropuestaIA["medidas"]) => ms.map((m) => `${m.que.toLowerCase()}, de ${m.antes} a ${m.despues}`).join("; ");
  return (
    <div className="space-y-2 text-xs leading-snug">
      {p.corte && <p className="text-amber-600 dark:text-amber-400">{CORTES[p.corte] ?? "La IA se cortó antes de terminar."}</p>}
      <EnPocasPalabras p={p} />
      {p.cambios.length === 0 ? (
        <p>
          {p.corte
            ? "No llegó a proponer ningún cambio. No quiere decir que esté todo bien: abajo está lo que alcanzó a mirar y probar."
            : "Miró el modelo planta por planta y no encontró nada para cambiar en qué se corta y qué no."}
        </p>
      ) : (
        <>
          <p>Encontró {p.cambios.length === 1 ? "1 cosa" : `${p.cambios.length} cosas`} para cambiar.{fijo ? "" : " Dejá marcado lo que aceptás:"}</p>
          <ul className="space-y-1.5">
            {p.cambios.map((c) => (
              <li key={`${c.id}-${c.que}`}>
                <label className="flex cursor-pointer items-start gap-2">
                  <input
                    type="checkbox"
                    className="checkbox checkbox-xs mt-0.5"
                    checked={elegidos.has(c.id)}
                    disabled={fijo}
                    onChange={() => onElegir(c.id)}
                  />
                  <span>
                    <b>{QUE_CAMBIA[c.que]}</b> {[c.que === "cortar" || c.que === "dejar_afuera" ? null : c.id, c.nombre].filter(Boolean).join(" · ") || "una parte sin nombre"}{" "}
                    <span className="text-base-content/65">({c.medida})</span>
                    {c.motivo && <span className="block text-base-content/80">{c.motivo}</span>}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          {bajan.length > 0 && <p>Con todo esto, según el motor, mejora: {enPalabras(bajan)}.</p>}
          {suben.length > 0 && (
            <p className="text-amber-600 dark:text-amber-400">
              {bajan.length > 0 ? "Y a cambio aumenta" : "Con todo esto, según el motor, aumenta"}: {enPalabras(suben)}. Eso se resuelve después, con los encastres.
            </p>
          )}
          {p.veredictoAntes !== p.veredictoDespues && (
            <p>
              La maqueta pasa de <b>{VEREDICTOS[p.veredictoAntes]}</b> a <b>{VEREDICTOS[p.veredictoDespues]}</b>.
            </p>
          )}
        </>
      )}
      {p.informe && <Informe texto={p.informe} />}
    </div>
  );
}

function Informe({ texto }: { texto: string }) {
  return (
    <div className="rounded-md bg-base-200/60 p-2">
      <p className="pb-1 text-[11px] text-base-content/60">Lo que cuenta la IA</p>
      <p className="whitespace-pre-line">{texto}</p>
    </div>
  );
}

function Propuesta({ p }: { p: PropuestaIA }) {
  const conIA = !p.sinIA && p.iaCambio;
  return (
    <div className="space-y-2 text-xs leading-snug">
      {p.corte && <p className="text-amber-600 dark:text-amber-400">{CORTES[p.corte] ?? "La IA se cortó antes de terminar."}</p>}
      {p.accion ? (
        <p>
          {p.veredictoAntes === p.veredictoDespues ? (
            <>
              La maqueta mejora, pero sigue <b>{VEREDICTOS[p.veredictoDespues]}</b>.
            </>
          ) : (
            <>
              La maqueta pasa de <b>{VEREDICTOS[p.veredictoAntes]}</b> a <b>{VEREDICTOS[p.veredictoDespues]}</b>, medido por
              el motor.
            </>
          )}
          {!p.sinIA && !p.iaCambio && " Los cambios los encontró el motor; la IA revisó lo que queda y no encontró nada mejor."}
        </p>
      ) : (
        <p>No se encontró ningún cambio que mejore la maqueta. Queda como estaba. Si lo que falta es una parte del edificio, probá primero con “{TEXTOS.modelo.boton}”.</p>
      )}
      {p.accion && p.medidas.length > 0 && (
        <table className="w-full text-[11px]">
          <thead className="text-base-content/60">
            <tr>
              <th className="text-left font-normal">Lo que mide el motor</th>
              <th className="text-right font-normal">Antes</th>
              {conIA && <th className="text-right font-normal">Motor solo</th>}
              <th className="text-right font-normal">{conIA ? "Con la IA" : "Después"}</th>
            </tr>
          </thead>
          <tbody>
            {p.medidas.map((m) => (
              <tr key={m.que} className="border-t border-base-300/40">
                <td className="py-0.5">{m.que}</td>
                <td className="text-right tabular-nums">{m.antes}</td>
                {conIA && <td className="text-right tabular-nums">{m.motor}</td>}
                <td className={`text-right tabular-nums ${m.despues < m.antes ? "font-semibold" : ""}`}>{m.despues}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {p.recuperadas.length > 0 && (
        <p>Se vuelven a cortar partes de tu modelo que habían quedado afuera: {p.recuperadas.join(", ")}.</p>
      )}
      {p.empeora.length > 0 && (
        <p className="text-amber-600 dark:text-amber-400">A cambio, empeora: {p.empeora.join(", ").toLowerCase()}.</p>
      )}
      {p.omitidas.length > 0 && (
        <p className="text-amber-600 dark:text-amber-400">Estas piezas dejan de cortarse: {p.omitidas.join(", ")}.</p>
      )}
      {p.informe && <Informe texto={p.informe} />}
    </div>
  );
}

const TEXTOS: Record<PasoArregloIA, { boton: string; ayuda: string; titulo: string }> = {
  modelo: {
    boton: "Que la IA revise el modelo",
    ayuda:
      "Compara tu modelo con las piezas que salen: te dice si falta algo, si algo está de más o si una pared salió corta, y te resume el instructivo. Vos elegís qué aceptar.",
    titulo: "Revisión del modelo",
  },
  encastres: {
    boton: "Que la IA resuelva lo que queda",
    ayuda: "Prueba arreglos en los encastres y el motor mide cada uno. No cambia nada sin tu OK.",
    titulo: "Arreglo con IA",
  },
};

/**
 * Los dos pasos de la IA (CONTRATO §7.15): revisar cómo se leyó el modelo, siempre, y resolver los
 * encastres que queden. Propone; el antes y el después los mide el motor, y no cambia nada hasta
 * que se apriete "Aplicar".
 */
export default function ArregloConIA({
  servicio,
  veredicto,
  ocupado,
  onAplicar,
}: {
  servicio: ServicioArregloIA<void>;
  veredicto: Veredicto;
  ocupado: boolean;
  onAplicar: (accion: AccionProblema) => void;
}) {
  const [arreglo, setArreglo] = useState<ArregloIA | null>(null);
  const [paso, setPaso] = useState<PasoArregloIA>("modelo");
  const [sinMarcar, setSinMarcar] = useState<Set<string>>(new Set());
  const [clave, setClave] = useState("");
  const [empezando, setEmpezando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Otra persona la está usando: se dice, pero no es una falla. */
  const [ocupadaPorOtro, setOcupadaPorOtro] = useState<string | null>(null);
  const [apretado, setApretado] = useState(false);
  const servicioRef = useRef(servicio);
  servicioRef.current = servicio;
  const corriendo = arreglo?.estado === "corriendo";
  const id = arreglo?.id;
  const proyecto = servicio.proyecto ?? null;

  // Al recargar la página (o volver a esta pantalla) se retoma el que estaba en marcha o el que terminó.
  useEffect(() => {
    const g = arregloGuardado(proyecto);
    if (!g) return;
    let vivo = true;
    let timer: ReturnType<typeof setTimeout>;
    const retomar = async (intento: number) => {
      try {
        const a = await servicioRef.current.ver(g.id);
        if (!vivo) return;
        setPaso(g.paso);
        setClave(g.clave);
        setArreglo(a);
      } catch (e) {
        if (!vivo) return;
        if (e instanceof ArregloPerdidoError) guardarArreglo(proyecto, null);
        else if (intento < 5) timer = setTimeout(() => void retomar(intento + 1), 2000);
      }
    };
    void retomar(1);
    return () => {
      vivo = false;
      clearTimeout(timer);
    };
  }, [proyecto]);

  // Cancelado o con error no hay nada que retomar.
  const terminoMal = arreglo?.estado === "cancelado" || arreglo?.estado === "error";
  useEffect(() => {
    if (terminoMal) guardarArreglo(proyecto, null);
  }, [terminoMal, proyecto]);

  useEffect(() => {
    if (!corriendo || !id) return;
    let vivo = true;
    let fallos = 0;
    let timer: ReturnType<typeof setTimeout>;
    const mirar = async () => {
      try {
        const a = await servicioRef.current.ver(id);
        if (!vivo) return;
        fallos = 0;
        setArreglo(a);
        if (a.estado !== "corriendo") return;
      } catch (e) {
        if (!vivo) return;
        fallos += 1;
        if (e instanceof ArregloPerdidoError) guardarArreglo(proyecto, null);
        if (fallos >= 5 || e instanceof ArregloPerdidoError) {
          setArreglo(null);
          setError(e instanceof Error ? e.message : "Se perdió la conexión con el arreglo.");
          return;
        }
      }
      timer = setTimeout(mirar, 1500);
    };
    timer = setTimeout(mirar, 700);
    return () => {
      vivo = false;
      clearTimeout(timer);
    };
  }, [corriendo, id, proyecto]);

  const empezar = async (cual: PasoArregloIA) => {
    setError(null);
    setOcupadaPorOtro(null);
    setPaso(cual);
    setSinMarcar(new Set());
    setApretado(false);
    setEmpezando(true);
    try {
      const suya = huella(servicio.clave());
      setClave(suya);
      const a = await servicio.empezar(undefined, cual);
      guardarArreglo(proyecto, { id: a.id, paso: cual, clave: suya });
      setArreglo(a);
    } catch (e) {
      if (e instanceof IAOcupadaError) setOcupadaPorOtro(e.message);
      else setError(e instanceof Error ? e.message : "No se pudo empezar.");
    } finally {
      setEmpezando(false);
    }
  };
  const cerrar = () => {
    guardarArreglo(proyecto, null);
    setArreglo(null);
    setApretado(false);
  };

  const propuesta = arreglo?.estado === "listo" ? arreglo.propuesta : null;
  const elegidos = new Set((propuesta?.cambios ?? []).map((c) => c.id).filter((c) => !sinMarcar.has(c)));
  const conLista = paso === "modelo" && (propuesta?.cambios.length ?? 0) > 0;
  const accion: AccionProblema | null = !propuesta?.accion
    ? null
    : !conLista
      ? propuesta.accion
      : {
          ...propuesta.accion,
          etiqueta: elegidos.size === propuesta.cambios.length ? "Aplicar los cambios" : `Aplicar lo marcado (${elegidos.size})`,
          aplicar: aplicarElegidos(propuesta.cambios.filter((c) => elegidos.has(c.id))),
        };
  const otroEstado = arreglo !== null && huella(servicio.clave()) !== clave;
  // Con "Deshacer" la maqueta vuelve al estado del pedido: la propuesta vale de nuevo.
  const aplicado = apretado && (ocupado || otroEstado);
  const cambio = propuesta !== null && !apretado && otroEstado;
  const marco = "mx-2 mt-2 rounded-lg border border-base-300 bg-base-100 p-3 space-y-2";

  if (!arreglo)
    return (
      <section className={marco} aria-label="Arreglo con IA">
        {(["modelo", "encastres"] as const)
          // Con todo encastrado no queda nada que resolver; el modelo se puede revisar siempre.
          .filter((x) => x === "modelo" || veredicto !== "listo")
          .map((x) => (
            <div key={x} className="space-y-1">
              <button
                type="button"
                className="btn btn-sm btn-outline w-full"
                disabled={ocupado || empezando}
                onClick={() => void empezar(x)}
              >
                <Sparkles size={14} aria-hidden /> {empezando && paso === x ? "Empezando…" : TEXTOS[x].boton}
              </button>
              <p className="text-[11px] leading-snug text-base-content/65">{TEXTOS[x].ayuda}</p>
            </div>
          ))}
        {ocupadaPorOtro && <p role="status" className="rounded-md bg-base-200/70 px-2 py-1.5 text-xs">{ocupadaPorOtro}</p>}
        {error && <p role="alert" className="text-xs text-error">{error}</p>}
      </section>
    );

  return (
    <section className={marco} aria-label="Arreglo con IA">
      <div className="flex items-center justify-between gap-2">
        <h4 className="flex items-center gap-1.5 text-xs font-semibold">
          <Sparkles size={14} aria-hidden />
          {corriendo ? "La IA está trabajando" : aplicado ? "Cambios aplicados" : TEXTOS[paso].titulo}
        </h4>
        <span className="text-[11px] tabular-nums text-base-content/65">
          {reloj(arreglo.segundos)} · {propuesta?.sinIA ? "sin gasto" : dolares(arreglo.gastoUsd)}
        </span>
      </div>

      {corriendo && (
        <p role="status" className="text-xs leading-snug">
          {arreglo.nota ??
            (arreglo.etapa !== "motor"
              ? "Pensando el próximo paso…"
              : paso === "modelo"
                ? "Preparando los dibujos de cada planta."
                : "Primero prueba el motor solo, sin gastar.")}
        </p>
      )}
      {arreglo.estado === "error" && <p role="alert" className="text-xs text-error">{arreglo.error}</p>}
      {arreglo.estado === "cancelado" && (
        <p className="text-xs">
          {arreglo.motivo === "nadie_mira" ? "Se canceló sola: pasaron 5 minutos sin que nadie la mirara." : "Cancelado."} La maqueta quedó como
          estaba.
        </p>
      )}
      {propuesta?.sinIA && propuesta.accion && (
        <p className="text-xs">Alcanzó con el motor: no hizo falta usar la IA.</p>
      )}
      {propuesta && paso === "encastres" && <Propuesta p={propuesta} />}
      {propuesta && paso === "modelo" && (
        <Revision
          p={propuesta}
          elegidos={elegidos}
          fijo={ocupado || aplicado || cambio}
          onElegir={(c) =>
            setSinMarcar((s) => {
              const n = new Set(s);
              if (!n.delete(c)) n.add(c);
              return n;
            })
          }
        />
      )}

      {arreglo.pasos.length > 0 && (
        <details open={corriendo} className="text-[11px]">
          <summary className="cursor-pointer text-base-content/65">Lo que fue haciendo ({arreglo.pasos.length})</summary>
          <ol className="mt-1 max-h-56 space-y-1.5 overflow-y-auto pr-1">
            {[...arreglo.pasos].reverse().map((p, i) => (
              <li key={arreglo.pasos.length - i} className="border-t border-base-300/40 pt-1 leading-snug">
                {p.nota && <p className="text-base-content/80">{p.nota}</p>}
                <p>{p.texto}</p>
                {p.resultado && <p className="text-base-content/65">{p.resultado}</p>}
              </li>
            ))}
          </ol>
        </details>
      )}

      {cambio && (
        <p className="text-xs text-amber-600 dark:text-amber-400">
          Cambiaste la maqueta desde que lo pediste: esta propuesta ya no vale. Pedila de nuevo.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {corriendo && (
          <button type="button" className="btn btn-xs btn-ghost" onClick={() => void servicio.cancelar(arreglo.id).then(setArreglo, () => {})}>
            Cancelar
          </button>
        )}
        {accion && !aplicado && !cambio && (
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={ocupado || (conLista && elegidos.size === 0)}
            onClick={() => {
              onAplicar(accion);
              setApretado(true);
              guardarArreglo(proyecto, null);
            }}
          >
            {accion.etiqueta}
          </button>
        )}
        {!corriendo && (
          <button type="button" className="btn btn-sm btn-ghost" onClick={cerrar}>
            {propuesta?.accion && !aplicado ? "Descartar" : "Cerrar"}
          </button>
        )}
      </div>
    </section>
  );
}
