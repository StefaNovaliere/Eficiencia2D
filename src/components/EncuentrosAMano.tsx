/**
 * Qué pared se acorta lo resuelve el motor. Si hay encuentros elegidos a mano
 * (desde un problema en Armado, o de un proyecto viejo) quedan fijos: se avisa
 * y se pueden soltar.
 */
export default function EncuentrosAMano({ cantidad, onVolver }: { cantidad: number; onVolver: () => void }) {
  if (cantidad === 0) return null;
  return (
    <div className="shrink-0 space-y-2 border-b border-base-300/30 px-4 py-3">
      <p className="text-xs leading-snug text-base-content/80">
        {cantidad === 1
          ? "En 1 encuentro está elegido a mano qué pared se acorta."
          : `En ${cantidad} encuentros está elegido a mano qué pared se acorta.`}
      </p>
      <button type="button" className="btn btn-outline btn-xs font-normal" onClick={onVolver}>
        Volver a lo automático
      </button>
    </div>
  );
}
