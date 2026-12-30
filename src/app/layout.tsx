import type { Metadata } from "next";
import { Overpass, Overpass_Mono, Syne } from "next/font/google";
import "@/styles/globals.css";

/*
 * Tipografía: Overpass, que viene de la señalética vial (seria y muy legible), y su versión
 * de ancho fijo para medidas y nombres de pieza. Se enganchan en `@theme` de globals.css.
 *
 * Los títulos grandes van en Syne extra negra (`.e2d-titular`). El dueño eligió Solvetica (30/12),
 * que se vende: ésta es la libre que más se le parece. Con la licencia web comprada, alcanza con
 * cambiar `titulares` por `localFont({ src: "…", variable: "--font-titulares" })`.
 */
const sans = Overpass({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-e2d",
  display: "swap",
});

const mono = Overpass_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "700"],
  variable: "--font-mono-e2d",
  display: "swap",
});

const titulares = Syne({
  subsets: ["latin"],
  weight: ["800"],
  variable: "--font-titulares",
  display: "swap",
});
import { AuthProvider } from "@/context/AuthContext";
import { ProjectProvider } from "@/context/ProjectContext";
import { SettingsProvider, SettingsThemeSync } from "@/context/SettingsContext";
import { CameraNavigationProvider } from "@/context/CameraNavigationContext";
import { UserProfileProvider } from "@/context/UserProfileContext";
import { ThemeProvider } from "@/context/ThemeContext";
import GoogleOAuthClientProvider from "@/components/providers/GoogleOAuthClientProvider";
import AppShell from "@/components/AppShell";

export const metadata: Metadata = {
  title: "Eficiencia2D — De tu modelo 3D a las planchas para el láser",
  description:
    "Subí tu modelo 3D en .obj y obtené las planchas para cortar la maqueta en láser, " +
    "con un control de que las piezas encajen.",
  icons: {
    icon: "/images/favicon.png",
    shortcut: "/images/favicon.png",
    apple: "/images/favicon.png",
  },
};

const themeInitScript = `
(function () {
  var valid = ["neon","light","dark","aqua","valentine","sunset","halloween"];
  try {
    var saved = localStorage.getItem("theme");
    if (saved && valid.indexOf(saved) !== -1) {
      document.documentElement.setAttribute("data-theme", saved);
      return;
    }
    // Sin preferencia guardada: el look por defecto es "neon"
    // (el tapete de corte, ver globals.css). El usuario puede elegir otro tema en Configuración.
    document.documentElement.setAttribute("data-theme", "neon");
  } catch (e) {
    document.documentElement.setAttribute("data-theme", "neon");
  }
})();
`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="es" suppressHydrationWarning className={`${sans.variable} ${mono.variable} ${titulares.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-screen bg-base-200 text-base-content antialiased font-sans">
        <GoogleOAuthClientProvider>
          <AuthProvider>
            <UserProfileProvider>
              <SettingsProvider>
                <ThemeProvider>
                  <SettingsThemeSync />
                  <CameraNavigationProvider>
                    <ProjectProvider>
                      <AppShell>{children}</AppShell>
                    </ProjectProvider>
                  </CameraNavigationProvider>
                </ThemeProvider>
              </SettingsProvider>
            </UserProfileProvider>
          </AuthProvider>
        </GoogleOAuthClientProvider>
      </body>
    </html>
  );
}
