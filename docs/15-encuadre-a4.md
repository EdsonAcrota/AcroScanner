# M12 · Encuadre en hoja A4 con márgenes

Después de enderezar, en el paso **Acabado**, la opción **Encuadrar en hoja A4**
coloca el documento en una hoja de 210 × 297 mm.

- **Márgenes**: atajos *Sin margen*, *Normal 10 mm* y *Amplio 20 mm*, o valores
  propios en mm (0 a 60). Con *Márgenes iguales* se escribe uno solo; sin esa
  opción se elige superior, inferior, izquierdo y derecho por separado.
- **Orientación**: *Automática* (vertical u horizontal según la forma de la
  hoja enderezada), *Vertical* u *Horizontal*.
- **Ajuste**: *Fondo blanco* (se ve todo el documento y lo que falta queda en
  blanco), *Llenar y recortar* (llena el área entre márgenes y recorta lo que
  sobra) o *Rellenar sin cortar* (M13: se estira a lo ancho y a lo alto hasta
  llenar el área, sin recortar nada; puede deformarse un poco).
- **Resolución**: 150, 200 o 300 ppp (A4 vertical: 1240 × 1754, 1654 × 2339 o
  2480 × 3508 px).
- **Vista previa**: muestra la hoja blanca con el área útil marcada con línea
  discontinua; «Ver original» y «Deshacer» siguen funcionando (los cambios de A4
  también se deshacen).
- **Exportación**: el JPG sale con el tamaño en píxeles de la hoja y la
  resolución anotada en el archivo, así se imprime a 210 × 297 mm. El PDF usa
  una página A4 real (vertical u horizontal) sin margen extra.
- Por defecto está apagado; la app recuerda la última elección (en este
  navegador) para el siguiente escaneo.

Cálculo y pruebas: `src/vision/paper.ts` (`computeA4Layout`) y
`src/vision/paper.test.ts`; e2e en `e2e/scanner.spec.ts`
(«encuadra la hoja enderezada en A4…»).

![A4 vertical, márgenes normales](capturas/m12-a4-vertical-normal.png)
![A4 horizontal con márgenes propios](capturas/m12-a4-horizontal-margenes.png)
![Llenar y recortar](capturas/m12-a4-llenar-recortar.png)
