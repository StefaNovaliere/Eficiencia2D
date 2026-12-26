import type { Metadata } from "next";
import { Overpass, Overpass_Mono } from "next/font/google";
import "@/styles/globals.css";
import Mantenimiento from "@/components/Mantenimiento";

/*
 * Tipografía: Overpass, que viene de la señalética vial (seria y muy legible), y su versión
 * de ancho fijo para medidas y nombres de pieza. Se enganchan en `@theme` de globals.css.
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

/** En mantenimiento: las páginas (`children`) no se muestran ni se cargan. */
export default function RootLayout(_: { children: React.ReactNode }) {
  return (
    <html lang="es" suppressHydrationWarning className={`${sans.variable} ${mono.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-screen bg-base-200 text-base-content antialiased font-sans">
        <Mantenimiento />
      </body>
    </html>
  );
}
