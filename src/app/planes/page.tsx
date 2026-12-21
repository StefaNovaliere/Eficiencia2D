"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import Precios from "@/components/Precios";
import { usePago } from "@/core/pago";

export default function PreciosPage() {
  const { activo } = usePago();
  return (
    <main className="mx-auto w-full max-w-5xl px-5 py-10 md:px-8">
      <Link href="/home" className="mb-6 inline-flex items-center gap-1.5 text-sm hover:underline">
        <ArrowLeft size={16} />
        Volver al inicio
      </Link>
      <h1 className="text-3xl font-bold md:text-4xl">Pagás por maqueta, sin suscripción</h1>
      <p className="mb-8 mt-2 max-w-[38em] text-base-content/70 md:text-lg">
        Revisar es gratis. Pagás sólo si querés los archivos para cortar.
      </p>
      {!activo && (
        <p className="mb-6 rounded-lg border border-base-content/40 px-4 py-3" role="note">
          Estamos en etapa de pruebas: por ahora la descarga no se cobra.
        </p>
      )}
      <Precios />
    </main>
  );
}
