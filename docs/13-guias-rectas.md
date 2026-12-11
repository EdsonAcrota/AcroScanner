# Guías que quedan rectas: horizontales y verticales

**Fecha:** 2026-12-11

## Qué cambió

1. **Cada guía horizontal queda como una línea horizontal recta** en el documento
   procesado. Antes la guía solo se llevaba a la recta entre sus dos extremos: podía
   quedar inclinada, fuera de sus extremos no corregía nada (los renglones se doblaban
   al llegar al borde) y una guía recta pero inclinada se ignoraba.
2. **Líneas guía verticales.** «+ Agregar línea vertical» añade una línea con tres
   puntos (superior, central e inferior), en azul, hasta 6. Se llevan sobre un margen o
   una columna y en el resultado quedan como líneas verticales rectas. Se quitan con
   «Vertical N ×» o «Quitar todas», igual que las horizontales.
3. Las guías siguen siendo opcionales. Sin guías y con bordes rectos se usa el
   enderezado de siempre, sin cambios.

## Cómo se aplana

Las esquinas dan la homografía de siempre. Los cuatro lados y todas las guías se llevan
al espacio enderezado y forman una rejilla: el borde superior va a la fila 0, cada guía
horizontal a la fila de su altura media, el borde inferior a la última fila; igual con
el borde izquierdo, las guías verticales y el borde derecho en columnas. Cada celda de
la rejilla se rellena con un parche de Coons, que reproduce exactamente sus cuatro
lados: así cada guía acaba en una sola fila (o columna). El mapa final apunta a la foto
original, sin perder resolución. Dos guías casi encima una de otra no se pueden enderezar
a la vez: se usa la primera.

Código: `src/vision/curve.ts` (`buildFlattenGrid`, `createFlattener`, con pruebas) y su
copia en `src/workers/cv.worker.ts`.

## Pruebas

- Unitarias (`src/vision/curve.test.ts`): una guía horizontal curvada e inclinada, una
  vertical, y varias de los dos tipos con bordes curvados quedan cada una en una sola
  fila o columna (error < 0,01 px).
- E2E (`e2e/scanner.spec.ts`, hoja de prueba `e2e/fixtures/hoja-curva.png`): sin guías
  el renglón negro sube y baja ~95 px; con una guía horizontal y una vertical, el
  renglón varía 3,5 px y el margen 1 px de punta a punta.

![Guías](capturas/m10-guias-horizontal-vertical.png)
![Antes y después](capturas/m10-guias-antes-despues.png)
