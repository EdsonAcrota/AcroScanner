# Entrega M3 — Biblioteca local

**Fecha:** 2026-12-10

## Entregado

1. **Biblioteca de documentos** con Dexie (IndexedDB) para metadatos y OPFS para las imágenes (con respaldo IndexedDB cuando OPFS no existe).
2. **Carpetas**: crear, filtrar, asignar documentos y eliminar (los documentos vuelven a "Sin carpeta").
3. **Búsqueda** por título y por texto reconocido (OCR).
4. **Papelera** con restaurar, eliminar definitivamente y vaciar.
5. **Detalle del documento**: visor de páginas, renombrar, mover de carpeta, exportar PDF multipágina y TXT.
6. **Guardar en biblioteca** desde el escáner, con el texto OCR cuando ya se reconoció.

## Piezas clave

| Archivo | Rol |
|---|---|
| `src/features/library/db.ts` | Esquema Dexie: documentos, páginas, carpetas, blobs |
| `src/features/library/storage.ts` | OPFS con respaldo IndexedDB para imágenes |
| `src/features/library/library.ts` | Repositorio: guardar, listar, buscar, papelera, carpetas |
| `src/features/library/LibraryScreen.tsx` | UI de biblioteca, detalle y exportaciones |
| `src/features/ocr/searchable-pdf.ts` | `buildMultipagePdf` para exportar documentos completos |

## Verificación ejecutada

- `npm run build`: correcto; PWA con 22 entradas precacheadas.
- `npm test`: 21 pruebas aprobadas (biblioteca incluida con `fake-indexeddb`).
- `npm run lint`: sin errores.
- `npm run e2e`: 5 pruebas Playwright aprobadas; la nueva escanea, guarda en la biblioteca, abre el documento y descarga su PDF.

## Notas técnicas

- Las imágenes se guardan en OPFS (`acroscanner/<documentId>/<pageId>.jpg`); Dexie guarda solo la clave. En jsdom (tests) se usa la tabla de blobs de Dexie.
- La búsqueda recorre los documentos por `updatedAt` y filtra en memoria; suficiente para miles de documentos, revisable si crece.
- El PDF de la biblioteca es multipágina A4: una página por imagen, con la capa de texto guardada del OCR.

## Límites de M3

- Un solo escaneo por documento (aún no se añaden páginas a un documento existente).
- Sin miniaturas persistidas: se generan al vuelo desde la imagen guardada.
- El APK no se ha probado en un dispositivo físico (no hay adb/equipo conectado).

## Siguiente: M4

Sincronización con servidor propio (Docker): API Fastify + SQLite + blobs, autenticación y sincronización incremental entre dispositivos.
