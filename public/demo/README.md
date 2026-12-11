# Demo

`demo.obj` es el modelo que abre el botón "¿Primera vez? Probá con un modelo de ejemplo".

Es la **casa moderna de dos plantas** que se procesó en la app, se cortó en láser
(MDF de 3 mm, escala 1:50) y encajó entera en el primer armado real. Es un caso de éxito
comprobado: no reemplazarlo por un modelo que no haya pasado por un corte.

- Escala prevista: **1:50**, donde la verificación da 31/31 piezas bien. A 1:100 marca
  2 uniones que no arman.
- Unidades: metros, eje Y arriba, frente hacia -Z.
- En el backend el mismo archivo lo genera `modelo_casa_jugada.py` (`texto(escaleras=False)`)
  y sus piezas están fijadas en `referencias/casa_jugada_1-50.json`.

## Cómo funciona

1. La app pide `/demo/demo.obj` (lo sirve Next.js desde esta carpeta).
2. Lo carga en el flujo normal (revisión → planchas → exportación) con el nombre
   `casa_moderna.obj`.

Si el archivo no está, el botón muestra un error amable en vez de romper la app.
