"use client";

import { SelectorPlaca } from "@/components/SelectorPlaca";
import AvisosDeSubida from "@/components/AvisosDeSubida";
import ElegirPosicion from "@/components/ElegirPosicion";
import type { AvisoDeSubida, PosicionDelEdificio } from "@/core/pipeline";
import TamanoDelEdificio from "@/components/TamanoDelEdificio";
import { PLACA_POR_DEFECTO, placaParaApi } from "@/core/placa";
import { useEffect, useCallback, useMemo, useRef, useState } from "react";
import { useUIStore } from "@/stores/uiStore";
import { useRouter } from "next/navigation";
import { CheckCircle2, FileBox, RotateCcw, Trash2, Upload } from "lucide-react";
import { confirmarUnidad, elegirUnidad, RevisarArchivoError, uploadModelFile, uploadDemoObj, recomputeTopology, resolveOriginalFilename, overridesToRecord, type SplitOperation } from "@/services/api";
import DemoButton from "./DemoButton";
import { CASA, EDIFICIO, type Ejemplo } from "@/core/ejemplos";
import SavedProjectsPicker from "./SavedProjectsPicker";
import { useAuth } from "@/context/AuthContext";
import { useProjectContext } from "@/context/ProjectContext";
import { openUserProject, type UserProject } from "@/services/projects";
import { restoreProjectState, savedStateNeedsRecompute } from "@/services/project-state";
import EsperaProceso from "./EsperaProceso";
import { formatearPeso } from "@/core/espera";
import { useRegisterFlowNav } from "@/hooks/useRegisterFlowNav";
import { useCameraNavigation } from "@/context/CameraNavigationContext";
import SoloLoQueCortas from "./SoloLoQueCortas";
import { AvisoOtroFormato, EnlaceGuiaExportar, LineaProgramaOrigen } from "./PreguntaProgramaOrigen";
import {
  BYTES_DEL_ENCABEZADO,
  EXTENSIONES_ACEPTADAS,
  detectarEnEncabezado,
  esObj,
  leerEncabezado,
  programaParaArchivo,
} from "@/core/programa-origen";
import {
  faltaElTamano,
  medidaSospechosa,
  medidasDelEdificio,
  textoMedidasEdificio,
  textoMedidasMaqueta,
  textoUnidad,
  unidadDetectada,
} from "@/core/medidas-modelo";

/**
 * Nombre de archivo que puede pasar de renglón sólo después de "_", "-" o "."
 * (antes se cortaba en cualquier letra: "casa_techo_inclin|ado.obj").
 */
function nombreCortable(nombre: string) {
  return nombre.split(/(?<=[_\-.])/).map((parte, i) => (
    <span key={i}>
      {parte}
      <wbr />
    </span>
  ));
}

/** Escalas de maqueta a la vista; el resto, en "Otra". */
const ESCALAS_PRINCIPALES = [50, 100] as const;
const ESCALAS_OTRAS = [20, 25, 75] as const;

/**
 * Escala de la MAQUETA (lista de arreglos B1). Es el mismo valor que el selector
 * "Escala" de Planchas (`scale` del proyecto → `scale_denom` en todos los pedidos).
 * La unidad en que se dibujó el modelo NO se elige: el backend la deduce sola.
 */
export function SelectorEscalaMaqueta({
  value,
  onChange,
  disabled = false,
}: {
  value: number;
  onChange: (escala: number) => void;
  disabled?: boolean;
}) {
  const esOtra = !(ESCALAS_PRINCIPALES as readonly number[]).includes(value);
  const tarjeta = (activa: boolean) =>
    `flex min-h-[4.25rem] flex-1 basis-28 flex-col justify-center rounded-lg border-2 px-3.5 text-left ${
      activa ? "border-neutral bg-neutral text-neutral-content" : "border-base-300 text-base-content hover:border-base-content/60"
    }`;
  return (
    <div className="flex w-full flex-wrap gap-2.5" role="group" aria-label="Escala de la maqueta">
      {ESCALAS_PRINCIPALES.map((e) => (
        <button
          key={e}
          type="button"
          disabled={disabled}
          aria-label={`1:${e}`}
          aria-describedby={`escala-${e}`}
          aria-pressed={value === e}
          onClick={() => onChange(e)}
          className={tarjeta(value === e)}
        >
          <span className="font-mono text-xl font-bold leading-tight">1:{e}</span>
          <span id={`escala-${e}`} className="text-[13px]">
            1 m mide {String(100 / e).replace(".", ",")} cm
          </span>
        </button>
      ))}
      <label className={tarjeta(esOtra)}>
        <span className="text-[13px]">Otra</span>
        <select
          aria-label="Otra escala"
          disabled={disabled}
          className="-ml-1 w-full cursor-pointer bg-transparent font-mono text-lg font-bold [&>option]:bg-base-100 [&>option]:text-base-content"
          value={esOtra ? value : ""}
          onChange={(ev) => {
            const n = Number(ev.target.value);
            if (n > 0) onChange(n);
          }}
        >
          <option value="">Elegir…</option>
          {ESCALAS_OTRAS.map((e) => (
            <option key={e} value={e}>
              1:{e}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

export default function UploadForm() {
  const router = useRouter();
  const { token } = useAuth();
  const {
    file,
    setFile,
    projectFileName,
    setProjectFileName,
    scale,
    setScale,
    placaMm,
    setPlacaMm,
    setFileId,
    setPreviewObj,
    setPhase1Result,
    phase1Result,
    fileId,
    nestingData,
    resetProject,
    isLoadingSession,
    applyRestoredState,
  } = useProjectContext();

  const [isParsing, setIsParsing] = useState(false);
  /**
   * Inicio de la espera y en qué etapa está. Después de procesar, la espera sigue
   * hasta que se abre la revisión: antes, el formulario volvía a aparecer unos
   * segundos con "Proyecto en curso" y parecía que la subida había fallado (B11).
   */
  const [espera, setEspera] = useState<{ desde: number; etapa: "procesando" | "abriendo" } | null>(null);
  /** Con un proyecto cargado, el formulario de subida queda escondido hasta pedirlo. */
  const [quiereReemplazar, setQuiereReemplazar] = useState(false);
  const [openingProjectId, setOpeningProjectId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [dragActive, setDragActive] = useState(false);
  /** Archivo que no es .obj: no se toma ni se sube; se explica cómo exportarlo. */
  const [otroFormato, setOtroFormato] = useState<string | null>(null);
  /** Lo que conviene corregir del archivo elegido (§7.20): el backend lo leyó y todavía no lo procesó. */
  const [avisosDelArchivo, setAvisosDelArchivo] = useState<AvisoDeSubida[] | null>(null);
  /** Las dos maneras de apoyar el edificio (§7.18), cuando no está claro cuál es la vertical. Tampoco se procesó todavía. */
  const [posiciones, setPosiciones] = useState<PosicionDelEdificio[]>([]);
  const [ejeElegido, setEjeElegido] = useState<"Y" | "Z" | null>(null);
  const olvidarPreguntas = useCallback(() => {
    setAvisosDelArchivo(null);
    setPosiciones([]);
    setEjeElegido(null);
  }, []);
  useEffect(olvidarPreguntas, [file, olvidarPreguntas]);
  /** Ya vio lo que había para contestar del archivo: la próxima subida lo procesa. */
  const revisado = avisosDelArchivo != null || posiciones.length > 0;
  const faltaPosicion = posiciones.length > 0 && !ejeElegido;
  const { programaOrigen, registrarDeteccion, unidadDelArchivo } = useCameraNavigation();
  const dropRef = useRef<HTMLDivElement>(null);
  /** Último archivo elegido: una lectura de encabezado vieja no pisa la nueva. */
  const archivoLeidoRef = useRef<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  /**
   * El campo deja elegir también los archivos de trabajo y otros formatos 3D
   * para poder explicarle a quien los elige cómo exportar a .obj (con sólo
   * ".obj", el selector los esconde y no pasa nada). Nunca se suben.
   */
  const accept = EXTENSIONES_ACEPTADAS.join(",");
  const hasActiveProject = !isLoadingSession && Boolean(phase1Result && fileId);
  const displayName =
    file?.name ?? projectFileName ?? phase1Result?.stem ?? "Proyecto sin nombre";

  const clearFileInput = useCallback(() => {
    if (fileInputRef.current) fileInputRef.current.value = "";
  }, []);

  /**
   * Lo que el archivo dice de sí mismo (qué programa lo exportó, en qué unidad):
   * se lee sólo el principio, sin cargar el archivo entero.
   */
  const detectarOrigen = useCallback(
    (f: File | null) => {
      archivoLeidoRef.current = f;
      registrarDeteccion(null);
      if (!f) return;
      leerEncabezado(f)
        .then((texto) => {
          if (archivoLeidoRef.current === f) registrarDeteccion(detectarEnEncabezado(texto));
        })
        .catch(() => {
          /* sin encabezado legible: no se sabe, y no se pregunta */
        });
    },
    [registrarDeteccion],
  );

  const handleStartNewProject = useCallback(() => {
    resetProject();
    detectarOrigen(null);
    setError("");
    clearFileInput();
  }, [resetProject, clearFileInput, detectarOrigen]);

  const handleSelectFile = useCallback(
    (f: File) => {
      setError("");
      if (!esObj(f.name)) {
        // No se toca el proyecto ni el archivo elegido: sólo se explica.
        setOtroFormato(f.name);
        clearFileInput();
        return;
      }
      setOtroFormato(null);
      if (hasActiveProject) resetProject();
      setFile(f);
      detectarOrigen(f);
    },
    [hasActiveProject, resetProject, setFile, clearFileInput, detectarOrigen],
  );

  const handleDrag = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    const f = e.dataTransfer.files[0];
    if (f) handleSelectFile(f);
  }, [handleSelectFile]);

  const handleFileChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const f = e.target.files?.[0];
      if (f) handleSelectFile(f);
    },
    [handleSelectFile],
  );

  const handleContinueProject = useCallback(() => {
    // Reacción inmediata al clic: la pantalla siguiente tarda en cargar (B6).
    setEspera({ desde: Date.now(), etapa: "abriendo" });
    if (nestingData) router.push("/nesting");
    else router.push("/review");
  }, [nestingData, router]);

  /** Lo que el usuario puede reconocer de su modelo: medidas y unidad leída. */
  const medidas = useMemo(
    () => (hasActiveProject ? medidasDelEdificio(phase1Result?.faces) : null),
    [hasActiveProject, phase1Result],
  );
  const unidad = useMemo(() => unidadDetectada(phase1Result?.warnings), [phase1Result]);
  const unidadDelModelo = phase1Result?.unidad ?? null;
  const [cambiandoTamano, setCambiandoTamano] = useState(false);
  const medidaRara = Boolean(medidas && medidaSospechosa(medidas, unidad) && !unidadDelModelo?.elegida);
  const faltaTamano = hasActiveProject && faltaElTamano(phase1Result);
  const puedeCambiarTamano = Boolean(unidadDelModelo && unidadDelModelo.opciones.length > 0);
  const preguntarTamano = puedeCambiarTamano && (faltaTamano || cambiandoTamano);

  /** La persona dijo cuánto mide: el backend vuelve a leer el archivo ya subido y se sigue a la revisión. */
  const handleElegirUnidad = async (elegida: string) => {
    if (!fileId || !phase1Result) return;
    const nombre = displayName;
    const [escala, placa] = [scale, placaMm];
    setError("");
    setIsParsing(true);
    setEspera({ desde: Date.now(), etapa: "procesando" });
    try {
      const pedido = { file_id: fileId, original_filename: resolveOriginalFilename(nombre, phase1Result.stem), unidad: elegida };
      if (elegida === unidadDelModelo?.unidad) {
        // Es como ya se había leído: vale todo lo corregido.
        const unidad = await confirmarUnidad(pedido, token);
        setPhase1Result({ ...phase1Result, unidad });
        setCambiandoTamano(false);
        setEspera((e) => (e ? { ...e, etapa: "abriendo" } : e));
        router.push(nestingData ? "/nesting" : "/review");
        return;
      }
      const res = await elegirUnidad(pedido, token);
      // Lo corregido sobre el tamaño anterior no vale para éste.
      resetProject();
      setFile(file);
      setScale(escala);
      setPlacaMm(placa);
      setProjectFileName(nombre);
      setFileId(res.file_id);
      setPhase1Result(res.topology);
      setPreviewObj(res.preview_obj);
      setCambiandoTamano(false);
      setEspera((e) => (e ? { ...e, etapa: "abriendo" } : e));
      router.push("/review");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "No se pudo cambiar la medida.");
      setIsParsing(false);
      setEspera(null);
    }
  };

  const handleLoadDemo = async (ejemplo: Ejemplo) => {
    setError("");
    archivoLeidoRef.current = null;
    setIsParsing(true);
    setEspera({ desde: Date.now(), etapa: "procesando" });
    try {
      const res = await fetch(ejemplo.ruta);
      if (!res.ok) {
        throw new Error(
          "El ejemplo no está disponible. Probá subir tu propio .obj.",
        );
      }
      const textContent = await res.text();
      registrarDeteccion(detectarEnEncabezado(textContent.slice(0, BYTES_DEL_ENCABEZADO)));

      const backendRes = await uploadDemoObj(textContent, ejemplo.nombre, token);
      // El ejemplo es nuestro: la persona no tiene cómo saber cuánto mide, y nosotros sí.
      const leida = backendRes.topology.unidad?.unidad;
      if (leida) {
        backendRes.topology.unidad = await confirmarUnidad(
          { file_id: backendRes.file_id, original_filename: ejemplo.nombre, unidad: leida },
          token,
        );
      }

      setScale(ejemplo.escala);
      setPlacaMm(PLACA_POR_DEFECTO);
      setFile(new File([textContent], ejemplo.nombre, { type: "text/plain" }));
      setProjectFileName(ejemplo.nombre);
      setFileId(backendRes.file_id);
      setPhase1Result(backendRes.topology);
      setPreviewObj(backendRes.preview_obj);

      setEspera((e) => (e ? { ...e, etapa: "abriendo" } : e));
      useUIStore.getState().ofrecerRecorrido();
      router.push("/review");
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Error al procesar el demo en el servidor.",
      );
      setIsParsing(false);
      setEspera(null);
    }
  };

  const handleSubmit = async (seguirIgual = false) => {
    if (!file) return;
    useUIStore.getState().cerrarRecorrido();
    // Nunca se sube al backend algo que no sea .obj.
    if (!esObj(file.name)) {
      setOtroFormato(file.name);
      return;
    }

    setIsParsing(true);
    setEspera({ desde: Date.now(), etapa: "procesando" });
    setError("");

    try {
      // La primera vez se piden los avisos antes de procesar (§7.20); si la persona sigue, se manda igual.
      const backendRes = await uploadModelFile(file, token, undefined, !seguirIgual, ejeElegido);

      if (!backendRes.topology || backendRes.topology.faces.length === 0) {
        throw new Error("El modelo fue procesado pero no contiene caras válidas.");
      }

      setProjectFileName(backendRes.nombre ?? backendRes.original_filename ?? file.name);
      setFileId(backendRes.file_id);
      setPhase1Result(backendRes.topology);
      setPreviewObj(backendRes.preview_obj);
      olvidarPreguntas();

      // Siempre se pregunta cuánto mide (27/12): queda la tarjeta del modelo cargado, con la
      // pregunta. Con un backend anterior, sólo si la medida da absurda (E2).
      const m = medidasDelEdificio(backendRes.topology.faces);
      if (faltaElTamano(backendRes.topology) || (m && medidaSospechosa(m, unidadDetectada(backendRes.topology.warnings)))) {
        setIsParsing(false);
        setEspera(null);
        return;
      }

      // Se queda en la espera hasta que la revisión reemplace esta pantalla.
      setEspera((e) => (e ? { ...e, etapa: "abriendo" } : e));
      router.push("/review");
    } catch (err: unknown) {
      if (err instanceof RevisarArchivoError) {
        setAvisosDelArchivo(err.avisos.length ? err.avisos : null);
        setPosiciones(err.posiciones);
        setIsParsing(false);
        setEspera(null);
        return;
      }
      setError(
        err instanceof Error ? err.message : "Error desconocido al procesar en el servidor.",
      );
      setIsParsing(false);
      setEspera(null);
    }
  };

  // «Probar con un ejemplo», desde la portada (`EJEMPLO_DE_LA_PORTADA`): se abre solo, una vez, y nunca encima de un proyecto o de un
  // archivo ya elegido. La dirección se lee acá, sin `useSearchParams`, que obligaría a envolver la página en un Suspense.
  const ejemploMirado = useRef(false);
  useEffect(() => {
    if (isLoadingSession || ejemploMirado.current) return;
    ejemploMirado.current = true;
    if (new URLSearchParams(window.location.search).get("ejemplo") !== "casa") return;
    // Al recargar o al volver atrás no se abre de nuevo.
    window.history.replaceState(window.history.state, "", window.location.pathname);
    if (!hasActiveProject && !file) void handleLoadDemo(CASA);
    // Sólo al entrar, cuando ya se sabe si había un proyecto.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoadingSession]);

  const handleOpenSavedProject = useCallback(
    async (project: UserProject) => {
      if (!token) return;

      setError("");
      setOpeningProjectId(project.id);

      try {
        if (hasActiveProject) resetProject();

        const backendRes = await openUserProject(token, project.id);
        const displayName =
          backendRes.original_filename ?? backendRes.nombre ?? project.nombre;

        setFile(null);
        clearFileInput();
        // El proyecto guardado no trae el archivo original: no se sabe de dónde vino.
        detectarOrigen(null);
        setProjectFileName(displayName);
        setFileId(backendRes.file_id);
        setPhase1Result(backendRes.topology);
        setPreviewObj(backendRes.preview_obj);

        if (backendRes.saved_state) {
          const restored = restoreProjectState(backendRes.saved_state);
          if (restored) {
            applyRestoredState(restored);

            if (savedStateNeedsRecompute(restored, backendRes.topology.appliedAxis)) {
              const updated = await recomputeTopology(
                {
                  file_id: backendRes.file_id,
                  original_filename: resolveOriginalFilename(displayName, backendRes.topology.stem),
                  axis: restored.axis ?? backendRes.topology.appliedAxis,
                  min_area_m2: restored.minAreaM2 ?? 1.0,
                  merges: restored.savedMerges ?? [],
                  splits: (restored.savedSplits ?? []).map(
                    (s): SplitOperation => ({ group_id: s.groupId, mode: s.mode }),
                  ),
                  // Al reabrir un proyecto, el instructivo tiene que salir ya
                  // con las recategorizaciones guardadas, no con la
                  // clasificación automática.
                  overrides: overridesToRecord(restored.savedOverrides ?? []),
                  // §6.20: el visor arma con las mismas aberturas que el instructivo.
                  ...(restored.vanosAbiertos === false ? { vanos_abiertos: false } : {}),
                  ...placaParaApi(restored.placaMm ?? PLACA_POR_DEFECTO),
                  ...(restored.cortarEscaleras === false ? { cortar_escaleras: false } : {}),
                },
                token,
              );
              setPhase1Result(updated);
            }
          }
        }

        // Se guardó sin contestar cuánto mide: se pregunta acá, con el modelo ya cargado.
        if (faltaElTamano(backendRes.topology)) return;
        router.push("/review");
      } catch (err: unknown) {
        setError(
          err instanceof Error ? err.message : "No se pudo abrir el proyecto guardado.",
        );
      } finally {
        setOpeningProjectId(null);
      }
    },
    [
      token,
      hasActiveProject,
      resetProject,
      clearFileInput,
      detectarOrigen,
      setProjectFileName,
      setFileId,
      setPhase1Result,
      setPreviewObj,
      router,
      applyRestoredState,
    ],
  );

  const handleProjectDeleted = useCallback(
    (projectId: string) => {
      if (fileId === projectId) {
        resetProject();
        detectarOrigen(null);
        clearFileInput();
      }
    },
    [fileId, resetProject, clearFileInput, detectarOrigen],
  );

  // Los botones van en la barra de abajo, como en el resto del recorrido.
  useRegisterFlowNav(
    espera
      ? {}
      : {
          nextLabel: avisosDelArchivo && !hasActiveProject ? "Seguir con este archivo" : "Continuar",
          onNext: hasActiveProject ? handleContinueProject : () => void handleSubmit(revisado),
          canNext: hasActiveProject ? !faltaTamano : !!file && !isParsing && !faltaPosicion,
          ...(hasActiveProject ? {} : { secondaryLabel: "Probar con un ejemplo", onSecondary: () => void handleLoadDemo(EDIFICIO) }),
        },
  );

  if (espera) {
    const abriendo = espera.etapa === "abriendo";
    return (
      <div className="w-full rounded-lg border border-base-300">
        <div className="flex flex-col items-center justify-center py-16 px-6">
          <EsperaProceso
            desde={espera.desde}
            titulo={abriendo ? "Modelo cargado. Abriendo la revisión…" : "Subiendo y procesando tu modelo…"}
            detalle={
              abriendo
                ? nestingData
                  ? "Preparando la pantalla de planchas."
                  : `${medidas ? `Tu edificio mide ${textoMedidasEdificio(medidas)}; a 1:${scale}, la maqueta, unos ${textoMedidasMaqueta(medidas, scale)}. ` : ""}Preparando el visor 3D; después se calcula el instructivo de armado.`
                : "Leemos el archivo, separamos muros, losas y lo que no se corta, y preparamos el visor 3D."
            }
            medida={
              phase1Result
                ? { superficies: phase1Result.preSplitFaceCount || phase1Result.faces.length }
                : { bytes: file?.size }
            }
            frases={
              abriendo
                ? {
                    chico: "Suele tardar unos segundos; a veces, hasta medio minuto.",
                    mediano: "Suele tardar unos segundos; a veces, hasta medio minuto.",
                    grande: "Con modelos grandes puede tardar hasta un minuto.",
                  }
                : undefined
            }
          />
        </div>
      </div>
    );
  }

  const mostrarFormulario = !hasActiveProject || quiereReemplazar;

  return (
    <>
      {hasActiveProject && (
        <div className="w-full rounded-lg border border-base-300 mb-6" data-testid="proyecto-cargado">
          <div className="flex flex-col p-5 md:p-6 gap-4">
            <div className="flex items-start gap-3">
              <div className="flex items-center justify-center w-11 h-11 rounded-lg border border-base-300 text-success shrink-0">
                <CheckCircle2 size={22} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-base-content">Tu modelo ya está cargado</p>
                <p className="text-sm text-base-content/70 truncate" title={displayName}>{displayName}</p>
                {medidas && !faltaTamano && (
                  <p className="text-xs text-base-content/60 mt-1.5 leading-relaxed">
                    El edificio mide {textoMedidasEdificio(medidas)} (lo leímos {textoUnidad(phase1Result)}
                    {unidadDelArchivo && <span data-testid="unidad-del-archivo">; según tu archivo, {unidadDelArchivo}</span>}).
                    {" "}A 1:{scale}, la maqueta mide unos {textoMedidasMaqueta(medidas, scale)}.
                  </p>
                )}
                {puedeCambiarTamano && !preguntarTamano && (
                  <button type="button" className="link text-xs mt-1" onClick={() => setCambiandoTamano(true)}>
                    ¿No mide eso? Cambiar el tamaño
                  </button>
                )}
                {medidaRara && !preguntarTamano && (
                  <p className="text-xs text-warning mt-1.5 leading-relaxed" data-testid="medida-sospechosa">
                    ¿Puede ser que tu modelo esté en otra unidad? Esa medida no parece la de un
                    edificio. Revisá en tu programa en qué unidad lo exportaste antes de seguir.
                  </p>
                )}
                <LineaProgramaOrigen className="mt-1.5" />
              </div>
            </div>
            {preguntarTamano && (
              <TamanoDelEdificio
                unidad={unidadDelModelo!}
                medidas={medidas}
                ocupado={isParsing}
                onElegir={(u) => void handleElegirUnidad(u)}
                onCancelar={cambiandoTamano && !faltaTamano ? () => setCambiandoTamano(false) : undefined}
              />
            )}
            {!nestingData && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <span className="w-full font-bold">Escala de la maqueta</span>
                <SelectorEscalaMaqueta value={scale} onChange={setScale} />
                <span className="w-full font-bold">Material y espesor</span>
                <SelectorPlaca value={placaMm} onChange={setPlacaMm} escala={scale} />
              </div>
            )}
            <div>
              <p className="text-sm text-base-content/55">
                {nestingData
                  ? "Siguiente paso: revisar las planchas y descargar."
                  : "Siguiente paso: revisar que la maqueta arme."}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
              {!quiereReemplazar && (
                <button
                  type="button"
                  className="link link-hover text-base-content/55 inline-flex items-center gap-1"
                  onClick={() => setQuiereReemplazar(true)}
                >
                  <RotateCcw size={12} />
                  Subir otro archivo (reemplaza este)
                </button>
              )}
              <button
                type="button"
                className="link link-hover text-base-content/55 inline-flex items-center gap-1"
                onClick={handleStartNewProject}
              >
                <Trash2 size={12} />
                Empezar de cero
              </button>
            </div>
          </div>
        </div>
      )}

      {mostrarFormulario && (
      <div className="w-full relative">
        <div>
          <h2 className="mb-3 text-xl font-bold">Tu modelo</h2>
          {hasActiveProject && (
            <div className="flex items-center gap-2 mb-4 text-xs text-base-content/50">
              <Upload size={14} />
              <span>El archivo nuevo reemplaza al modelo cargado.</span>
            </div>
          )}
          {/* Drop zone */}
          <div
            ref={dropRef}
            className={`relative w-full border-2 border-dashed rounded-lg p-6 md:p-8 text-center transition-colors cursor-pointer ${
              dragActive
                ? "border-primary bg-primary/5"
                : file
                ? "border-solid border-base-300 bg-base-200/20"
                : "border-base-content/60 hover:border-base-content hover:bg-base-200/50"
            }`}
            onDragEnter={handleDrag}
            onDragLeave={handleDrag}
            onDragOver={handleDrag}
            onDrop={handleDrop}
            onClick={() => document.getElementById("file-input")?.click()}
          >
            <input
              id="file-input"
              ref={fileInputRef}
              type="file"
              accept={accept}
              hidden
              onChange={handleFileChange}
            />
            {file ? (
              <div className="flex items-center gap-4 text-left p-2">
                <FileBox size={34} className="shrink-0 text-accent" aria-hidden />
                <div>
                  <p className="font-bold text-base-content break-words">{nombreCortable(file.name)}</p>
                  <p className="text-sm text-base-content/60">{formatearPeso(file.size)}</p>
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center gap-2">
                <p className="hidden text-lg font-bold md:block">Arrastrá tu archivo .obj acá</p>
                <p className="hidden text-base-content/60 md:block">o elegilo de tu computadora</p>
                <span className="btn btn-neutral md:mt-3">
                  <Upload size={16} aria-hidden /> Buscar archivo .obj
                </span>
              </div>
            )}
          </div>

          {file && !otroFormato && <LineaProgramaOrigen className="mt-2 text-center" />}

          {file && avisosDelArchivo && (
            <div className="mt-3">
              <AvisosDeSubida avisos={avisosDelArchivo} />
            </div>
          )}

          {file && posiciones.length > 0 && (
            <div className="mt-3">
              <ElegirPosicion posiciones={posiciones} elegida={ejeElegido} onElegir={setEjeElegido} />
            </div>
          )}

          {otroFormato && (
            <AvisoOtroFormato
              nombreArchivo={otroFormato}
              programa={programaParaArchivo(otroFormato, programaOrigen)}
              aviso={programaParaArchivo(otroFormato, programaOrigen).avisoDeFormato(otroFormato)}
            />
          )}

          {/* Con los avisos del archivo o la pregunta a la vista, las reglas ya no hacen falta. */}
          {!revisado && (
            <div className="mt-4">
              <SoloLoQueCortas />
            </div>
          )}

          <div className="mt-3">
            <EnlaceGuiaExportar />
          </div>

          {/* Escala de la MAQUETA (B1). Lo demás (unidad, programa de origen) se lee del archivo. */}
          <div className="mt-6">
            <h2 className="mb-3 text-xl font-bold">¿A qué escala querés la maqueta?</h2>
            <div>
              <SelectorEscalaMaqueta value={scale} onChange={setScale} />
            </div>
            <p className="text-sm text-base-content/60 mt-2.5 leading-relaxed">
              1:{scale} = la maqueta es {scale} veces más chica que el edificio. La podés cambiar después.
            </p>
          </div>

          <div className="mt-6">
            <h2 className="mb-3 text-xl font-bold">¿Con qué la vas a hacer?</h2>
            <SelectorPlaca value={placaMm} onChange={setPlacaMm} escala={scale} />
            <p className="text-sm text-base-content/60 mt-2.5 leading-relaxed">
              Lo que importa es el espesor: los encuentros se calculan con esa medida. Si usás otro material, elegí el que mida lo mismo. Si no sabés, dejá MDF de 3 mm.
            </p>
          </div>

          {error && (
            <div className="alert alert-error shadow-sm mt-6 rounded-xl">
              <svg xmlns="http://www.w3.org/2000/svg" className="stroke-current shrink-0 h-6 w-6" fill="none" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
              <span>{error}</span>
            </div>
          )}

        </div>
      </div>
      )}

      <SavedProjectsPicker
        onOpenProject={handleOpenSavedProject}
        onProjectDeleted={handleProjectDeleted}
        openingProjectId={openingProjectId}
        disabled={isParsing}
      />

      {!hasActiveProject && (
        <DemoButton onEdificio={() => void handleLoadDemo(EDIFICIO)} onCasa={() => void handleLoadDemo(CASA)} />
      )}
    </>
  );
}
