"use client";

import { comaDecimal } from "@/core/revision-resumen";
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Grid, Line, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import gsap from "gsap";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import type {
  AssemblySequencePiece,
  AssemblySequenceStep,
} from "@/core/assembly-sequence";
import type { Vec3 } from "@/core/types";
import type { AssemblyWarning } from "@/core/final-pieces";
import {
  estadoBaseDePieza,
  pintaPorZonas,
  segmentosDeProblema,
  zonasParaPintar,
  type EstadoPieza,
  type EstadoVerificacion,
  type FocoVerificacion,
  type Verificacion,
  type ZonaParaPintar,
} from "@/core/verificacion";
import { prismaDeZona } from "@/core/zonas-3d";
import {
  esClicSinArrastre,
  irAlPaso as calcularIrAlPaso,
  modoVisorArmado,
  pasoDibujado,
  verTerminada as calcularVerTerminada,
  type EstadoPasoAPaso,
} from "@/core/armado-vista";
import {
  computeSequenceBounds,
  prepareAssemblyPiecesForRender,
} from "@/core/assembly-sequence";
import { INTENCION_EMPEZAR_ARMADO, useUIStore } from "@/stores/uiStore";
import { getColoresDeArmado, useColoresDeArmado } from "@/context/ThemeContext";
import { colorDePieza } from "@/theme/viewer-palettes";
import type { ColoresDeArmado } from "@/theme/viewer-palettes";
import { buildSlab, buildInwardSlab, faceNormalFromPositions } from "@/core/assembly-slab";

const DROP_HEIGHT_FACTOR = 0.35;
const PAST_COLOR = 0x94a3b8;
const OPENING_COLOR = 0x0f172a; // aberturas (corte)
const MARK_COLOR = 0xdc2626; // aberturas grabadas (marca, rojo)
const SLOT_COLOR = 0xfacc15; // ranuras de encastre (overlay v2, ámbar)
// Material físico (slab con grosor real): caras claras + canto quemado. Un modelo
// es de un solo material; MDF por defecto (cambiar a cartón = un color global
// cuando exista un selector de material).
const SUPPORT_MARK_COLOR = 0xdc2626; // marcas de apoyo (rojo, capa MARK)
const CONFLICT_COLOR = 0xef4444; // piezas que choca el chequeo de ensamble
/** Muestra/oculta las marcas de apoyo rojas en el instructivo. */
const SupportMarksContext = createContext(false);
/** A3/A4: piezas que llevan contorno (la del paso, la elegida). Se ve aunque algo la tape. */
const ContornoContext = createContext<(id: string) => boolean>(() => false);
/** Ancho del contorno en px de pantalla. */
const CONTORNO_ANCHO = 3;
/** Colores de la escena según el tema (estado de la verificación, fondo, grilla). */
const ColoresContext = createContext<ColoresDeArmado>(getColoresDeArmado(null));
/** Un estado que el front no conoce va en gris: nunca puede verse como "todo bien". */
const ESTADO_DESCONOCIDO_COLOR = "#94a3b8";
const colorDeEstado = (c: ColoresDeArmado, e: EstadoPieza): string => c[e] ?? ESTADO_DESCONOCIDO_COLOR;

/**
 * Cómo se pinta cada pieza: por el estado que le da la verificación, o en rojo
 * si el chequeo viejo la marcó en conflicto. Y cuáles se atenúan porque hay un
 * problema seleccionado que no las incluye. Va por contexto para no enhebrar la
 * prop por toda la jerarquía de piezas.
 */
interface Pintado {
  color: (id: string) => string | number | null;
  atenuada: (id: string) => boolean;
}
const PINTADO_NEUTRO: Pintado = { color: () => null, atenuada: () => false };
const ConflictContext = createContext<Pintado>(PINTADO_NEUTRO);

/** Props de material para una pieza según su pintado. */
function materialDePintado(pintado: Pintado, id: string, base: number) {
  const c = pintado.color(id);
  const dim = pintado.atenuada(id);
  return {
    color: c ?? base,
    emissive: c ?? 0x000000,
    emissiveIntensity: c != null ? 0.25 : 0,
    transparent: dim,
    opacity: dim ? 0.12 : 1,
    depthWrite: !dim,
  };
}
const MDF_COLOR = 0xc9a97e; // tan cálido (MDF)
const EDGE_BURNT = 0x7a5c3c; // canto de MDF (chamuscado, apenas más oscuro que la cara)

function isLifted(piece: AssemblySequencePiece): boolean {
  return (piece.lifted?.positions?.length ?? 0) >= 9;
}

function sanitizePositions(positions: number[]): number[] {
  const out: number[] = [];
  for (let i = 0; i + 2 < positions.length; i += 3) {
    const x = positions[i];
    const y = positions[i + 1];
    const z = positions[i + 2];
    if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
      out.push(x, y, z);
    }
  }
  return out;
}

function buildMeshGeometry(positions: number[]): THREE.BufferGeometry | null {
  const clean = sanitizePositions(positions);
  if (clean.length < 9) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(clean, 3));
  try {
    g.computeVertexNormals();
  } catch {
    g.dispose();
    return null;
  }
  return g;
}

/**
 * Engrosa el contorno lifteado a un slab sólido de espesor `depth`.
 * Con `inward` + `outwardNormal`: fachada fija, grosor hacia adentro (MDF fiel).
 * Si no, slab centrado ±depth/2.
 */
function buildSlabGeometries(
  positions: number[],
  depth: number,
  opts?: { inward?: boolean; outwardNormal?: { x: number; y: number; z: number } },
): { cap: THREE.BufferGeometry | null; wall: THREE.BufferGeometry | null } {
  if (opts?.inward && opts.outwardNormal) {
    const { caps, walls } = buildInwardSlab(positions, opts.outwardNormal, depth);
    return { cap: buildMeshGeometry(caps), wall: buildMeshGeometry(walls) };
  }
  const normal = opts?.outwardNormal ?? faceNormalFromPositions(positions);
  if (!normal) return { cap: buildMeshGeometry(positions), wall: null };
  const { caps, walls } = buildSlab(positions, normal, depth);
  return { cap: buildMeshGeometry(caps), wall: buildMeshGeometry(walls) };
}

/**
 * Contorno de una pieza: las aristas vivas de su placa, dibujadas sin prueba
 * de profundidad para que se vean aunque otra pieza la tape (A4).
 */
function Contorno({ geometria }: { geometria: THREE.BufferGeometry }) {
  const { contorno } = useContext(ColoresContext);
  const puntos = useMemo(() => {
    const bordes = new THREE.EdgesGeometry(geometria, 25);
    const a = bordes.getAttribute("position");
    const out: Array<[number, number, number]> = [];
    for (let i = 0; i < a.count; i++) out.push([a.getX(i), a.getY(i), a.getZ(i)]);
    bordes.dispose();
    return out;
  }, [geometria]);
  if (puntos.length < 2) return null;
  return (
    <Line
      points={puntos}
      segments
      color={contorno}
      lineWidth={CONTORNO_ANCHO}
      depthTest={false}
      transparent
      opacity={0.95}
      renderOrder={6}
    />
  );
}

function buildLineGeometry(segments: number[]): THREE.BufferGeometry | null {
  const clean = sanitizePositions(segments);
  if (clean.length < 6) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(clean, 3));
  return g;
}

function hexToNumber(hex: string): number {
  const cleaned = hex.replace("#", "");
  const n = parseInt(cleaned, 16);
  return Number.isFinite(n) ? n : PAST_COLOR;
}

function pieceBaseColor(piece: AssemblySequencePiece): number {
  return piece.color ? hexToNumber(piece.color) : PAST_COLOR;
}

function safeDim(n: number, min = 0.012): number {
  return Number.isFinite(n) && n > 0 ? n : min;
}

function piecePosition(piece: AssemblySequencePiece): [number, number, number] {
  return [
    Number.isFinite(piece.position.x) ? piece.position.x : 0,
    Number.isFinite(piece.position.y) ? piece.position.y : 0,
    Number.isFinite(piece.position.z) ? piece.position.z : 0,
  ];
}

function pieceRotation(piece: AssemblySequencePiece): [number, number, number] {
  const r = piece.rotation ?? { x: 0, y: 0, z: 0 };
  return [
    Number.isFinite(r.x) ? r.x : 0,
    Number.isFinite(r.y) ? r.y : 0,
    Number.isFinite(r.z) ? r.z : 0,
  ];
}

function pieceSize(piece: AssemblySequencePiece): [number, number, number] {
  return [
    safeDim(piece.width_m),
    safeDim(piece.height_m),
    safeDim(piece.depth_m),
  ];
}

/** Pieza ya colocada — caja orientada con color sólido. */
function StaticPiece({ piece }: { piece: AssemblySequencePiece }) {
  // El rojo de conflicto tiene que salir también acá: una pieza que se dibuja
  // como caja (sin contorno) es justamente la que más necesita el aviso.
  const pintado = useContext(ConflictContext);
  return (
    <mesh
      position={piecePosition(piece)}
      rotation={pieceRotation(piece)}
      frustumCulled={false}
      castShadow
      receiveShadow
    >
      <boxGeometry args={pieceSize(piece)} />
      <meshStandardMaterial
        {...materialDePintado(pintado, piece.id, pieceBaseColor(piece))}
        roughness={0.5}
        metalness={0.1}
      />
    </mesh>
  );
}

/** Pieza del paso actual — cae en Y con rotación aplicada. */
function DroppingPiece({
  piece,
  dropHeight,
}: {
  piece: AssemblySequencePiece;
  dropHeight: number;
}) {
  const { destacada } = useContext(ColoresContext);
  const meshRef = useRef<THREE.Mesh>(null);
  const fadeTweenRef = useRef<gsap.core.Tween | null>(null);
  const [x, y, z] = piecePosition(piece);
  const rot = pieceRotation(piece);
  const size = pieceSize(piece);
  const baseColor = pieceBaseColor(piece);

  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;

    mesh.position.set(x, y + dropHeight, z);
    mesh.rotation.set(rot[0], rot[1], rot[2]);

    const mat = mesh.material as THREE.MeshStandardMaterial | undefined;
    if (!mat) return;
    mat.color.set(destacada);
    mat.emissive.set(destacada);
    mat.emissiveIntensity = 0.45;

    fadeTweenRef.current?.kill();

    const dropTween = gsap.to(mesh.position, {
      y,
      duration: 0.85,
      ease: "power2.out",
      onComplete: () => {
        fadeTweenRef.current = gsap.to(mat, {
          emissiveIntensity: 0,
          duration: 0.55,
          ease: "power1.out",
          onUpdate: () => {
            mat.color.lerp(new THREE.Color(baseColor), 0.1);
            mat.emissive.lerp(new THREE.Color(0x000000), 0.12);
          },
        });
      },
    });

    return () => {
      dropTween.kill();
      fadeTweenRef.current?.kill();
    };
  }, [x, y, z, rot, dropHeight, baseColor]);

  return (
    <mesh
      ref={meshRef}
      position={[x, y + dropHeight, z]}
      rotation={rot}
      frustumCulled={false}
      castShadow
      receiveShadow
    >
      <boxGeometry args={size} />
      <meshStandardMaterial
        color={destacada}
        emissive={destacada}
        emissiveIntensity={0.45}
        roughness={0.5}
        metalness={0.1}
      />
    </mesh>
  );
}

/** Pieza de corte ya colocada — malla lifteada engrosada a slab 3D. */
function StaticLiftedPiece({ piece }: { piece: AssemblySequencePiece }) {
  const lifted = piece.lifted;
  const slab = useMemo(
    () =>
      lifted
        ? buildSlabGeometries(lifted.positions, safeDim(piece.depth_m), {
            inward: lifted.inwardSlab === true,
            outwardNormal: lifted.outwardNormal,
          })
        : null,
    [lifted, piece.depth_m],
  );
  const lineGeom = useMemo(
    () =>
      lifted && (lifted.openings?.length ?? 0) >= 6
        ? buildLineGeometry(lifted.openings)
        : null,
    [lifted],
  );
  const slotGeom = useMemo(
    () => (lifted && (lifted.slots?.length ?? 0) >= 9 ? buildMeshGeometry(lifted.slots!) : null),
    [lifted],
  );
  const supportGeom = useMemo(
    () =>
      lifted && (lifted.supportMarks?.length ?? 0) >= 9
        ? buildMeshGeometry(lifted.supportMarks!)
        : null,
    [lifted],
  );
  const showSupport = useContext(SupportMarksContext);
  const pintado = useContext(ConflictContext);
  const conContorno = useContext(ContornoContext)(piece.id);
  const atenuada = pintado.atenuada(piece.id);

  if (!slab?.cap) return <StaticPiece piece={piece} />;

  return (
    <group>
      {conContorno && <Contorno geometria={slab.cap} />}
      <mesh geometry={slab.cap} frustumCulled={false} castShadow={!atenuada} receiveShadow>
        <meshStandardMaterial
          {...materialDePintado(pintado, piece.id, MDF_COLOR)}
          roughness={0.7}
          metalness={0.05}
          side={THREE.DoubleSide}
        />
      </mesh>
      {slab.wall && (
        <mesh geometry={slab.wall} frustumCulled={false} castShadow={!atenuada} receiveShadow>
          <meshStandardMaterial
            color={EDGE_BURNT}
            roughness={0.85}
            metalness={0.05}
            side={THREE.DoubleSide}
            transparent={atenuada}
            opacity={atenuada ? 0.12 : 1}
            depthWrite={!atenuada}
          />
        </mesh>
      )}
      {slotGeom && (
        <mesh geometry={slotGeom} frustumCulled={false}>
          <meshStandardMaterial color={SLOT_COLOR} roughness={0.6} metalness={0.1} side={THREE.DoubleSide} />
        </mesh>
      )}
      {showSupport && supportGeom && (
        <mesh geometry={supportGeom} frustumCulled={false} renderOrder={2}>
          <meshStandardMaterial
            color={SUPPORT_MARK_COLOR}
            emissive={SUPPORT_MARK_COLOR}
            emissiveIntensity={0.35}
            roughness={0.5}
            side={THREE.DoubleSide}
            depthTest={false}
            transparent
          />
        </mesh>
      )}
      {lineGeom && (
        <lineSegments geometry={lineGeom}>
          <lineBasicMaterial color={piece.isMark ? MARK_COLOR : OPENING_COLOR} />
        </lineSegments>
      )}
    </group>
  );
}

/** Pieza de corte del paso actual — cae a su pose final lifteada. */
function DroppingLiftedPiece({
  piece,
  dropHeight,
}: {
  piece: AssemblySequencePiece;
  dropHeight: number;
}) {
  const { destacada } = useContext(ColoresContext);
  const lifted = piece.lifted;
  const groupRef = useRef<THREE.Group>(null);
  const matRef = useRef<THREE.MeshStandardMaterial>(null);
  const fadeTweenRef = useRef<gsap.core.Tween | null>(null);
  const slab = useMemo(
    () =>
      lifted
        ? buildSlabGeometries(lifted.positions, safeDim(piece.depth_m), {
            inward: lifted.inwardSlab === true,
            outwardNormal: lifted.outwardNormal,
          })
        : null,
    [lifted, piece.depth_m],
  );
  const lineGeom = useMemo(
    () =>
      lifted && (lifted.openings?.length ?? 0) >= 6
        ? buildLineGeometry(lifted.openings)
        : null,
    [lifted],
  );
  const slotGeom = useMemo(
    () => (lifted && (lifted.slots?.length ?? 0) >= 9 ? buildMeshGeometry(lifted.slots!) : null),
    [lifted],
  );
  const supportGeom = useMemo(
    () =>
      lifted && (lifted.supportMarks?.length ?? 0) >= 9
        ? buildMeshGeometry(lifted.supportMarks!)
        : null,
    [lifted],
  );
  const showSupport = useContext(SupportMarksContext);

  useLayoutEffect(() => {
    if (!slab?.cap) return;
    const grp = groupRef.current;
    const mat = matRef.current;
    if (!grp || !mat) return;

    grp.position.set(0, dropHeight, 0);
    mat.color.set(destacada);
    mat.emissive.set(destacada);
    mat.emissiveIntensity = 0.45;

    fadeTweenRef.current?.kill();

    // A4: la pieza del paso queda resaltada (color y contorno) mientras dure el
    // paso; antes se apagaba al caer y en los últimos pasos no se distinguía.
    const dropTween = gsap.to(grp.position, {
      y: 0,
      duration: 0.85,
      ease: "power2.out",
      onComplete: () => {
        fadeTweenRef.current = gsap.to(mat, {
          emissiveIntensity: 0.25,
          duration: 0.55,
          ease: "power1.out",
        });
      },
    });

    return () => {
      dropTween.kill();
      fadeTweenRef.current?.kill();
    };
  }, [dropHeight, slab]);

  if (!slab?.cap) return <DroppingPiece piece={piece} dropHeight={dropHeight} />;

  return (
    <group ref={groupRef}>
      <Contorno geometria={slab.cap} />
      <mesh geometry={slab.cap} frustumCulled={false} castShadow receiveShadow>
        <meshStandardMaterial
          ref={matRef}
          color={destacada}
          emissive={destacada}
          emissiveIntensity={0.45}
          roughness={0.7}
          metalness={0.05}
          side={THREE.DoubleSide}
        />
      </mesh>
      {slab.wall && (
        <mesh geometry={slab.wall} frustumCulled={false} castShadow receiveShadow>
          <meshStandardMaterial color={EDGE_BURNT} roughness={0.85} metalness={0.05} side={THREE.DoubleSide} />
        </mesh>
      )}
      {slotGeom && (
        <mesh geometry={slotGeom} frustumCulled={false}>
          <meshStandardMaterial color={SLOT_COLOR} roughness={0.6} metalness={0.1} side={THREE.DoubleSide} />
        </mesh>
      )}
      {showSupport && supportGeom && (
        <mesh geometry={supportGeom} frustumCulled={false} renderOrder={2}>
          <meshStandardMaterial
            color={SUPPORT_MARK_COLOR}
            emissive={SUPPORT_MARK_COLOR}
            emissiveIntensity={0.35}
            roughness={0.5}
            side={THREE.DoubleSide}
            depthTest={false}
            transparent
          />
        </mesh>
      )}
      {lineGeom && (
        <lineSegments geometry={lineGeom}>
          <lineBasicMaterial color={piece.isMark ? MARK_COLOR : OPENING_COLOR} />
        </lineSegments>
      )}
    </group>
  );
}

/** Tocar una pieza en el visor la elige en la lista (A3). */
const ElegirPiezaContext = createContext<((id: string) => void) | null>(null);

function AssemblyPiece(props: {
  piece: AssemblySequencePiece;
  currentStep: number;
  dropHeight: number;
  /** Sólo en el paso a paso la pieza del paso cae y queda resaltada. */
  enPaso: boolean;
}) {
  const elegir = useContext(ElegirPiezaContext);
  if (props.piece.stepIndex > props.currentStep) return null;
  return (
    <group
      userData={{ pieza: props.piece.id }}
      onClick={
        elegir
          ? (e) => {
              // Un arrastre para girar no elige nada.
              if (!esClicSinArrastre(e.delta)) return;
              e.stopPropagation();
              elegir(props.piece.id);
            }
          : undefined
      }
      onPointerOver={elegir ? (e) => { e.stopPropagation(); document.body.style.cursor = "pointer"; } : undefined}
      onPointerOut={elegir ? () => (document.body.style.cursor = "") : undefined}
    >
      <PiezaSegunPaso {...props} />
    </group>
  );
}

function PiezaSegunPaso({
  piece,
  currentStep,
  dropHeight,
  enPaso,
}: {
  piece: AssemblySequencePiece;
  currentStep: number;
  dropHeight: number;
  enPaso: boolean;
}) {
  if (piece.stepIndex > currentStep) return null;
  const lifted = isLifted(piece);
  if (piece.stepIndex < currentStep || !enPaso) {
    return lifted ? <StaticLiftedPiece piece={piece} /> : <StaticPiece piece={piece} />;
  }
  if (lifted) {
    return (
      <DroppingLiftedPiece
        key={`${piece.id}-step-${currentStep}`}
        piece={piece}
        dropHeight={dropHeight}
      />
    );
  }
  return (
    <DroppingPiece
      key={`${piece.id}-step-${currentStep}`}
      piece={piece}
      dropHeight={dropHeight}
    />
  );
}

/**
 * El lugar de un problema sobre una pieza (§10): un prisma un poco más grueso
 * que la placa, con el color de la unión. Tocarlo abre su lugar en la lista.
 */
function ZonaDeProblema({
  zona,
  espesorM,
  onAbrir,
}: {
  zona: ZonaParaPintar;
  espesorM: number;
  onAbrir?: (nudo: number) => void;
}) {
  const geometria = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(prismaDeZona(zona.poligono, zona.normal, espesorM), 3),
    );
    g.computeVertexNormals();
    return g;
  }, [zona.poligono, zona.normal, espesorM]);
  useEffect(() => () => geometria.dispose(), [geometria]);
  const color = colorDeEstado(useContext(ColoresContext), zona.estado);
  const abre = zona.nudo != null && onAbrir != null;
  return (
    <mesh
      geometry={geometria}
      renderOrder={2}
      onClick={
        abre
          ? (e) => {
              e.stopPropagation();
              onAbrir!(zona.nudo!);
            }
          : undefined
      }
      onPointerOver={abre ? () => (document.body.style.cursor = "pointer") : undefined}
      onPointerOut={abre ? () => (document.body.style.cursor = "") : undefined}
    >
      <meshStandardMaterial
        color={color}
        emissive={color}
        emissiveIntensity={0.45}
        polygonOffset
        polygonOffsetFactor={-2}
        polygonOffsetUnits={-2}
      />
    </mesh>
  );
}

/**
 * Acetato (§7.1): la malla del modelo, celeste y transparente. Sin rótulo: en
 * un edificio son decenas y los rótulos tapaban la maqueta.
 */
function PiezaAcetato({ positions }: { positions: number[] }) {
  const geometria = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    g.computeVertexNormals();
    return g;
  }, [positions]);
  useEffect(() => () => geometria.dispose(), [geometria]);
  return (
    <group>
      <mesh geometry={geometria} renderOrder={1}>
        <meshStandardMaterial
          color={0x7dd3fc}
          transparent
          opacity={0.35}
          depthWrite={false}
          side={THREE.DoubleSide}
          roughness={0.1}
          metalness={0.2}
        />
      </mesh>
    </group>
  );
}

/** Color del resaltado de una parte del modelo sin pieza (§2.7, §2.8). */
const TONO_MODELO: Record<NonNullable<FocoVerificacion["tono"]>, number> = {
  // Falta en la maqueta: cambia el veredicto, va como "revisar".
  faltante: 0xf97316,
  // Superficie curva: no es un error del modelo, todavía no se corta.
  curva: 0xa78bfa,
  // No va a la plancha a propósito (escaleras): neutro.
  no_se_corta: 0x94a3b8,
  // §2.10: un defecto del modelo 3D. Ámbar, como lo que hay que mirar.
  aviso_modelo: 0xf59e0b,
};

/**
 * Lo que el modelo tiene y ninguna pieza reproduce, o lo que no se corta: su
 * malla del modelo, resaltada sobre la maqueta atenuada.
 */
function ParteDelModelo({ positions, color }: { positions: number[]; color: number }) {
  const geometria = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    g.computeVertexNormals();
    return g;
  }, [positions]);
  useEffect(() => () => geometria.dispose(), [geometria]);
  return (
    <mesh geometry={geometria} renderOrder={2}>
      <meshStandardMaterial
        color={color}
        emissive={color}
        emissiveIntensity={0.45}
        transparent
        opacity={0.8}
        side={THREE.DoubleSide}
        polygonOffset
        polygonOffsetFactor={-2}
        polygonOffsetUnits={-2}
      />
    </mesh>
  );
}

function AssemblyScene({
  pieces,
  currentStep,
  centerOffset,
  diag,
  conflictPoints,
  segmentos = [],
  zonas = [],
  espesorM = 0,
  onAbrirNudo,
  acetato = [],
  partesDelModelo = [],
  tonoModelo = null,
  enPaso = false,
}: {
  pieces: AssemblySequencePiece[];
  currentStep: number;
  enPaso?: boolean;
  centerOffset: THREE.Vector3;
  diag: number;
  conflictPoints: Vec3[];
  /** Tramos de las uniones del problema seleccionado, coloreados por estado. */
  segmentos?: Array<{ a: Vec3; b: Vec3; estado: EstadoVerificacion }>;
  /** Lugares de los problemas sobre las piezas (§10). */
  zonas?: ZonaParaPintar[];
  /** Espesor de la placa en metros de edificio, para el grosor de las zonas. */
  espesorM?: number;
  onAbrirNudo?: (nudo: number) => void;
  acetato?: Array<{ id: number; positions: number[]; centro: Vec3 }>;
  partesDelModelo?: Array<{ id: number; positions: number[] }>;
  tonoModelo?: FocoVerificacion["tono"];
}) {
  const dropHeight = diag * DROP_HEIGHT_FACTOR;
  const colores = useContext(ColoresContext);

  return (
    <group position={[-centerOffset.x, -centerOffset.y, -centerOffset.z]}>
      <Grid
        infiniteGrid
        cellSize={Math.max(diag / 12, 0.2)}
        sectionSize={Math.max(diag / 3, 1)}
        cellColor={colores.grilla}
        sectionColor={colores.grillaSeccion}
        fadeDistance={diag * 5}
        position={[0, 0, 0]}
      />
      {pieces.map((piece) => (
        <AssemblyPiece
          key={piece.id}
          piece={piece}
          currentStep={currentStep}
          dropHeight={dropHeight}
          enPaso={enPaso}
        />
      ))}
      {conflictPoints.map((pt, i) => (
        <mesh key={i} position={[pt.x, pt.y, pt.z]} renderOrder={3}>
          {/* Tamaño relativo al modelo: un radio fijo desaparece en una casa
              y tapa la pieza en una maqueta chica. */}
          <sphereGeometry args={[Math.max(diag * 0.012, 0.02), 16, 16]} />
          <meshStandardMaterial
            color={CONFLICT_COLOR}
            emissive={CONFLICT_COLOR}
            emissiveIntensity={0.8}
            depthTest={false}
            transparent
          />
        </mesh>
      ))}
      {acetato.map((a) => (
        <PiezaAcetato key={`acetato-${a.id}`} positions={a.positions} />
      ))}
      {partesDelModelo.map((p) => (
        <ParteDelModelo
          key={`modelo-${p.id}`}
          positions={p.positions}
          color={TONO_MODELO[tonoModelo ?? "faltante"]}
        />
      ))}
      {zonas.map((z) => (
        <ZonaDeProblema key={z.clave} zona={z} espesorM={espesorM} onAbrir={onAbrirNudo} />
      ))}
      {segmentos.map((sg, i) => (
        <Line
          key={`sg-${i}`}
          points={[
            [sg.a.x, sg.a.y, sg.a.z],
            [sg.b.x, sg.b.y, sg.b.z],
          ]}
          color={colorDeEstado(colores, sg.estado)}
          lineWidth={6}
          depthTest={false}
          renderOrder={4}
        />
      ))}
    </group>
  );
}

/** La pieza de la que forma parte un objeto de la escena (por `userData.pieza`). */
function piezaDeObjeto(o: THREE.Object3D | null): string | null {
  for (let x: THREE.Object3D | null = o; x; x = x.parent) {
    const id = (x.userData as { pieza?: string } | undefined)?.pieza;
    if (id) return id;
  }
  return null;
}

/** Ángulos (en grados, alrededor del eje vertical) que se prueban para ver la pieza del paso. */
const GIROS_DE_PRUEBA = [0, 40, -40, 80, -80, 125, -125, 180];

interface DestinoCamara {
  target: THREE.Vector3;
  pos: THREE.Vector3;
}

/**
 * Mueve la cámara, suave y una sola vez por cambio (nunca "pelea" con la mano:
 * si la persona empieza a girar, la animación se corta):
 * - a un lugar elegido (su punto, o el centro de sus piezas);
 * - de vuelta a la vista general al salir del lugar;
 * - en el paso a paso, sólo si la pieza nueva no se ve desde donde está la
 *   cámara: prueba otros ángulos alrededor de la pieza y elige el primero
 *   desde el que nada la tapa (A4). Si ninguno sirve, la encuadra igual y el
 *   contorno, que se dibuja por encima de todo, la muestra.
 */
function DirectorDeCamara({
  foco,
  general,
  paso,
}: {
  foco: { clave: string; target: THREE.Vector3; distancia: number } | null;
  general: { target: THREE.Vector3; distancia: number };
  paso: {
    clave: string;
    pieza: string;
    centro: THREE.Vector3;
    /** Puntos de la pieza (el centro y hacia sus esquinas) que se prueban con rayos. */
    muestras: THREE.Vector3[];
    radio: number;
    normal: THREE.Vector3 | null;
  } | null;
}) {
  const camera = useThree((s) => s.camera);
  const scene = useThree((s) => s.scene);
  const controls = useThree((s) => s.controls) as unknown as
    | (THREE.EventDispatcher<{ start: object }> & { target: THREE.Vector3; update: () => void })
    | null;
  const destino = useRef<DestinoCamara | null>(null);
  const ultimos = useRef({ foco, general, paso });
  ultimos.current = { foco, general, paso };

  // La mano manda: empezar a girar o a acercar corta la animación.
  useEffect(() => {
    if (!controls?.addEventListener) return;
    const cortar = () => {
      destino.current = null;
    };
    controls.addEventListener("start", cortar);
    return () => controls.removeEventListener("start", cortar);
  }, [controls]);

  const direccionActual = () => {
    const dir = new THREE.Vector3().subVectors(camera.position, controls!.target);
    if (dir.lengthSq() < 1e-9) dir.set(1, 0.9, 1);
    return dir.normalize();
  };

  const focoClave = foco?.clave ?? null;
  const focoPrevio = useRef<string | null>(null);
  useEffect(() => {
    if (!controls) return;
    const { foco: f, general: g } = ultimos.current;
    if (f) {
      destino.current = { target: f.target.clone(), pos: f.target.clone().addScaledVector(direccionActual(), f.distancia) };
    } else if (focoPrevio.current) {
      // A2: salir del lugar vuelve a mostrar el edificio entero.
      destino.current = { target: g.target.clone(), pos: g.target.clone().addScaledVector(direccionActual(), g.distancia) };
    }
    focoPrevio.current = focoClave;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focoClave, controls]);

  const pasoClave = paso?.clave ?? null;
  useEffect(() => {
    if (!controls || !pasoClave) return;
    // Dos cuadros después: la pieza nueva ya está en la escena.
    let r1 = 0;
    let r2 = 0;
    r1 = requestAnimationFrame(() => {
      r2 = requestAnimationFrame(() => {
        const p = ultimos.current.paso;
        if (!p || ultimos.current.foco) return;
        const ray = new THREE.Raycaster();
        ray.camera = camera;
        ray.params.Line = { threshold: 1e-4 };
        ray.params.Points = { threshold: 1e-4 };
        const tolerancia = Math.min(p.radio * 0.05, ultimos.current.general.distancia * 0.01);
        const libre = (desde: THREE.Vector3, hasta: THREE.Vector3) => {
          const d = new THREE.Vector3().subVectors(hasta, desde);
          const largo = d.length();
          if (largo < 1e-6) return true;
          ray.set(desde, d.normalize());
          ray.far = largo;
          for (const h of ray.intersectObjects(scene.children, true)) {
            const id = piezaDeObjeto(h.object);
            if (!id || !(h.object as THREE.Mesh).isMesh) continue;
            if (id === p.pieza) return true;
            // Otra pieza delante, salvo que esté pegada a la pieza (la toca).
            if (largo - h.distance > tolerancia) return false;
          }
          return true;
        };
        // Se ve si la mayoría de sus puntos de prueba quedan a la vista.
        const seVeDesde = (desde: THREE.Vector3) =>
          p.muestras.filter((m) => libre(desde, m)).length * 2 > p.muestras.length;
        const enPantalla = (() => {
          const ndc = p.centro.clone().project(camera);
          return Math.abs(ndc.x) < 0.85 && Math.abs(ndc.y) < 0.8 && ndc.z < 1;
        })();
        if (enPantalla && seVeDesde(camera.position)) return;
        const offset = new THREE.Vector3().subVectors(camera.position, controls.target);
        const g = ultimos.current.general;
        const distancia = Math.min(Math.max(offset.length(), p.radio * 2.6), g.distancia);
        offset.setLength(distancia);
        // Siempre desde arriba: una maqueta se mira desde arriba, y de costado
        // un techo no se distingue de su vecino.
        const altoMin = distancia * 0.45;
        if (offset.y < altoMin) {
          const h = Math.sqrt(Math.max(distancia ** 2 - altoMin ** 2, 0));
          const horiz = new THREE.Vector3(offset.x, 0, offset.z);
          if (horiz.lengthSq() < 1e-9) horiz.set(1, 0, 1);
          horiz.setLength(h);
          offset.set(horiz.x, altoMin, horiz.z);
        }
        const candidatos: THREE.Vector3[] = GIROS_DE_PRUEBA.map((deg) =>
          offset.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), (deg * Math.PI) / 180),
        );
        if (p.normal) {
          // Del lado de afuera de la pieza, un poco desde arriba.
          const n = new THREE.Vector3(p.normal.x, 0, p.normal.z);
          if (n.lengthSq() > 1e-6) {
            n.normalize();
            const alto = Math.max(offset.y, altoMin);
            candidatos.splice(1, 0, n.multiplyScalar(Math.sqrt(Math.max(distancia ** 2 - alto ** 2, 0))).setY(alto));
            const otro = candidatos[1].clone();
            candidatos.splice(2, 0, otro.setX(-otro.x).setZ(-otro.z));
          }
        }
        const elegido = candidatos.find((c) => seVeDesde(p.centro.clone().add(c))) ?? candidatos[0];
        destino.current = { target: p.centro.clone(), pos: p.centro.clone().add(elegido) };
      });
    });
    return () => {
      cancelAnimationFrame(r1);
      cancelAnimationFrame(r2);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pasoClave, controls]);

  useFrame(() => {
    const d = destino.current;
    if (!d || !controls) return;
    controls.target.lerp(d.target, 0.12);
    camera.position.lerp(d.pos, 0.12);
    controls.update();
    if (controls.target.distanceTo(d.target) < 1e-3 && camera.position.distanceTo(d.pos) < 1e-3) {
      destino.current = null;
    }
  });
  return null;
}

/**
 * A10: en un visor más alto que ancho (el celular de pie), el encuadre inicial
 * cortaba la maqueta a los costados. Se aleja la cámara según la proporción,
 * una sola vez.
 */
function EncuadreSegunProporcion() {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const size = useThree((s) => s.size);
  const controls = useThree((s) => s.controls) as unknown as { target: THREE.Vector3; update: () => void } | null;
  const hecho = useRef(false);
  useEffect(() => {
    if (hecho.current || !controls || size.width <= 0 || size.height <= 0) return;
    hecho.current = true;
    const aspecto = size.width / size.height;
    if (aspecto >= 1) return;
    const factor = Math.min(1 / aspecto, 1.9);
    const off = new THREE.Vector3().subVectors(camera.position, controls.target).multiplyScalar(factor);
    camera.position.copy(controls.target).add(off);
    controls.update();
  }, [camera, controls, size.width, size.height]);
  return null;
}

/** Deja registrada una función que saca una foto del lienzo (para la hoja de impresión). */
function Captura({ registrar }: { registrar?: (f: (() => string | null) | null) => void }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  useEffect(() => {
    if (!registrar) return;
    registrar(() => {
      try {
        gl.render(scene, camera);
        return gl.domElement.toDataURL("image/png");
      } catch {
        return null;
      }
    });
    return () => registrar(null);
  }, [registrar, gl, scene, camera]);
  return null;
}

export interface InteractiveAssemblyViewerProps {
  steps: AssemblySequenceStep[];
  pieces: AssemblySequencePiece[];
  viewerSchema?: string;
  /** Espesor del material (m mundo, ya × escala de impresión). Si viene, sustituye
   *  al `depth_m` de cada pieza para que el grosor sea visible y fiel a la maqueta. */
  slabThicknessM?: number;
  /**
   * Choques que detectó el backend al armar la maqueta. Las piezas involucradas
   * se pintan en rojo y cada punto de conflicto lleva un marcador: es lo que
   * hoy se descubre recién pegando el MDF.
   */
  warnings?: AssemblyWarning[];
  /**
   * Veredicto del backend sobre las piezas que se cortan. Si viene (objeto o
   * null), reemplaza a `warnings`: las piezas se pintan por su estado.
   */
  verificacion?: Verificacion | null;
  /**
   * Lo seleccionado en la lista: se va a su punto y se aíslan sus piezas. Un
   * nudo (v2) muestra sólo sus piezas; un problema atenúa el resto. También
   * una pieza elegida (`pz:`), que se resalta sobre la maqueta atenuada.
   */
  problemaActivo?: FocoVerificacion | null;
  /** Pintar también lo que encaja (verde) o dejarlo en madera. Los problemas se ven siempre. */
  colorPorEstado?: boolean;
  /** Tocar una zona de problema abre su lugar (`uniones[].nudo`). */
  onAbrirNudo?: (nudo: number) => void;
  /**
   * A1/A2: salir del lugar elegido (✕ Ver todo el edificio, Esc, clic en el
   * fondo, entrar al paso a paso, "Ver terminada").
   */
  onSalirDelLugar?: () => void;
  /** A3: tocar una pieza en el visor (clic sin arrastre). */
  onElegirPieza?: (id: string) => void;
  /** Deja registrada la función que fotografía el lienzo (hoja de impresión). */
  registrarCaptura?: (f: (() => string | null) | null) => void;
  /**
   * Cada vez que cambia, el visor vuelve a la maqueta terminada (lo usa la
   * hoja de impresión para sacar la foto del modelo entero).
   */
  ordenVerTerminada?: number;
  /**
   * Lo que va en acetato (§7.1): la malla del modelo de cada grupo, en el
   * mundo. No es MDF: se dibuja transparente y rotulado.
   */
  acetato?: Array<{ id: number; positions: number[]; centro: Vec3 }>;
  /**
   * La malla del modelo de los grupos de `problemaActivo.gruposModelo` (un
   * faltante, una escalera): no tienen pieza, se resaltan sobre la maqueta.
   */
  partesDelModelo?: Array<{ id: number; positions: number[] }>;
  /** Montado pero sin dibujar (el modo Modelo está a la vista). */
  pausado?: boolean;
  /** Avisa si se está armando de a una pieza (en el celular, el 3D pide más alto). */
  onPasoAPaso?: (activo: boolean) => void;
  /** Un botón para la pieza elegida, al lado de «Ver todo el edificio» (sólo en la computadora). */
  accionDePieza?: { texto: string; onClick: () => void };
  className?: string;
}

/** Qué quiere decir cada color que resalta algo, con las mismas palabras que en el panel. */
const TEXTO_DE_ESTADO: Record<string, string> = {
  no_arma: "no arma",
  revisar: "para mirar",
  sin_verificar: "sin comprobar",
  ok: "encaja",
};
const TEXTO_DE_TONO: Record<keyof typeof TONO_MODELO, string> = {
  faltante: "falta en la maqueta",
  curva: "curva: todavía no se corta",
  no_se_corta: "no se corta",
  aviso_modelo: "error del modelo 3D",
};
const enHex = (c: number) => `#${c.toString(16).padStart(6, "0")}`;

/** El rótulo del cartel de arriba para un lugar elegido. */
function rotuloDeLugar(f: FocoVerificacion): string {
  if (f.clave.startsWith("pz:")) return "Pieza elegida";
  if (f.clave.startsWith("e:")) return "Escalera · sus piezas";
  if (f.clave.startsWith("h:")) return "Hueco · sólo sus piezas";
  if (f.clave.startsWith("t:")) return "Terminación · sólo sus piezas";
  if (f.clave.startsWith("i:")) return "Material que el modelo no tiene";
  if (f.tono === "aviso_modelo") return "Error del modelo 3D";
  if (f.tono === "no_se_corta") return "No se corta · objeto del modelo";
  if (f.tono === "curva") return "Superficie curva · todavía no se corta";
  if (f.tono === "faltante") return "Falta en la maqueta · parte del modelo";
  if (f.clave.startsWith("q:")) return "Pregunta · maqueta completa";
  return f.soloEstas ? "Lugar · sólo sus piezas" : "Problema · maqueta completa";
}

export default function InteractiveAssemblyViewer({
  steps,
  pieces,
  viewerSchema,
  slabThicknessM,
  warnings,
  verificacion,
  problemaActivo = null,
  colorPorEstado = false,
  onAbrirNudo,
  onSalirDelLugar,
  onElegirPieza,
  registrarCaptura,
  ordenVerTerminada,
  acetato = [],
  partesDelModelo = [],
  pausado = false,
  onPasoAPaso,
  accionDePieza,
  className = "",
}: InteractiveAssemblyViewerProps) {
  /**
   * B14 / E7: se abre con la maqueta TERMINADA (lo primero es ver si arma,
   * ENTREGA_FRONT §7), pero sin decir "paso 18 de 18": el paso a paso empieza
   * en el 1 con un botón, y una barra lleva a cualquier paso.
   */
  const [pasoAPaso, setPasoAPasoEstado] = useState<EstadoPasoAPaso>({ activo: false, paso: 0 });
  const currentStep = pasoAPaso.paso;
  const [showSupportMarks, setShowSupportMarks] = useState(false);

  const stepsKey = useMemo(
    () => steps.map((s) => `${s.title}:${s.panel_ids.join(",")}`).join("|"),
    [steps],
  );
  const piecesKey = useMemo(() => pieces.map((p) => p.id).join("|"), [pieces]);

  // Un reporte nuevo (tras una acción) no saca a nadie de su paso.
  useEffect(() => {
    setPasoAPasoEstado((s) => ({ ...s, paso: Math.min(s.paso, Math.max(steps.length - 1, 0)) }));
    // `steps` cambia con su clave.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepsKey, piecesKey]);

  const hayLugar = problemaActivo != null;
  const modo = modoVisorArmado(pasoAPaso, hayLugar);
  const armandoDeAUna = modo === "paso";
  useEffect(() => onPasoAPaso?.(armandoDeAUna), [armandoDeAUna, onPasoAPaso]);

  /** A1: moverse por el paso a paso sale del lugar elegido. */
  const vuelveAlPaso = useRef(false);
  const irAlPaso = (n: number) => {
    const r = calcularIrAlPaso(n, steps.length, hayLugar);
    setPasoAPasoEstado(r.estado);
    if (r.salirDelLugar) {
      vuelveAlPaso.current = true;
      onSalirDelLugar?.();
    }
  };
  /**
   * A2: soltar el lugar de otra manera (✕ Ver todo el edificio, Esc, el fondo,
   * volver a tocar el renglón) muestra la maqueta entera; el paso queda
   * guardado para "Seguir en el paso N".
   */
  const habiaLugar = useRef(hayLugar);
  useEffect(() => {
    if (habiaLugar.current && !hayLugar) {
      if (!vuelveAlPaso.current) setPasoAPasoEstado((s) => (s.activo ? { ...s, activo: false } : s));
      vuelveAlPaso.current = false;
    }
    habiaLugar.current = hayLugar;
  }, [hayLugar]);
  // La barra de abajo ofrece "Empezar el armado" mientras no esté en marcha.
  const enCurso = pasoAPaso.activo || currentStep > 0;
  useEffect(() => {
    useUIStore.getState().setArmadoEnCurso(enCurso);
    return () => useUIStore.getState().setArmadoEnCurso(null);
  }, [enCurso]);
  const barraPlegada = useUIStore((s) => s.flowBarCollapsed);
  const intencion = useUIStore((s) => s.intent);
  const intencionVista = useRef(intencion?.nonce);
  useEffect(() => {
    if (!intencion || intencion.nonce === intencionVista.current) return;
    intencionVista.current = intencion.nonce;
    if (intencion.id === INTENCION_EMPEZAR_ARMADO) irAlPaso(0);
    // Sólo reacciona a un pedido nuevo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [intencion]);
  const verTerminada = () => {
    const r = calcularVerTerminada(pasoAPaso, hayLugar);
    setPasoAPasoEstado(r.estado);
    if (r.salirDelLugar) onSalirDelLugar?.();
  };

  // Recorrido: muestra el paso a paso andando y al seguir deja el armado como estaba.
  const recorriendoPasos = useUIStore((s) => s.pasoDelRecorrido?.efecto === "paso-a-paso");
  const pasosAhora = useRef({ irAlPaso, estado: pasoAPaso });
  pasosAhora.current = { irAlPaso, estado: pasoAPaso };
  useEffect(() => {
    if (!recorriendoPasos) return;
    const antes = pasosAhora.current.estado;
    pasosAhora.current.irAlPaso(Math.min(2, steps.length - 1));
    return () => setPasoAPasoEstado(antes);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recorriendoPasos]);

  // La hoja de impresión pide la maqueta entera (el lugar ya lo soltó ella).
  const ordenPrevia = useRef(ordenVerTerminada);
  useEffect(() => {
    if (ordenVerTerminada === ordenPrevia.current) return;
    ordenPrevia.current = ordenVerTerminada;
    setPasoAPasoEstado((s) => ({ ...s, activo: false }));
  }, [ordenVerTerminada]);

  // A2: Esc deselecciona el lugar (sólo con el modo Armado a la vista).
  const salirRef = useRef(onSalirDelLugar);
  salirRef.current = onSalirDelLugar;
  useEffect(() => {
    if (!hayLugar || pausado) return;
    const alApretar = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      salirRef.current?.();
    };
    window.addEventListener("keydown", alApretar);
    return () => window.removeEventListener("keydown", alApretar);
  }, [hayLugar, pausado]);

  const renderPieces = useMemo(() => {
    const prepared = prepareAssemblyPiecesForRender(pieces, { viewerSchema });
    // Grosor sensible a la escala: el material físico (p.ej. MDF 3 mm) a escala
    // 1:N mide `3mm × N` en el mundo real del visor. El `depth_m` por defecto
    // (12 mm) es invisible sobre piezas de varios metros.
    // El espesor que manda el backend por pieza (`thickness_m` del placement)
    // manda sobre el global: pisarlo dejaba todas las placas del mismo grosor
    // aunque el backend las diferenciara.
    if (!slabThicknessM || slabThicknessM <= 0) return prepared;
    return prepared.map((p) =>
      p.depthFromBackend ? p : { ...p, depth_m: slabThicknessM },
    );
  }, [pieces, viewerSchema, slabThicknessM]);

  // Con un lugar elegido se ve la maqueta entera: sus piezas pueden ser de
  // pasos que todavía no se revelaron.
  const ultimoPaso = Math.max(steps.length - 1, 0);
  const pasoMostrado = pasoDibujado(pasoAPaso, hayLugar, steps.length);
  const visiblePieces = useMemo(() => {
    const hastaElPaso = renderPieces.filter((p) => p.stepIndex <= pasoMostrado);
    // Un nudo se mira con SÓLO sus piezas, en su lugar: el resto tapa.
    if (problemaActivo?.soloEstas) {
      const ids = new Set(problemaActivo.piezas);
      return hastaElPaso.filter((p) => ids.has(p.id));
    }
    return hastaElPaso;
  }, [renderPieces, pasoMostrado, problemaActivo]);

  /**
   * Con verificación (objeto o null) el chequeo viejo deja de mostrarse: el
   * contrato pide no mezclar las dos fuentes. `null` no pinta nada — no se
   * pudo verificar, y pintar verde diría algo que no se comprobó.
   */
  const colores = useColoresDeArmado();
  const usaVerificacion = verificacion !== undefined;
  const porZonas = useMemo(() => (verificacion ? pintaPorZonas(verificacion) : false), [verificacion]);
  const pintado = useMemo((): Pintado => {
    const enProblema = problemaActivo ? new Set(problemaActivo.piezas) : null;
    const atenuada = (id: string) => enProblema !== null && !enProblema.has(id);
    if (usaVerificacion) {
      return {
        color: (id) => {
          // Reporte sin calcular: nadie comprobó nada, y no puede verse como lo que encaja.
          if (!verificacion) return colorDePieza(colores, null, colorPorEstado);
          // Atenuada = fuera del problema: neutra, para que el color sea sólo
          // el de las piezas que importan.
          if (atenuada(id)) return null;
          // Con zonas, la pieza va con su estado propio y el problema se pinta
          // en su lugar (§10); sin zonas, la pieza entera como antes.
          return colorDePieza(colores, estadoBaseDePieza(verificacion, id, porZonas), colorPorEstado);
        },
        atenuada,
      };
    }
    const ids = new Set<string>();
    for (const w of warnings ?? []) for (const id of w.pieces) ids.add(id);
    return { color: (id) => (ids.has(id) ? CONFLICT_COLOR : null), atenuada };
  }, [usaVerificacion, verificacion, porZonas, colorPorEstado, problemaActivo, warnings, colores]);

  /** A3: la pieza elegida lleva contorno, que se ve aunque otra la tape. */
  const piezaElegida = problemaActivo?.clave.startsWith("pz:") ? problemaActivo.piezas[0] ?? null : null;
  const conContorno = useMemo(() => (id: string) => id === piezaElegida, [piezaElegida]);

  const conflictPoints = useMemo(() => {
    if (usaVerificacion) return problemaActivo?.punto ? [problemaActivo.punto] : [];
    return (warnings ?? []).map((w) => w.at).filter((at): at is Vec3 => at != null);
  }, [usaVerificacion, problemaActivo, warnings]);

  const segmentos = useMemo(
    () => (verificacion && problemaActivo ? segmentosDeProblema(verificacion, problemaActivo) : []),
    [verificacion, problemaActivo],
  );

  /**
   * Zonas de problema sobre las piezas que se ven (§10). Con un problema
   * abierto, sólo las suyas: es lo que hay que mirar. También con el color en
   * MDF: la madera quiere decir "encaja" y no puede tapar un problema.
   */
  const piezasVisiblesKey = useMemo(() => visiblePieces.map((p) => p.id).join("|"), [visiblePieces]);
  const zonas = useMemo(() => {
    if (!verificacion || !porZonas) return [];
    return zonasParaPintar(verificacion, {
      piezas: new Set(piezasVisiblesKey.split("|")),
      uniones: problemaActivo ? new Set(problemaActivo.uniones) : undefined,
    });
  }, [verificacion, porZonas, problemaActivo, piezasVisiblesKey]);

  /** La leyenda: sólo los colores que se están viendo. Lo que encaja va en madera y no la necesita. */
  const leyenda = useMemo(() => {
    const filas = new Map<string, string>();
    const sumar = (texto: string, color: string) => {
      if (!filas.has(texto)) filas.set(texto, color);
    };
    if (armandoDeAUna) sumar("la pieza de este paso", colores.destacada);
    if (usaVerificacion) {
      for (const estado of ["no_arma", "revisar", "sin_verificar", "ok"] as const) {
        const color = colores[estado];
        const seVe =
          visiblePieces.some((p) => !pintado.atenuada(p.id) && pintado.color(p.id) === color) ||
          zonas.some((z) => z.estado === estado) ||
          segmentos.some((s) => s.estado === estado);
        if (seVe) sumar(TEXTO_DE_ESTADO[estado], color);
      }
    } else if (visiblePieces.some((p) => pintado.color(p.id) !== null)) {
      sumar("choca con otra pieza", enHex(CONFLICT_COLOR));
    }
    if (problemaActivo?.gruposModelo.length && partesDelModelo.length > 0) {
      const tono = problemaActivo.tono ?? "faltante";
      sumar(TEXTO_DE_TONO[tono], enHex(TONO_MODELO[tono]));
    }
    if (visiblePieces.some((p) => (p.lifted?.slots?.length ?? 0) >= 9)) sumar("ranura", enHex(SLOT_COLOR));
    return [...filas];
  }, [armandoDeAUna, colores, usaVerificacion, visiblePieces, pintado, zonas, segmentos, problemaActivo, partesDelModelo]);

  // Centro y tamaño de la maqueta ENTERA, fijos para todos los pasos: si
  // dependieran de lo visible, la escena se correría en cada "Siguiente".
  const bounds = useMemo(() => computeSequenceBounds(renderPieces), [renderPieces]);
  const center = bounds.center;
  const centerVec = useMemo(
    () => new THREE.Vector3(center.x, center.y, center.z),
    [center.x, center.y, center.z],
  );
  const diag = Math.max(bounds.diag, 3);
  const camDist = diag * 1.35;
  // Media extensión de la cámara de sombra: la luz mira al origen, así que tiene
  // que cubrir el modelo aunque no esté centrado ahí.
  const sombra = diag + Math.hypot(center.x, center.y, center.z);

  const step = steps[modo === "paso" || modo === "lugar_en_pausa" ? currentStep : ultimoPaso];
  const focus = step?.camera_focus;
  const orbitTarget = useMemo((): [number, number, number] => {
    if (!focus) return [0, 0, 0];
    const x = focus.x - center.x;
    const y = focus.y - center.y;
    const z = focus.z - center.z;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      return [0, 0, 0];
    }
    return [x, y, z];
  }, [focus, center.x, center.y, center.z]);

  // La escena está corrida por `-center`: los puntos (en mundo) se llevan al
  // mismo marco antes de apuntarles la cámara.
  const piezaPorId = useMemo(() => new Map(renderPieces.map((p) => [p.id, p])), [renderPieces]);
  const focoCamara = useMemo(() => {
    if (!problemaActivo) return null;
    const pt = problemaActivo.punto;
    if (pt) {
      return {
        clave: problemaActivo.clave,
        target: new THREE.Vector3(pt.x - center.x, pt.y - center.y, pt.z - center.z),
        distancia: diag * 0.6,
      };
    }
    // Sin punto (una pieza elegida): el centro de sus piezas, a su tamaño.
    const suyas = problemaActivo.piezas.map((id) => piezaPorId.get(id)).filter(Boolean) as AssemblySequencePiece[];
    if (suyas.length === 0) return { clave: problemaActivo.clave, target: new THREE.Vector3(), distancia: camDist };
    const b = computeSequenceBounds(suyas);
    return {
      clave: problemaActivo.clave,
      target: new THREE.Vector3(b.center.x - center.x, b.center.y - center.y, b.center.z - center.z),
      distancia: Math.min(Math.max(b.diag * 1.6, diag * 0.35), camDist),
    };
  }, [problemaActivo, piezaPorId, center.x, center.y, center.z, diag, camDist]);
  const general = useMemo(
    () => ({ target: new THREE.Vector3(...orbitTarget), distancia: camDist }),
    [orbitTarget, camDist],
  );

  /** A4: la pieza que se agrega en este paso, para que la cámara la busque. */
  const piezaDelPaso = modo === "paso" ? step?.panel_ids?.[0] : undefined;
  const pasoCamara = useMemo(() => {
    if (!piezaDelPaso) return null;
    const p = piezaPorId.get(piezaDelPaso);
    if (!p) return null;
    const b = computeSequenceBounds([p]);
    const n = p.lifted?.outwardNormal ?? p.normal ?? null;
    const centro = new THREE.Vector3(b.center.x - center.x, b.center.y - center.y, b.center.z - center.z);
    // Puntos de prueba: el centro y, a mitad de camino, sus vértices extremos.
    const muestras = [centro];
    const pos = p.lifted?.positions;
    if (pos && pos.length >= 9) {
      const extremos: Array<[number, number]> = [[0, 1], [0, -1], [2, 1], [2, -1], [1, 1], [1, -1]];
      for (const [eje, signo] of extremos) {
        let mejor = -Infinity;
        let k = -1;
        for (let i = 0; i + 2 < pos.length; i += 3) {
          const val = pos[i + eje] * signo;
          if (val > mejor) {
            mejor = val;
            k = i;
          }
        }
        if (k < 0) continue;
        const v = new THREE.Vector3(pos[k] - center.x, pos[k + 1] - center.y, pos[k + 2] - center.z);
        muestras.push(v.lerp(centro, 0.45));
      }
    }
    return {
      clave: `${currentStep}:${piezaDelPaso}`,
      pieza: piezaDelPaso,
      centro,
      muestras,
      radio: b.diag / 2,
      normal: n ? new THREE.Vector3(n.x, n.y, n.z) : null,
    };
  }, [piezaDelPaso, piezaPorId, currentStep, center.x, center.y, center.z]);

  /**
   * A5: los vidrios (acetato) no son un paso: con el paso a paso se ven recién
   * en el último, como opcional. Antes flotaban desde el paso 1.
   */
  const atStart = currentStep === 0;
  const atEnd = currentStep >= steps.length - 1;
  const acetatoVisible =
    problemaActivo?.soloEstas ? [] : modo === "paso" && !atEnd ? [] : acetato;

  /** A6: las marcas de apoyo existen sólo si el servidor manda apoyos. Sin ellos, el botón no haría nada: no va. */
  const hayMarcasDeApoyo = useMemo(
    () => renderPieces.some((p) => (p.lifted?.supportMarks?.length ?? 0) >= 9),
    [renderPieces],
  );

  const placedCount = renderPieces.filter((p) => p.stepIndex <= pasoMostrado).length;

  if (steps.length === 0 || renderPieces.length === 0) {
    return (
      <div
        className={`flex items-center justify-center bg-base-200 text-base-content/50 ${className}`}
      >
        <p className="text-sm">Sin pasos de ensamble para mostrar.</p>
      </div>
    );
  }

  return (
    <div className={`relative w-full h-full overflow-hidden ${className}`} style={{ backgroundColor: colores.fondo }}>
      <Canvas
        className="absolute inset-0"
        frameloop={pausado ? "never" : "always"}
        shadows
        camera={{
          position: [camDist * 0.75, camDist * 0.65, camDist * 0.75],
          fov: 42,
          near: 0.05,
          far: Math.max(camDist * 30, 500),
        }}
        dpr={[1, 2]}
        // A2: un clic en el fondo (sin arrastrar) suelta el lugar elegido.
        onPointerMissed={(e) => {
          if (e.type === "click" && hayLugar) onSalirDelLugar?.();
        }}
      >
        <color attach="background" args={[colores.fondo]} />
        <ambientLight intensity={0.85} />
        {/*
          La cámara de sombra por defecto es un cubo de 10 m con un mapa de 512
          px y sin bias: sobre una maqueta de 17 m cada placa se hacía sombra a
          sí misma y los pisos salían rayados (shadow acne), que parecía una
          placa duplicada. Se dimensiona al modelo y se compensa con bias.
        */}
        <directionalLight
          position={[diag * 2, diag * 3, diag]}
          intensity={1.4}
          castShadow
          shadow-mapSize-width={2048}
          shadow-mapSize-height={2048}
          shadow-bias={-0.0005}
          shadow-normalBias={diag * 0.002}
          shadow-camera-left={-sombra}
          shadow-camera-right={sombra}
          shadow-camera-top={sombra}
          shadow-camera-bottom={-sombra}
          shadow-camera-near={0.1}
          shadow-camera-far={diag * 10}
        />
        <directionalLight position={[-diag, diag * 0.5, -diag]} intensity={0.5} />

        <ColoresContext.Provider value={colores}>
        <SupportMarksContext.Provider value={showSupportMarks}>
          <ConflictContext.Provider value={pintado}>
            <ContornoContext.Provider value={conContorno}>
              <ElegirPiezaContext.Provider value={onElegirPieza ?? null}>
                <AssemblyScene
                  pieces={visiblePieces.length > 0 ? visiblePieces : renderPieces}
                  currentStep={pasoMostrado}
                  enPaso={modo === "paso"}
                  centerOffset={centerVec}
                  diag={diag}
                  conflictPoints={conflictPoints}
                  segmentos={segmentos}
                  zonas={zonas}
                  espesorM={slabThicknessM ?? 0}
                  onAbrirNudo={onAbrirNudo}
                  acetato={acetatoVisible}
                  partesDelModelo={problemaActivo?.gruposModelo.length ? partesDelModelo : []}
                  tonoModelo={problemaActivo?.tono ?? null}
                />
              </ElegirPiezaContext.Provider>
            </ContornoContext.Provider>
          </ConflictContext.Provider>
        </SupportMarksContext.Provider>
        </ColoresContext.Provider>

        <OrbitControls
          makeDefault
          target={orbitTarget}
          minDistance={diag * 0.2}
          maxDistance={diag * 8}
          maxPolarAngle={Math.PI * 0.48}
          minPolarAngle={0.05}
        />
        <DirectorDeCamara foco={focoCamara} general={general} paso={pasoCamara} />
        <EncuadreSegunProporcion />
        <Captura registrar={registrarCaptura} />
      </Canvas>

      {hayMarcasDeApoyo && (
        <div className="absolute top-2 right-2 sm:top-3 sm:right-3 z-10">
          <button
            type="button"
            onClick={() => setShowSupportMarks((v) => !v)}
            className={`rounded-lg border px-2.5 min-h-10 sm:min-h-0 sm:py-1.5 text-[11px] font-medium shadow-lg backdrop-blur-md transition-colors ${
              showSupportMarks
                ? "bg-error/20 text-error border-error/40"
                : "bg-base-100/90 text-base-content/70 border-base-300/40 hover:bg-base-200"
            }`}
            title="Pinta en rojo, sólo en esta vista, dónde se apoya cada piso sobre su muro. No se graba en la plancha."
            aria-pressed={showSupportMarks}
          >
            Marcas de apoyo
          </button>
        </div>
      )}

      {/* A10: en el celular el cartel va compacto, a la izquierda, sin tapar los botones de la derecha. */}
      <div
        className={`absolute top-0 inset-x-0 z-10 pointer-events-none p-2 sm:p-3 flex flex-row flex-wrap items-start sm:flex-col sm:items-center gap-1.5 ${
          hayMarcasDeApoyo ? "pr-36 sm:pr-3" : ""
        }`}
      >
        <div className="max-w-xs w-fit sm:w-full rounded-xl bg-base-100/90 backdrop-blur-md border border-base-300/40 shadow-lg px-3 py-1.5 sm:px-3.5 sm:py-2 pointer-events-auto">
          {problemaActivo ? (
            <>
              <p className="text-[10px] font-semibold uppercase tracking-widest text-primary/70 mb-0.5">
                {rotuloDeLugar(problemaActivo)}
              </p>
              <h2 className="text-xs sm:text-sm font-bold text-base-content leading-tight line-clamp-2">
                {comaDecimal(problemaActivo.titulo)}
              </h2>
              {problemaActivo.piezas.length > 0 && !problemaActivo.clave.startsWith("pz:") && (
                <p className="hidden sm:block text-xs text-base-content/60 mt-0.5 leading-snug">
                  Piezas: {problemaActivo.piezas.join(", ")}
                </p>
              )}
            </>
          ) : modo === "terminada" ? (
            <>
              <p className="text-[10px] font-semibold uppercase tracking-widest text-primary/70 mb-0.5">
                Así queda armada
              </p>
              <h2 className="text-xs sm:text-base font-bold text-base-content leading-tight">
                {renderPieces.length} piezas · {steps.length} pasos de armado
              </h2>
              <p className="hidden sm:block text-xs text-base-content/70 mt-0.5 leading-snug">
                Para armarla de a una, tocá “Empezar el armado”.
              </p>
            </>
          ) : (
          <>
          <p
            className="text-[10px] font-semibold uppercase tracking-widest text-primary/70 mb-0.5"
            title={`${placedCount} de ${renderPieces.length} piezas colocadas`}
          >
            Paso {currentStep + 1} de {steps.length}
          </p>
          <h2 className="text-xs sm:text-base font-bold text-base-content leading-tight">
            {step.title}
          </h2>
          <p className="hidden sm:block text-xs text-base-content/60 mt-0.5 leading-snug line-clamp-2">
            {step.description}
            {atEnd && acetato.length > 0 && " Opcional: los vidrios (en celeste) van en acetato."}
          </p>
          </>
          )}
        </div>
        {/* A2: la salida del lugar, a la vista mientras haya uno elegido. */}
        {hayLugar && onSalirDelLugar && (
          <button
            type="button"
            className="btn btn-sm min-h-10 sm:min-h-8 btn-neutral shadow-lg pointer-events-auto gap-1"
            onClick={() => onSalirDelLugar()}
            title="Volver a ver el edificio entero (Esc)"
          >
            <X className="w-3.5 h-3.5" />
            Ver todo el edificio
          </button>
        )}
        {accionDePieza && (
          <button
            type="button"
            className="btn btn-sm btn-neutral pointer-events-auto shadow-lg max-md:hidden"
            onClick={accionDePieza.onClick}
          >
            {accionDePieza.texto}
          </button>
        )}
        {leyenda.length > 0 && (
          <ul
            data-testid="leyenda-colores"
            aria-label="Qué quiere decir cada color"
            className="flex w-fit max-w-full flex-wrap gap-x-3 gap-y-0.5 rounded-lg border border-base-300/40 bg-base-100/90 px-2.5 py-1 text-xs text-base-content shadow-lg"
          >
            {leyenda.map(([texto, color]) => (
              <li key={texto} className="flex items-center gap-1.5">
                <span aria-hidden className="h-3 w-3 shrink-0 rounded-[2px]" style={{ backgroundColor: color }} />
                {texto}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="absolute bottom-0 inset-x-0 z-10 flex justify-center p-1.5 sm:p-6 pointer-events-none">
        {modo === "lugar_en_pausa" ? (
          // A1: el paso a paso queda en pausa mientras se mira un lugar.
          <div className="flex items-center gap-2 rounded-2xl bg-base-100/95 backdrop-blur-md border border-base-300/50 shadow-2xl px-3 py-1.5 sm:px-4 sm:py-2.5 pointer-events-auto">
            <span className="text-[11px] text-base-content/65">Paso a paso en pausa</span>
            <button
              type="button"
              className="btn btn-sm min-h-10 sm:min-h-8 btn-primary gap-1"
              onClick={() => irAlPaso(currentStep)}
            >
              Volver al paso {currentStep + 1}
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        ) : modo === "terminada" || modo === "lugar" ? (
          <div
            className={`flex items-center gap-2 rounded-2xl bg-base-100/95 backdrop-blur-md border border-base-300/50 shadow-2xl px-2 py-1.5 sm:px-4 sm:py-3 pointer-events-auto ${
              // En la computadora ese botón está en la barra de abajo: no se repite.
              currentStep === 0 && !barraPlegada ? "md:hidden" : ""
            }`}
          >
            <button
              type="button"
              className={`btn btn-sm min-h-10 sm:min-h-8 gap-1 ${currentStep > 0 ? "btn-ghost" : "btn-primary"}`}
              onClick={() => irAlPaso(0)}
            >
              Empezar el armado: paso 1
              {currentStep === 0 && <ChevronRight className="w-4 h-4" />}
            </button>
            {currentStep > 0 && (
              <button
                type="button"
                className="btn btn-sm min-h-10 sm:min-h-8 btn-primary gap-1"
                onClick={() => irAlPaso(currentStep)}
              >
                Seguir en el paso {currentStep + 1}
                <ChevronRight className="w-4 h-4" />
              </button>
            )}
          </div>
        ) : (
        <div data-tour="armado-pasos" className="flex flex-col items-stretch gap-1 sm:gap-1.5 rounded-2xl bg-base-100/95 backdrop-blur-md border border-base-300/50 shadow-2xl px-2 py-1 sm:px-4 sm:py-3 pointer-events-auto w-full max-w-md">
          <div className="flex items-center gap-2 sm:gap-3">
          <button
            type="button"
            className="btn btn-sm min-h-10 sm:min-h-8 btn-ghost gap-1 sm:min-w-[6.5rem]"
            disabled={atStart}
            onClick={() => irAlPaso(currentStep - 1)}
          >
            <ChevronLeft className="w-4 h-4" />
            Anterior
          </button>

          <span className="flex-1 text-center px-1 sm:px-2 text-xs sm:text-sm font-mono font-semibold text-base-content/80 tabular-nums whitespace-nowrap">
            {currentStep + 1} / {steps.length}
          </span>

          <button
            type="button"
            className="btn btn-sm min-h-10 sm:min-h-8 btn-primary gap-1 sm:min-w-[6.5rem]"
            disabled={atEnd}
            onClick={() => irAlPaso(currentStep + 1)}
          >
            Siguiente
            <ChevronRight className="w-4 h-4" />
          </button>
          </div>
          {/* E7: ir a cualquier paso sin apretar "Anterior" cien veces. */}
          <div className="flex items-center gap-2">
            <input
              type="range"
              min={1}
              max={Math.max(steps.length, 1)}
              value={currentStep + 1}
              aria-label="Ir al paso"
              className="range range-xs range-primary flex-1"
              onChange={(e) => irAlPaso(Number(e.target.value) - 1)}
            />
            <button
              type="button"
              className="btn btn-xs min-h-10 sm:min-h-6 btn-ghost text-base-content/75"
              onClick={verTerminada}
            >
              Ver terminada
            </button>
          </div>
        </div>
        )}
      </div>
    </div>
  );
}
