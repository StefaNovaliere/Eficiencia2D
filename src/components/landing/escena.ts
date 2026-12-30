// La escena de la portada: una sola casa, en una sola toma. Es la casa del ejemplo (`public/demo/casa.obj`), la que se cortó
// de verdad, y todo sale de `public/recorrido/casa.json`, calculado por el motor (`herramientas/recorrido_portada.py` del
// backend): las piezas, su lugar en la plancha, lo que sobra y las uniones medidas. Acá no se inventa ninguna medida.
import * as THREE from "three";
import { entre, lim, puntoDelRecorrido, suave, tomaEn, tomas } from "./linea-de-tiempo";

type Punto2 = [number, number];
type Punto3 = [number, number, number];
/** Contorno y huecos. */
type Anillos = Punto2[][];

/** En centímetros de maqueta. */
export interface DatosDeLaCasa {
  escala: number;
  placa: number;
  caja: [Punto3, Punto3];
  piezas: {
    id: string; obj: string; piso: boolean; partes: Anillos[];
    /** Marco de la pieza en la casa. */
    o: Punto3; u: Punto3; v: Punto3; w: number;
    /** Lugar en la plancha, si va girada, y en qué orden se corta. */
    x: number; y: number; rot: boolean; corte: number;
    /** Dónde escribir el código: centro y cuánto lugar hay. */
    nom: Punto3;
  }[];
  resto: Anillos[];
  /** x,y,z de cada punta y las dos piezas. */
  uniones: [number, number, number, number, number, number, string, string][];
}

export interface Opciones {
  lienzo: HTMLCanvasElement;
  secciones: HTMLElement[];
  datos: DatosDeLaCasa;
  /** Letra de la página, para los códigos de las piezas. */
  letra: string;
  /** «Reducir movimiento» del sistema. */
  quieto: boolean;
  /** En cada cuadro dibujado, en qué punto del recorrido va. */
  alAvanzar: (t: number, medidas: { alto: number; angosta: boolean }) => void;
}

const COLOR = {
  mat: 0x12352e, modelo: 0xe9efe8, vidrio: 0x0f4a41, linea: 0x17443a, lineaClara: 0x9fe9f2,
  quemado: 0x3a2313, cian: 0x19e3ff, tubo: 0xc9f9ff, magenta: 0xff4fd0, magentaClaro: 0xffd6f4,
};
/** Hasta este ancho, la casa va arriba y el texto abajo (igual que en `portada.module.css`). */
const ANGOSTA = 820;
/** El muro del ejemplo «no arma», y cuánto se acorta: 20 cm del edificio, a 1:50. */
const MURO_CORTO = "Muro_PB_Este";
const FALTA = 0.4;
/** La losa que tapa los ambientes: hasta que llega, la casa se ve por dentro. */
const TECHO = "Losa_Techo_PA";
/** Ancho de la cinta de corte, en cm: el trazo va en el medio y el resplandor, alrededor. */
const CINTA = 1.5;
const GRADOS = Math.PI / 180;

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

interface Pose { p: THREE.Vector3; q: THREE.Quaternion }

function dibujo(w: number, h: number, pintar: (g: CanvasRenderingContext2D, w: number) => void) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  pintar(c.getContext("2d")!, w);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** El tapete, en centímetros: una cuadrícula de 20 × 20 que se repite. */
const cuadricula = () =>
  dibujo(1024, 1024, (g, n) => {
    g.fillStyle = "#143c33";
    g.fillRect(0, 0, n, n);
    const rayas = (cada: number, grosor: number, color: string) => {
      g.fillStyle = color;
      for (let k = 0; k * cada <= 20; k++) {
        const p = (k * cada * n) / 20 - grosor / 2;
        g.fillRect(p, 0, grosor, n);
        g.fillRect(0, p, n, grosor);
      }
    };
    rayas(1, 1.6, "rgba(190,220,205,.13)");
    rayas(5, 2.6, "rgba(190,220,205,.34)");
  });

/** La fibra del MDF. Con semilla fija: siempre la misma. */
const fibra = () =>
  dibujo(512, 512, (g, n) => {
    g.fillStyle = "#cfa574";
    g.fillRect(0, 0, n, n);
    let s = 7;
    const azar = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 9000; i++) {
      const clara = azar() > 0.5;
      g.fillStyle = clara ? `rgba(255,232,196,${0.05 + azar() * 0.1})` : `rgba(96,58,24,${0.04 + azar() * 0.1})`;
      g.fillRect(azar() * n, azar() * n, 1 + azar() * 5, 1 + azar() * 1.6);
    }
  });

/** Lo que el láser deja quemado en la cara de arriba: más oscuro junto a cada corte, y nada fuera de la pieza. */
function quemadura(partes: Anillos[], min: THREE.Vector3, max: THREE.Vector3) {
  const w = max.x - min.x, h = max.y - min.y, k = Math.min(16, 640 / Math.max(w, h));
  return dibujo(Math.ceil(w * k), Math.ceil(h * k), (g) => {
    const borde = new Path2D();
    for (const anillo of partes.flat()) {
      anillo.forEach(([x, y], i) => (i ? borde.lineTo((x - min.x) * k, (max.y - y) * k) : borde.moveTo((x - min.x) * k, (max.y - y) * k)));
      borde.closePath();
    }
    g.clip(borde, "evenodd");
    g.lineJoin = "round";
    // Muchos trazos tenues, cada uno más angosto que el anterior: se funden en un degradé.
    for (let i = 0; i < 16; i++) {
      g.strokeStyle = `rgba(38,17,6,${0.035 + i * 0.006})`;
      g.lineWidth = 2 * k * (1.9 * (1 - i / 16) ** 1.5 + 0.12);
      g.stroke(borde);
    }
  });
}

const chispazo = () =>
  dibujo(128, 128, (g) => {
    const d = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    d.addColorStop(0, "rgba(255,255,255,1)");
    d.addColorStop(0.18, "rgba(255,190,235,.85)");
    d.addColorStop(0.5, "rgba(255,79,208,.25)");
    d.addColorStop(1, "rgba(255,79,208,0)");
    g.fillStyle = d;
    g.fillRect(0, 0, 128, 128);
  });

/**
 * Arma la escena y la mueve con la página. Devuelve cómo desarmarla.
 * Tira un error si no hay WebGL: quien la llama muestra entonces el dibujo quieto.
 */
export function montarEscena({ lienzo, secciones, datos: D, letra, quieto, alAvanzar }: Opciones): () => void {
  const R = new THREE.WebGLRenderer({ canvas: lienzo, antialias: true, powerPreference: "high-performance" });
  R.toneMapping = THREE.ACESFilmicToneMapping;
  R.toneMappingExposure = 1.08;
  R.shadowMap.enabled = true;
  R.shadowMap.type = THREE.PCFShadowMap;
  R.localClippingEnabled = true;

  const E = new THREE.Scene();
  const niebla = new THREE.Fog(COLOR.mat, 210, 520);
  E.background = new THREE.Color(COLOR.mat);
  E.fog = niebla;
  const C = new THREE.PerspectiveCamera(28, 1, 2, 900);

  // ---------- luz y tapete ----------
  E.add(new THREE.HemisphereLight(0xfff6ea, 0x6d7f6a, 1.9));
  const sol = new THREE.DirectionalLight(0xfff0d8, 2.6);
  sol.castShadow = true;
  sol.shadow.mapSize.set(2048, 2048);
  sol.shadow.radius = 5;
  sol.shadow.bias = -0.0004;
  sol.shadow.normalBias = 0.05;
  Object.assign(sol.shadow.camera, { left: -92, right: 92, top: 92, bottom: -92, near: 20, far: 380 });
  E.add(sol, sol.target);

  const mapaTapete = cuadricula();
  mapaTapete.wrapS = mapaTapete.wrapT = THREE.RepeatWrapping;
  mapaTapete.repeat.set(60, 60);
  const tapete = new THREE.Mesh(new THREE.PlaneGeometry(1200, 1200), new THREE.MeshStandardMaterial({ map: mapaTapete, roughness: 0.95 }));
  tapete.rotation.x = -Math.PI / 2;
  tapete.receiveShadow = true;
  E.add(tapete);

  // ---------- materiales ----------
  const veta = fibra();
  veta.wrapS = veta.wrapT = THREE.RepeatWrapping;
  veta.repeat.set(1 / 14, 1 / 14);
  const corteMdf = new THREE.Plane(V(0, -1, 0), 0), corteModelo = new THREE.Plane(V(0, 1, 0), 0);
  // La cara, y el canto quemado que deja el láser.
  const mdf = [
    new THREE.MeshStandardMaterial({ map: veta, roughness: 0.86 }),
    new THREE.MeshStandardMaterial({ color: COLOR.quemado, roughness: 0.95 }),
  ];
  const mModelo = new THREE.MeshStandardMaterial({
    color: COLOR.modelo, roughness: 0.9, transparent: true, clippingPlanes: [corteModelo],
    polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
  });
  const mCorto = mModelo.clone();
  mCorto.clippingPlanes = [corteModelo];
  const mFilo = new THREE.LineBasicMaterial({ color: COLOR.linea, transparent: true, clippingPlanes: [corteModelo] });

  // ---------- piezas ----------
  const E3 = D.placa, [lo, hi] = D.caja;
  // El frente de la casa mira a la cámara, y la base apoya en el tapete.
  const aMundo = new THREE.Matrix4().makeRotationY(Math.PI)
    .multiply(new THREE.Matrix4().makeTranslation(-(lo[0] + hi[0]) / 2, -(lo[1] - E3 / 2), -(lo[2] + hi[2]) / 2));
  /** Centro de la plancha de 100 × 60, apoyada al lado de la casa. */
  const TABLERO = V(74, E3 / 2 + 0.02, -46);

  const forma = (anillos: Anillos) => {
    const s = new THREE.Shape(anillos[0].map(([x, y]) => new THREE.Vector2(x, y)));
    s.holes = anillos.slice(1).map((h) => new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
    return s;
  };
  const cuerpo = (partes: Anillos[]) => {
    const g = new THREE.ExtrudeGeometry(partes.map(forma), { depth: E3, bevelEnabled: false });
    g.translate(0, 0, -E3 / 2);
    return g;
  };
  const pose = (m: THREE.Matrix4): Pose => {
    const p = V(), q = new THREE.Quaternion();
    m.decompose(p, q, V());
    return { p, q };
  };

  const casaMdf = new THREE.Group(), casaModelo = new THREE.Group();
  E.add(casaMdf, casaModelo);
  const codigos: THREE.MeshBasicMaterial[] = [];
  const mQuemado: THREE.MeshStandardMaterial[] = [];

  const P = D.piezas.map((d) => {
    const u = V(...d.u), v = V(...d.v);
    const casa = pose(aMundo.clone().multiply(new THREE.Matrix4().makeBasis(u, v, u.clone().cross(v)).setPosition(V(...d.o))));
    const x = TABLERO.x + d.x - 50, y = d.y - 30, m = new THREE.Matrix4();
    if (d.rot) m.makeBasis(V(0, 0, 1), V(1, 0, 0), V(0, 1, 0)).setPosition(x, TABLERO.y, TABLERO.z - (y + d.w));
    else m.makeBasis(V(1, 0, 0), V(0, 0, -1), V(0, 1, 0)).setPosition(x, TABLERO.y, TABLERO.z - y);
    const plancha = pose(m);

    const geo = cuerpo(d.partes);
    geo.computeBoundingBox();
    const { min, max } = geo.boundingBox!;
    const solido = new THREE.Mesh(geo, mdf);
    solido.castShadow = solido.receiveShadow = true;
    casaMdf.add(solido);
    // En el archivo la pieza va con su marco: la cara de arriba, la que marca el láser, es la de +z.
    const quemado = new THREE.MeshStandardMaterial({ map: quemadura(d.partes, min, max), transparent: true, depthWrite: false, roughness: 0.95 });
    mQuemado.push(quemado);
    const marca = new THREE.Mesh(new THREE.PlaneGeometry(max.x - min.x, max.y - min.y), quemado);
    marca.position.set((min.x + max.x) / 2, (min.y + max.y) / 2, E3 / 2 + 0.02);
    marca.receiveShadow = true;
    solido.add(marca);

    const corto = d.obj === MURO_CORTO;
    const caras = new THREE.Mesh(geo, corto ? mCorto : mModelo);
    caras.castShadow = caras.receiveShadow = true;
    const modelo = new THREE.Group();
    modelo.add(caras, new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), mFilo));
    casaModelo.add(modelo);

    const altoLetra = Math.min(d.nom[2] * 0.95, 1.9);
    if (altoLetra > 0.45) {
      const mapa = dibujo(128, 64, (g) => {
        g.fillStyle = "#fff";
        g.font = `700 50px ${letra}`;
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText(d.id, 64, 36);
      });
      const mat = new THREE.MeshBasicMaterial({ map: mapa, transparent: true, depthWrite: false, color: 0x0b3b33, opacity: 0 });
      codigos.push(mat);
      for (const lado of [1, -1]) {
        const e = new THREE.Mesh(new THREE.PlaneGeometry(altoLetra * 2, altoLetra), mat);
        e.position.set(d.nom[0], d.nom[1], lado * (E3 / 2 + 0.03));
        if (lado < 0) e.rotation.y = Math.PI;
        modelo.add(e);
      }
    }

    const enLaCasa = (px: number, py: number) => V(px, py, 0).applyQuaternion(casa.q).add(casa.p);
    const centro = enLaCasa((min.x + max.x) / 2, (min.y + max.y) / 2);
    const abajo = Math.min(...[min.x, max.x].flatMap((px) => [min.y, max.y].map((py) => enLaCasa(px, py).y)));
    // La casa abierta: cada pieza se aleja del centro.
    const lateral = d.piso ? 0.12 : 0.5;
    const abierta = V(centro.x * lateral, abajo * 1.25 + (d.piso ? 0.4 : 1.4), centro.z * lateral);
    return { d, casa, plancha, solido, modelo, caras, corto, centro, abajo, abierta, min, max, enLaCasa, turno: 0, tanda: 0, orden: 0 };
  });
  // Se arma de abajo hacia arriba, en dos tandas: primero sin techos, para ver la casa por dentro.
  const deAbajoArriba = [...P].sort((a, b) => a.abajo - b.abajo || a.centro.x - b.centro.x);
  const techo = P.find((p) => p.d.obj === TECHO)!.abajo;
  deAbajoArriba.forEach((p, i) => { p.turno = i / (P.length - 1); });
  [deAbajoArriba.filter((p) => p.abajo < techo), deAbajoArriba.filter((p) => p.abajo >= techo)].forEach((grupo, tanda) =>
    grupo.forEach((p, i) => { p.tanda = tanda; p.orden = i / (grupo.length - 1); }));

  const resto = new THREE.Mesh(cuerpo(D.resto), mdf);
  resto.rotation.x = -Math.PI / 2;
  resto.position.set(TABLERO.x - 50, TABLERO.y, TABLERO.z + 30);
  resto.castShadow = resto.receiveShadow = true;
  casaMdf.add(resto);

  // ---------- líneas de corte: una sola malla, y cada punto sabe cuándo le toca ----------
  const tinta = { avance: { value: 0 }, ver: { value: 0 }, trazo: { value: 0.2 } };
  type Tramo = [number, number, THREE.Vector3, THREE.Vector3];
  const cortes: { t0: number; t1: number; tramos: Tramo[] }[] = [];
  const cinta = new THREE.BufferGeometry();
  {
    const pos: number[] = [], cuando: number[] = [], lado: number[] = [], idx: number[] = [], dura = 0.16;
    for (const p of P) {
      const t0 = (p.d.corte / (P.length - 1)) * (1 - dura);
      const enPlancha = ([x, y]: Punto2) => V(x, y, 0).applyQuaternion(p.plancha.q).add(p.plancha.p).setY(TABLERO.y + E3 / 2 + 0.05);
      // Primero los huecos y al final el contorno, como en el archivo.
      const rutas = p.d.partes.flatMap((q) => [...q.slice(1), q[0]]).map((a) => [...a, a[0]].map(enPlancha));
      const total = rutas.reduce((s, r) => s + r.slice(1).reduce((l, q, i) => l + q.distanceTo(r[i]), 0), 0);
      const tramos: Tramo[] = [];
      let s = 0;
      for (const r of rutas) {
        for (let i = 1; i < r.length; i++) {
          const a = r[i - 1], b = r[i], l = a.distanceTo(b);
          if (l < 1e-6) continue;
          const w = V().subVectors(b, a).normalize().cross(V(0, 1, 0)).multiplyScalar(CINTA / 2);
          const k = pos.length / 3, ta = t0 + (dura * s) / total, tb = t0 + (dura * (s + l)) / total;
          for (const [q, g, t] of [[a, 1, ta], [a, -1, ta], [b, 1, tb], [b, -1, tb]] as [THREE.Vector3, number, number][]) {
            pos.push(q.x + w.x * g, q.y, q.z + w.z * g);
            lado.push(g);
            cuando.push(t);
          }
          idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
          tramos.push([ta, tb, a, b]);
          s += l;
        }
      }
      cortes.push({ t0, t1: t0 + dura, tramos });
    }
    cinta.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    cinta.setAttribute("cuando", new THREE.Float32BufferAttribute(cuando, 1));
    cinta.setAttribute("lado", new THREE.Float32BufferAttribute(lado, 1));
    cinta.setIndex(idx);
  }
  const lineas = new THREE.Mesh(cinta, new THREE.ShaderMaterial({
    uniforms: tinta, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `
      attribute float cuando, lado; varying float t, l;
      void main() { t = cuando; l = lado; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `
      uniform float avance, ver, trazo; varying float t, l;
      void main() {
        float d = avance - t, x = abs(l), hecho = step(0., d), brasa = hecho * exp(-d * 26.);
        float raya = 1. - smoothstep(trazo * .7, trazo * 1.3, x);
        vec3 c = mix(vec3(.03, .42, .5), vec3(.16, .07, .025), hecho);
        c = mix(c, vec3(1., .62, .9), brasa * .95);
        float a = raya * .92 + brasa * pow(1. - x, 2.) * .85;
        gl_FragColor = vec4(mix(vec3(1., .31, .8), c, raya), a * ver);
        #include <colorspace_fragment>
      }`,
  }));
  lineas.renderOrder = 2;
  lineas.frustumCulled = false;
  E.add(lineas);

  // ---------- luces de neón ----------
  const luz = { blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false } as const;
  const mapaChispa = chispazo();
  const rayos = Array.from({ length: 6 }, () => {
    const g = new THREE.Group();
    const chispa = new THREE.Sprite(new THREE.SpriteMaterial({ map: mapaChispa, depthTest: false, ...luz }));
    chispa.scale.setScalar(6);
    g.add(chispa, new THREE.Mesh(
      new THREE.CylinderGeometry(0.5, 0.07, 60, 8, 1, true).translate(0, 30, 0),
      new THREE.MeshBasicMaterial({ color: COLOR.magenta, opacity: 0.3, ...luz }),
    ));
    g.visible = false;
    E.add(g);
    return g;
  });

  const brillante = (color: number, opacity: number) =>
    new THREE.MeshBasicMaterial({ color, opacity, depthTest: false, toneMapped: false, ...luz });
  // Los encuentros medidos, de abajo hacia arriba.
  const U = D.uniones
    .map((q) => ({ a: V(q[0], q[1], q[2]).applyMatrix4(aMundo), b: V(q[3], q[4], q[5]).applyMatrix4(aMundo) }))
    .sort((x, y) => Math.min(x.a.y, x.b.y) - Math.min(y.a.y, y.b.y));
  const OPACIDAD = [1, 0.26];
  const tubos = [[0.1, COLOR.tubo], [0.34, COLOR.cian]].map(([r, color], i) => {
    const m = new THREE.InstancedMesh(new THREE.CylinderGeometry(r, r, 1, 8), brillante(color, OPACIDAD[i]), U.length);
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), arriba = V(0, 1, 0);
    U.forEach(({ a, b }, j) => {
      const d = V().subVectors(b, a), l = d.length();
      q.setFromUnitVectors(arriba, l > 1e-6 ? d.divideScalar(l) : arriba);
      m.setMatrixAt(j, M.compose(V().addVectors(a, b).multiplyScalar(0.5), q, V(1, Math.max(l, 0.35), 1)));
    });
    m.renderOrder = 5;
    m.frustumCulled = false;
    m.count = 0;
    E.add(m);
    return m;
  });

  // El muro corto: una línea donde tendría que llegar y otra donde llega.
  const corto = P.find((p) => p.corto)!;
  const falla: { mat: THREE.MeshBasicMaterial; opacidad: number }[] = [], barras = new THREE.Group();
  E.add(barras);
  for (const y of [corto.max.y, corto.max.y - FALTA]) {
    const a = corto.enLaCasa(corto.min.x, y), b = corto.enLaCasa(corto.max.x, y), d = V().subVectors(b, a), l = d.length();
    for (const [r, opacidad, color] of [[0.05, 1, COLOR.magentaClaro], [0.18, 0.24, COLOR.magenta]]) {
      const mat = brillante(color, opacidad), m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, l, 8), mat);
      m.quaternion.setFromUnitVectors(V(0, 1, 0), d.clone().divideScalar(l));
      m.position.addVectors(a, b).multiplyScalar(0.5);
      m.renderOrder = 6;
      barras.add(m);
      falla.push({ mat, opacidad });
    }
  }
  const esquina = corto.enLaCasa((corto.min.x + corto.max.x) / 2, corto.max.y - FALTA / 2);

  // El plano que convierte la maqueta en modelo.
  const barrido = new THREE.Group();
  const hoja = new THREE.Mesh(new THREE.PlaneGeometry(34, 39), new THREE.MeshBasicMaterial({ color: COLOR.cian, opacity: 0.16, transparent: true, side: THREE.DoubleSide, depthWrite: false, fog: false }));
  hoja.rotation.x = -Math.PI / 2;
  barrido.add(hoja, new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints([V(-17, 0, -19.5), V(17, 0, -19.5), V(17, 0, 19.5), V(-17, 0, 19.5)]),
    new THREE.LineBasicMaterial({ color: COLOR.tubo, fog: false }),
  ));
  E.add(barrido);

  // ---------- medidas ----------
  const TOMAS = tomas(esquina, TABLERO);
  let altos = [0, 1], ancho = 0, alto = 0, angosta = false, sucio = true;
  function medir() {
    // El lienzo mide 100lvh: en el celular no cambia cuando se esconde la barra del navegador.
    const w = lienzo.clientWidth || innerWidth, h = lienzo.clientHeight || innerHeight;
    if (w !== ancho || h !== alto) {
      ancho = w;
      alto = h;
      angosta = w <= ANGOSTA;
      R.setPixelRatio(Math.min(devicePixelRatio || 1, angosta ? 2 : 1.75));
      R.setSize(w, h, false);
      C.aspect = w / h;
    }
    altos = secciones.map((s) => s.getBoundingClientRect().top + scrollY);
    altos.push(altos[altos.length - 1] + secciones[secciones.length - 1].offsetHeight);
    sucio = true;
  }

  // ---------- girarla con la mano ----------
  let giro = 0, quiere = 0, mouse = 0, agarre: { x: number; g: number } | null = null;
  const agarrar = (e: PointerEvent) => {
    agarre = { x: e.clientX, g: quiere };
    lienzo.setPointerCapture(e.pointerId);
    lienzo.dataset.agarrada = "si";
  };
  const mover = (e: PointerEvent) => {
    mouse = e.clientX / ancho - 0.5;
    if (agarre) quiere = agarre.g - (e.clientX - agarre.x) * 0.35;
  };
  const soltar = () => {
    agarre = null;
    delete lienzo.dataset.agarrada;
  };

  // ---------- un cuadro ----------
  const a = V(), b = V(), c1 = new THREE.Color(), c2 = new THREE.Color();
  let t = 0, antes = 0, ultima = "";

  /** De una pose a otra por el aire: sube, viaja y baja. */
  function viaje(obj: THREE.Object3D, desde: Pose, hasta: Pose, k: number, arco: number) {
    obj.position.lerpVectors(desde.p, hasta.p, suave(k));
    obj.position.y += Math.sin(Math.PI * k) * arco;
    obj.quaternion.slerpQuaternions(desde.q, hasta.q, suave((k - 0.12) / 0.7));
  }

  function mostrarModelo() {
    const abre = entre(t, 1.4, 2) * (1 - entre(t, 2.42, 2.82));
    const rayosX = entre(t, 2.62, 2.9) * (1 - entre(t, 3.5, 3.66));
    const roto = entre(t, 2.7, 2.86) * (1 - entre(t, 3.16, 3.27));
    const vuela = (t - 3.45) / 0.5, queda = 1 - entre(t, 4.2, 4.5);

    casaModelo.visible = t > 0.28 && t < 4.75;
    if (casaModelo.visible) {
      for (const p of P) {
        a.copy(p.casa.p).addScaledVector(p.abierta, abre);
        b.copy(p.plancha.p).setY(TABLERO.y + E3 + 0.03);
        viaje(p.modelo, { p: a, q: p.casa.q }, { p: b, q: p.plancha.q }, lim((vuela - (1 - p.turno) * 0.5) / 0.5), 16);
        p.caras.castShadow = rayosX < 0.5 && queda > 0.6;
      }
      corto.modelo.scale.y = 1 - (FALTA / corto.max.y) * roto;
    }
    mModelo.color.lerpColors(c1.set(COLOR.modelo), c2.set(COLOR.vidrio), rayosX);
    mModelo.opacity = (1 - rayosX * 0.62) * queda;
    mFilo.color.lerpColors(c1.set(COLOR.linea), c2.set(COLOR.lineaClara), rayosX);
    mFilo.opacity = (1 - rayosX * 0.45) * queda;
    mCorto.color.copy(mModelo.color).lerp(c2.set(COLOR.magenta), roto * 0.8);
    mCorto.opacity = Math.min(1, mModelo.opacity + roto * 0.3 * queda);
    mModelo.depthWrite = mCorto.depthWrite = rayosX < 0.5;

    const ver = entre(t, 1.6, 1.9) * (1 - entre(t, 2.55, 2.75)) + entre(t, 3.6, 3.85) * (1 - entre(t, 4.4, 4.6));
    for (const m of codigos) m.opacity = ver;
    barras.visible = roto > 0.02;
    for (const f of falla) f.mat.opacity = f.opacidad * roto;
    const listas = Math.round(entre(t, 3.24, 3.5) * U.length);
    tubos.forEach((m, i) => {
      m.count = listas;
      m.visible = listas > 0 && rayosX > 0.02;
      m.material.opacity = OPACIDAD[i] * rayosX;
    });
  }

  function mostrarMaqueta() {
    const afuera = (1 - entre(t, 3.46, 3.8)) * 150; // la plancha entra deslizando
    resto.visible = t > 3.45;
    resto.position.x = TABLERO.x - 50 + afuera;
    const arma = [(t - 5.42) / 0.58, (t - 6.42) / 0.52];
    const avance = lim((t - 4.55) / 0.82) * 1.04;
    P.forEach((p, i) => {
      const { t0, t1 } = cortes[i];
      mQuemado[i].opacity = t < 3 ? 1 : lim((avance - t0) / (t1 - t0));
      p.solido.visible = t < 1 || t > 3.45;
      if (t < 3) {
        p.solido.position.copy(p.casa.p);
        p.solido.quaternion.copy(p.casa.q);
      } else {
        viaje(p.solido, p.plancha, p.casa, lim((arma[p.tanda] - p.orden * 0.64) / 0.36), 13);
        p.solido.position.x += afuera;
      }
    });
    tinta.avance.value = avance;
    tinta.ver.value = entre(t, 4.2, 4.45) * (1 - entre(t, 5.4, 5.6));
    lineas.visible = tinta.ver.value > 0.01;
    const activos = avance > 0 && avance < 1 ? cortes.filter((q) => avance >= q.t0 && avance < q.t1) : [];
    rayos.forEach((r, i) => {
      const q = activos[i];
      r.visible = Boolean(q);
      if (!q) return;
      const [ta, tb, desde, hasta] = q.tramos.find((x) => avance <= x[1]) ?? q.tramos[q.tramos.length - 1];
      r.position.lerpVectors(desde, hasta, lim((avance - ta) / (tb - ta || 1)));
    });
  }

  function mirar(ms: number) {
    const [, g0, h0, d0, x0, y0, z0] = tomaEn(t, TOMAS);
    const mece = quieto ? 0 : Math.sin(ms / 4200) * 5 * (1 - entre(t, 0.2, 0.6) + entre(t, 7.1, 7.3)) - mouse * 4;
    const enPlancha = entre(t, 3.6, 3.9) * (1 - entre(t, 5.5, 5.9));
    const lejos = d0 * (angosta
      ? Math.max(1, 0.98 / C.aspect) * (0.92 + 0.2 * enPlancha)
      : Math.max(1, (1.72 + 0.35 * enPlancha) / C.aspect));
    const g = (g0 + mece + giro) * GRADOS, h = h0 * GRADOS;
    C.position.set(x0 + Math.sin(g) * Math.cos(h) * lejos, y0 + Math.sin(h) * lejos, z0 + Math.cos(g) * Math.cos(h) * lejos);
    C.lookAt(x0, y0, z0);
    // En pantallas anchas la casa va a la derecha del texto; en el celular, arriba.
    C.setViewOffset(ancho, alto, angosta ? 0 : -ancho * 0.19, angosta ? alto * 0.17 : -alto * 0.02, ancho, alto);
    const lx = Math.min(x0, 48);
    sol.target.position.set(lx, 0, z0);
    sol.position.set(lx + 72, 150, z0 + 68);
    niebla.near = lejos * 1.5;
    niebla.far = lejos * 4.2;
    // La línea de corte, nunca más fina que un píxel y medio.
    const cmPorPixel = (2 * Math.tan((C.fov / 2) * GRADOS) * lejos) / alto;
    tinta.trazo.value = lim((0.75 * cmPorPixel) / (CINTA / 2), 0.12, 0.6);
  }

  function cuadro(ms: number) {
    const dt = Math.min(0.05, (ms - antes) / 1000);
    antes = ms;
    const meta = puntoDelRecorrido(scrollY, altos);
    // Al principio y al final la maqueta se mece; en el resto, si nada cambió no se dibuja.
    const viva = !quieto && (t < 0.6 || t > 7);
    const firma = `${meta},${quiere.toFixed(2)},${mouse.toFixed(3)}`;
    if (!sucio && !viva && firma === ultima && t === meta && Math.abs(quiere - giro) < 0.01) return;
    sucio = false;
    ultima = firma;
    t += (meta - t) * (quieto ? 1 : 1 - Math.exp(-dt * 7));
    if (Math.abs(meta - t) < 0.0004) t = meta;
    if (!agarre) quiere *= 1 - Math.min(1, dt * 1.2) * lim(Math.abs(meta - t) * 40);
    giro += (quiere - giro) * (1 - Math.exp(-dt * 9));

    // La maqueta se vuelve modelo, de arriba abajo.
    const baja = entre(t, 0.3, 0.92), y = 18.6 - baja * 19.6;
    corteMdf.constant = y;
    corteModelo.constant = t > 3.4 ? 999 : -y;
    for (const m of [...mdf, ...mQuemado]) m.clippingPlanes = t < 1.2 ? [corteMdf] : null;
    barrido.visible = baja > 0.001 && baja < 0.999;
    barrido.position.y = y;

    mostrarModelo();
    mostrarMaqueta();
    mirar(ms);
    alAvanzar(t, { alto, angosta });
    R.render(E, C);
  }

  // ---------- andar ----------
  let pedido = 0;
  const andar = (ms: number) => {
    cuadro(ms);
    pedido = requestAnimationFrame(andar);
  };
  lienzo.addEventListener("pointerdown", agarrar);
  lienzo.addEventListener("pointermove", mover);
  lienzo.addEventListener("pointerup", soltar);
  lienzo.addEventListener("pointercancel", soltar);
  addEventListener("resize", medir);
  medir();
  t = puntoDelRecorrido(scrollY, altos);
  pedido = requestAnimationFrame(andar);

  return () => {
    cancelAnimationFrame(pedido);
    removeEventListener("resize", medir);
    lienzo.removeEventListener("pointerdown", agarrar);
    lienzo.removeEventListener("pointermove", mover);
    lienzo.removeEventListener("pointerup", soltar);
    lienzo.removeEventListener("pointercancel", soltar);
    const materiales = new Set<THREE.Material>();
    E.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      for (const x of m.material ? [m.material].flat() : []) materiales.add(x);
    });
    for (const m of materiales) {
      (m as THREE.MeshBasicMaterial).map?.dispose();
      m.dispose();
    }
    tubos.forEach((m) => m.dispose());
    sol.dispose();
    R.dispose();
  };
}
