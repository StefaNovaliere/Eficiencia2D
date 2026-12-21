"use client";

import { memo, useLayoutEffect, useRef } from "react";
import Link from "next/link";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ArrowRight } from "lucide-react";
import Precios from "@/components/Precios";
import { revealOnSectionLand, scheduleLandingScrollRefresh } from "./landingScroll";

function LandingPlans() {
  const sectionRef = useRef<HTMLElement>(null);
  const headerRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const ctaRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    gsap.registerPlugin(ScrollTrigger);

    const section = sectionRef.current;
    const header = headerRef.current;
    const grid = gridRef.current;
    const cta = ctaRef.current;
    if (!section || !header || !grid) return;

    const cards = grid.querySelectorAll<HTMLElement>(".landing-plans-card");

    gsap.set(header, { y: 36, autoAlpha: 0 });
    gsap.set(cards, { x: -48, autoAlpha: 0 });
    if (cta) gsap.set(cta, { y: 24, autoAlpha: 0 });

    let cleanupReveal = () => {};
    const ctx = gsap.context(() => {
      cleanupReveal = revealOnSectionLand(section, () => {
        gsap.to(header, { y: 0, autoAlpha: 1, duration: 0.75, ease: "power3.out", overwrite: "auto" });
        gsap.to(cards, {
          x: 0,
          autoAlpha: 1,
          duration: 0.8,
          stagger: 0.12,
          ease: "power3.out",
          delay: 0.08,
          overwrite: "auto",
        });
        if (cta) {
          gsap.to(cta, {
            y: 0,
            autoAlpha: 1,
            duration: 0.65,
            ease: "power2.out",
            delay: 0.2,
            overwrite: "auto",
          });
        }
      });
    }, section);

    const cancelRefresh = scheduleLandingScrollRefresh();

    return () => {
      cleanupReveal();
      cancelRefresh();
      ctx.revert();
    };
  }, []);

  return (
    <section ref={sectionRef} id="planes" className="landing-plans-section">
      <div className="landing-plans-bg" aria-hidden />

      <div className="landing-plans-inner">
        <div ref={headerRef} className="landing-plans-header">
          <p className="landing-plans-kicker">07 · precios</p>
          <h2 className="text-2xl md:text-4xl font-extrabold tracking-tight e2d-title-glow">
            Pagás por maqueta, sin suscripción
          </h2>
          <p className="landing-plans-lead">
            Revisar es gratis. Pagás sólo si querés los archivos para cortar.
          </p>
        </div>

        <div ref={gridRef}>
          <Precios />
        </div>

        <div ref={ctaRef} className="landing-plans-cta">
          <Link href="/home" className="e2d-btn-neon inline-flex">
            Probar con tu modelo
            <ArrowRight size={18} />
          </Link>
        </div>
      </div>
    </section>
  );
}

export default memo(LandingPlans);
