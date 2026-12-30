"use client";

import UploadForm from "@/components/UploadForm";
import ProbetaCard from "@/components/ProbetaCard";
import Tapete from "@/components/Tapete";
import Contacto from "@/components/Contacto";
import { useProjectContext } from "@/context/ProjectContext";
import { usePago } from "@/core/pago";

export default function AppHomePage() {
  const { placaMm } = useProjectContext();
  const cobra = usePago((p) => p.activo);
  return (
    <main className="e2d-app-home flex flex-col pb-[var(--flow-bar-h,4.5rem)] lg:min-h-[calc(100dvh-4.25rem)] lg:flex-row">
      <Tapete className="lg:flex-1">
        <h1 className="e2d-titular mx-5 mt-4 max-w-[15em] text-2xl leading-[1.12] md:mx-10 md:mt-9 md:text-[2.1rem]">
          De tu modelo 3D a las planchas para el láser
        </h1>
        <p className="mx-5 mb-5 mt-3 max-w-[34em] md:mx-10 md:text-lg">
          Te decimos si la maqueta arma antes de que cortes, y te damos los archivos listos para cortar.
        </p>
        <div className="hidden flex-1 items-center justify-center px-10 pb-6 lg:flex">
          <img src="/images/maqueta.svg" alt="" width={550} height={525} className="h-auto max-h-[56dvh] w-full max-w-[500px]" />
        </div>
      </Tapete>

      <section className="flex w-full flex-col justify-center bg-base-100 px-5 py-7 md:px-12 lg:w-[45%] lg:max-w-[44rem]">
        <UploadForm />
        <ProbetaCard key={placaMm} compacta placaMm={placaMm} />
        <p className="mt-8 text-sm text-base-content/60">
          {cobra
            ? "No necesitás cuenta para revisar tu modelo. Hace falta para descargar los archivos de corte y para guardar tus proyectos."
            : "No necesitás cuenta para generar tus planos. Creá una sólo si querés guardar tus proyectos y seguir desde otro dispositivo."}
        </p>
        <Contacto className="mt-6 text-right text-sm text-base-content/70" />
      </section>
    </main>
  );
}
