import { avisoPlacaDistinta, type PlacaMm } from "@/core/placa";

/** Se ve sólo si las piezas se calcularon para otra placa que la elegida. */
export default function AvisoPlaca({ elegida, calculada }: { elegida: PlacaMm; calculada: number | null | undefined }) {
  const texto = avisoPlacaDistinta(elegida, calculada);
  if (!texto) return null;
  return (
    <p role="alert" className="border-l-4 border-error bg-error/15 px-3 py-2 text-sm font-medium text-base-content">
      {texto}
    </p>
  );
}
