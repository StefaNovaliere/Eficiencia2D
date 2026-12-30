"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import Precios from "@/components/Precios";

/** Los precios en la portada, después del recorrido. Sólo se muestra con el cobro prendido. */
export default function LandingPlans() {
  return (
    <section id="planes" className="landing-plans-section">
      <div className="landing-plans-inner">
        <div className="landing-plans-header">
          <h2 className="text-2xl md:text-4xl font-extrabold tracking-tight">Pagás por maqueta, sin suscripción</h2>
          <p className="landing-plans-lead">Revisar es gratis. Pagás sólo si querés los archivos para cortar.</p>
        </div>
        <Precios />
        <div className="landing-plans-cta">
          <Link href="/home" className="e2d-btn-neon inline-flex">
            Probar con tu modelo
            <ArrowRight size={18} />
          </Link>
        </div>
      </div>
    </section>
  );
}
