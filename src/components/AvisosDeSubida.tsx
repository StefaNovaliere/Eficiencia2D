import { AlertTriangle } from "lucide-react";
import type { AvisoDeSubida } from "@/core/pipeline";

/** Lo que conviene corregir del archivo antes de seguir, con cómo (contrato §7.20). Ninguno frena. */
export default function AvisosDeSubida({
  avisos,
  onElegirOtro,
  onSeguir,
}: {
  avisos: AvisoDeSubida[] | null | undefined;
  onElegirOtro?: () => void;
  /** Lo mismo que el botón de la barra de abajo. Sin pasarlo, falta contestar otra cosa antes. */
  onSeguir?: () => void;
}) {
  if (!avisos?.length) return null;
  return (
    <section tabIndex={-1} aria-label="Para mejorar el archivo" data-testid="avisos-de-subida" className="rounded-lg border border-warning p-4 outline-none">
      <ul className="space-y-3">
        {avisos.map((a) => (
          <li key={a.id} className="flex items-start gap-2">
            <AlertTriangle size={16} className="mt-0.5 shrink-0 text-warning" />
            <div>
              <p className="font-semibold text-base-content">{a.titulo}</p>
              <p className="mt-0.5 text-sm leading-relaxed text-base-content/70">{a.texto}</p>
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm text-base-content/60">Podés elegir otro archivo o seguir con éste.</p>
      <div className="mt-2 flex flex-wrap gap-2.5">
        {onElegirOtro && (
          <button type="button" className="btn btn-outline min-h-11" onClick={onElegirOtro}>
            Elegir otro archivo
          </button>
        )}
        {onSeguir && (
          <button type="button" className="btn btn-outline min-h-11" onClick={onSeguir}>
            Seguir con este archivo
          </button>
        )}
      </div>
    </section>
  );
}
