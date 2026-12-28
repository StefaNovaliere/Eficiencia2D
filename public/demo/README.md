# Ejemplos

Se abren desde el inicio y entran al flujo normal (`src/core/ejemplos.ts`), los dos a 1:50.
Si falta un archivo, la app muestra un error amable.

## `casa.obj`: el primero, la que se cortó

Casa moderna de dos plantas. Se cortó en láser (MDF de 3 mm, 1:50) y encajó entera en el
primer armado real. **No modificar este archivo**: dejaría de ser la casa que se cortó.
«Probar con un ejemplo», en la portada, la abre sola (`/home?ejemplo=casa`).

- A 1:50 muestra 1 cosa para mirar, y es cierta: el tabique de planta baja termina 12 cm
  adentro del hueco del ventanal al patio. No impide armar.
- En el backend lo genera `modelo_casa_jugada.py` (`texto(escaleras=False)`) y sus piezas
  están fijadas en `referencias/casa_jugada_1-50.json`.

## `edificio.obj`: para ver uno grande

Edificio en L de cinco plantas, con terraza y balcones (107 piezas, 295 uniones). Da "listo"
a 1:50 y a 1:100. Es el mismo archivo que `modelos_independientes/Edificio_L/modelo.obj` del
backend. **Nunca se cortó de verdad: no decir que sí.**
