"use client";

import { SelectorPlaca } from "@/components/SelectorPlaca";
import AvisosDeSubida from "@/components/AvisosDeSubida";
import ElegirPosicion from "@/components/ElegirPosicion";
import type { AvisoDeSubida, PosicionDelEdificio } from "@/core/pipeline";
import TamanoDelEdificio from "@/components/TamanoDelEdificio";
import SoloLoQueCortas from "@/components/SoloLoQueCortas";
import { PLACA_POR_DEFECTO, nombrePlaca, placaParaApi, type PlacaMm } from "@/core/placa";
import { usePago } from "@/core/pago";
import { useEffect, useCallback, useMemo, useRef, useState } from "react";
import { useUIStore } from "@/stores/uiStore";
import { useRouter } from "next/navigation";
import { CheckCircle2, FileBox, RotateCcw, Trash2, Upload } from "lucide-react";
import { confirmarUnidad, elegirUnidad, RevisarArchivoError, uploadModelFile, uploadDemoObj, recomputeTopology, resolveOriginalFilename, overridesToRecord, type SplitOperation } from "@/services/api";
import DemoButton from "./DemoButton";
import { CASA, EJEMPLOS, type Ejemplo } from "@/core/ejemplos";
import SavedProjectsPicker from "./SavedProjectsPicker";
import { useAuth } from "@/context/AuthContext";
import { useProjectContext } from "@/context/ProjectContext";
import { openUserProject, type UserProject } from "@/services/projects";
import { restoreProjectState, savedStateNeedsRecompute } from "@/services/project-state";
import { textoModeloPerdido, textoSinGuardar } from "@/core/guardado-del-proyecto";
import { sePidioElTamano } from "@/core/abrir-tamano";
import EsperaProceso from "./EsperaProceso";
import { formatearPeso } from "@/core/espera";
import { useRegisterFlowNav } from "@/hooks/useRegisterFlowNav";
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
  avisoMedidaMaqueta,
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
    `flex min-h-[3.25rem] flex-1 basis-28 flex-col justify-center rounded-lg border-2 px-3 text-left leading-tight ${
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

/**
 * Escala y material juntos: son las dos cosas que deciden el corte y vienen elegidas solas,
 * así que se ven sin desplazar (el material quedaba debajo del borde en una notebook). Las
 * cuatro placas van en un renglón: `SelectorPlaca` se ajusta desde acá.
 */
function EscalaYMaterial({
  escala,
  onEscala,
  placaMm,
  onPlaca,
}: {
  escala: number;
  onEscala: (escala: number) => void;
  placaMm: PlacaMm;
  onPlaca: (mm: PlacaMm) => void;
}) {
  return (
    <div data-testid="escala-y-material">
      <h2 className="mb-1 font-bold leading-snug">¿A qué escala querés la maqueta?</h2>
      <SelectorEscalaMaqueta value={escala} onChange={onEscala} />
      <h2 className="mb-1 mt-2 font-bold leading-snug">¿Con qué la vas a hacer?</h2>
      <div className="[&_button]:min-h-[3.25rem] [&_button]:px-2 [&_button]:py-1 [&_button]:leading-tight sm:[&_[role=group]]:grid-cols-4 sm:[&_[role=group]]:gap-2 sm:[&_[id^=placa-]]:text-xs sm:[&_[id^=placa-]]:leading-tight">
        <SelectorPlaca value={placaMm} onChange={onPlaca} escala={escala} />
      </div>
      <p className="mt-1.5 text-[13px] leading-snug text-base-content/75">
        Lo que importa es el espesor: los encuentros se calculan con esa medida. Si usás otro material, elegí el que mida lo mismo; si no sabés,
        dejá MDF de 3 mm. La escala la podés cambiar después.
      </p>
    </div>
  );
}

/**
 * ¿La escala y el material los eligió la persona? Al empezar los pone el programa, y el ejemplo pone
 * los suyos: «Dejamos lo que habías elegido» sólo vale si alguien eligió. Se anota lo que se puso
 * solo; tocar una opción, o que ya no coincida (se cambió en otra pantalla), es haber elegido.
 */
const CLAVE_PUESTO_SOLO = "e2d-escala-puesta-sola";
const ELEGIDO = "elegido";
const comoTexto = (escala: number, placaMm: PlacaMm) => `${escala}|${placaMm}`;
function anotarPuesto(valor: string | null): void {
  try {
    if (valor === null) sessionStorage.removeItem(CLAVE_PUESTO_SOLO);
    else sessionStorage.setItem(CLAVE_PUESTO_SOLO, valor);
  } catch {
    /* sin almacenamiento: a lo sumo sobra o falta un renglón */
  }
}
function loEligioLaPersona(escala: number, placaMm: PlacaMm): boolean {
  let puesto: string | null = null;
  try {
    puesto = sessionStorage.getItem(CLAVE_PUESTO_SOLO);
  } catch {
    /* ídem */
  }
  return puesto === ELEGIDO || comoTexto(escala, placaMm) !== (puesto ?? comoTexto(100, PLACA_POR_DEFECTO));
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
    sinGuardar,
    modeloPerdido,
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
  /** Escala y material que se conservaron al reemplazar el archivo (antes volvían solos a 1:100 y 3 mm). */
  const [conservado, setConservado] = useState<{ escala: number; placaMm: PlacaMm } | null>(null);
  /** «Empezar de cero» borra todo: primero pregunta. */
  const [confirmaBorrar, setConfirmaBorrar] = useState(false);
  const cobra = usePago((p) => p.activo);
  const formularioRef = useRef<HTMLDivElement>(null);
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
  /** Lo que hay que contestar (medida, posición o avisos del archivo): se trae a la vista cuando aparece. */
  const preguntaRef = useRef<HTMLDivElement>(null);
  const [traerPregunta, setTraerPregunta] = useState(false);
  useEffect(() => {
    if (!traerPregunta || espera) return;
    setTraerPregunta(false);
    const caja = preguntaRef.current;
    if (!caja) return;
    caja.scrollIntoView?.({ block: "start" });
    caja.querySelector<HTMLElement>("[tabindex='-1']")?.focus({ preventScroll: true });
  }, [traerPregunta, espera]);
  /** La ayuda de exportar se abre debajo del material: en el celular hay que traerla a la vista. */
  const ayudaRef = useRef<HTMLDivElement>(null);
  const [traerAyuda, setTraerAyuda] = useState(0);
  useEffect(() => {
    if (traerAyuda > 0 && !window.matchMedia?.("(min-width: 1024px)").matches) {
      ayudaRef.current?.querySelector("[data-testid=guia-abierta]")?.scrollIntoView?.({ block: "start", behavior: "smooth" });
    }
  }, [traerAyuda]);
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

  /** El archivo elegido y todavía sin procesar. Con un modelo cargado, `file` es el de ese modelo. */
  const archivoNuevo = hasActiveProject ? null : file;

  const clearFileInput = useCallback(() => {
    if (fileInputRef.current) fileInputRef.current.value = "";
  }, []);
  const abrirBuscador = () => fileInputRef.current?.click();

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

  // El formulario aparece debajo de la tarjeta: sin esto, en una notebook no se ve que apareció.
  useEffect(() => {
    if (quiereReemplazar) formularioRef.current?.scrollIntoView?.({ block: "start", behavior: "smooth" });
  }, [quiereReemplazar]);

  const handleStartNewProject = useCallback(() => {
    resetProject();
    setConfirmaBorrar(false);
    setQuiereReemplazar(false);
    setConservado(null);
    anotarPuesto(null);
    detectarOrigen(null);
    setError("");
    clearFileInput();
  }, [resetProject, clearFileInput, detectarOrigen]);

  const handleDrag = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  }, []);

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
  // Desde la revisión, «¿No mide eso? Cambiar la medida»: la pregunta ya abierta y a la vista.
  const tarjetaRef = useRef<HTMLDivElement>(null);
  const [vinoPorElTamano, setVinoPorElTamano] = useState(false);
  useEffect(() => {
    if (!sePidioElTamano()) return;
    setCambiandoTamano(true);
    setVinoPorElTamano(true);
  }, []);
  useEffect(() => {
    if (vinoPorElTamano && hasActiveProject) tarjetaRef.current?.scrollIntoView?.({ block: "start" });
  }, [vinoPorElTamano, hasActiveProject]);
  const medidaRara = Boolean(medidas && medidaSospechosa(medidas, unidad) && !unidadDelModelo?.elegida);
  const faltaTamano = hasActiveProject && faltaElTamano(phase1Result);
  const puedeCambiarTamano = Boolean(unidadDelModelo && unidadDelModelo.opciones.length > 0);
  const preguntarTamano = puedeCambiarTamano && (faltaTamano || cambiandoTamano);

  /**
   * La persona dijo cuánto mide: el backend vuelve a leer el archivo ya subido. NO pasa sola a la
   * revisión (27/12): un segundo clic en el mismo lugar caía en «Continuar a planchas» y la salteaba. Queda la
   * medida a la vista, con la escala y el material, y se sigue con «Continuar».
   */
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
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "No se pudo cambiar la medida.");
    } finally {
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
      anotarPuesto(comoTexto(ejemplo.escala, PLACA_POR_DEFECTO));
      setConservado(null);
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

  // «Probar con un ejemplo», desde la portada (`/home?ejemplo=casa`): se abre solo, una vez, y nunca
  // encima de un proyecto, de un archivo ya elegido o de un modelo que hay que volver a cargar.
  // La dirección se lee acá, sin `useSearchParams`, que obligaría a envolver la página en un Suspense.
  const ejemploMirado = useRef(false);
  useEffect(() => {
    if (isLoadingSession || ejemploMirado.current) return;
    ejemploMirado.current = true;
    if (new URLSearchParams(window.location.search).get("ejemplo") !== "casa") return;
    // Al recargar o al volver atrás no se abre de nuevo.
    window.history.replaceState(window.history.state, "", window.location.pathname);
    if (!phase1Result && !fileId && !file && !modeloPerdido) void handleLoadDemo(CASA);
    // Sólo al entrar, cuando ya se sabe si había un proyecto.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoadingSession]);

  /**
   * Sube y procesa. `recienElegido`: arranca solo al elegir el archivo, para que la pregunta por la
   * medida (que se hace siempre) aparezca sin tocar «Continuar». Se puede porque el servidor no usa la
   * escala ni el material para leerlo. En ese caso nunca pasa solo a la revisión.
   */
  const procesar = async (
    archivo: File,
    { seguirIgual = false, eje = null, recienElegido = false }: { seguirIgual?: boolean; eje?: "Y" | "Z" | null; recienElegido?: boolean } = {},
  ) => {
    useUIStore.getState().cerrarRecorrido();
    // Nunca se sube al backend algo que no sea .obj.
    if (!esObj(archivo.name)) {
      setOtroFormato(archivo.name);
      return;
    }

    setIsParsing(true);
    setEspera({ desde: Date.now(), etapa: "procesando" });
    setError("");

    try {
      // La primera vez se piden los avisos antes de procesar (§7.20); si la persona sigue, se manda igual.
      const backendRes = await uploadModelFile(archivo, token, undefined, !seguirIgual, eje);

      if (!backendRes.topology || backendRes.topology.faces.length === 0) {
        throw new Error("El modelo fue procesado pero no contiene caras válidas.");
      }

      setProjectFileName(backendRes.nombre ?? backendRes.original_filename ?? archivo.name);
      setFileId(backendRes.file_id);
      setPhase1Result(backendRes.topology);
      setPreviewObj(backendRes.preview_obj);
      olvidarPreguntas();

      // Siempre se pregunta cuánto mide (27/12): queda la tarjeta del modelo cargado, con la
      // pregunta. Con un backend anterior, sólo si la medida da absurda (E2).
      const m = medidasDelEdificio(backendRes.topology.faces);
      if (recienElegido || faltaElTamano(backendRes.topology) || (m && medidaSospechosa(m, unidadDetectada(backendRes.topology.warnings)))) {
        setIsParsing(false);
        setEspera(null);
        setTraerPregunta(true);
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
        setTraerPregunta(true);
        return;
      }
      setError(
        err instanceof Error ? err.message : "Error desconocido al procesar en el servidor.",
      );
      setIsParsing(false);
      setEspera(null);
    }
  };
  const seguirConEste = () => {
    if (archivoNuevo) void procesar(archivoNuevo, { seguirIgual: revisado, eje: ejeElegido });
  };

  const handleSelectFile = (f: File) => {
    setError("");
    // Si no, elegir de nuevo el mismo archivo, ya corregido, no avisa nada.
    clearFileInput();
    if (!esObj(f.name)) {
      // No se toca el proyecto ni el archivo elegido: sólo se explica.
      setOtroFormato(f.name);
      return;
    }
    setOtroFormato(null);
    if (hasActiveProject) {
      resetProject();
      setScale(scale);
      setPlacaMm(placaMm);
      setConservado(loEligioLaPersona(scale, placaMm) ? { escala: scale, placaMm } : null);
      setQuiereReemplazar(false);
      setConfirmaBorrar(false);
    }
    setFile(f);
    detectarOrigen(f);
    void procesar(f, { recienElegido: true });
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    const f = e.dataTransfer.files[0];
    if (f) handleSelectFile(f);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) handleSelectFile(f);
  };

  const handleOpenSavedProject = useCallback(
    async (project: UserProject) => {
      if (!token) return;

      setError("");
      setOpeningProjectId(project.id);

      try {
        if (hasActiveProject) resetProject();
        setQuiereReemplazar(false);
        setConfirmaBorrar(false);
        setConservado(null);
        anotarPuesto(null);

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
        if (faltaElTamano(backendRes.topology)) {
          setTraerPregunta(true);
          return;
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

  // Los botones van en la barra de abajo, como en el resto del recorrido.
  useRegisterFlowNav(
    espera
      ? {}
      : {
          nextLabel: avisosDelArchivo && !hasActiveProject ? "Seguir con este archivo" : "Continuar",
          onNext: hasActiveProject ? handleContinueProject : seguirConEste,
          canNext: hasActiveProject ? !faltaTamano : !!file && !isParsing && !faltaPosicion,
          hint: faltaTamano
            ? "Contestá cuánto mide tu edificio para seguir"
            : hasActiveProject
              ? undefined
              : !file
                ? "Elegí un archivo .obj para seguir"
                : faltaPosicion
                  ? "Elegí cómo va parado tu edificio para seguir"
                  : undefined,
          ...(hasActiveProject
            ? {}
            : { ejemplos: EJEMPLOS.map((e) => ({ titulo: e.titulo, detalle: e.detalle, onElegir: () => void handleLoadDemo(e) })) }),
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
                : `${archivoNuevo ? `${archivoNuevo.name}. ` : ""}Leemos el archivo, separamos muros, losas y lo que no se corta, y preparamos el visor 3D.`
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
  const escalaYMaterial = (
    <div>
      {conservado?.escala === scale && conservado.placaMm === placaMm && (
        <p className="mb-1.5 text-sm font-medium" role="status">
          Dejamos lo que habías elegido: 1:{scale} y {nombrePlaca(placaMm)}.
        </p>
      )}
      <EscalaYMaterial
        escala={scale}
        onEscala={(e) => {
          anotarPuesto(ELEGIDO);
          setScale(e);
        }}
        placaMm={placaMm}
        onPlaca={(mm) => {
          anotarPuesto(ELEGIDO);
          setPlacaMm(mm);
        }}
      />
    </div>
  );
  const avisoMaqueta = medidas && !faltaTamano ? avisoMedidaMaqueta(medidas, scale) : null;

  return (
    <>
      {/* Arriba de todo: antes iba al final del formulario, y con un modelo cargado no se veía. */}
      {error && (
        <div role="alert" className="alert alert-error mb-4 rounded-xl shadow-sm">
          <span>{error}</span>
        </div>
      )}
      {modeloPerdido && !hasActiveProject && (
        <div role="alert" className="mb-4 rounded-lg border-2 border-warning px-4 py-3 text-sm font-medium leading-snug">
          {textoModeloPerdido(modeloPerdido.nombre, Boolean(token))}
        </div>
      )}
      {/* Siempre está: lo abren la zona de soltar y los botones de elegir otro archivo. */}
      <input id="file-input" ref={fileInputRef} type="file" accept={accept} hidden onChange={handleFileChange} />
      {hasActiveProject && (
        <div ref={tarjetaRef} className="w-full scroll-mt-24 rounded-lg border border-base-300 mb-6" data-testid="proyecto-cargado">
          <div className="flex flex-col p-5 md:p-6 gap-4">
            {sinGuardar && (
              <p role="alert" className="rounded-lg border-2 border-warning px-3 py-2 text-sm font-medium leading-snug">
                {textoSinGuardar(Boolean(token))}
              </p>
            )}
            <div className="flex items-start gap-3">
              <div className="flex items-center justify-center w-11 h-11 rounded-lg border border-base-300 text-success shrink-0">
                <CheckCircle2 size={22} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-base-content">Tu modelo ya está cargado</p>
                <p className="text-sm text-base-content/70 truncate" title={displayName}>{displayName}</p>
                {medidas && !faltaTamano && (
                  <div className="mt-1.5" data-testid="medida-confirmada">
                    <p className="font-bold leading-snug">
                      A 1:{scale}, la maqueta mide unos {textoMedidasMaqueta(medidas, scale)}.
                    </p>
                    <p className="mt-0.5 text-sm leading-snug text-base-content/75">
                      El edificio mide {textoMedidasEdificio(medidas)} (lo leímos {textoUnidad(phase1Result)}
                      {unidadDelArchivo && <span data-testid="unidad-del-archivo">; según tu archivo, {unidadDelArchivo}</span>}).
                    </p>
                    {avisoMaqueta && (
                      <p
                        role="status"
                        data-testid="maqueta-disparatada"
                        className="mt-2 rounded-lg border-2 border-warning px-3 py-2 text-sm font-medium leading-snug"
                      >
                        {avisoMaqueta}
                      </p>
                    )}
                  </div>
                )}
                {puedeCambiarTamano && !preguntarTamano && (
                  <button type="button" className="btn btn-sm btn-outline mt-2 min-h-10" onClick={() => setCambiandoTamano(true)}>
                    ¿No mide eso? Cambiar el tamaño
                  </button>
                )}
                {medidaRara && !preguntarTamano && (
                  <p className="text-sm text-warning mt-1.5 leading-snug" data-testid="medida-sospechosa">
                    ¿Puede ser que tu modelo esté en otra unidad? Esa medida no parece la de un
                    edificio. Revisá en tu programa en qué unidad lo exportaste antes de seguir.
                  </p>
                )}
                <LineaProgramaOrigen className="mt-1.5" />
              </div>
            </div>
            {preguntarTamano && (
              <div ref={preguntaRef} className="scroll-mt-24">
                <TamanoDelEdificio
                  unidad={unidadDelModelo!}
                  medidas={medidas}
                  ocupado={isParsing}
                  onElegir={(u) => void handleElegirUnidad(u)}
                  onCancelar={cambiandoTamano && !faltaTamano ? () => setCambiandoTamano(false) : undefined}
                />
              </div>
            )}
            {!nestingData && escalaYMaterial}
            {!faltaTamano && (
              <p className="text-sm text-base-content/85" role="status">
                {nestingData
                  ? "Seguí con «Continuar», abajo: vas a revisar las planchas y descargar."
                  : "Si la medida, la escala y el material están bien, seguí con «Continuar», abajo: vas a revisar que la maqueta arme."}
              </p>
            )}
            {confirmaBorrar ? (
              <div role="group" aria-labelledby="confirmar-borrar" className="rounded-lg border border-error p-3">
                <p id="confirmar-borrar" className="font-semibold">
                  Se borra el modelo y lo que corregiste. ¿Seguro?
                </p>
                <div className="mt-2 flex flex-wrap gap-3">
                  <button type="button" autoFocus className="btn btn-outline min-h-11" onClick={() => setConfirmaBorrar(false)}>
                    No, dejarlo
                  </button>
                  <button type="button" className="btn btn-error min-h-11" onClick={handleStartNewProject}>
                    Sí, borrar todo
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
                {!quiereReemplazar && (
                  <button type="button" className="btn btn-outline min-h-11"
                    onClick={() => {
                      setQuiereReemplazar(true);
                      abrirBuscador();
                    }}
                  >
                    <RotateCcw size={14} aria-hidden />
                    Subir otro archivo (reemplaza este)
                  </button>
                )}
                <button
                  type="button"
                  className="link ml-auto inline-flex min-h-11 items-center gap-1.5 text-sm text-base-content/75"
                  onClick={() => setConfirmaBorrar(true)}
                >
                  <Trash2 size={14} aria-hidden />
                  Empezar de cero
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {mostrarFormulario && (
      <div ref={formularioRef} className="relative w-full scroll-mt-24">
        {/* En columna para que los pasos de la ayuda de exportar, abiertos, vayan al final y no corran la escala ni el material. */}
        <div className="flex flex-col">
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4">
            <h2 className="text-xl font-bold leading-snug">Tu modelo</h2>
            <p className="text-sm font-semibold">{cobra ? "No necesitás cuenta para revisar tu modelo" : "No necesitás cuenta"}</p>
          </div>
          {hasActiveProject && (
            <div className="flex items-center gap-2 mb-3 text-sm text-base-content/75">
              <Upload size={14} />
              <span>El archivo nuevo reemplaza al modelo cargado.</span>
            </div>
          )}
          {/* Drop zone */}
          <div
            ref={dropRef}
            className={`relative w-full border-2 border-dashed rounded-lg p-2 text-center transition-colors cursor-pointer ${
              dragActive
                ? "border-primary bg-primary/5"
                : archivoNuevo
                ? "border-solid border-base-300 bg-base-200/20"
                : "border-base-content/60 hover:border-base-content hover:bg-base-200/50"
            }`}
            onDragEnter={handleDrag}
            onDragLeave={handleDrag}
            onDragOver={handleDrag}
            onDrop={handleDrop}
            onClick={abrirBuscador}
          >
            {archivoNuevo ? (
              <div className="flex min-h-10 items-center gap-3 text-left">
                <FileBox size={30} className="shrink-0 text-accent" aria-hidden />
                <div>
                  <p className="font-bold text-base-content break-words">{nombreCortable(archivoNuevo.name)}</p>
                  <p className="text-sm text-base-content/60">{formatearPeso(archivoNuevo.size)}</p>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
                <p className="hidden font-bold md:block">Arrastrá tu archivo .obj acá o</p>
                {/* El toque sube hasta la zona, que abre el buscador. */}
                <button type="button" className="btn btn-neutral">
                  <Upload size={16} aria-hidden /> Buscar archivo .obj
                </button>
              </div>
            )}
          </div>

          {archivoNuevo && !otroFormato && <LineaProgramaOrigen className="mt-1.5" />}

          {/* Los pasos: en la computadora, en un panel sobre la media pantalla del dibujo; si no, debajo del material. */}
          <div
            ref={ayudaRef}
            className="contents text-[13px] leading-snug [&_[data-testid=enlace-guia]]:contents [&_[data-testid=enlace-guia]>button]:self-start [&_[data-testid=guia-abierta]]:order-last [&_[data-testid=guia-abierta]]:scroll-mt-24 lg:[&_[data-testid=guia-abierta]]:fixed lg:[&_[data-testid=guia-abierta]]:bottom-[calc(var(--flow-bar-h,4.5rem)+1.5rem)] lg:[&_[data-testid=guia-abierta]]:left-10 lg:[&_[data-testid=guia-abierta]]:z-30 lg:[&_[data-testid=guia-abierta]]:max-h-[60dvh] lg:[&_[data-testid=guia-abierta]]:w-[calc(55%-5rem)] lg:[&_[data-testid=guia-abierta]]:max-w-2xl lg:[&_[data-testid=guia-abierta]]:overflow-y-auto lg:[&_[data-testid=guia-abierta]]:bg-base-100"
            onClick={(e) => {
              if ((e.target as Element).closest("button[aria-expanded=false]")) setTraerAyuda((n) => n + 1);
            }}
          >
            <p className="mt-1.5 text-base-content/85">SketchUp Free (el del navegador) no exporta .obj: hace falta SketchUp Go o Pro.</p>
            <EnlaceGuiaExportar />
          </div>

          {archivoNuevo && revisado && (
            <div ref={preguntaRef} className="mt-3 scroll-mt-24 space-y-3">
              <AvisosDeSubida
                avisos={avisosDelArchivo}
                onElegirOtro={abrirBuscador}
                // Si además falta elegir la posición, se sigue con el botón de abajo, después de elegirla.
                onSeguir={posiciones.length === 0 ? seguirConEste : undefined}
              />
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

          {/* Con los avisos del archivo o la pregunta a la vista, el cartel ya no hace falta. */}
          {!revisado && (
            <div className="mt-2">
              <SoloLoQueCortas />
            </div>
          )}

          {/* Con un modelo cargado, la escala y el material ya están en su tarjeta, arriba. */}
          {!hasActiveProject && (
            <div className="mt-2">{escalaYMaterial}</div>
          )}

          {!hasActiveProject && <DemoButton onElegir={(e) => void handleLoadDemo(e)} />}
        </div>
      </div>
      )}

      <SavedProjectsPicker
        onOpenProject={handleOpenSavedProject}
        onProjectDeleted={handleProjectDeleted}
        openingProjectId={openingProjectId}
        disabled={isParsing}
      />
    </>
  );
}
