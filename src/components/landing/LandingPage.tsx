"use client";

import { useLayoutEffect, useRef } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ArrowRight } from "lucide-react";
import { usePago } from "@/core/pago";
import {
  scheduleLandingScrollRefresh,
  setupLandingTail,
  whenLandingSectionsReady,
} from "./landingScroll";

import { CTA_HREF, CTA_PRINCIPAL, EnlaceRecorrido, HeroIntroCargando } from "./HeroIntro";

// Mientras baja la animación se ve el inicio con su botón (antes: pantalla negra).
const CasaExplode = dynamic(() => import("./CasaExplode"), {
  ssr: false,
  loading: () => <HeroIntroCargando />,
});
const LandingPlans = dynamic(() => import("./LandingPlans"), { ssr: false });
const LandingCta = dynamic(() => import("./LandingCta"), { ssr: false });

export default function LandingPage() {
  const containerRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLElement>(null);
  /** Con el cobro apagado no se habla de precios. */
  const cobra = usePago((p) => p.activo);

  useLayoutEffect(() => {
    gsap.registerPlugin(ScrollTrigger);
    const ctx = gsap.context(() => {
      gsap.fromTo(
        navRef.current,
        { y: -60, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.8, ease: "power3.out", delay: 0.15 },
      );

    }, containerRef);

    let tailCleanup = () => {};
    const cancelWait = whenLandingSectionsReady(cobra ? ["planes", "probar"] : ["probar"], () => {
      requestAnimationFrame(() => {
        const plans = document.getElementById("planes");
        const cta = document.getElementById("probar");
        if (!cta) return;

        tailCleanup = setupLandingTail({
          snapSections: plans ? [plans, cta] : [cta],
        });
        scheduleLandingScrollRefresh();
      });
    });

    const cancelRefresh = scheduleLandingScrollRefresh();

    return () => {
      cancelWait();
      tailCleanup();
      cancelRefresh();
      ctx.revert();
    };
  }, [cobra]);

  return (
    <div ref={containerRef} className="landing-root relative overflow-x-clip bg-base-200 text-base-content">
      {/* Fijo: en cualquier punto de la portada hay un botón para empezar. */}
      <nav
        ref={navRef}
        className="landing-nav fixed top-0 inset-x-0 z-50 flex items-center justify-between gap-4 px-4 md:px-8 py-2.5 border-b border-base-300/30 bg-base-100/70 backdrop-blur-xl"
      >
        <Link href="/" className="flex items-center gap-2.5 font-bold tracking-tight shrink-0">
          <img src="/images/logoFaviconE2d.svg" alt="" width={54} height={24} className="h-6 w-auto e2d-logo-glow" />
          <span className="hidden sm:inline">Eficiencia2D</span>
        </Link>
        <div className="hidden md:flex items-center gap-8 text-sm text-base-content/60">
          <EnlaceRecorrido className="hover:text-primary transition-colors" />
          {cobra && (
            <a href="#planes" className="hover:text-primary transition-colors">
              Precios
            </a>
          )}
        </div>
        <div className="flex items-center gap-2 sm:gap-3">
          <Link href="/login" className="btn btn-ghost btn-sm min-h-11">
            Ingresar
          </Link>
          <Link href={CTA_HREF} className="btn btn-primary btn-sm min-h-11 gap-1 shadow-lg shadow-primary/30">
            {CTA_PRINCIPAL}
            <ArrowRight size={14} aria-hidden />
          </Link>
        </div>
      </nav>

      <CasaExplode />

      {cobra && <LandingPlans />}

      <LandingCta />
    </div>
  );
}
