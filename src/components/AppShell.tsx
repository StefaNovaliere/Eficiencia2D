"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Settings } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import CommandPalette from "@/components/command/CommandPalette";
import CabeceraFlujo from "@/components/shell/CabeceraFlujo";
import FlowBottomBar from "@/components/shell/FlowBottomBar";
import StepIndicator from "@/components/StepIndicator";
import Recorrido from "@/components/tour/Recorrido";
import { usePago } from "@/core/pago";
import { useServidor } from "@/core/version-servidor";
import ServidorSinActualizar from "@/components/ServidorSinActualizar";
import { mirarVersion } from "@/services/version-servidor";
import { cargarConfigDePago } from "@/services/pago";
import { useCommandHotkey } from "@/components/command/useCommandHotkey";

// Rutas inmersivas del flujo: son pantallas full-screen (`fixed inset-0`) con su
// encabezado (marca y tubo de pasos). Ahí NO mostramos la barra global.
const FLOW_ROUTES = ["/review", "/nesting", "/payment"];

// Landing de marketing: navegación propia, sin TopBar global.
const STANDALONE_ROUTES = ["/"];

function TopBar({ isAuthPage, esInicio }: { isAuthPage: boolean; esInicio: boolean }) {
  const { user, isLoadingAuth, isAuthenticated, isAdmin } = useAuth();
  const cobra = usePago((p) => p.activo);

  return (
    <header className="e2d-topbar sticky top-0 z-40 h-14 md:h-[4.25rem] shrink-0 flex items-center justify-between gap-4 md:gap-12 px-4 md:px-7 border-b border-base-300 bg-base-100">
      <Link href="/home" className="flex shrink-0 items-center gap-2 font-bold tracking-tight" aria-label="Ir al inicio">
        <img src="/images/logoFaviconE2d.svg" alt="" width={72} height={32} className="h-6 md:h-8 w-auto e2d-logo-glow" />
        {!esInicio && <span className="hidden sm:inline">Eficiencia2D</span>}
      </Link>
      {esInicio && <StepIndicator current="upload" className="max-w-4xl pt-1" />}

      <div className="flex shrink-0 items-center gap-1.5">
        {!isAuthPage && cobra && (
          <Link href="/planes" className={`btn btn-ghost btn-sm ${esInicio ? "hidden lg:inline-flex" : ""}`} title="Ver precios">
            Precios
          </Link>
        )}

        <Link
          href="/settings"
          className="btn btn-ghost btn-sm btn-circle"
          title="Configuración"
          aria-label="Configuración"
        >
          <Settings size={16} />
        </Link>

        {!isAuthPage && (
          isLoadingAuth ? (
            <span className="loading loading-spinner loading-sm text-primary ml-1" />
          ) : isAuthenticated && user ? (
            isAdmin ? (
              <Link
                href="/admin"
                className="btn btn-ghost btn-sm ml-1 max-w-[12rem] truncate font-medium text-primary hover:bg-primary/10"
                title="Panel de administración"
              >
                {user.nombre || user.email}
              </Link>
            ) : (
              <span className="hidden sm:inline text-sm text-base-content/70 ml-1 truncate max-w-[12rem]">
                {user.nombre || user.email}
              </span>
            )
          ) : (
            <>
              <Link href="/login" className="btn btn-outline btn-sm">Ingresar</Link>
            </>
          )
        )}
      </div>
    </header>
  );
}

/**
 * Shell de la app: barra superior persistente en las páginas estándar
 * (Inicio, Configuración, Login/Registro). Da identidad y navegación
 * consistente (logo→inicio, tema, auth) en un solo lugar, reemplazando los
 * botones flotantes sueltos en las esquinas.
 */
export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "/";
  // Atajo global ⌘K + palette montada UNA vez para TODAS las rutas (incluido el
  // flujo full-screen, donde más falta hace).
  useCommandHotkey();
  useEffect(() => void cargarConfigDePago(), []);

  const isFlow = FLOW_ROUTES.some((r) => pathname.startsWith(r));
  const isStandalone = STANDALONE_ROUTES.includes(pathname);

  /** Subir el modelo: es el primer paso del flujo, con su tubo y su barra de abajo. */
  const esInicio = pathname === "/home";

  /** Donde se trabaja con el modelo: ahí el servidor tiene que ser de esta versión. */
  const usaElServidor = isFlow || esInicio;
  useEffect(() => {
    if (usaElServidor) void mirarVersion();
  }, [usaElServidor, pathname]);
  const frenado = useServidor((s) => s.estado === "no-coincide") && usaElServidor;

  const isAuthPage =
    pathname === "/login" ||
    pathname === "/register" ||
    pathname.startsWith("/verificar-correo") ||
    pathname.startsWith("/verify-email") ||
    pathname.startsWith("/olvide-contrasena") ||
    pathname.startsWith("/restablecer-contrasena");

  const content =
    isFlow || isStandalone ? (
      <>
        {isFlow && <CabeceraFlujo />}
        {frenado ? <ServidorSinActualizar /> : children}
      </>
    ) : (
      <>
        <TopBar isAuthPage={isAuthPage} esInicio={esInicio} />
        {frenado ? <ServidorSinActualizar /> : children}
      </>
    );

  return (
    <>
      {content}
      {/* Barra de navegación constante + entrada visible al palette (sólo en el flujo). */}
      {usaElServidor && !frenado && <FlowBottomBar />}
      <CommandPalette />
      {isFlow && !frenado && <Recorrido />}
    </>
  );
}
