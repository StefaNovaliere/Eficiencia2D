"use client";

import type { PdfPageMode } from "@/context/ProjectContext";
import type { NestingPreviewData } from "@/core/pipeline";
import {
  espesorMm,
  esLaser,
  planchasPorTipo,
  textoMaterial,
  textoPlanchas,
} from "@/core/planchas-corte";

/**
 * A8: qué trae el .zip y qué archivo va a dónde. Los nombres son los que arma
 * el backend (`review_generate.generate_outputs`): `<modelo>_<Tipo>_corte` y
 * `<modelo>_<Tipo>_con_referencias`, en DXF y PDF, por cada tipo de plancha
 * (Paredes y Pisos, o Piezas si van combinadas; Acetato si hay vidrios), más
 * `<modelo>_planos.pdf`. Los colores son los de las capas del DXF.
 */
export default function ContenidoDescarga({
  stem,
  combineSheets,
  pageMode,
  escala,
  nesting,
  zipNombre,
  archivos = [],
}: {
  stem: string;
  combineSheets: boolean;
  pageMode: PdfPageMode;
  escala: number;
  nesting: NestingPreviewData | null;
  /** El nombre del .zip, si ya se bajó. */
  zipNombre?: string;
  /** §7.7: `generated_files` de `/generate` (el primero es LEEME.txt), si ya se generó. */
  archivos?: string[];
}) {
  const tipos = combineSheets ? ["Piezas"] : ["Paredes", "Pisos"];
  const espesor = espesorMm(nesting?.verificacion);
  const hayAcetato = (nesting?.acetato?.length ?? 0) > 0;
  const laser = esLaser(pageMode);
  const planchas = nesting
    ? textoPlanchas(planchasPorTipo(nesting, combineSheets), nesting.config)
    : null;
  const corte = tipos.map((t) => `${stem}_${t}_corte.dxf`);
  const refs = tipos.map((t) => `${stem}_${t}_con_referencias`);
  const code = "rounded bg-base-200 px-1 font-mono text-[11px] break-all";
  return (
    <div className="rounded-xl border border-base-300/60 bg-base-100 px-4 py-3 text-left text-sm space-y-2">
      <p className="font-semibold">Qué trae la descarga</p>
      <p className="text-xs text-base-content/70">
        Un archivo comprimido{" "}
        {zipNombre ? <code className={code}>{zipNombre}</code> : <>(.zip)</>}: descomprimilo primero.
      </p>
      {/* §7.7: el zip trae un LEEME.txt con todo esto (y el resultado del control de armado). */}
      <p className="text-xs text-base-content/70">
        Adentro, empezá por <code className={code}>LEEME.txt</code>: dice qué archivo va al láser y cuál es para
        armar, el material, la escala, las planchas y piezas de cada archivo, las piezas que no entran y el
        resultado del control de armado.
      </p>
      <p className="text-xs text-base-content/70">
        <b>{textoMaterial(pageMode, espesor)}</b> · escala 1:{escala}
        {planchas && <> · {planchas}</>}
      </p>
      <ul className="text-xs space-y-1.5">
        <li>
          <b>{laser ? "Para el láser:" : "Para cortar:"}</b> los archivos <code className={code}>_corte</code>{" "}
          ({corte.map((n, i) => (
            <span key={n}>
              {i > 0 && ", "}
              <code className={code}>{n}</code>
            </span>
          ))}
          ). Tienen las líneas que corta o marca la máquina y el recuadro de cada plancha.
          {!laser && " Si cortás a mano, imprimí los _corte.pdf al 100 % (sin ajustar a la hoja) y pegalos sobre el cartón."}
        </li>
        <li>
          <b>Para armar:</b> los <code className={code}>_con_referencias</code> (
          {refs.map((n, i) => (
            <span key={n}>
              {i > 0 && ", "}
              <code className={code}>{n}</code>
            </span>
          ))}
          , en DXF y PDF): las mismas planchas con el nombre de cada pieza, para saber cuál es cuál.
        </li>
        {hayAcetato && (
          <li>
            <b>Acetato (opcional):</b> los <code className={code}>{stem}_Acetato_…</code> son los vidrios de las
            ventanas, por si los querés cortar en acetato. Si no, las ventanas quedan como hueco.
          </li>
        )}
        <li>
          <code className={code}>{stem}_planos.pdf</code>: fachadas y plantas del modelo, de referencia.
        </li>
      </ul>
      <p className="text-xs text-base-content/70">
        Colores de las líneas: <b>negro</b> corta · <b className="text-red-600">rojo</b> marca (el láser quema la
        línea sin cortar) · <b className="text-blue-600">azul</b> nombres de las piezas (en los
        _con_referencias).
      </p>
      {archivos.length > 0 && (
        <details className="text-xs">
          <summary className="cursor-pointer text-base-content/70">
            Todos los archivos del .zip ({archivos.length})
          </summary>
          <ul className="mt-1 space-y-0.5" data-testid="archivos-zip">
            {archivos.map((a) => (
              <li key={a}>
                <code className={code}>{a.split(/[\\/]/).pop()}</code>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
