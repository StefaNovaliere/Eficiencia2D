"use client";

import { forwardRef } from "react";
import Link from "next/link";
import { ArrowDown, ArrowRight } from "lucide-react";
import { irAlRecorrido } from "./landingScroll";

/**
 * Llamado principal de la portada: el MISMO texto en la barra, en el inicio y al
 * final (antes eran "Abrir app", "Empezar" y "Ir a la app", y parecían tres cosas).
 */
export const CTA_PRINCIPAL = "Subir mi modelo";
export const CTA_HREF = "/home";
export const CTA_EJEMPLO = "Probar con un ejemplo";
/** Subir la abre sola: es la casa chica, la que ya se cortó. */
export const EJEMPLO_HREF = "/home?ejemplo=casa";

/** Baja a las etapas del recorrido. */
export function EnlaceRecorrido({ className = "", flecha = false }: { className?: string; flecha?: boolean }) {
  return (
    <a
      href="#recorrido"
      onClick={(e) => {
        e.preventDefault();
        irAlRecorrido();
      }}
      className={`inline-flex min-h-11 items-center gap-1.5 ${className}`}
    >
      Cómo funciona
      {flecha && <ArrowDown size={14} aria-hidden />}
    </a>
  );
}

/**
 * Texto de bienvenida de la portada. Lo usa la animación (`CasaExplode`) y también
 * se muestra solo mientras la animación carga, para que desde el primer instante
 * haya algo visible y el botón principal (antes: unos segundos de pantalla negra).
 */
const HeroIntro = forwardRef<HTMLDivElement>(function HeroIntro(_props, ref) {
  return (
    <div
      ref={ref}
      data-testid="portada-inicio"
      className="casa-intro max-md:!justify-start max-md:!pb-0 max-md:!pt-[5.5rem]"
    >
      <img
        src="/images/logoFaviconE2d.svg"
        alt="Eficiencia2D"
        width={239}
        height={107}
        className="casa-intro-logo e2d-logo-glow !mb-3 !h-12 max-md:!hidden"
      />
      <h1 className="casa-intro-title e2d-title-glow !mb-4 !text-[clamp(2rem,4.4vw,3.5rem)]">
        Hacé tu maqueta con <span className="text-primary">corte láser</span> desde tu modelo 3D
      </h1>
      <p className="casa-intro-lead !mb-3 !text-base-content md:!max-w-[38rem]">
        Para maquetas de arquitectura. Te decimos si arma antes de que cortes, y te llevás los archivos para el láser.
      </p>
      <p className="mb-5 max-w-[38rem] text-sm leading-relaxed text-base-content/85 md:text-base">
        <strong>Qué traer:</strong> tu modelo 3D exportado a <strong>.obj</strong> desde SketchUp Pro o Go, Blender, Rhino,
        Revit o Archicad.
      </p>
      <div className="casa-intro-cta">
        <Link href={CTA_HREF} className="e2d-btn-neon inline-flex">
          {CTA_PRINCIPAL}
          <ArrowRight size={16} aria-hidden />
        </Link>
        <Link href={EJEMPLO_HREF} className="btn btn-outline min-h-11">
          {CTA_EJEMPLO}
        </Link>
      </div>
      <p className="mt-2 flex flex-wrap items-center justify-center gap-x-5 text-sm">
        <span className="font-semibold">Podés probarlo sin cuenta.</span>
        <EnlaceRecorrido flecha className="text-primary underline underline-offset-4" />
      </p>
    </div>
  );
});

export default HeroIntro;

/** Lo que se ve mientras carga la animación: el mismo inicio, sin la casa. */
export function HeroIntroCargando() {
  return (
    <section className="casa-explode-section" data-testid="portada-cargando">
      <div className="casa-explode-pin">
        <HeroIntro />
      </div>
    </section>
  );
}
