# Entrega M1 — Captura y perspectiva

**Fecha:** 2026-12-10

## Entregado

1. **Captura e importación**: cámara nativa en Android (Capacitor Camera), cámara del navegador en web, selector de archivo y arrastrar-y-soltar. Validación de tipo y tamaño (máx. 50 MB).
2. **Motor de visión en worker** (`src/workers/cv.worker.ts`) con OpenCV.js 4.12 empaquetado en `public/vendor/opencv.js`:
   - Detección automática de bordes (Canny + Otsu + `approxPolyDP`), con respaldo por contorno mayor y confianza reportada.
   - Corrección de perspectiva por homografía (`getPerspectiveTransform` + `warpPerspective`), salida limitada a 4096 px de lado.
3. **Editor de esquinas** táctil y con teclado (flechas, Shift para pasos grandes), validación de convexidad y área mínima.
4. **Filtros** Original, Foto, Documento y Nítido, en color o B/N, con ajustes de sombras/luces. Vista previa en vivo y exportación JPEG a resolución completa.
5. **Guardado**: descarga en web; en Android escribe en caché y abre la hoja de compartir (Filesystem + Share).
6. **UI de tres pasos** (Captura → Esquinas → Acabado) con estado, errores y avisos accesibles.

## Piezas clave

| Archivo | Rol |
|---|---|
| `src/workers/cv.worker.ts` | OpenCV.js: carga, detección, warp, filtros y export |
| `src/features/scanner/useCvWorker.ts` | Puente tipado con el worker |
| `src/features/scanner/CornerEditor.tsx` | Editor de esquinas accesible |
| `src/features/scanner/ScannerScreen.tsx` | Máquina de estados del flujo |
| `src/vision/geometry.ts` | Geometría del cuadrilátero (orden, área, convexidad, tamaño) |
| `src/lib/image-file.ts` | Captura nativa, validación y guardado por plataforma |

## Verificación ejecutada

- `npm run build`: correcto (worker `cv.worker` 7,3 kB; PWA con 20 entradas precacheadas).
- `npm test`: 12 pruebas Vitest aprobadas (geometría y flujo de la app).
- `npm run lint`: sin errores ni advertencias.
- `npm run e2e`: 3 pruebas Playwright aprobadas, incluida la de escaneo real con un fixture: carga → detección (`confidence 0.92`) → enderezado → filtro → descarga JPG verificado con `sharp`.

## Notas técnicas

- OpenCV.js se carga con `importScripts` desde el worker clásico. Su build expone un *thenable* que no siempre se resuelve, así que la inicialización se detecta esperando `cv.Mat` (con `onRuntimeInitialized` como respaldo y timeout de 60 s).
- Vite convierte el worker a módulo y añade `export {};`, que rompe workers clásicos en desarrollo; un plugin del config lo retira solo para `?worker_file&type=classic`.
- OpenCV.js (10,4 MB) no entra en el precache del service worker: se cachea en tiempo de ejecución con `CacheFirst` la primera vez que se usa el escáner.
- Los scripts de depuración temporal se eliminaron tras resolver la carga de OpenCV.

## Límites de M1

- Un documento por escaneo (aún no hay lotes ni colección multifoto).
- Sin OCR ni PDF: el export es JPG.
- Sin biblioteca: el resultado se descarga o comparte.
- El APK no se ha probado en un dispositivo físico (no hay adb/equipo conectado).

## Siguiente: M2

OCR con Tesseract.js, PDF con capa de texto buscable (pdf-lib), exportación PDF/JPG/TXT y búsqueda dentro del documento.
