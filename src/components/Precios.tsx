"use client";

import { Check } from "lucide-react";
import { usePago, type ConfigDePago } from "@/core/pago";

/** Correo para estudios y facultades. Vacío: la opción se muestra sin botón. */
export const CONTACTO_ESTUDIOS = "";

export interface OpcionDePrecio {
  nombre: string;
  precio: string;
  detalle: string;
  incluye: string[];
  destacada?: boolean;
}

export function opcionesDePrecio(p: ConfigDePago): OpcionDePrecio[] {
  return [
    {
      nombre: "Revisar",
      precio: "Gratis",
      detalle: "Para saber si tu maqueta arma, antes de gastar.",
      incluye: [
        "Subir y revisar los modelos que quieras",
        "Ver si las piezas encajan y qué corregir",
        "Ver las planchas armadas",
        "Descargar la probeta para tu placa y tu láser",
      ],
    },
    {
      nombre: "Una maqueta",
      precio: `$${p.monto.toLocaleString("es-AR")}`,
      detalle: "Un solo pago por proyecto. Sin suscripción.",
      incluye: [
        "Los archivos para el láser (DXF y PDF)",
        `Todas las descargas y correcciones durante ${p.dias} días`,
        ...(p.cambiosDeModelo > 0
          ? [`Volver a subir el modelo corregido, hasta ${p.cambiosDeModelo} ${p.cambiosDeModelo === 1 ? "vez" : "veces"}`]
          : []),
      ],
      destacada: true,
    },
    {
      nombre: "Estudios y facultades",
      precio: "A convenir",
      detalle: "Para quienes hacen muchas maquetas.",
      incluye: ["Precio por cantidad"],
    },
  ];
}

/** Las tres opciones, para la portada y para /planes. */
export default function Precios() {
  const pago = usePago();
  return (
    <div className="landing-plans-grid">
      {opcionesDePrecio(pago).map((o) => (
        <article key={o.nombre} className={`landing-plans-card${o.destacada ? " landing-plans-card--featured" : ""}`}>
          <h3 className="text-lg font-bold">{o.nombre}</h3>
          <p className="mt-1 text-3xl font-extrabold tabular-nums">{o.precio}</p>
          <p className="mt-1 text-sm text-base-content/70">{o.detalle}</p>
          <ul className="landing-plans-features">
            {o.incluye.map((x) => (
              <li key={x}>
                <Check size={14} className="mt-0.5 shrink-0 text-primary" />
                <span>{x}</span>
              </li>
            ))}
          </ul>
          {o.precio === "A convenir" && CONTACTO_ESTUDIOS && (
            <a className="btn btn-outline mt-4" href={`mailto:${CONTACTO_ESTUDIOS}`}>
              Escribinos
            </a>
          )}
        </article>
      ))}
    </div>
  );
}
