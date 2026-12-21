"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, CheckCircle2, RotateCcw, Trash2, Upload } from "lucide-react";
import { uploadModelFile, uploadDemoObj, recomputeTopology, resolveOriginalFilename, overridesToRecord, type SplitOperation } from "@/services/api";
import DemoButton from "./DemoButton";
import SavedProjectsPicker from "./SavedProjectsPicker";
import { useAuth } from "@/context/AuthContext";
import { useProjectContext } from "@/context/ProjectContext";
import { openUserProject, type UserProject } from "@/services/projects";
import { restoreProjectState, savedStateNeedsRecompute } from "@/services/project-state";
import EsperaProceso from "./EsperaProceso";
import { formatearPeso } from "@/core/espera";
import { useCameraNavigation } from "@/context/CameraNavigationContext";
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
  medidaSospechosa,
  medidasDelEdificio,
  NOMBRE_UNIDAD,
  textoMedidasEdificio,
  textoMedidasMaqueta,
  unidadDetectada,
} from "@/core/medidas-modelo";

// El demo es la casa que se cortó en láser y encajó entera en el primer armado real
// (escala 1:50, MDF de 3 mm). Ver public/demo/README.md.
const DEMO_NOMBRE = "casa_moderna.obj";
// La casa está pensada para 1:50: ahí verifica 31/31. A 1:100 (el valor por omisión
// del selector) marca 2 uniones que no arman, así que el demo fija su escala.
const DEMO_ESCALA = 50;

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
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Escala de la maqueta">
      {ESCALAS_PRINCIPALES.map((e) => (
        <button
          key={e}
          type="button"
          disabled={disabled}
          aria-pressed={value === e}
          onClick={() => onChange(e)}
          className={`btn btn-sm rounded-lg min-w-20 ${value === e ? "btn-primary" : "btn-outline border-base-300"}`}
        >
          1:{e}
        </button>
      ))}
      <select
        aria-label="Otra escala"
        disabled={disabled}
        className={`select select-bordered select-sm w-28 bg-base-100 ${esOtra ? "select-primary" : ""}`}
        value={esOtra ? value : ""}
        onChange={(ev) => {
          const n = Number(ev.target.value);
          if (n > 0) onChange(n);
        }}
      >
        <option value="">Otra…</option>
        {ESCALAS_OTRAS.map((e) => (
          <option key={e} value={e}>
            1:{e}
          </option>
        ))}
      </select>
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
    () => (hasActiveProject ? medidasDelEdificio(phase1Result?.faces, phase1Result?.appliedAxis) : null),
    [hasActiveProject, phase1Result],
  );
  const unidad = useMemo(() => unidadDetectada(phase1Result?.warnings), [phase1Result]);

  const handleLoadDemo = async () => {
    setError("");
    archivoLeidoRef.current = null;
    setIsParsing(true);
    setEspera({ desde: Date.now(), etapa: "procesando" });
    try {
      const res = await fetch("/demo/demo.obj");
      if (!res.ok) {
        throw new Error(
          "El archivo de demo todavía no está disponible. Probá subir tu propio .obj.",
        );
      }
      const textContent = await res.text();
      registrarDeteccion(detectarEnEncabezado(textContent.slice(0, BYTES_DEL_ENCABEZADO)));

      const backendRes = await uploadDemoObj(textContent, DEMO_NOMBRE, token);

      setScale(DEMO_ESCALA);
      setFile(new File([textContent], DEMO_NOMBRE, { type: "text/plain" }));
      setProjectFileName(DEMO_NOMBRE);
      setFileId(backendRes.file_id);
      setPhase1Result(backendRes.topology);
      setPreviewObj(backendRes.preview_obj);

      setEspera((e) => (e ? { ...e, etapa: "abriendo" } : e));
      router.push("/review");
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Error al procesar el demo en el servidor.",
      );
      setIsParsing(false);
      setEspera(null);
    }
  };

  const handleSubmit = async () => {
    if (!file) return;
    // Nunca se sube al backend algo que no sea .obj.
    if (!esObj(file.name)) {
      setOtroFormato(file.name);
      return;
    }

    setIsParsing(true);
    setEspera({ desde: Date.now(), etapa: "procesando" });
    setError("");

    try {
      const backendRes = await uploadModelFile(file, token);

      if (!backendRes.topology || backendRes.topology.faces.length === 0) {
        throw new Error("El modelo fue procesado pero no contiene caras válidas.");
      }

      setProjectFileName(backendRes.nombre ?? backendRes.original_filename ?? file.name);
      setFileId(backendRes.file_id);
      setPhase1Result(backendRes.topology);
      setPreviewObj(backendRes.preview_obj);

      // E2: si la medida da absurda (otra unidad), no se sigue de largo: queda la
      // tarjeta del modelo cargado con el aviso, y el usuario decide.
      const m = medidasDelEdificio(backendRes.topology.faces, backendRes.topology.appliedAxis);
      if (m && medidaSospechosa(m, unidadDetectada(backendRes.topology.warnings))) {
        setIsParsing(false);
        setEspera(null);
        return;
      }

      // Se queda en la espera hasta que la revisión reemplace esta pantalla.
      setEspera((e) => (e ? { ...e, etapa: "abriendo" } : e));
      router.push("/review");
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Error desconocido al procesar en el servidor.",
      );
      setIsParsing(false);
      setEspera(null);
    }
  };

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
                },
                token,
              );
              setPhase1Result(updated);
            }
          }
        }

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

  if (espera) {
    const abriendo = espera.etapa === "abriendo";
    return (
      <div className="card bg-base-100 shadow-2xl border border-base-200 w-full">
        <div className="card-body items-center justify-center py-16 px-6">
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
        <div className="card bg-base-100 shadow-lg border border-success/30 w-full mb-4" data-testid="proyecto-cargado">
          <div className="card-body p-5 md:p-6 gap-4">
            <div className="flex items-start gap-3">
              <div className="flex items-center justify-center w-11 h-11 rounded-xl bg-success/15 text-success shrink-0">
                <CheckCircle2 size={22} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-base-content">Tu modelo ya está cargado</p>
                <p className="text-sm text-base-content/70 truncate" title={displayName}>{displayName}</p>
                {medidas && (
                  <p className="text-xs text-base-content/60 mt-1.5 leading-relaxed">
                    El edificio mide {textoMedidasEdificio(medidas)} (lo leímos {NOMBRE_UNIDAD[unidad]}
                    {unidadDelArchivo && <span data-testid="unidad-del-archivo">; según tu archivo, {unidadDelArchivo}</span>}).
                    {" "}A 1:{scale}, la maqueta mide unos {textoMedidasMaqueta(medidas, scale)}.
                  </p>
                )}
                {medidas && medidaSospechosa(medidas, unidad) && (
                  <p className="text-xs text-warning mt-1.5 leading-relaxed" data-testid="medida-sospechosa">
                    ¿Puede ser que tu modelo esté en otra unidad? Esa medida no parece la de un
                    edificio. Revisá en tu programa en qué unidad lo exportaste antes de seguir.
                  </p>
                )}
                <LineaProgramaOrigen className="mt-1.5" />
              </div>
            </div>
            {!nestingData && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <span className="text-sm font-semibold text-base-content/80">Escala de la maqueta</span>
                <SelectorEscalaMaqueta value={scale} onChange={setScale} />
              </div>
            )}
            <div>
              <p className="text-xs text-base-content/55 mb-2">
                {nestingData
                  ? "Siguiente paso: revisar las planchas y descargar."
                  : "Siguiente paso: revisar que la maqueta arme."}
              </p>
              <button
                type="button"
                className="btn btn-primary w-full rounded-xl gap-2"
                onClick={handleContinueProject}
              >
                Continuar
                <ArrowRight size={16} />
              </button>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs">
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
      <div className="card bg-base-100 shadow-2xl border border-base-200 w-full relative">
        <div className="card-body p-6 md:p-8">
          {hasActiveProject && (
            <div className="flex items-center gap-2 mb-4 text-xs text-base-content/50">
              <Upload size={14} />
              <span>El archivo nuevo reemplaza al modelo cargado.</span>
            </div>
          )}
          {/* Drop zone */}
          <div
            ref={dropRef}
            className={`relative w-full border-2 border-dashed rounded-2xl p-8 text-center transition-colors cursor-pointer ${
              dragActive
                ? "border-primary bg-primary/5"
                : file
                ? "border-solid border-base-300 bg-base-200/20"
                : "border-base-300 hover:border-primary/50 hover:bg-base-200/50"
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
              <div className="flex items-center gap-4 text-left p-4 bg-base-200 rounded-xl">
                <span className="text-4xl">&#x1F4C4;</span>
                <div>
                  <p className="font-bold text-base-content break-words">{nombreCortable(file.name)}</p>
                  <p className="text-sm text-base-content/60">{formatearPeso(file.size)}</p>
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center gap-2">
                <div className="text-base-content/40 mb-2">
                  <svg
                    width="40"
                    height="40"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                    <polyline points="17 8 12 3 7 8" />
                    <line x1="12" y1="3" x2="12" y2="15" />
                  </svg>
                </div>
                <p className="font-medium text-base-content">
                  Arrastra tu archivo aquí o{" "}
                  <span className="text-primary font-bold hover:underline">buscalo</span>
                </p>
                <p className="text-sm text-base-content/50">.obj</p>
              </div>
            )}
          </div>

          {file && !otroFormato && <LineaProgramaOrigen className="mt-2 text-center" />}

          {otroFormato && (
            <AvisoOtroFormato
              nombreArchivo={otroFormato}
              programa={programaParaArchivo(otroFormato, programaOrigen)}
              aviso={programaParaArchivo(otroFormato, programaOrigen).avisoDeFormato(otroFormato)}
            />
          )}

          {/* Escala de la MAQUETA (B1). Lo demás (unidad, programa de origen) se lee del archivo. */}
          <div className="mt-6">
            <p className="text-sm font-semibold text-base-content/85">¿A qué escala querés la maqueta?</p>
            <div className="mt-2">
              <SelectorEscalaMaqueta value={scale} onChange={setScale} />
            </div>
            <p className="text-xs text-base-content/55 mt-1.5 leading-relaxed">
              1:{scale} = la maqueta es {scale} veces más chica que el edificio. La podés cambiar
              después, en Planchas.
            </p>
          </div>

          {error && (
            <div className="alert alert-error shadow-sm mt-6 rounded-xl">
              <svg xmlns="http://www.w3.org/2000/svg" className="stroke-current shrink-0 h-6 w-6" fill="none" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
              <span>{error}</span>
            </div>
          )}

          <div className="mt-8 flex justify-center">
            <button
              className="btn btn-primary btn-wide shadow-lg shadow-primary/20"
              disabled={!file || isParsing}
              onClick={handleSubmit}
            >
              Continuar →
            </button>
          </div>
          <div className="mt-4">
            <EnlaceGuiaExportar />
          </div>
        </div>
      </div>
      )}

      <SavedProjectsPicker
        onOpenProject={handleOpenSavedProject}
        onProjectDeleted={handleProjectDeleted}
        openingProjectId={openingProjectId}
        disabled={isParsing}
      />

      {!hasActiveProject && <DemoButton onClick={handleLoadDemo} />}
    </>
  );
}
