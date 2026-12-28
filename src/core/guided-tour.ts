/**
 * Recorridos guiados. Son tres, uno por pantalla, y cada uno se ofrece ahí la primera vez:
 * `entrada` (qué dice la revisión y cómo se sigue), `herramientas` (modo Modelo) y `planchas`.
 *
 * Cada paso ancla a un elemento real del DOM (`data-tour="…"` o `data-testid="…"`), lo
 * ilumina y explica qué se hace ahí. En algunos pasos la pantalla muestra la función andando
 * (`efecto`). Este módulo es puro (pasos, storage y posición); lo de React vive en
 * components/tour/.
 */

export type TourPlacement = "top" | "bottom" | "left" | "right";

export type PantallaDelRecorrido = "armado" | "modelo" | "planchas";
/** Lo que la pantalla muestra mientras dura el paso; al salir vuelve a como estaba. */
export type EfectoDelRecorrido = "avisos" | "color-estado" | "paso-a-paso" | "elegir-pared";

export interface TourStep {
  id: string;
  /** Valor del atributo `data-tour` (o `data-testid`) del elemento a destacar. */
  target: string;
  /** Qué destacar si `target` no está (por ejemplo, sin nada para mirar no hay lista). */
  alternativa?: string;
  title: string;
  body: string;
  /** Lado preferido para la tarjeta (se ajusta si no entra en pantalla). */
  placement?: TourPlacement;
  /**
   * Otros `data-tour` que quedan iluminados junto al ancla cuando están en
   * pantalla (el visor donde se ve el efecto, el menú que abre una pestaña…).
   */
  companions?: string[];
  /** La tarjeta esquiva sólo el ancla (los acompañantes ocupan casi toda la pantalla). */
  tarjetaJuntoAlAncla?: boolean;
  pantalla: PantallaDelRecorrido;
  efecto?: EfectoDelRecorrido;
  /** Lo que señala no existe en pantallas angostas: ahí el paso no se cuenta. */
  soloAncha?: boolean;
}

/** Selector CSS del ancla de un paso. */
export function tourTargetSelector(target: string): string {
  return `[data-tour="${target}"], [data-testid="${target}"]`;
}

// ---------------------------------------------------------------------------
// Pasos
// ---------------------------------------------------------------------------

export const NOMBRE_DE_PANTALLA: Record<PantallaDelRecorrido, string> = {
  armado: "Armado",
  modelo: "Modelo",
  planchas: "Planchas",
};

export type AlcanceDelRecorrido = "entrada" | "herramientas" | "planchas";

/** Cómo se llama cada uno: el mismo nombre en la invitación, en el buscador y en la tarjeta. */
export const NOMBRE_DEL_RECORRIDO: Record<AlcanceDelRecorrido, string> = {
  entrada: "Recorrido guiado",
  herramientas: "Recorrido de las herramientas",
  planchas: "Recorrido de las planchas",
};

export const PASOS: Record<AlcanceDelRecorrido, TourStep[]> = {
  // El camino de quien quiere cortar, y nada más.
  entrada: [
    {
      id: "veredicto",
      pantalla: "armado",
      target: "armado-veredicto",
      title: "¿Se puede cortar?",
      body: "Es lo primero que hay que leer. Medimos cada encuentro entre piezas y acá te decimos si arma, si arma pero hay algo para mirar, o si todavía no arma. Debajo elegís la escala y la placa.",
      placement: "left",
    },
    {
      id: "primero-esto",
      pantalla: "armado",
      target: "lo-importante",
      title: "Lo primero para mirar",
      body: "Lo que más cambia tu maqueta, arriba de todo. Cada renglón dice qué pasa y qué hacer. Si debajo aparece «¿Las cortamos?», es una pregunta para vos: lo que no contestes se corta.",
      placement: "left",
    },
    {
      id: "ver-en-3d",
      pantalla: "armado",
      target: "lo-importante",
      alternativa: "armado-visor",
      title: "Ver un lugar en el 3D",
      body: "Si un renglón tiene el botón «Ver», tocalo: el dibujo te lleva al lugar. Con «Ver todo el edificio» volvés. Arrastrá para girar la maqueta y acercate con la rueda o con dos dedos.",
      placement: "left",
      companions: ["armado-visor"],
      tarjetaJuntoAlAncla: true,
      efecto: "avisos",
    },
    {
      id: "paso-a-paso",
      pantalla: "armado",
      target: "armado-pasos",
      title: "Armarla de a una pieza",
      body: "Esto abre «Empezar el armado»: en qué orden va cada pieza. Con la barra saltás a cualquier paso y con «Ver terminada» volvés a la maqueta entera. Los nombres y las medidas están en «Lista de piezas».",
      placement: "right",
      companions: ["armado-visor"],
      tarjetaJuntoAlAncla: true,
      efecto: "paso-a-paso",
    },
    {
      id: "continuar",
      pantalla: "armado",
      target: "flow-next",
      title: "Lo que sigue: planchas y descarga",
      body: "«Continuar» acomoda las piezas en las placas que vas a cortar. Ahí elegís el tamaño de la placa y tocás «Generar y descargar»: en la última pantalla bajás los archivos para el láser y una probeta para hacer antes una prueba de corte.",
      placement: "top",
    },
  ],
  herramientas: [
    {
      id: "modelo",
      pantalla: "modelo",
      target: "viewer-3d",
      title: "Modelo: lo que entra a la maqueta",
      body: "Acá está el archivo que subiste. Tocá una pared o un piso para elegirlo. En la computadora, con Ctrl+clic sumás varios.",
      placement: "right",
    },
    {
      id: "inspector",
      pantalla: "modelo",
      target: "inspector",
      title: "Sacar o cambiar una pieza",
      body: "Elegimos una pared para mostrarte. Con los botones de arriba la sacás de la maqueta o elegís de una vez todas las de la misma medida. Más abajo podés dejarle una nota, curvarla, reforzarla o unirla con otra. Todo se deshace con la flecha de la barra.",
      placement: "right",
      companions: ["viewer-3d"],
      tarjetaJuntoAlAncla: true,
      efecto: "elegir-pared",
      soloAncha: true,
    },
    {
      id: "capas",
      pantalla: "modelo",
      target: "toolbar-visibility",
      title: "Capas",
      body: "Elegí qué se ve: paredes, pisos o descartados. Sirve cuando algo te tapa lo que querés mirar. Sólo cambia la vista, no lo que se corta.",
      placement: "bottom",
      companions: ["toolbar-ribbon"],
    },
    {
      id: "ver-adentro",
      pantalla: "modelo",
      target: "toolbar-visualizacion",
      title: "Mirar adentro",
      body: "Con rayos X o un plano de corte ves el interior. Al lado, en «Cámara», encuadrás el modelo o lo recorrés caminando.",
      placement: "bottom",
      companions: ["toolbar-nav", "toolbar-ribbon"],
    },
    {
      id: "herramientas",
      pantalla: "modelo",
      target: "toolbar-tools",
      title: "Herramientas",
      body: "Cortar aberturas, medir distancias y áreas, o marcar líneas rojas para que el láser las grabe sin cortar. Si el edificio quedó acostado o de punta, acá también lo girás.",
      placement: "bottom",
      companions: ["toolbar-ribbon"],
    },
    {
      id: "navegacion",
      pantalla: "modelo",
      target: "navegacion-mouse",
      title: "El mouse, como en tu programa",
      body: "Si la vista no gira o no se mueve como estás acostumbrado, elegí acá el estilo de tu programa de 3D.",
      placement: "top",
      soloAncha: true,
    },
    {
      id: "buscador",
      pantalla: "modelo",
      target: "command-search",
      title: "¿No encontrás algo?",
      body: "Escribí lo que querés hacer y lo buscamos por vos. Para volver a ver esto, escribí «recorrido». Cuando termines, volvé a «Armado»: ahí medimos de nuevo si la maqueta arma.",
      placement: "top",
      companions: ["command-palette"],
    },
  ],
  planchas: [
    {
      id: "planchas",
      pantalla: "planchas",
      target: "planchas-visor",
      title: "Tus planchas",
      body: "Cada rectángulo es una placa de verdad, con las piezas ya acomodadas. La regla de arriba está en centímetros. Acercate con la rueda o con dos dedos, y arrastrá para mover la vista.",
      placement: "right",
    },
    {
      id: "opciones",
      pantalla: "planchas",
      target: "planchas-opciones",
      title: "Con qué vas a cortar",
      body: "Láser o a mano, el tamaño de la placa y la escala. Al cambiar algo, las piezas se vuelven a acomodar y a medir.",
      placement: "bottom",
    },
    {
      id: "buscar-pieza",
      pantalla: "planchas",
      target: "planchas-buscar",
      title: "Encontrar una pieza",
      body: "Escribí su nombre, por ejemplo A3, y te la marca en la plancha. Al lado saltás de una placa a otra.",
      placement: "top",
    },
    {
      id: "lineas",
      pantalla: "planchas",
      target: "planchas-lineas",
      title: "Qué hace el láser con cada línea",
      body: "Cada línea se corta, se marca sin atravesar la placa o no sale en el archivo.",
      placement: "left",
    },
    {
      id: "editar",
      pantalla: "planchas",
      target: "flow-secondary",
      title: "Editar planchas",
      body: "Tocando una línea decidís si se corta, se marca o no sale, y también podés correr un borde. Después de cada cambio volvemos a medir si la maqueta arma.",
      placement: "top",
    },
    {
      id: "descargar",
      pantalla: "planchas",
      target: "flow-next",
      title: "Lo que sigue: la descarga",
      body: "Con «Generar y descargar» te mostramos primero lo que queda por mirar. En la pantalla siguiente bajás los archivos para el láser y los que dicen el nombre de cada pieza, para armar. El instructivo no se baja: se abre desde ahí, en la app.",
      placement: "top",
    },
  ],
};

export function pasosDelRecorrido(alcance: AlcanceDelRecorrido, ancha: boolean): TourStep[] {
  return PASOS[alcance].filter((p) => ancha || !p.soloAncha);
}

/** El recorrido de la pantalla que se está mirando, o null si no tiene. */
export function recorridoDeLaPantalla(ruta: string, enArmado: boolean): AlcanceDelRecorrido | null {
  if (ruta.startsWith("/review")) return enArmado ? "entrada" : "herramientas";
  return ruta.startsWith("/nesting") ? "planchas" : null;
}

// ---------------------------------------------------------------------------
// Persistencia (primera visita)
// ---------------------------------------------------------------------------

export const REVIEW_TOUR_SEEN_KEY = "e2dReviewTourSeen";

/** Cada recorrido se ofrece una vez. El de entrada conserva la marca que ya tenían los navegadores. */
export const CLAVE_VISTO: Record<AlcanceDelRecorrido, string> = {
  entrada: REVIEW_TOUR_SEEN_KEY,
  herramientas: "e2dRecorridoHerramientasVisto",
  planchas: "e2dRecorridoPlanchasVisto",
};

export function yaVioElRecorrido(alcance: AlcanceDelRecorrido): boolean {
  if (typeof window === "undefined") return true;
  try {
    return localStorage.getItem(CLAVE_VISTO[alcance]) === "1";
  } catch {
    return true;
  }
}

export function marcarRecorridoVisto(alcance: AlcanceDelRecorrido): void {
  try {
    localStorage.setItem(CLAVE_VISTO[alcance], "1");
  } catch {
    /* ignore */
  }
}

// ---------------------------------------------------------------------------
// Anclas en el DOM
// ---------------------------------------------------------------------------

/**
 * El elemento de un ancla que se ve. Un botón puede estar dos veces (en la barra
 * y, en celular, sobre el dibujo): el oculto mide 0×0 y no cuenta.
 */
export function anclaVisible(target: string, root: Document = document): Element | null {
  for (const el of root.querySelectorAll(tourTargetSelector(target))) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return el;
  }
  return null;
}

/** El ancla de un paso: la suya o, si no está, la alternativa. */
export function anclaDelPaso(paso: TourStep, root: Document = document): Element | null {
  return anclaVisible(paso.target, root) ?? (paso.alternativa ? anclaVisible(paso.alternativa, root) : null);
}

// ---------------------------------------------------------------------------
// Posición de la tarjeta (pura, clampada al viewport)
// ---------------------------------------------------------------------------

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface TooltipPosition {
  left: number;
  top: number;
  placement: TourPlacement;
}

/**
 * Caja que contiene a todos los rectángulos dados (ancla + acompañantes
 * visibles). Ignora los degenerados: un panel cerrado mide 0×0 y no debe
 * estirar el spotlight hasta la esquina de la pantalla.
 */
export function unionRects(rects: Rect[]): Rect | null {
  const real = rects.filter((r) => r.width > 0 && r.height > 0);
  if (real.length === 0) return null;
  const left = Math.min(...real.map((r) => r.left));
  const top = Math.min(...real.map((r) => r.top));
  const right = Math.max(...real.map((r) => r.left + r.width));
  const bottom = Math.max(...real.map((r) => r.top + r.height));
  return { left, top, width: right - left, height: bottom - top };
}

const GAP = 14;
const MARGIN = 8;

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

/**
 * Ubica la tarjeta al lado `placement` del ancla; si no entra en el viewport,
 * prueba los otros y, si no hay lugar afuera, va contra un borde de la pantalla. Determinista y testeable.
 */
export function computeTooltipPosition(
  target: Rect,
  card: { width: number; height: number },
  viewport: { width: number; height: number },
  placement: TourPlacement = "bottom",
): TooltipPosition {
  const fits = (p: TourPlacement): boolean => {
    switch (p) {
      case "top":
        return target.top - GAP - card.height >= MARGIN;
      case "bottom":
        return target.top + target.height + GAP + card.height <= viewport.height - MARGIN;
      case "left":
        return target.left - GAP - card.width >= MARGIN;
      case "right":
        return target.left + target.width + GAP + card.width <= viewport.width - MARGIN;
    }
  };

  // El lado pedido, el opuesto y después los otros dos (en celular nunca entra al costado).
  const orden: Record<TourPlacement, TourPlacement[]> = {
    top: ["top", "bottom", "left", "right"],
    bottom: ["bottom", "top", "right", "left"],
    left: ["left", "right", "bottom", "top"],
    right: ["right", "left", "bottom", "top"],
  };
  const chosen = orden[placement].find(fits);

  if (!chosen) {
    // No hay lugar afuera: contra el borde de la pantalla donde tape menos del ancla.
    const abajo = viewport.height - card.height - MARGIN;
    const tapa = (y: number) =>
      Math.max(0, Math.min(y + card.height, target.top + target.height) - Math.max(y, target.top));
    const top = tapa(MARGIN) < tapa(abajo) ? MARGIN : abajo;
    return {
      left: clamp(target.left + target.width / 2 - card.width / 2, MARGIN, Math.max(MARGIN, viewport.width - card.width - MARGIN)),
      top: Math.max(MARGIN, top),
      placement: top === MARGIN ? "top" : "bottom",
    };
  }

  let left: number;
  let top: number;
  switch (chosen) {
    case "top":
      left = target.left + target.width / 2 - card.width / 2;
      top = target.top - GAP - card.height;
      break;
    case "bottom":
      left = target.left + target.width / 2 - card.width / 2;
      top = target.top + target.height + GAP;
      break;
    case "left":
      left = target.left - GAP - card.width;
      top = target.top + target.height / 2 - card.height / 2;
      break;
    case "right":
      left = target.left + target.width + GAP;
      top = target.top + target.height / 2 - card.height / 2;
      break;
  }

  return {
    left: clamp(left, MARGIN, Math.max(MARGIN, viewport.width - card.width - MARGIN)),
    top: clamp(top, MARGIN, Math.max(MARGIN, viewport.height - card.height - MARGIN)),
    placement: chosen,
  };
}
