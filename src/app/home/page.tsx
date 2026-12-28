"use client";

import UploadForm from "@/components/UploadForm";
import ProbetaCard from "@/components/ProbetaCard";
import Tapete from "@/components/Tapete";
import { useProjectContext } from "@/context/ProjectContext";
import { usePago } from "@/core/pago";

export default function AppHomePage() {
  const { placaMm } = useProjectContext();
  const cobra = usePago((p) => p.activo);
  return (
    <main className="e2d-app-home flex flex-col pb-[var(--flow-bar-h,4.5rem)] lg:min-h-[calc(100dvh-4.25rem)] lg:flex-row">
      <Tapete className="lg:flex-1">
        <h1 className="mx-5 mt-4 max-w-[13em] text-3xl font-bold leading-[1.1] md:mx-10 md:mt-9 md:text-[2.75rem]">
          De tu modelo 3D a las planchas para el láser
        </h1>
        <p className="mx-5 mb-5 mt-3 max-w-[34em] md:mx-10 md:text-lg">
          Te decimos si la maqueta arma antes de que cortes, y te damos los archivos listos para cortar.
        </p>
        <div className="hidden flex-1 items-center justify-center px-10 pb-6 lg:flex">
          <figure className="flex w-full max-w-[500px] flex-col items-start">
            {/* Con una cota adentro, parecía la casa de quien mira. */}
            <figcaption className="rounded border border-base-content/60 px-2 py-0.5 text-sm font-bold">Ejemplo</figcaption>
            <img src="/images/maqueta.svg" alt="" width={550} height={525} className="h-auto max-h-[56dvh] w-full" />
          </figure>
        </div>
      </Tapete>

      <section className="flex w-full flex-col justify-center bg-base-100 px-5 py-7 md:px-12 lg:w-[45%] lg:max-w-[44rem]">
        <UploadForm />
        <ProbetaCard key={placaMm} compacta placaMm={placaMm} />
        <p className="mt-8 text-sm text-base-content/60">
          {cobra
            ? "Hace falta una cuenta para descargar los archivos de corte y para guardar tus proyectos."
            : "Creá una cuenta si querés guardar tus proyectos y seguir desde otro dispositivo."}
        </p>
      </section>
    </main>
  );
}
