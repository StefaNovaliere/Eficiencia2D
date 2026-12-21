"use client";

import { decisionesPorPar } from "@/core/decisiones-por-par";
import { Suspense, useState, useCallback, useEffect, useRef, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { BookOpen } from "lucide-react";
import { useProjectContext } from "@/context/ProjectContext";
import { useAuth } from "@/context/AuthContext";
import { useSubscription } from "@/context/SubscriptionContext";
import PaymentScreen from "@/components/PaymentScreen";
import VerificacionPanel from "@/components/VerificacionPanel";
import ProbetaCard from "@/components/ProbetaCard";
import { veredictoUnico } from "@/core/revision-resumen";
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
} from "@/services/api";
import { extractAssemblyGuideFromZip } from "@/core/assembly-guide";
import { correccionesParaApi } from "@/core/correcciones-borde";
import { edicionesParaApi } from "@/core/ediciones-borde";
import {
  clearPlanCheckout,
  loadPlanCheckout,
  type PlanCheckoutPayload,
} from "@/services/planCheckout";
import { aceptarTerminos } from "@/services/users";
import { pagoDesactivado } from "@/core/pago";
import ContenidoDescarga from "@/components/ContenidoDescarga";
import MiniPlanchas from "@/components/MiniPlanchas";
import Tapete from "@/components/Tapete";
import { espesorMm, planchasPorTipo, textoMaterial, textoPlanchas } from "@/core/planchas-corte";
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

/**
 * Pago DESACTIVADO (pruebas): con `NEXT_PUBLIC_PAGO_DESACTIVADO=1` en `.env.local`, el último
 * paso no pide sesión, términos ni pago: muestra la verificación y un botón que genera y
 * descarga directo. Sin la variable, todo sigue como siempre (pasarela de Mercado Pago).
 */
const PAGO_DESACTIVADO = pagoDesactivado();

/** Pantalla centrada sobre el tapete, entre el encabezado y la barra. */
function Marco({ children }: { children: ReactNode }) {
  return (
    <div className="e2d-tapete flex min-h-screen flex-col items-center justify-center px-4 pb-[calc(var(--flow-bar-h,4.5rem)+1.5rem)] pt-[calc(var(--flow-top-h)+1.5rem)]">
      {children}
    </div>
  );
}

/** Lo que quedó sin resolver, dicho una vez al lado de la descarga. Nunca calla. */
function EstadoAlDescargar({ v, onRevisar }: { v: Verificacion | null | undefined; onRevisar: () => void }) {
  if (v === undefined) return null;
  // La misma frase que el instructivo: las dos pantallas no pueden decir cosas distintas.
  const u = v && veredictoUnico(v);
  if (u?.nivel === "arma") return null;
  const titulo = u ? u.frase : "No pudimos comprobar si la maqueta arma.";
  return (
    <div className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border-2 bg-base-100 px-5 py-4 ${u?.nivel === "no_arma" ? "border-error" : "border-warning"}`}>
      <div>
        <p className="font-bold">{titulo}</p>
        <p className="text-sm text-base-content/60">{u?.nivel === "mirar" ? "Están en el instructivo, cada una con su lugar." : "Conviene resolverlo antes de cortar."}</p>
      </div>
      <button type="button" className="btn btn-outline" onClick={onRevisar}>
        Volver a revisar
      </button>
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

function PlanPaymentView({ checkout }: { checkout: PlanCheckoutPayload }) {
  const router = useRouter();
  const { token } = useAuth();
  const { planes, selectPlan, refresh } = useSubscription();
  const [error, setError] = useState("");
  const [activating, setActivating] = useState(false);

  const periodoLabel = checkout.periodo === "año" ? "año" : "mes";
  const plan =
    planes.find((p) => p.plan_id === checkout.planNumericId || p.id === checkout.planId) ??
    null;

  const handleCancel = useCallback(() => {
    clearPlanCheckout();
    router.push("/planes");
  }, [router]);

  const activatePlan = useCallback(
    async (options: { mpPaymentId?: string; bypassKey?: string }) => {
      if (!token) {
        setError("Tenés que iniciar sesión para activar el plan.");
        return;
      }

      const planForApi =
        plan ??
        ({
          id: checkout.planId,
          plan_id: checkout.planNumericId,
          slug: String(checkout.planId),
          nombre: checkout.planNombre,
          precio_mensual: checkout.amount,
          moneda: checkout.moneda,
          periodo: checkout.periodo,
          descripcion: "",
          features: [],
        } as const);

      setActivating(true);
      setError("");
      try {
        const result = await selectPlan(planForApi, {
          cuponCodigo: checkout.cuponCodigo,
          mpPaymentId: options.mpPaymentId,
          bypassKey: options.bypassKey,
        });
        if (result.kind === "checkout") {
          window.location.href = result.url;
          return;
        }
        clearPlanCheckout();
        await refresh();
        router.push("/planes?paid=1");
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo activar el plan");
      } finally {
        setActivating(false);
      }
    },
    [token, plan, selectPlan, checkout, refresh, router],
  );

  const handleBypassSuccess = useCallback(async () => {
    const bypassKey = localStorage.getItem("e2d_bypass") ?? "";
    await activatePlan({ bypassKey });
  }, [activatePlan]);

  const handlePaymentApproved = useCallback(
    async (paymentId: string) => {
      try {
        const res = await fetch("/api/mp/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ paymentId }),
        });
        const data = await res.json();
        if (!data.verified) {
          setError(
            `Pago no verificado (estado: ${data.status ?? "desconocido"}). Intentá de nuevo.`,
          );
          return;
        }
        await activatePlan({ mpPaymentId: paymentId });
      } catch {
        setError("Error al verificar el pago.");
      }
    },
    [activatePlan],
  );

  const handleAcceptTerms = useCallback(async () => {
    if (!token) throw new Error("Tenés que iniciar sesión para continuar.");
    await aceptarTerminos(token);
  }, [token]);

  if (activating) {
    return (
      <Marco>
        <div className="card bg-base-100 border border-base-300 w-full max-w-md">
          <div className="card-body items-center justify-center py-16 gap-4">
            <span className="loading loading-spinner loading-lg text-primary" />
            <p className="font-medium text-base-content/80">Activando tu plan…</p>
          </div>
        </div>
      </Marco>
    );
  }

  return (
    <Marco>
      {error && (
        <div className="alert alert-error shadow-lg mb-6 max-w-md w-full">
          <span>{error}</span>
        </div>
      )}
      <PaymentScreen
        amount={checkout.amount}
        currency={checkout.moneda}
        title={`Suscripción ${checkout.planNombre}`}
        description={`Activá el plan ${checkout.planNombre}: ${checkout.moneda} ${checkout.amount.toLocaleString("es-AR")}/${periodoLabel}.`}
        checkoutUrl={checkout.checkoutUrl}
        preferenceTitle={`Eficiencia2D - Plan ${checkout.planNombre}`}
        preferenceItemId={`plan-${checkout.planNumericId}`}
        onPaymentApproved={(id) => void handlePaymentApproved(id)}
        onPaymentError={setError}
        onCancel={handleCancel}
        onBypassSuccess={() => void handleBypassSuccess()}
        onAcceptTerms={handleAcceptTerms}
      />
    </Marco>
  );
}

function PaymentPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const fromPlan = searchParams.get("from") === "plan";
  // A9: desde el aviso final de planchas. `generar=1`: arrancar solo (sin pago).
  // `acepto=1`: el aviso ya le mostró que no arma y eligió seguir.
  const generarAlLlegar = searchParams.get("generar") === "1";
  const aceptoAlLlegar = searchParams.get("acepto") === "1";
  const { token } = useAuth();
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
  } = useProjectContext();

  const [planCheckout, setPlanCheckout] = useState<PlanCheckoutPayload | null>(null);
  const [planCheckoutReady, setPlanCheckoutReady] = useState(!fromPlan);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generandoDesde, setGenerandoDesde] = useState(0);
  const [error, setError] = useState("");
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

  useEffect(() => {
    if (!fromPlan) return;
    const stored = loadPlanCheckout();
    if (!stored) {
      router.replace("/planes");
      return;
    }
    setPlanCheckout(stored);
    setPlanCheckoutReady(true);
  }, [fromPlan, router]);

  useEffect(() => {
    if (fromPlan) return;
    if (!isLoadingSession && !phase1Result) {
      router.replace("/home");
    }
  }, [fromPlan, isLoadingSession, phase1Result, router]);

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
        ...opcionesDeArmado(vanosAbiertos, caras),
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
      console.error(backendErr);
      setError(
        backendErr instanceof Error
          ? backendErr.message
          : "Error al generar los planos en el servidor.",
      );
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
    caras,
    operaciones,
    correccionesDeBorde,
    edicionesDeBorde,
    triggerDownload,
    setAssemblyGuideData,
    token,
    aceptoNoArma,
  ]);

  const handlePaymentApproved = useCallback(async (paymentId: string) => {
    try {
      const res = await fetch("/api/mp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentId }),
      });
      const data = await res.json();
      if (data.verified) {
        await proceedToGeneration();
      } else {
        setError(`Pago no verificado (estado: ${data.status ?? "desconocido"}). Intentá de nuevo.`);
      }
    } catch {
      setError("Error al verificar el pago.");
    }
  }, [proceedToGeneration]);

  const handlePaymentError = useCallback((msg: string) => setError(msg), []);
  const handlePaymentCancel = useCallback(() => router.push("/review"), [router]);
  const handleBypassSuccess = useCallback(() => proceedToGeneration(), [proceedToGeneration]);
  const handleRevisarEnsamble = useCallback(() => router.push("/review?assembly=1"), [router]);
  const handleAcceptTerms = useCallback(async () => {
    if (!token) throw new Error("Tenés que iniciar sesión para continuar.");
    await aceptarTerminos(token);
  }, [token]);

  // A9: sin pago, el botón del aviso final ya es "Generar": se arranca solo.
  const autoGenerado = useRef(false);
  useEffect(() => {
    if (!PAGO_DESACTIVADO || !generarAlLlegar || fromPlan || autoGenerado.current) return;
    if (isLoadingSession || !phase1Result || !fileId) return;
    // No arma y no lo aceptó en el aviso: primero se le muestra (más abajo).
    if (verificacionPrevia?.veredicto === "no_arma" && !aceptoNoArma) return;
    autoGenerado.current = true;
    void proceedToGeneration();
  }, [generarAlLlegar, fromPlan, isLoadingSession, phase1Result, fileId, verificacionPrevia, aceptoNoArma, proceedToGeneration]);

  const stemDescarga =
    file?.name.replace(/\.[^.]+$/, "") ??
    projectFileName?.replace(/\.[^.]+$/, "") ??
    phase1Result?.stem ??
    "modelo";
  const contenido = (zipNombre?: string) => (
    <ContenidoDescarga
      stem={stemDescarga}
      combineSheets={combineSheets}
      pageMode={pdfPageMode}
      escala={scale}
      nesting={nestingData}
      zipNombre={zipNombre}
      archivos={zipNombre ? archivosZip : []}
    />
  );

  // Qué se ve ahora; la barra de abajo sale de lo mismo.
  const generando =
    isGenerating || (PAGO_DESACTIVADO && generarAlLlegar && !error && !(verificacionPrevia?.veredicto === "no_arma" && !aceptoNoArma));
  const vista: "otra" | "lista" | "por_generar" =
    fromPlan || isLoadingSession || !phase1Result
      ? "otra"
      : download
        ? "lista"
        : bloqueo || generando || (verificacionPrevia?.veredicto === "no_arma" && !aceptoNoArma) || !PAGO_DESACTIVADO
          ? "otra"
          : "por_generar";
  const bajarDeNuevo = () => {
    if (!download) return;
    const a = document.createElement("a");
    a.href = download.url;
    a.download = download.name;
    a.click();
  };
  useRegisterFlowNav(
    fromPlan || isGenerating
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
                secondaryLabel: "Descargar probeta",
                onSecondary: () => useUIStore.getState().emitIntent(INTENCION_PROBETA),
              }),
        },
  );
  // El pago de un plan usa esta misma ruta, pero no es un paso del recorrido.
  useEffect(() => {
    useUIStore.getState().setSinPasos(fromPlan);
    return () => useUIStore.getState().setSinPasos(false);
  }, [fromPlan]);

  if (fromPlan) {
    if (!planCheckoutReady) return null;
    if (!planCheckout) return null;
    return <PlanPaymentView checkout={planCheckout} />;
  }

  if (isLoadingSession) return null;
  if (!phase1Result) return null;

  if (vista === "lista" || vista === "por_generar") {
    const planchas = nestingData ? textoPlanchas(planchasPorTipo(nestingData, combineSheets), nestingData.config) : null;
    return (
      <main className="flex min-h-screen flex-col pb-[var(--flow-bar-h,4.5rem)] pt-[var(--flow-top-h)] lg:flex-row">
        <Tapete className="lg:flex-1">
          <h1 className="mx-5 mt-4 text-3xl font-bold leading-[1.1] md:mx-10 md:mt-8 md:text-[2.5rem]">
            Tus planchas están listas
          </h1>
          <p className="mx-5 mt-2 md:mx-10 md:text-lg">
            {textoMaterial(pdfPageMode, espesorMm(nestingData?.verificacion))} · escala 1:{scale}
            {planchas && <> · {planchas}</>}
          </p>
          {/* Antes que el dibujo: con pantallas bajas, abajo quedaba cortado por la barra. */}
          <div className="mx-5 my-5 md:mx-10 md:mb-2">
            <EstadoAlDescargar v={verificacionPrevia} onRevisar={handleRevisarEnsamble} />
          </div>
          {nestingData && (
            <div className="hidden flex-1 flex-col justify-center px-10 py-6 lg:flex">
              <MiniPlanchas nesting={nestingData} />
            </div>
          )}
        </Tapete>
        <aside className="flex w-full flex-col gap-5 bg-base-100 px-5 py-7 md:px-9 lg:w-[45%] lg:max-w-[42rem]">
          {error && (
            <div className="alert alert-error" role="alert">
              <span>{error}</span>
            </div>
          )}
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
          {contenido(download?.name)}
          <ProbetaCard token={token} destacada enBarra />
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
        </aside>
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
  if (PAGO_DESACTIVADO && generarAlLlegar && !error && !(verificacionPrevia?.veredicto === "no_arma" && !aceptoNoArma)) {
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

  return (
    <Marco>
      {error && (
        <div className="alert alert-error shadow-lg mb-6 max-w-md w-full">
          <span>{error}</span>
        </div>
      )}
      <PaymentScreen
        onPaymentApproved={handlePaymentApproved}
        onPaymentError={handlePaymentError}
        onCancel={handlePaymentCancel}
        onBypassSuccess={handleBypassSuccess}
        onAcceptTerms={handleAcceptTerms}
        antes={
          aceptoAlLlegar ? (
            <p className="rounded-lg bg-warning/15 px-3 py-2 text-xs">
              La maqueta no arma: lo viste en el aviso anterior y elegiste seguir.
            </p>
          ) : verificacionPrevia !== undefined ? (
            <div className="rounded-xl border border-base-300/50 overflow-hidden">
              {/* Con "revisar" no se bloquea: se genera, avisando cuántas uniones quedaron para mirar. */}
              <VerificacionPanel verificacion={verificacionPrevia} soloNoArma />
              {verificacionPrevia && verificacionPrevia.resumen.unionesRevisar > 0 && (
                <p className="px-3 py-2 text-xs text-base-content/60">
                  {verificacionPrevia.resumen.unionesRevisar === 1
                    ? "1 unión quedó para revisar: arma, pero conviene mirarla en el instructivo."
                    : `${verificacionPrevia.resumen.unionesRevisar} uniones quedaron para revisar: arman, pero conviene mirarlas en el instructivo.`}
                </p>
              )}
            </div>
          ) : undefined
        }
        despues={
          <div className="space-y-3">
            {contenido()}
            <ProbetaCard token={token} destacada />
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
