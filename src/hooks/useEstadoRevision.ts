"use client";

// ============================================================================
// Estado de revisión: UNA sola copia, en el proyecto.
//
// Hasta acá la pantalla de revisión guardaba su propia copia de las decisiones
// (reclasificaciones, quién cede, marcas, cortes, notas) y la copiaba al
// proyecto con un efecto. Las demás vistas (planchas, pago, el instructivo al
// recargar) leían la del proyecto, y las dos copias podían quedar distintas
// (ENTREGA_FRONT §6.3).
//
// Este hook expone las decisiones del proyecto con la forma que usa la
// revisión (Map / Set, con setters que aceptan una función como `useState`),
// pero la única copia es la del proyecto: lo que se cambia acá lo ven todas las
// vistas en el mismo render.
// ============================================================================

import { useCallback, useMemo, useRef } from "react";
import { useProjectContext } from "@/context/ProjectContext";
import type { FaceCategory } from "@/core/group-classifier";
import type { UserCut } from "@/core/user-cuts";
import type { GroupNote } from "@/core/group-notes";

type Actualizacion<T> = T | ((prev: T) => T);

/**
 * Un setter estilo `useState` sobre un valor guardado con otra forma. El
 * último valor se lleva en un ref: dos actualizaciones con función seguidas,
 * en el mismo tick, se encadenan en vez de pisarse.
 */
function useSetterDerivado<T, G>(actual: T, guardar: (v: T) => G, set: (g: G) => void) {
  const ultimo = useRef(actual);
  ultimo.current = actual;
  return useCallback(
    (u: Actualizacion<T>) => {
      const next = typeof u === "function" ? (u as (prev: T) => T)(ultimo.current) : u;
      ultimo.current = next;
      set(guardar(next));
    },
    // `guardar` es una función pura definida afuera; `set` es estable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [set],
  );
}

const overridesAArray = (m: Map<number, FaceCategory>) =>
  Array.from(m.entries()).map(([groupId, newCategory]) => ({ groupId, newCategory }));
const idem = <T,>(v: T) => v;
const setAArray = (s: Set<number>) => [...s];

export function useEstadoRevision() {
  const {
    savedOverrides,
    setSavedOverrides,
    savedWallWallDecisions,
    setSavedWallWallDecisions,
    savedMarks,
    setSavedMarks,
    savedUserCuts,
    setSavedUserCuts,
    savedNotes,
    setSavedNotes,
  } = useProjectContext();

  const overrides = useMemo(() => {
    const m = new Map<number, FaceCategory>();
    for (const o of savedOverrides) m.set(o.groupId, o.newCategory as FaceCategory);
    return m;
  }, [savedOverrides]);
  const setOverrides = useSetterDerivado(overrides, overridesAArray, setSavedOverrides);

  const setWallWallDecisions = useSetterDerivado(
    savedWallWallDecisions,
    idem,
    setSavedWallWallDecisions,
  );

  const markGroupIds = useMemo(() => new Set(savedMarks), [savedMarks]);
  const setMarkGroupIds = useSetterDerivado(markGroupIds, setAArray, setSavedMarks);

  const setUserCuts = useSetterDerivado<UserCut[], UserCut[]>(savedUserCuts, idem, setSavedUserCuts);
  const setGroupNotes = useSetterDerivado<GroupNote[], GroupNote[]>(savedNotes, idem, setSavedNotes);

  return {
    overrides,
    setOverrides,
    wallWallDecisions: savedWallWallDecisions,
    setWallWallDecisions,
    markGroupIds,
    setMarkGroupIds,
    userCuts: savedUserCuts,
    setUserCuts,
    groupNotes: savedNotes,
    setGroupNotes,
  };
}
