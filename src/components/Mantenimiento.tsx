/**
 * Cartel de mantenimiento: reemplaza TODA la página. No carga nada más ni le pide nada al
 * servidor. Esta rama sale de lo publicado y sólo agrega esto: se pone y se saca desde
 * Vercel (backend, deploy/GUIA_actualizar_servidor.md).
 */
export default function Mantenimiento() {
  return (
    <main className="grid min-h-screen place-items-center px-6">
      <div className="max-w-lg text-center">
        <img src="/images/logoFaviconE2d.svg" alt="Eficiencia2D" width={144} height={64} className="mx-auto h-16 w-auto e2d-logo-glow" />
        <h1 className="mt-10 text-3xl font-bold md:text-4xl">Estamos actualizando Eficiencia2D</h1>
        <p className="mt-4 text-lg text-base-content/75">
          La página vuelve en un rato. Mientras tanto no se pueden subir modelos ni bajar archivos.
        </p>
        <p className="mt-4 text-base-content/75">Los proyectos guardados en tu cuenta no se pierden.</p>
        <p className="mt-8 border-t border-base-300 pt-6 text-base-content/75">
          ¿Bajaste planchas y todavía no las cortaste? Esperá a que vuelva y generalas de nuevo.
        </p>
      </div>
    </main>
  );
}
