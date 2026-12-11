# Guías de curvatura con puntos arrastrables

Fecha: 2026-12-11

## Qué cambia

En el paso **Ajusta las esquinas**, el punto central de curvatura y su control deslizante se reemplazan por **dos líneas guía**:

- **Guía superior** a 1/3 de la altura de la hoja y **guía inferior** a 2/3.
- Cada guía tiene **3 puntos arrastrables** (izquierdo, central y derecho) con ratón o dedo, y también con las flechas del teclado (rol `slider`, 4 px por pulsación y 24 px con Mayús).
- Al cargar la imagen los puntos se colocan solos: el izquierdo y el derecho sobre los bordes detectados de la hoja y el central en medio. Si se mueve una esquina, las guías la acompañan conservando lo que ajustó el usuario.
- Cada guía se dibuja como la curva que pasa por sus 3 puntos. El panel indica **Hoja plana** o **Se aplanará**, y el botón **Restablecer guías** las devuelve a su posición inicial.

![Guías sobre una hoja doblada](capturas/m7-guias-curvatura.png)

## Cómo se aplana

`warp(corners, guides)` en `cv.worker.ts`:

1. Si las dos guías son rectas (flecha < 0,2 % de la cuerda) se usa **exactamente el enderezado de siempre** (`warpPerspective`), sin cambios para hojas planas.
2. Si alguna está curvada, cada guía se muestrea y se lleva al espacio enderezado con la homografía de las esquinas. Por columna se mide cuánto se separa de su cuerda; ese desplazamiento se interpola entre las dos guías (y se prolonga hacia arriba y abajo) y se construye un único mapa `cv.remap` que apunta a la foto original. Así se endereza y se aplana en un solo paso, sin perder resolución.
3. El remapeo se hace por franjas de 512 px para no agotar la memoria del WebView de Android.

La matemática vive en `src/vision/curve.ts` (con pruebas); el worker clásico lleva copias locales porque no puede importar módulos.

![Resultado aplanado](capturas/m7-hoja-aplanada.png)

## Otros

- El editor de esquinas ya no se estira a la altura del panel lateral en pantallas anchas (`self-start`). Antes, en escritorio, la capa de puntos podía quedar desalineada respecto a la foto.

## Pruebas

- Unitarias de `curve.ts`: posiciones iniciales, curva por 3 puntos, flecha, seguimiento de esquinas, homografía, perfil por columna e interpolación entre guías.
- E2E: 2 guías y 6 puntos visibles, arrastre con el ratón del punto central (los demás no se mueven), movimiento con teclado y flujo completo hasta PDF/JPG con la hoja aplanada.
