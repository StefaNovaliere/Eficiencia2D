/** Con quién hablar. Va abajo a la derecha: en el pie de la portada y al final de Subir. */
export default function Contacto({ className = "" }: { className?: string }) {
  return (
    <address className={`not-italic leading-relaxed ${className}`}>
      <p className="font-semibold">Contacto - Stefano Novaliere</p>
      <p>
        Número:{" "}
        <a href="tel:3463408930" className="hover:text-primary hover:underline">
          3463408930
        </a>
      </p>
      <p>
        Email:{" "}
        <a href="mailto:stefanovalierebettini083@gmail.com" className="break-all hover:text-primary hover:underline">
          stefanovalierebettini083@gmail.com
        </a>
      </p>
    </address>
  );
}
