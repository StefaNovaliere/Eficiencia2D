"use client";

import type { ReactNode } from "react";
import type { PdfPageMode } from "@/context/ProjectContext";
import type { NestingPreviewData } from "@/core/pipeline";
import { comoSeUne, textoComoSeUne } from "@/core/como-se-une";
import {
  archivosDeCorte,
  espesorMm,
  esLaser,
  planchasPorTipo,
  textoMaterial,
  textoPlanchas,
} from "@/core/planchas-corte";

const code = "rounded bg-base-200 px-1 font-mono text-[13px] break-all";
const caja = "rounded-xl border border-base-300/60 bg-base-100 px-5 py-4 text-left text-sm space-y-2";

/**
 * A8: qué trae el .zip y qué archivo va a dónde. Primero lo que hay que mandar a
 * cortar, con todos sus archivos y la unidad del DXF; después el resto. Los nombres
 * son los que arma el backend: los del .zip si ya se generó, o uno por tipo de plancha.
 * Los colores son los de las capas del DXF.
 */
export default function ContenidoDescarga({
  stem,
  combineSheets,
  pageMode,
  escala,
  nesting,
  zipNombre,
  archivos = [],
  children,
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
  /** Va entre lo que se manda a cortar y el resto (la probeta, en la descarga). */
  children?: ReactNode;
}) {
  const espesor = espesorMm(nesting?.verificacion);
  const laser = esLaser(pageMode);
  const { corte, referencias, hayAcetato } = archivosDeCorte(stem, archivos, nesting, combineSheets, laser ? "dxf" : "pdf");
  const union = comoSeUne(nesting);
  const planchas = nesting
    ? textoPlanchas(planchasPorTipo(nesting, combineSheets), nesting.config)
    : null;
  return (
    <>
      <div className={`${caja} border-base-content/40`} data-testid="para-cortar">
        <p className="text-lg font-bold">
          {laser ? "Para el láser:" : "Para cortar:"}{" "}
          <span className="font-normal">{corte.length === 1 ? "este archivo" : `estos ${corte.length} archivos`}</span>
        </p>
        <ul className="space-y-1">
          {corte.map((n) => (
            <li key={n}>
              <code className={code}>{n}</code>
            </li>
          ))}
        </ul>
        {laser ? (
          <p>
            <b>Los DXF están en metros.</b> Si en el programa del láser se ve todo mil veces más chico, importalo en
            metros o escalalo por 1000.
          </p>
        ) : (
          <p>
            <b>Imprimilos al 100 %</b>, sin ajustar a la hoja, y pegalos sobre la placa.
          </p>
        )}
      </div>
      {union && (
        <p className={caja} data-testid="como-se-une">
          <b>Cómo se une:</b> {textoComoSeUne(union)}
        </p>
      )}
      {children}
      <div className={caja}>
        <p className="text-lg font-bold">Qué trae la descarga</p>
        <p className="text-base-content/70">
          Un archivo comprimido{" "}
          {zipNombre ? <code className={code}>{zipNombre}</code> : <>(.zip)</>}: descomprimilo primero.
        </p>
        {/* §7.7: el zip trae un LEEME.txt con todo esto (y el resultado del control de armado). */}
        <p className="text-base-content/70">
          Adentro, empezá por <code className={code}>LEEME.txt</code>: dice qué archivo va al láser y cuál es para
          armar, el material, la escala, las planchas y piezas de cada archivo, las piezas que no entran y el
          resultado del control de armado.
        </p>
        <p className="text-base-content/70">
          <b>{textoMaterial(espesor)}</b> · escala 1:{escala}
          {planchas && <> · {planchas}</>}
        </p>
        <ul className="space-y-1.5">
          <li>
            <b>Los</b> <code className={code}>_corte</code> tienen las líneas que corta o marca la máquina y el recuadro
            de cada plancha.
          </li>
          <li>
            <b>Para armar:</b> los <code className={code}>_con_referencias</code> (
            {referencias.map((n, i) => (
              <span key={n}>
                {i > 0 && ", "}
                <code className={code}>{n}</code>
              </span>
            ))}
            , en DXF y PDF): las mismas planchas con el nombre de cada pieza, para saber cuál es cuál. No los mandes a
            cortar.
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
        <p className="text-base-content/70">
          Colores de las líneas: <b>negro</b> corta · <b className="text-red-500">rojo</b> marca (el láser quema la
          línea sin cortar) · <b className="text-info">azul</b> nombres de las piezas (en los
          _con_referencias).
        </p>
        {archivos.length > 0 && (
          <details>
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
    </>
  );
}
