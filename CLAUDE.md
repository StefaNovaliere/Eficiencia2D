# Eficiencia2D (front)

Next.js 14 + React Three Fiber/drei + Tailwind/daisyUI. Convierte un `.obj` en
planchas para corte láser. El backend (FastAPI, repo `StefaNovaliere/Eficiencia2D-back`)
es dueño de la geometría: el front muestra, decide y manda el estado.

## Comandos

- Tests: `npx vitest run` (826 al 21/12).
- Tipos: `npx tsc --noEmit -p .` (no hay ESLint configurado).
- Build: `npx next build`.

## Cómo se trabaja

- Idioma: español rioplatense en UI, commits y mensajes.
- El contrato con el backend vive en el repo del backend: `ENTREGA_FRONT.md` (qué
  construir, §6.x) y `CONTRATO_verificacion.md` (formato). Copia vieja acá:
  `CONTRATO_verificacion.md` (no es la fuente).
- Tests con respuestas REALES del backend en `src/__tests__/fixtures/`. Se generan sin
  base de datos con `fastapi.testclient.TestClient(app)` y `DATABASE_URL` con un valor
  cualquiera, subiendo el `.obj` a `/api/upload` y pidiendo `/api/verificacion` o
  `/api/nesting-preview`. Modelos de prueba del backend: `modelos_independientes/`
  (los `Err_*` traen errores a propósito), `casas_de_prueba.py`, `modelos_raros.py`,
  `Prueba app.obj` (grande: varios minutos).
- Merge a `main` sólo con el OK del dueño. Rama de trabajo: `claude/great-keller-ov6ech`.

## Mapa

- `src/core/verificacion.ts`: parseo del reporte de `/verificacion` (estados, nudos,
  problemas, huecos, faltantes, inventado, no_se_cortan, avisos_del_modelo,
  correcciones_de_borde, en_plancha), claves de selección (`n:`, `p:`, `h:`, `f:`, `i:`,
  `s:id[:k]`, `m:id[:k]`), `focoDe`, `mismaSeleccion`, `erroresEnPlancha`.
- `src/components/VerificacionPanel.tsx`: el panel del instructivo (bloques por `quien`,
  acciones, efecto previsto, avisos del modelo arriba de todo).
- `src/components/AssemblyWindow.tsx` + `InteractiveAssemblyViewer.tsx`: el instructivo 3D.
- `src/components/ReviewScreen.tsx` (~4.400 líneas): revisión; aplica acciones del
  instructivo (`handleAplicarAccion` / `handleDeshacerAccion`).
- `src/components/NestingPreview.tsx` + `src/core/plancha-edicion.ts`: vista de planchas
  (editar cortar/marcar/omitir, errores en magenta, ficha de corrección de borde).
- `src/core/operaciones.ts`, `src/core/correcciones-borde.ts`, `src/core/ediciones-borde.ts`:
  decisiones del estado.
- `src/context/ProjectContext.tsx` + `src/services/project-state.ts`: estado del proyecto y
  su guardado (`operaciones` y `correcciones_de_borde` van en campos propios).
- `src/services/api.ts`: pedidos al backend. Lo que es estado de la revisión
  (`operaciones`, `correcciones_de_borde`, `ediciones_de_borde`, `caras`, `vanos_abiertos`) va a
  `/verificacion`, `/verificacion/efectos`, `/nesting-preview` y `/generate`.
- Páginas: `src/app/review` (revisión + instructivo, `?assembly=1&nudo=<grupos>`),
  `src/app/nesting`, `src/app/payment`.

## Estado al 21/12

Hecho y en `main`: ENTREGA_FRONT §6.1–§6.21 (PR 272 a 280). §6.19 no pidió cambios.

ENTREGA_FRONT §7 también está hecho (commit 502d2d4, 10/12): "Revisar y armar" es una sola
pantalla con modos Modelo / Armado (`src/components/SelectorModo.tsx`, `modo` en
`ReviewScreen.tsx`), con selección compartida y aviso antes de planchas si no arma. El
documento del backend lo sigue listando como pedido: no volver a hacerlo. Lo único no
hecho es la recomendación técnica de extraer un store único de decisiones.
§6.20 y §6.21 (PR 280):
- §6.20 (aberturas abiertas por defecto): interruptor "Cerrar las aberturas" en el instructivo
  (`AssemblyWindow.tsx`), `vanos_abiertos: false` sólo si se cierran (también a `/recompute`),
  un proyecto guardado sin el campo se abre cerrado (`restoreProjectState`) y la revisión
  guarda siempre el valor explícito. El aviso de aberturas cerradas sale del dato
  `aberturas_cerradas` (§7.6); el texto sólo con un backend que no lo manda.
- §6.21 (correr un borde a mano): estado `ediciones_de_borde` (`src/core/ediciones-borde.ts`)
  en los cuatro pedidos y en el proyecto; en planchas, modo edición: tocar un borde abre
  `FichaDeBorde` (mm con signo); sugerencias `mover_borde` como acciones en el instructivo
  (`accionesDeMoverBorde`) y en la ficha de error de la plancha; listas "Bordes editados a
  mano" con Deshacer; piezas `editada_a_mano` con `*` en la plancha.
Último commit revisado del backend: 7d9fbc0.

## Arreglos de la prueba de uso (21/12, commit 3ec2854)

Cinco usuarios nuevos y dos informes externos recorrieron la app; la lista de lo que no
entendieron y qué se hizo está en el repo del backend:
`prueba_estudiantes/LISTA_DE_ARREGLOS.md`. Hecho acá, en `main`:
- Subir: "¿A qué escala querés la maqueta?" (la unidad la detecta el backend), medida de
  control (`src/core/medidas-modelo.ts`), tarjeta "Tu modelo ya está cargado".
- Esperas: `src/components/EsperaProceso.tsx` + `src/core/espera.ts` (etapa, tiempo, frase
  por tamaño; sin porcentajes: el backend no manda avance). Usarlo en toda espera nueva.
- Revisión: veredicto único de tres niveles (`src/core/revision-resumen.ts`), títulos de
  grupo con "impide armar / para mirar", "Descargar lista de correcciones", escala en el
  encabezado, medidas en maqueta y en edificio, armado con "Empezar: paso 1" y barra.
- Planchas: arranca en láser (`src/core/planchas-corte.ts`), piezas que no entran con
  nombre y botón de plancha más grande, aviso final único, lista de cambios con deshacer.
- Descarga: `src/components/ContenidoDescarga.tsx`; el cobro es por maqueta, lo
  prende el backend (`PAGO_ACTIVADO`, CONTRATO §7.9) y está APAGADO hasta que lo diga el
  dueño: apagado no se habla de pago (`src/core/pago.ts`, `src/services/pago.ts`).
- Ejemplos (`src/core/ejemplos.ts`, `public/demo/README.md`): el primero es la casa
  chica, la que se cortó de verdad: su archivo no se modifica y la portada la abre sola
  (`/home?ejemplo=casa`). El segundo, el edificio en L.
Pendiente: panel de una pared como hoja inferior en celular; "modo simple" por defecto
(decisión del dueño); correo de contacto para estudios (`CONTACTO_ESTUDIOS`);
`piezas[].objetos` cuando el backend lo mande (el front ya lo lee).

## Segunda ronda: herramientas y visores (21/12)

Lista en el repo del backend: `prueba_herramientas/LISTA_DE_ARREGLOS.md`. Hecho, en `main`:
- Planchas: un solo lienzo (`src/components/VisorPlanchas.tsx`, cuentas en
  `src/core/visor-planchas.ts`), rueda = zoom al cursor, "Ver todo", selección múltiple
  (Shift+clic, modo Seleccionar, "todas las aberturas de…") aplicada en un solo pedido,
  una sola ficha, lista de cambios agrupada, buscador de pieza e índice de planchas.
- Visor 3D: modo de navegación por defecto "Estándar" (izquierdo gira), elegir = clic sin
  arrastre, la cámara no salta al seleccionar, "Ver todo", indicadores de Rayos X / plano.
- Herramientas: curvado y cortes con vista previa + Aplicar y dentro de deshacer; medir
  con dos clics o toques; `toolbar/ToolHint.tsx` (línea de instrucciones de la herramienta
  activa); con `NEXT_PUBLIC_LOCAL_API_URL` todo va al backend local.
- Armado: lógica de lugar elegido vs. paso a paso en `src/core/armado-vista.ts`; pieza
  elegida = foco `pz:`; terminaciones tocables (`t:`); techo después de los muros de su
  nivel (`assembly-guide-build.ts`); `HojaDeImpresion`.
- Pasada corta: "Ver todo" de planchas mide los controles flotantes (`data-flotante`) y no
  tapa rótulos; avisos partidos por "\nDetalle: "; `nombreVisible(g)` (`etiqueta_visible`)
  y `piezas[].objetos`; "Ver en 3D" enfoca (`lugarDeGrupos`); panel de un componente como
  hoja inferior en celular (`HojaInferior.tsx`); listo para `verificacion.curvados`,
  `elementos[].clase` y `config.margen_m` del backend.
- Programa de origen (patrón Strategy): `src/core/programa-origen.ts` (una estrategia por
  programa: exporta o no .obj, pasos, navegación, extensiones propias, límites y
  `firmasDelArchivo`). NO se pregunta: se detecta del encabezado del .obj
  (`leerEncabezado` lee sólo 4 KB con `slice`; `programaPorEncabezado`,
  `unidadPorEncabezado`). La pantalla de subir tiene sólo el archivo y la escala, más el
  enlace "¿Cómo exporto mi modelo a .obj?" (`EnlaceGuiaExportar`: elegir ahí es para leer,
  no fija nada). Detectado: línea "Parece exportado desde …" con "cambiar"
  (`LineaProgramaOrigen` → `PreguntaProgramaOrigen`), bajo el archivo y en la tarjeta del
  modelo cargado; la unidad del archivo sólo se muestra. Navegación: a mano > origen
  (corregido a mano > detectado) > Estándar. Sin firma: no se dice ni pregunta nada.
  Para agregar un programa: su estrategia con `definirPrograma` (con firmas) en `PROGRAMAS`
  y, si va en el selector, en `OPCIONES_DEL_SELECTOR`. Textos: del repo del backend,
  `GUIA_exportar_obj.md`. Nunca se sube al backend algo que no sea .obj.
Pendiente: cámara ortogonal; sacar o no "Volver a verificar"; retomar proyecto con
localStorage; modo de navegación "SketchUp"; ver en pantalla los datos nuevos del backend
(curvados, clase, margen) cuando estén en su `main`.
