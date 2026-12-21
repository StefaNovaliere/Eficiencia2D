/** Regla de tapete de corte: marcas y números. Decorativa (la de Planchas mide de verdad). */
export function Regla() {
  return (
    <svg className="block h-7 w-full shrink-0 text-base-content/60" aria-hidden="true" preserveAspectRatio="xMinYMin slice">
      <path d={Array.from({ length: 300 }, (_, i) => `M${i * 8 + 0.5} 0v${i % 5 ? 6 : 14}`).join("")} stroke="currentColor" />
      {Array.from({ length: 60 }, (_, i) => (
        <text key={i} x={i * 40 + 4} y={23} fill="currentColor" className="font-mono text-[11px]">
          {i}
        </text>
      ))}
    </svg>
  );
}

/** Media pantalla de tapete, con su regla arriba. En celular sólo queda el título. */
export default function Tapete({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <section className={`e2d-tapete flex min-w-0 flex-col overflow-hidden ${className}`}>
      <Regla />
      {children}
    </section>
  );
}
