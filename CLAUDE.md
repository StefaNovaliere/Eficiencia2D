# Eficiencia2D (front)

Next.js 14 + React Three Fiber/drei + Tailwind/daisyUI. Convierte un `.obj` en
planchas para corte láser. El backend (FastAPI, repo `StefaNovaliere/Eficiencia2D-back`)
es dueño de la geometría: el front muestra, decide y manda el estado.

## Comandos

- Tests: `npx vitest run` (607 al 21/12).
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
- `src/core/operaciones.ts`, `src/core/correcciones-borde.ts`: decisiones del estado.
- `src/context/ProjectContext.tsx` + `src/services/project-state.ts`: estado del proyecto y
  su guardado (`operaciones` y `correcciones_de_borde` van en campos propios).
- `src/services/api.ts`: pedidos al backend. Lo que es estado de la revisión
  (`operaciones`, `correcciones_de_borde`, `caras`, `vanos_abiertos`) va a
  `/verificacion`, `/verificacion/efectos`, `/nesting-preview` y `/generate`.
- Páginas: `src/app/review` (revisión + instructivo, `?assembly=1&nudo=<grupos>`),
  `src/app/nesting`, `src/app/payment`.

## Estado al 21/12

Hecho y en `main`: ENTREGA_FRONT §6.1–§6.14 (PR 272 a 277).

En la rama `claude/great-keller-ov6ech`, SIN mergear (falta el OK del dueño):
- §6.15 avisos_del_modelo: bloque "El modelo 3D trae estos errores" arriba, vínculos desde
  nudos/huecos/etc., lugares recorribles, veredicto explicado.
- §6.16 columnas/parantes en no_se_cortan (se recorren con la cámara) y §6.17 uniones
  `en_angulo` (entran como terminación).
- §6.18 `sin_medir`: textos arriba en amarillo, nunca "listo", la parte dice "sin medir".
- §6.19 no pide cambios (escaleras por piso, otro texto de `pieza_fina`, menos `abierto`).

Pendiente conocido (ENTREGA_FRONT §7, sin empezar): unificar visor 3D e instructivo en una
sola pantalla con modos Modelo / Armado, empezando por un store único de decisiones.
Del backend no hay más pedidos al front después de §6.19 (último commit revisado del
backend: fd497c9).
