# Bordes curvos, guías opcionales y giro

**Fecha:** 2026-12-11

Mejoras en el paso «Ajusta las esquinas».

## Qué cambió

1. **Punto de curvatura en cada lado.** Además de las cuatro esquinas, cada lado del
   marco (superior, derecho, inferior e izquierdo) tiene un rombo en su centro. El lado
   es la curva que pasa por sus dos esquinas y ese punto: si el borde del papel está
   curvado, se arrastra el rombo sobre el borde. «Enderezar bordes» los vuelve a poner
   rectos.
2. **Líneas guía opcionales.** Ya no aparecen por defecto. «+ Agregar línea guía» añade
   una línea con tres puntos (izquierdo, central y derecho) en el mayor hueco libre de la
   hoja (la primera al centro), hasta 6. Cada guía se quita con su botón «Guía N ×», o
   todas con «Quitar todas».
3. **Girar la imagen.** Arriba del panel, «Girar a la izquierda» y «Girar a la derecha»
   giran la foto 90° antes de ajustar las esquinas. Se gira la imagen original completa
   (no solo la vista previa) y se vuelven a detectar las esquinas.

## Cómo se aplana

Las esquinas definen la homografía de siempre. Los lados y las guías se llevan al
espacio enderezado y, por columna, cada curva horizontal (lado superior, guías y lado
inferior) da cuánto se separa de su cuerda; ese desplazamiento vertical se interpola
entre curvas vecinas. Los lados izquierdo y derecho dan un desplazamiento horizontal por
fila que se reparte a lo ancho. El mapa final apunta a la foto original, así que no se
pierde resolución. Con todo recto se usa el `warpPerspective` de siempre.

- Matemática probada: `src/vision/curve.ts` (`curve.test.ts`).
- Copia local en el worker clásico: `src/workers/cv.worker.ts`.

## Capturas

| Bordes curvos y una guía | Resultado aplanado |
|---|---|
| ![](capturas/m8-bordes-y-guia.png) | ![](capturas/m8-hoja-aplanada.png) |

| Foto de lado | Tras «Girar a la izquierda» |
|---|---|
| ![](capturas/m8-giro-antes.png) | ![](capturas/m8-giro-despues.png) |

## Verificación

- `npx vitest run`: 62 pruebas aprobadas (sin contar `sync.test.ts`, que ya fallaba por
  `fastify` del servidor).
- `npx playwright test e2e/scanner.spec.ts`: 4 pruebas aprobadas (incluye bordes, guías
  opcionales y giro).
