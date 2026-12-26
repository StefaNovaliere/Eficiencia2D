"use client";

import { useState } from "react";
import Link from "next/link";
import { mirarVersion } from "@/services/version-servidor";

/**
 * Va en lugar de las pantallas de trabajo cuando el servidor no es de la versión que esta
 * página necesita (CONTRATO §7.21): ni reporte, ni planchas, ni archivos. Un "podés cortar"
 * de otra versión no vale.
 */
export default function ServidorSinActualizar() {
  const [mirando, setMirando] = useState(false);
  const probar = async () => {
    setMirando(true);
    await mirarVersion();
    setMirando(false);
  };
  return (
    <main className="grid min-h-[80vh] place-items-center px-6" data-testid="servidor-sin-actualizar">
      <div className="max-w-md text-center">
        <h1 className="text-2xl font-bold">Estamos actualizando Eficiencia2D</h1>
        <p className="mt-3 text-base-content/70">
          Por ahora no se pueden preparar maquetas ni bajar archivos para cortar: preferimos frenar antes que
          darte piezas que no encajen. Los proyectos guardados en tu cuenta no se pierden.
        </p>
        <p className="mt-3 text-base-content/70">Si bajaste archivos hoy, volvé a generarlos antes de cortar.</p>
        <div className="mt-6 flex justify-center gap-3">
          <button type="button" className="btn btn-primary" onClick={probar} disabled={mirando}>
            {mirando ? "Probando…" : "Probar de nuevo"}
          </button>
          <Link href="/" className="btn btn-ghost">
            Ir al inicio
          </Link>
        </div>
      </div>
    </main>
  );
}
