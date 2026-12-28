"use client";

import AvisoPlaca from "@/components/AvisoPlaca";
import { faltaElTamano } from "@/core/medidas-modelo";
import { decisionesPorPar } from "@/core/decisiones-por-par";
import { Suspense, useState, useCallback, useEffect, useMemo, useRef, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { BookOpen } from "lucide-react";
import { useProjectContext } from "@/context/ProjectContext";
import { useAuth } from "@/context/AuthContext";
import PaymentScreen from "@/components/PaymentScreen";
import VerificacionPanel from "@/components/VerificacionPanel";
import ProbetaCard from "@/components/ProbetaCard";
import EstadoAlDescargar from "@/components/EstadoAlDescargar";
import { leerSacadas, piezasSacadas } from "@/core/piezas-sacadas";
import { recordarRanurasQueFallan } from "@/core/ranuras-que-fallan";
import type { Verificacion } from "@/core/verificacion";
import {
  base64ToBlob,
  generateProjectFiles,
  userCutsForApi,
  flexForApi,
  markLinesForApi,
  ribsForApi,
  columnsForApi,
  opcionesDeArmado,
  operacionesParaApi,
  type SplitOperation,
  EnsambleNoArmaError,
  PagoRequeridoError,
} from "@/services/api";
import { ErrorDelServidor } from "@/services/api-errors";
import { extractAssemblyGuideFromZip } from "@/core/assembly-guide";
import { correccionesParaApi } from "@/core/correcciones-borde";
import { edicionesParaApi } from "@/core/ediciones-borde";
import { aceptarTerminos } from "@/services/users";
import { usePago } from "@/core/pago";
import {
  confirmarPago,
  estadoDelPago,
  iniciarPago,
  reutilizarPago,
  usarCodigo,
  type EstadoDelPago,
  type ModeloAPagar,
} from "@/services/pago";
import ContenidoDescarga from "@/components/ContenidoDescarga";
import { textoSinGuardar } from "@/core/guardado-del-proyecto";
import MiniPlanchas from "@/components/MiniPlanchas";
import Tapete from "@/components/Tapete";
import { comoSeUne } from "@/core/como-se-une";
import { espesorMm, listaCorta, pendientesDelTrabajo, planchasPorTipo, textoMaterial, textoPlanchas } from "@/core/planchas-corte";
import { useRegisterFlowNav } from "@/hooks/useRegisterFlowNav";
import { INTENCION_PROBETA, useUIStore } from "@/stores/uiStore";

/** "1:05": minutos y segundos. */
function reloj(seg: number): string {
  return `${Math.floor(seg / 60)}:${String(seg % 60).padStart(2, "0")}`;
}

/**
 * A9: la espera de la generación, con texto desde el primer instante y el
 * tiempo que lleva. No hay porcentaje: el backend no informa su avance.
 */
function EsperaGenerando({ desde, children }: { desde: number; children?: ReactNode }) {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setAhora(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const seg = Math.max(0, Math.floor((ahora - desde) / 1000));
  return (
    <Marco>
      <div className="card bg-base-100 border border-base-300 w-full max-w-lg">
        <div className="card-body gap-4">
          <div className="flex items-center gap-3" role="status">
            <span className="loading loading-spinner loading-lg text-primary" />
            <div>
              <p className="font-medium">Generando los archivos de corte en el servidor…</p>
              <p className="text-xs text-base-content/60">
                Arma las piezas a escala, controla que el archivo de corte coincida con ellas y arma el .zip.
                Lleva <span className="tabular-nums">{reloj(seg)}</span>; en modelos grandes puede pasar del
                minuto. No cierres esta pestaña.
              </p>
            </div>
          </div>
          {children}
        </div>
      </div>
    </Marco>
  );
}

/** El servidor no generó: qué dijo y, si lo mandó, en qué piezas y qué se puede hacer. */
interface FalloAlGenerar {
  mensaje: string;
  piezas: string[];
  queHacer: string | null;
  /** Con el mismo trabajo va a fallar igual: no se ofrece probar de nuevo. */
  seRepite: boolean;
}

function falloDe(e: unknown): FalloAlGenerar {
  const x = e instanceof ErrorDelServidor ? e : null;
  const contorno = x?.code === "contorno_abierto";
  return {
    mensaje: e instanceof Error && e.message ? e.message : "El servidor no pudo generar los archivos.",
    piezas: x?.piezas ?? [],
    // Sólo lo que el servidor comprobó para este archivo: acá no se propone nada por cuenta propia.
    queHacer: x?.queHacer ?? null,
    seRepite: contorno,
  };
}

/** A1: qué pasó y por dónde se sigue. Nada de «Para el láser»: no hay ningún archivo. */
function NoSeGenero({
  fallo,
  onPlanchas,
  onRevision,
  onDeNuevo,
}: {
  fallo: FalloAlGenerar;
  onPlanchas?: () => void;
  onRevision: () => void;
  onDeNuevo: () => void;
}) {
  return (
    <section role="alert" aria-label="No se generó nada" className="max-w-2xl space-y-3 rounded-lg border-2 border-error bg-base-100 px-5 py-4">
      <p className="text-lg font-bold">No hay nada para bajar ni para mandar a cortar.</p>
      {fallo.piezas.length > 0 && (
        <p>
          El problema está en {fallo.piezas.length === 1 ? "la pieza" : "las piezas"} <b>{listaCorta(fallo.piezas)}</b>.
        </p>
      )}
      {fallo.queHacer && <p>{fallo.queHacer}</p>}
      <p className="text-sm text-base-content/80">El motivo que dio el servidor: {fallo.mensaje}</p>
      <div className="flex flex-wrap gap-3 pt-1">
        {onPlanchas && (
          <button type="button" className="btn btn-primary min-h-11" onClick={onPlanchas}>
            Volver a planchas
          </button>
        )}
        <button type="button" className={`btn min-h-11 ${onPlanchas ? "btn-outline" : "btn-primary"}`} onClick={onRevision}>
          Volver a la revisión
        </button>
        {!fallo.seRepite && (
          <button type="button" className="btn btn-ghost min-h-11 border border-base-300" onClick={onDeNuevo}>
            Probar de nuevo
          </button>
        )}
      </div>
    </section>
  );
}

/** Pantalla centrada sobre el tapete, entre el encabezado y la barra. */
function Marco({ children }: { children: ReactNode }) {
  return (
    <div className="e2d-tapete flex min-h-screen flex-col items-center justify-center px-4 pb-[calc(var(--flow-bar-h,4.5rem)+1.5rem)] pt-[calc(var(--flow-top-h)+1.5rem)]">
      {children}
    </div>
  );
}

function overridesToRecord(
  overrides: { groupId: number; newCategory: string }[],
): Record<number, string> {
  const out: Record<number, string> = {};
  for (const o of overrides) out[o.groupId] = o.newCategory;
  return out;
}

function decisionsToRecord(decisions: Map<number, number>): Record<number, number> {
  const out: Record<number, number> = {};
  for (const [k, v] of decisions) out[k] = v;
  return out;
}

function PaymentPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  // A9: desde el aviso final de planchas. `generar=1`: arrancar solo (sin pago).
  // `acepto=1`: el aviso ya le mostró que no arma y eligió seguir.
  const generarAlLlegar = searchParams.get("generar") === "1";
  const aceptoAlLlegar = searchParams.get("acepto") === "1";
  const { token, isLoadingAuth } = useAuth();
  const {
    file,
    fileId,
    projectFileName,
    phase1Result,
    savedOverrides,
    savedWallWallDecisions,
    savedMerges,
    savedSplits,
    savedMarks,
    savedUserCuts,
    savedFlex,
    savedMarkLines,
    savedRibs,
    savedColumns,
    vanosAbiertos,
    placaMm,
    cortarEscaleras,
    caras,
    operaciones,
    correccionesDeBorde,
    edicionesDeBorde,
    scale,
    paper,
    pdfPageMode,
    combineSheets,
    minAreaM2,
    sheetConfig,
    isLoadingSession,
    resetProject,
    setAssemblyGuideData,
    nestingData,
    sinGuardar,
  } = useProjectContext();

  const [isGenerating, setIsGenerating] = useState(false);
  const [generandoDesde, setGenerandoDesde] = useState(0);
  /** Del pago. Lo que falla al generar va en `fallo`. */
  const [error, setError] = useState("");
  const [fallo, setFallo] = useState<FalloAlGenerar | null>(null);
  const [download, setDownload] = useState<{ url: string; name: string } | null>(null);
  /** §7.7: los archivos del .zip (`generated_files`), para listarlos en la descarga. */
  const [archivosZip, setArchivosZip] = useState<string[]>([]);
  /**
   * Verificación del backend (CONTRATO_verificacion.md §5). `bloqueo`: el 409 de
   * `/generate` con el reporte. `aceptoNoArma`: el usuario ya vio que no arma y
   * eligió seguir — entonces se genera con `forzar`.
   */
  const [bloqueo, setBloqueo] = useState<{ message: string; verificacion: Verificacion | null } | null>(null);
  const [aceptoNoArma, setAceptoNoArma] = useState(aceptoAlLlegar);
  /** La última verificación del nesting: con el mismo estado que se va a generar. */
  const verificacionPrevia = nestingData?.verificacion;
  /** Lo mismo que se vio en el aviso de Planchas: veredicto, renglones y lo cambiado a mano. */
  const pendientes = useMemo(
    () =>
      pendientesDelTrabajo(
        nestingData,
        piezasSacadas(savedOverrides, phase1Result?.groups ?? [], leerSacadas(fileId)),
      ),
    [nestingData, savedOverrides, phase1Result, fileId],
  );

  // El cobro: lo prende el backend, y es el backend el que dice si este modelo ya está pago.
  const cobra = usePago((p) => p.activo);
  /** Ya se sabe si se cobra y quién está conectado: antes no se arranca nada solo. */
  const resuelto = usePago((p) => p.leida) && !isLoadingAuth;
  const nombreModelo = file?.name ?? projectFileName ?? "model.obj";
  const [estadoPago, setEstadoPago] = useState<EstadoDelPago | null>(null);
  useEffect(() => {
    setEstadoPago(null);
    if (!cobra || !token || !fileId) return;
    let vigente = true;
    estadoDelPago({ file_id: fileId, original_filename: nombreModelo }, token)
      .then((e) => vigente && setEstadoPago(e))
      .catch((e: unknown) => {
        if (!vigente) return;
        setEstadoPago({ pagado: null, reutilizables: [] });
        setError(e instanceof Error ? e.message : "No pudimos ver si este proyecto ya está pago.");
      });
    return () => {
      vigente = false;
    };
  }, [cobra, token, fileId, nombreModelo]);
  const faltaPagar = cobra && !estadoPago?.pagado;

  useEffect(() => {
    // Sin saber cuánto mide el edificio no se sigue: se contesta en Subir.
    if (!isLoadingSession && (!phase1Result || faltaElTamano(phase1Result))) {
      router.replace("/home");
    }
  }, [isLoadingSession, phase1Result, router]);

  useEffect(() => {
    return () => {
      if (download) URL.revokeObjectURL(download.url);
    };
  }, [download]);

  const triggerDownload = useCallback((blob: Blob, name: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setDownload({ url, name });
    setIsGenerating(false);
  }, []);

  const handleFinish = useCallback(() => {
    if (download) URL.revokeObjectURL(download.url);
    resetProject();
    router.push("/home");
  }, [download, resetProject, router]);

  const handleGoToAssembly = useCallback(() => {
    router.push("/review?assembly=1");
  }, [router]);

  const proceedToGeneration = useCallback(async (forzarArg?: boolean) => {
    if (!phase1Result || !fileId) return;
    const forzar = forzarArg ?? aceptoNoArma;

    setIsGenerating(true);
    setGenerandoDesde(Date.now());
    setError("");
    setFallo(null);
    setBloqueo(null);

    const stem =
      file?.name.replace(/\.[^.]+$/, "") ??
      projectFileName?.replace(/\.[^.]+$/, "") ??
      phase1Result.stem;

    try {
      const backendRes = await generateProjectFiles({
        file_id: fileId,
        original_filename: file?.name ?? projectFileName ?? "model.obj",
        axis: phase1Result.appliedAxis,
        scale_denom: scale,
        paper,
        page_mode: pdfPageMode,
        combine_sheets: combineSheets,
        min_area_m2: minAreaM2,
        sheet_config: {
          width_m: sheetConfig.widthM,
          height_m: sheetConfig.heightM,
          gap_m: sheetConfig.gapM,
        },
        overrides: overridesToRecord(savedOverrides),
        wall_wall_decisions: decisionsToRecord(savedWallWallDecisions),
        wall_wall_decisions_by_pair: decisionesPorPar(
          savedWallWallDecisions,
          phase1Result.wallWallJoints ?? [],
        ),
        merges: savedMerges,
        splits: savedSplits.map((s): SplitOperation => ({ group_id: s.groupId, mode: s.mode })),
        marks: savedMarks,
        user_cuts: userCutsForApi(savedUserCuts),
        flex: flexForApi(savedFlex),
        mark_lines: markLinesForApi(savedMarkLines),
        ribs: ribsForApi(savedRibs),
        columns: columnsForApi(savedColumns),
        // Siempre se pide el bloqueo: si no arma, el backend no genera y
        // devuelve el reporte. `forzar` es la salida "Generar igual".
        bloquear_si_no_arma: true,
        forzar,
        ...opcionesDeArmado(vanosAbiertos, caras, placaMm, cortarEscaleras),
        ...operacionesParaApi(operaciones),
        ...correccionesParaApi(correccionesDeBorde),
        ...edicionesParaApi(edicionesDeBorde),
      }, token);

      if (!backendRes.zip_base64) {
        throw new Error("El backend no devolvió el archivo ZIP.");
      }

      // El backend ya no arma guia_ensamble.pdf (desde junio): el instructivo es el
      // interactivo. Antes acá se avisaba "la guía falló al generarse" en cada descarga.
      setArchivosZip(Array.isArray(backendRes.generated_files) ? backendRes.generated_files : []);
      const guideJson = await extractAssemblyGuideFromZip(backendRes.zip_base64);
      setAssemblyGuideData(guideJson);

      recordarRanurasQueFallan(fileId, null);
      triggerDownload(
        base64ToBlob(backendRes.zip_base64),
        backendRes.zip_filename ?? `${stem}_planos.zip`,
      );
    } catch (backendErr: unknown) {
      if (backendErr instanceof EnsambleNoArmaError) {
        setBloqueo({ message: backendErr.message, verificacion: backendErr.verificacion });
        setIsGenerating(false);
        return;
      }
      if (backendErr instanceof PagoRequeridoError) {
        // Se prendió el cobro, o venció el pago, con esta pantalla abierta.
        usePago.setState({ activo: true });
        setEstadoPago({ pagado: null, reutilizables: [] });
        setIsGenerating(false);
        return;
      }
      console.error(backendErr);
      setFallo(falloDe(backendErr));
      // Se tocan en Planchas: allá se marcan.
      recordarRanurasQueFallan(fileId, backendErr instanceof ErrorDelServidor ? backendErr.elementos : null);
      setIsGenerating(false);
    }
  }, [
    phase1Result,
    file,
    fileId,
    projectFileName,
    scale,
    paper,
    pdfPageMode,
    combineSheets,
    minAreaM2,
    sheetConfig,
    savedOverrides,
    savedWallWallDecisions,
    savedMerges,
    savedSplits,
    savedMarks,
    savedUserCuts,
    savedFlex,
    savedMarkLines,
    savedRibs,
    savedColumns,
    vanosAbiertos,
    placaMm,
    cortarEscaleras,
    caras,
    operaciones,
    correccionesDeBorde,
    edicionesDeBorde,
    triggerDownload,
    setAssemblyGuideData,
    token,
    aceptoNoArma,
  ]);

  /** Las acciones del pago van con este modelo y esta cuenta. */
  const conCuenta = useCallback(
    <T,>(accion: (modelo: ModeloAPagar, token: string) => Promise<T>): Promise<T> => {
      if (!token || !fileId) return Promise.reject(new Error("Tenés que iniciar sesión para continuar."));
      return accion({ file_id: fileId, original_filename: nombreModelo }, token);
    },
    [token, fileId, nombreModelo],
  );
  const handleListo = () => {
    autoGenerado.current = true;
    setEstadoPago({ pagado: { pagoId: "", nombre: nombreModelo, vence: null, cambiosQueQuedan: 0 }, reutilizables: [] });
    void proceedToGeneration();
  };
  const handleRevisarEnsamble = useCallback(() => router.push("/review?assembly=1"), [router]);
  const estado = (
    <EstadoAlDescargar
      sinGuardar={sinGuardar ? textoSinGuardar(Boolean(token)) : null}
      p={pendientes}
      onRevisar={handleRevisarEnsamble}
      onAbrirNudo={(grupos) => router.push(`/review?assembly=1&nudo=${grupos.join(",")}`)}
    />
  );
  const handleAcceptTerms = useCallback(async () => {
    if (!token) throw new Error("Tenés que iniciar sesión para continuar.");
    await aceptarTerminos(token);
  }, [token]);

  // A9: sin pago, el botón del aviso final ya es "Generar": se arranca solo.
  const autoGenerado = useRef(false);
  useEffect(() => {
    if (!resuelto || faltaPagar || !generarAlLlegar || autoGenerado.current) return;
    if (isLoadingSession || !phase1Result || !fileId) return;
    // No arma y no lo aceptó en el aviso: primero se le muestra (más abajo).
    if (verificacionPrevia?.veredicto === "no_arma" && !aceptoNoArma) return;
    autoGenerado.current = true;
    void proceedToGeneration();
  }, [resuelto, faltaPagar, generarAlLlegar, isLoadingSession, phase1Result, fileId, verificacionPrevia, aceptoNoArma, proceedToGeneration]);

  const stemDescarga =
    file?.name.replace(/\.[^.]+$/, "") ??
    projectFileName?.replace(/\.[^.]+$/, "") ??
    phase1Result?.stem ??
    "modelo";
  const contenido = (zipNombre?: string, entreMedio?: ReactNode) => (
    <ContenidoDescarga
      stem={stemDescarga}
      combineSheets={combineSheets}
      pageMode={pdfPageMode}
      escala={scale}
      nesting={nestingData}
      zipNombre={zipNombre}
      archivos={zipNombre ? archivosZip : []}
    >
      {entreMedio}
    </ContenidoDescarga>
  );

  // Qué se ve ahora; la barra de abajo sale de lo mismo.
  const generando =
    isGenerating || (!faltaPagar && generarAlLlegar && !error && !fallo && !(verificacionPrevia?.veredicto === "no_arma" && !aceptoNoArma));
  const vista: "otra" | "lista" | "por_generar" | "fallo" =
    isLoadingSession || !phase1Result
      ? "otra"
      : download
        ? "lista"
        : bloqueo || generando || (verificacionPrevia?.veredicto === "no_arma" && !aceptoNoArma) || faltaPagar
          ? "otra"
          : fallo
            ? "fallo"
            : "por_generar";
  const union = useMemo(() => comoSeUne(nestingData), [nestingData]);
  const conRanuras = union ? union.cortan.length > 0 : null;
  /** C1: si la maqueta se pega, la probeta no se ofrece también en la barra; su botón queda en la tarjeta. */
  const probetaEnBarra = conRanuras !== false;
  const bajarDeNuevo = () => {
    if (!download) return;
    const a = document.createElement("a");
    a.href = download.url;
    a.download = download.name;
    a.click();
  };
  useRegisterFlowNav(
    isGenerating
      ? {}
      : {
          backLabel: "Volver",
          onBack: () => router.push(nestingData ? "/nesting" : "/review"),
          ...(vista === "otra"
            ? {}
            : {
                nextLabel: vista === "lista" ? "Descargar de nuevo" : "Descargar .zip",
                nextIcon: "bajar" as const,
                onNext: vista === "lista" ? bajarDeNuevo : () => void proceedToGeneration(),
                ...(vista === "fallo"
                  ? { canNext: false }
                  : probetaEnBarra
                    ? {
                        secondaryLabel: "Descargar probeta",
                        onSecondary: () => useUIStore.getState().emitIntent(INTENCION_PROBETA),
                      }
                    : {}),
              }),
        },
  );
  if (isLoadingSession) return null;
  if (!phase1Result) return null;

  if (vista === "lista" || vista === "por_generar" || vista === "fallo") {
    const planchas = nestingData ? textoPlanchas(planchasPorTipo(nestingData, combineSheets), nestingData.config) : null;
    return (
      <main className="flex min-h-screen flex-col pb-[calc(var(--flow-bar-h,4.5rem)+2.5rem)] pt-[var(--flow-top-h)] lg:flex-row">
        <Tapete className="lg:flex-1">
          <h1 className="mx-5 mt-4 text-3xl font-bold leading-[1.1] md:mx-10 md:mt-8 md:text-[2.5rem]">
            {/* «Están listas» sólo si no queda nada por mirar: si no, contradice al cartel de abajo. */}
            {vista === "fallo" ? "No se generaron los archivos" : pendientes.hayAlgo ? "Tus archivos de corte" : "Tus planchas están listas"}
          </h1>
          <p className="mx-5 mt-2 md:mx-10 md:text-lg">
            {textoMaterial(espesorMm(nestingData?.verificacion))} · escala 1:{scale}
            {planchas && <> · {planchas}</>}
          </p>
          <AvisoPlaca elegida={placaMm} calculada={nestingData?.verificacion?.espesorPlacaMm} />
          {/* Primero esto, también en el celular: lo de abajo puede ser largo. */}
          {fallo && (
            <div className="mx-5 mt-5 md:mx-10">
              <NoSeGenero
                fallo={fallo}
                onPlanchas={nestingData ? () => router.push("/nesting") : undefined}
                onRevision={handleRevisarEnsamble}
                onDeNuevo={() => void proceedToGeneration()}
              />
            </div>
          )}
          {/* Antes que el dibujo: con pantallas bajas, abajo quedaba cortado por la barra. */}
          <div className="mx-5 my-5 md:mx-10 md:mb-2">
            {estado}
          </div>
          {nestingData && (
            <div className="hidden flex-1 flex-col justify-center px-10 py-6 lg:flex">
              <MiniPlanchas nesting={nestingData} />
            </div>
          )}
        </Tapete>
        {vista !== "fallo" && (
          <aside className="flex w-full flex-col gap-5 bg-base-100 px-5 py-7 md:px-9 lg:w-[45%] lg:max-w-[42rem]">
            {download && (
              <div role="status">
                <p className="text-lg font-bold">¡Listo! El .zip se descargó</p>
                <p className="text-base-content/60">
                  Si no empezó,{" "}
                  <a href={download.url} download={download.name} className="link">
                    bajalo de nuevo
                  </a>
                  .
                </p>
              </div>
            )}
            {/* Antes que los textos: quedaba debajo del borde de la pantalla. */}
            {download && (
              <div className="flex flex-wrap gap-3">
                <button type="button" className="btn btn-outline gap-2" onClick={handleGoToAssembly}>
                  <BookOpen size={18} />
                  Ver el instructivo de armado
                </button>
                <button type="button" className="btn btn-ghost" onClick={handleFinish}>
                  Empezar con otro modelo
                </button>
              </div>
            )}
            {contenido(
              download?.name,
              <ProbetaCard token={token} destacada enBarra={probetaEnBarra} placaMm={placaMm} conRanuras={conRanuras} />,
            )}
          </aside>
        )}
      </main>
    );
  }

  if (bloqueo) {
    return (
      <Marco>
        <div className="card bg-base-100 border border-base-300 w-full max-w-lg">
          <div className="card-body gap-3">
            <h2 className="text-xl font-bold">La maqueta no arma</h2>
            <p className="text-sm text-base-content/70">{bloqueo.message}</p>
            <div className="rounded-xl border border-base-300/50 overflow-hidden">
              <VerificacionPanel verificacion={bloqueo.verificacion} soloNoArma />
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <button type="button" className="btn btn-primary flex-1" onClick={handleRevisarEnsamble}>
                Revisar
              </button>
              <button
                type="button"
                className="btn btn-outline flex-1"
                onClick={() => void proceedToGeneration(true)}
              >
                Generar igual
              </button>
            </div>
          </div>
        </div>
      </Marco>
    );
  }

  if (isGenerating) {
    return <EsperaGenerando desde={generandoDesde}>{contenido()}</EsperaGenerando>;
  }

  // Llegó con "generar" y está por arrancar: la espera se ve desde el primer instante.
  if (!faltaPagar && generarAlLlegar && !error && !fallo && !(verificacionPrevia?.veredicto === "no_arma" && !aceptoNoArma)) {
    return <EsperaGenerando desde={Date.now()}>{contenido()}</EsperaGenerando>;
  }

  // No arma y el usuario todavía no eligió seguir: se le muestra ANTES de pagar.
  // Si el 409 llegara recién después del pago, se quedaría sin archivos.
  if (verificacionPrevia?.veredicto === "no_arma" && !aceptoNoArma) {
    return (
      <Marco>
        <div className="card bg-base-100 border border-base-300 w-full max-w-lg">
          <div className="card-body gap-3">
            <h2 className="text-xl font-bold">Antes de generar: la maqueta no arma</h2>
            <p className="text-sm text-base-content/70">
              Hay uniones donde las piezas se pisan o no se tocan. Podés revisarlas en el
              instructivo o generar igual.
            </p>
            <div className="rounded-xl border border-base-300/50 overflow-hidden">
              <VerificacionPanel verificacion={verificacionPrevia} soloNoArma />
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <button type="button" className="btn btn-primary flex-1" onClick={handleRevisarEnsamble}>
                Revisar
              </button>
              <button
                type="button"
                className="btn btn-outline flex-1"
                onClick={() => setAceptoNoArma(true)}
              >
                Continuar igual
              </button>
            </div>
          </div>
        </div>
      </Marco>
    );
  }

  if (token && !estadoPago) {
    return (
      <Marco>
        <span className="loading loading-spinner loading-lg text-primary" role="status" aria-label="Cargando" />
      </Marco>
    );
  }

  return (
    <Marco>
      <PaymentScreen
        conSesion={!!token}
        onIniciar={() => conCuenta(iniciarPago)}
        onPago={(paymentId) => conCuenta((_, tk) => confirmarPago(paymentId, tk))}
        reutilizables={estadoPago?.reutilizables ?? []}
        onReutilizar={(pagoId) => conCuenta((m, tk) => reutilizarPago(pagoId, m, tk))}
        onCodigo={(codigo) => conCuenta((m, tk) => usarCodigo(codigo, m, tk))}
        onListo={handleListo}
        onCancel={() => router.push(nestingData ? "/nesting" : "/review")}
        onAcceptTerms={handleAcceptTerms}
        antes={
          error ? (
            <p className="rounded-lg border-2 border-error px-3 py-2" role="alert">
              {error}
            </p>
          ) : aceptoAlLlegar ? (
            <p className="rounded-lg bg-warning/15 px-3 py-2 text-xs">
              La maqueta no arma: lo viste en el aviso anterior y elegiste seguir.
            </p>
          ) : (
            estado
          )
        }
        despues={
          <div className="space-y-3">
            {contenido(undefined, <ProbetaCard token={token} destacada placaMm={placaMm} conRanuras={conRanuras} />)}
          </div>
        }
      />
    </Marco>
  );
}

export default function PaymentPage() {
  return (
    <Suspense fallback={null}>
      <PaymentPageContent />
    </Suspense>
  );
}
