# Entrega M2 — OCR y PDF buscable

**Fecha:** 2026-12-10

## Entregado

1. **OCR local** con Tesseract.js 7 (español + inglés) empaquetado para funcionar offline:
   - `public/ocr/worker.min.js`, núcleos WASM (SIMD, relaxed-SIMD y LSTM simple) y `spa/eng.traineddata.gz` (~5 MB de idiomas).
   - Progreso del reconocimiento visible en la UI (etapa y porcentaje).
2. **PDF buscable** con pdf-lib: página A4 con la imagen del documento y una capa de texto invisible por palabra, alineada con las coordenadas del OCR. El PDF es seleccionable y buscable en cualquier visor.
3. **Exportación TXT** con el texto reconocido y normalizado.
4. **Búsqueda en el texto reconocido**: panel con campo de búsqueda que resalta coincidencias y cuenta resultados.
5. Carga bajo demanda: Tesseract.js y pdf-lib se cargan solo al usar el OCR (chunk principal de la app ≤ 274 kB).

## Piezas clave

| Archivo | Rol |
|---|---|
| `src/features/ocr/ocr.ts` | Worker de Tesseract reutilizable y reconocimiento con palabras + bbox |
| `src/features/ocr/searchable-pdf.ts` | PDF A4 imagen + capa de texto; TXT normalizado |
| `src/features/ocr/OcrPanel.tsx` | Acciones PDF/TXT, progreso y búsqueda |
| `public/ocr/` | Worker, núcleos WASM e idiomas empaquetados |

## Verificación ejecutada

- `npm run build`: correcto; PWA con 22 entradas precacheadas (~795 KiB sin los assets OCR, que se cachean en runtime).
- `npm test`: 16 pruebas aprobadas, incluidas las del PDF (texto dibujado verificado descomprimiendo el content stream) y la normalización del TXT.
- `npm run lint`: sin errores.
- `npm run e2e`: 4 pruebas Playwright aprobadas; la nueva escanea el fixture, ejecuta el OCR real en Chromium (~10 s), descarga el PDF y verifica su cabecera y la búsqueda del texto.

## Notas técnicas

- Tesseract.js v7 exige pedir `blocks: true` para obtener palabras con coordenadas; de ahí se construye la capa de texto.
- Helvetica (WinAnsi) no admite todos los glifos: el texto del PDF se sanea antes de dibujarse.
- El core WASM se elige en tiempo de ejecución según el soporte SIMD del navegador; por eso se empaquetan las tres variantes LSTM.
- Los assets de OCR no van al precache (pesan ~18 MB); Workbox los cachea en runtime la primera vez.

## Límites de M2

- Un documento por PDF (sin lotes multipágina todavía).
- El OCR tarda unos segundos por página según el dispositivo.
- El APK no se ha probado en un dispositivo físico (no hay adb/equipo conectado).

## Siguiente: M3

Biblioteca con Dexie + OPFS: documentos, carpetas, papelera, búsqueda por texto OCR y backup/restauración.
