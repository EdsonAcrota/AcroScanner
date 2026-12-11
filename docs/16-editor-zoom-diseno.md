# M13 · Editor con zoom, íconos y nuevo diseño

Los pasos **Esquinas** y **Acabado** se abren ahora como un editor a pantalla
completa, al estilo de los editores de imagen modernos:

- **Lienzo grande** con fondo oscuro neutro y, debajo, una barra de
  herramientas compacta de solo íconos (con globo de ayuda al pasar el mouse o
  al enfocar con el teclado).
- **Zoom**: rueda del mouse (acerca hacia donde apunta), pellizco con dos dedos
  en el celular y botones − / + (de 100 % a 800 %). Con zoom, arrastrar un
  espacio vacío mueve la vista; el porcentaje o el ícono de encuadre vuelven a
  ver la imagen entera. Las esquinas, rombos y puntos de las líneas guía se
  siguen arrastrando y conservan su tamaño en pantalla, así se ubican con más
  precisión. La vista previa del acabado también tiene zoom.
- **Orientación solo con íconos**: girar 90° a la izquierda o a la derecha en
  la barra del lienzo; en la hoja A4, íconos automática / vertical /
  horizontal.
- **Panel de ajustes**: en escritorio va a la derecha con secciones plegables
  (Marco y Líneas guía; Acabado, Mejoras, Hoja A4, Texto y PDF). En el celular
  va abajo, una sección a la vez, elegida en la barra inferior; tocar otra vez
  la sección activa pliega el panel y agranda el lienzo.
- **Acabado**: solo dos opciones, *Original* (la foto enderezada, sin cambios
  de color) y *Documento* (el acabado del M11: papel blanco parejo, texto
  oscuro y sellos vivos). *Documento* es el valor inicial. Se quitaron *Foto*,
  *Documento* antiguo, *Nítido* y sus «Ajustes finos».
- **A4**: nueva opción *Rellenar sin cortar* (ver `15-encuadre-a4.md`).
- Acciones principales arriba a la derecha: *Enderezar documento*; *Guardar
  JPG* y *Guardar PDF*. Deshacer y «Ver original» (mantener pulsado) están en
  la barra del lienzo.

No cambia el enderezado ni las guías: solo la interfaz y el encuadre A4.

Código: `src/features/scanner/ZoomCanvas.tsx` y `zoom.ts` (cálculo del zoom,
probado en `zoom.test.ts`), `EditorUi.tsx` (barra, panel e íconos),
`AdjustStep.tsx`, `FilterStep.tsx`; `stretchInside` en `src/vision/paper.ts`.
E2E: «zoom con rueda y botones…», «acabado con dos opciones…» y «en el
celular…» en `e2e/scanner.spec.ts`.

| Antes | Después |
| --- | --- |
| ![](capturas/m13-antes-escritorio-1-puntos.png) | ![](capturas/m13-despues-escritorio-1-puntos.png) |
| ![](capturas/m13-antes-escritorio-3-acabado.png) | ![](capturas/m13-despues-escritorio-3-acabado.png) |
| ![](capturas/m13-antes-movil-1-puntos.png) | ![](capturas/m13-despues-movil-2-zoom.png) |
| ![](capturas/m13-antes-movil-3-acabado.png) | ![](capturas/m13-despues-movil-4-a4.png) |
