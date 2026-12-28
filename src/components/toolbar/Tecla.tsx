/** La letra de un atajo de teclado. En pantallas táctiles no hay teclado: no se muestra. */
export default function Tecla({ children, className = "kbd-xs" }: { children: React.ReactNode; className?: string }) {
  return <kbd className={`kbd pointer-coarse:hidden ${className}`}>{children}</kbd>;
}
