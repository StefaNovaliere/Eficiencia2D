"use client";

import { forwardRef } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

/**
 * Llamado principal de la portada: el MISMO texto en la barra, en el inicio y al
 * final (antes eran "Abrir app", "Empezar" y "Ir a la app", y parecían tres cosas).
 */
export const CTA_PRINCIPAL = "Subir mi modelo";
export const CTA_HREF = "/home";

/**
 * Texto de bienvenida de la portada. Lo usa la animación (`CasaExplode`) y también
 * se muestra solo mientras la animación carga, para que desde el primer instante
 * haya algo visible y el botón principal (antes: unos segundos de pantalla negra).
 */
const HeroIntro = forwardRef<HTMLDivElement>(function HeroIntro(_props, ref) {
  return (
    <div ref={ref} className="casa-intro">
      <p className="casa-intro-badge">modelos 3D · corte · nube</p>
      <img
        src="/images/logoFaviconE2d.svg"
        alt="Eficiencia2D"
        width={239}
        height={107}
        className="casa-intro-logo e2d-logo-glow"
      />
      <h1 className="casa-intro-title e2d-title-glow">
        Cortá en{" "}
        <span className="text-transparent bg-clip-text bg-gradient-to-r from-primary via-secondary to-primary">
          3D
        </span>
        . Exportá planchas.
      </h1>
      <p className="casa-intro-lead">
        La mayor parte del trabajo es revisar el modelo, medir y marcar cortes.
        Las planchas vienen al final.
      </p>
      <div className="casa-intro-cta">
        <Link href={CTA_HREF} className="btn btn-primary gap-2 shadow-lg shadow-primary/35 px-8">
          {CTA_PRINCIPAL}
          <ArrowRight size={16} />
        </Link>
        {/* Antes saltaba al final de la página (#probar) y salteaba justo el recorrido. */}
        <button
          type="button"
          onClick={() => window.scrollBy({ top: window.innerHeight, behavior: "smooth" })}
          className="btn btn-ghost border border-primary/25 text-primary/90"
        >
          Ver el flujo
        </button>
      </div>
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
