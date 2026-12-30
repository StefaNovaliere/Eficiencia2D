"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { usePago } from "@/core/pago";
import { EJEMPLO_DE_LA_PORTADA } from "@/core/ejemplos";
import { encendido, lim, PASOS } from "./linea-de-tiempo";
import LandingFooter from "./LandingFooter";
import LandingPlans from "./LandingPlans";
import e from "./portada.module.css";

export const CTA_PRINCIPAL = "Subir mi modelo";
export const CTA_HREF = "/home";

const sinMovimiento = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

/** El salto a una sección, suave salvo que el sistema pida menos movimiento. */
function irA(ev: MouseEvent<HTMLAnchorElement>) {
  const destino = document.getElementById(ev.currentTarget.hash.slice(1));
  if (!destino) return;
  ev.preventDefault();
  destino.scrollIntoView({ behavior: sinMovimiento() ? "auto" : "smooth" });
}

/**
 * La portada: se baja y una casa pasa de maqueta a modelo, se abre en piezas, se controla, va a la plancha, se corta y se
 * arma (`escena.ts`). Los textos son HTML común: se leen antes de que cargue el 3D, y también si no hay 3D.
 */
export default function LandingPage() {
  const raiz = useRef<HTMLDivElement>(null);
  const lienzo = useRef<HTMLCanvasElement>(null);
  const [sin3d, setSin3d] = useState(false);
  /** Con el cobro apagado no se habla de precios. */
  const cobra = usePago((p) => p.activo);

  useEffect(() => {
    let vivo = true;
    let desarmar = () => {};
    const elegir = <T extends HTMLElement>(s: string) => [...(raiz.current?.querySelectorAll<T>(s) ?? [])];
    const textos = elegir("[data-texto]"), pasos = elegir("[data-indice]");

    const alAvanzar = (t: number, { alto, angosta }: { alto: number; angosta: boolean }) => {
      // El texto que se va, se apaga: en el celular pasaría por encima de la casa. El último no se va: queda con sus botones.
      for (const el of textos) {
        const y = el.getBoundingClientRect().top / alto;
        const seVa = el === textos[textos.length - 1] ? 0 : lim(-y / (angosta ? 0.22 : 0.6));
        el.style.opacity = String(y < 0 ? 1 - seVa : 1 - lim((y - (angosta ? 0.3 : 0.7)) / 0.3));
      }
      pasos.forEach((el, i) => {
        const p = encendido(t, i);
        el.style.setProperty("--p", String(p));
        if (p <= 0) delete el.dataset.paso;
        else el.dataset.paso = p < 1 || i === PASOS.length - 1 ? "ahora" : "ya";
      });
    };

    (async () => {
      try {
        const [{ montarEscena }, respuesta] = await Promise.all([import("./escena"), fetch("/recorrido/casa.json")]);
        if (!respuesta.ok) throw new Error(`casa.json: ${respuesta.status}`);
        const datos = await respuesta.json();
        // Los códigos de las piezas se escriben con la letra de la página.
        await Promise.race([document.fonts?.ready, new Promise((r) => setTimeout(r, 1500))]);
        if (!vivo || !lienzo.current) return;
        desarmar = montarEscena({
          lienzo: lienzo.current,
          secciones: elegir("section[data-seccion]"),
          datos,
          letra: getComputedStyle(document.body).fontFamily,
          quieto: sinMovimiento(),
          alAvanzar,
        });
      } catch (err) {
        console.warn("La portada se muestra sin 3D:", err);
        if (vivo) setSin3d(true);
      }
    })();

    return () => {
      vivo = false;
      desarmar();
    };
  }, []);

  return (
    <div ref={raiz} data-theme="neon" className={e.portada}>
      {sin3d ? (
        <img src="/images/maqueta.svg" alt="" width={550} height={525} className={e.quieta} />
      ) : (
        <canvas ref={lienzo} className={e.lienzo} aria-hidden />
      )}
      <div className={e.velo} aria-hidden />

      <header className={e.cabecera}>
        <a href="#inicio" onClick={irA} className={e.logo} aria-label="Eficiencia2D, al inicio">
          <img src="/images/logoFaviconE2d.svg" alt="" width={63} height={28} className="e2d-logo-glow" />
        </a>
        <nav className="contents" aria-label="Recorrido">
          <ol className={e.pasos}>
            {PASOS.map((p, i) => (
              <li key={p.id}>
                <a href={`#${p.id}`} onClick={irA} data-indice={i}>
                  <span className={e.tubo} aria-hidden />
                  <span className={e.nombre}>{p.id === "descarga" && cobra ? "Pago y descarga" : p.nombre}</span>
                </a>
              </li>
            ))}
          </ol>
        </nav>
        <div className={e.entrada}>
          {cobra && (
            <a href="#planes" onClick={irA} className={e.ingresar}>
              Precios
            </a>
          )}
          <Link href="/login" className={e.ingresar}>
            Ingresar
          </Link>
          <Link href={CTA_HREF} className={e.subir}>
            {CTA_PRINCIPAL}
          </Link>
        </div>
      </header>

      <main className={e.recorrido}>
        <section id="inicio" data-seccion data-alto="inicio" className={e.seccion}>
          <div className={e.texto} data-texto>
            <h1 className="e2d-titular">Tu modelo 3D, hecho maqueta</h1>
            <p>Subís el .obj, te decimos si arma antes de cortar y bajás las planchas para el láser.</p>
            <div className={e.botones}>
              <Link href={CTA_HREF} className={e.principal}>
                {CTA_PRINCIPAL}
                <ArrowRight size={18} aria-hidden />
              </Link>
              <a href="#subir" onClick={irA} className={e.segundo}>
                Ver cómo funciona
              </a>
            </div>
          </div>
        </section>

        <section id="subir" data-seccion className={e.seccion}>
          <div className={e.texto} data-texto>
            <h2 className="e2d-titular">Subís tu modelo</h2>
            <p>El .obj que exportás de SketchUp, Revit, Rhino o Blender. Elegís la escala y el material.</p>
            <p className={e.dato}>
              Esta casa, a <b>1:50</b> en <b>MDF de 3&nbsp;mm</b>, mide <b>28&nbsp;×&nbsp;33&nbsp;cm</b>.
            </p>
          </div>
        </section>

        <section id="revisar" data-seccion className={e.seccion}>
          <div className={e.texto} data-texto>
            <h2 className="e2d-titular">Lo separamos en piezas</h2>
            <p>Cada pared, cada losa y cada techo pasa a ser una pieza con su código, su espesor y sus ventanas.</p>
            <p className={e.dato}>
              <b>32 piezas</b>. Las que no quieras cortar, las sacás.
            </p>
          </div>
        </section>

        <section id="arma" data-seccion data-alto="largo" className={e.seccion}>
          <div className={e.texto} data-texto>
            <h2 className="e2d-titular">Te avisamos si no arma</h2>
            <p>Y si hay un problema en el modelo, te ofrecemos soluciones.</p>
          </div>
        </section>

        <section id="planchas" data-seccion className={e.seccion}>
          <div className={e.texto} data-texto>
            <h2 className="e2d-titular">Aprovechamos cada plancha</h2>
            <p>Las piezas se distribuyen solas para gastar menos material: las chicas van en los huecos de las grandes.</p>
          </div>
        </section>

        <section id="descarga" data-seccion className={e.seccion}>
          <div className={e.texto} data-texto>
            <h2 className="e2d-titular">Bajás los archivos y cortás</h2>
            <p>Un DXF listo para el láser, los planos en PDF y las instrucciones para cortarlo.</p>
            <p className={e.dato}>Con una cuenta, seguís tu proyecto desde cualquier dispositivo.</p>
          </div>
        </section>

        <section id="adentro" data-seccion data-alto="medio" className={e.seccion}>
          <div className={e.texto} data-texto>
            <h2 className="e2d-titular">La cara quemada queda adentro</h2>
            <p>El láser quema una cara. Espejamos las piezas para que quede del lado de adentro y la maqueta se vea limpia por fuera.</p>
          </div>
        </section>

        <section id="maqueta" data-seccion data-alto="final" className={e.seccion}>
          <div className={e.texto} data-texto>
            <h2 className="e2d-titular">Y encaja</h2>
            <p>Esta casa la cortamos en MDF de 3&nbsp;mm y se armó entera. Probá con la tuya.</p>
            <div className={e.botones}>
              <Link href={CTA_HREF} className={e.principal}>
                {CTA_PRINCIPAL}
                <ArrowRight size={18} aria-hidden />
              </Link>
              <Link href={EJEMPLO_DE_LA_PORTADA} className={e.segundo}>
                Probar con un ejemplo
              </Link>
            </div>
          </div>
        </section>
      </main>

      <div className={e.cierre}>
        {cobra && <LandingPlans />}
        <LandingFooter />
      </div>
    </div>
  );
}
