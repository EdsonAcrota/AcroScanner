# Plan técnico — AcroScanner (web + APK)

> **Aprobado 2026-12-10.** Sync con servidor propio (Docker), OCR con Tesseract.js en web y APK, y APK release firmado con keystore local. Application ID: `com.acroscanner.app`.

## 1. Entregables

1. **PWA** instalable y offline (React + TypeScript + Vite) que funciona en navegador de escritorio y móvil.
2. **APK Android** firmado que empaqueta el mismo build web con Capacitor y añade cámara, archivos y compartir nativos.
3. **Servidor de sincronización** autohospedado (Docker) para sincronizar entre dispositivos.
4. **Pruebas** unitarias y e2e, documentación de uso y scripts de build.

Una sola base de código: `app/` se compila a `dist/`; la web se sirve como PWA y el APK carga ese mismo `dist/` dentro de un WebView.

## 2. Stack

| Área | Elección | Motivo |
|---|---|---|
| UI | React 19 + TypeScript + Vite + Tailwind CSS 4 + Radix | Rápido, accesible, sin dependencia de UI pesada |
| Estado | Zustand | Estado de editor y sesión simple |
| Datos | Dexie (IndexedDB) | Metadatos, colas y búsqueda; offline-first |
| Imágenes | OPFS + fallback IndexedDB | Originales/resultados grandes sin inflar la BD |
| Visión | OpenCV.js 4.x en Web Worker | Bordes, perspectiva, filtros y umbralizado |
| OCR | Tesseract.js 6 (`spa` + `eng`) en Worker | Offline, multiplataforma, sin Play Services |
| PDF | pdf-lib + capa de texto invisible | PDF multipágina y buscable real |
| PWA | vite-plugin-pwa / Workbox | Precache de app, wasm y traineddata |
| APK | Capacitor + Android SDK 36 + JDK 17 | Reutiliza el build web; plugins nativos |
| Sync | Fastify + SQLite + blobs por SHA-256; Docker | Autocontenido, testeable, sin cuentas externas |
| Pruebas | Vitest + Playwright + ESLint/Prettier | Unidad, e2e y calidad |

## 3. Arquitectura

```text
AcroScanner/
├─ src/
│  ├─ capture/        cámara, importación, orientación EXIF
│  ├─ vision/         detección, cuadrilátero, warp, filtros
│  ├─ ocr/            tesseract, agrupado de líneas, índice
│  ├─ pdf/            PDF buscable, JPG, TXT
│  ├─ storage/        Dexie, OPFS, repositorios, backup
│  ├─ sync/           cliente, outbox, resolución de conflictos
│  ├─ features/       editor, biblioteca, ajustes, share
│  ├─ workers/        cv.worker.ts, ocr.worker.ts
│  └─ ui/             componentes y diseño AcroScanner
├─ server/            API de sync + Dockerfile
├─ android/           proyecto Capacitor (generado)
├─ e2e/               Playwright
├─ scripts/           build-apk.ps1, dev, seed
└─ docs/
```

**Flujo de escaneo:** captura/importación → original a OPFS → detección en worker (640 px, Canny + contornos + `approxPolyDP`, fallback `minAreaRect`) → editor de 4 esquinas → warp con `getPerspectiveTransform` y tamaño según lados → vista previa de filtros → guardar `result.jpg` + `thumbnail.jpg` + `process.info` → OCR → índice de búsqueda → exportar.

**Filtros v1:** Original, Photo (niveles con black/white point), Docs (CLAHE + normalización de fondo), Notebloc (umbral adaptativo más agresivo); selector Color / B-N. Todo determinista y con parámetros persistidos por página.

**PDF:** tamaños A4/Letter/A3/A5/Legal, orientación, márgenes y modo ajustar/rellenar. Se incrusta el JPEG y, si hay OCR, una capa de texto invisible escalada por línea/palabra para que el PDF sea buscable (mejora sobre Notebloc, que exporta solo imagen).

## 4. Modelo de datos

- `folders`: id, name, parentId, createdAt, updatedAt, deletedAt, rev.
- `documents`: id, title, folderId, paperSize, orientation, margins, contentMode, createdAt, updatedAt, deletedAt, rev.
- `pages`: id, documentId, index, ocrText, ocrLines, note, markup, quality, processInfo, createdAt, updatedAt, deletedAt, rev.
- `settings`: clave/valor.
- `outbox` y `syncState`: cola de cambios y cursor remoto.
- Blobs en OPFS con nombre `sha256` (original, result, thumbnail, markup), deduplicados.

## 5. Sincronización

- Autenticación email/contraseña (hash Argon2) + JWT; un usuario, varios dispositivos.
- `GET /api/sync/pull?since=cursor`: cambios y tombstones desde el cursor.
- `POST /api/sync/push`: lote de entidades con `rev` base; devuelve conflictos.
- `PUT/GET /api/blobs/:sha256`: contenido direccionable, deduplicado.
- Conflicto: last-write-wins por `updatedAt`; si ambas partes editaron la misma página, se crea una copia “conflicto” en vez de perder datos.
- Cliente: cola offline, sync manual y automática al recuperar conexión; estado por dispositivo.
- Docker Compose con volumen para SQLite y blobs; despliegue en LAN o VPS.

## 6. APK Android

- Capacitor envuelve `dist/`; plugins: Camera, Filesystem, Share, StatusBar, SplashScreen.
- Cámara nativa para captura; en web se usa `<input type="file" capture>` como fallback.
- Exportaciones a `Documents/AcroScanner` y hoja de compartir del sistema.
- Firma: se genera un keystore local en `.secrets/` (gitignored); se produce `debug` para pruebas y `release` firmado.
- Toolchain: JDK 17 (ya disponible) + Android cmdline-tools + platform/build-tools 36 + Gradle wrapper. Requiere descarga única (~1–1,5 GB).
- Script `scripts/build-apk.ps1`: build web → `cap sync` → `gradlew assembleRelease` → copia el APK a `artifacts/apk/`.

## 7. Fases y aceptación

| Fase | Entrega | Aceptación |
|---|---|---|
| M0 | Scaffold, PWA base, toolchain Android, APK vacío instalable | `npm run build`, tests pasan, APK abre |
| M1 | Captura/importación, detección, editor de esquinas, warp, filtros | Foto torcida → PDF/JPEG enderezado; e2e con tolerancia de esquinas |
| M2 | OCR, búsqueda, PDF buscable, JPG/TXT | PDF con texto extraíble; búsqueda encuentra OCR |
| M3 | Biblioteca: carpetas, documentos, páginas, reordenar, papelera, backup | CRUD completo + restaurar + backup importable |
| M4 | Servidor y cliente de sync | Dos contextos sincronizan; conflicto no pierde datos |
| M5 | PWA offline, APK release firmado, docs y QA final | Instala en Android, funciona sin red; Lighthouse PWA OK |

## 8. Pruebas y rendimiento

- Unitarias: orden de esquinas, cálculo de aspecto, filtros (golden images), construcción de PDF, merge de sync.
- E2E: fixture de hoja inclinada; detectar → ajustar → filtrar → OCR → PDF; verificar texto con pdf.js; recarga offline; CRUD; sync entre dos contextos.
- Objetivos: detección < 1,5 s escritorio y < 3 s móvil para 12 MP; memoria < 300 MB; primer arranque offline tras cachear.

## 9. Riesgos

| Riesgo | Mitigación |
|---|---|
| OpenCV.js pesa ~8–10 MB | Carga diferida, worker, caché PWA, downscale |
| OCR inferior a ML Kit | Preprocesado, `spa`+`eng`, permitir reintentar; adaptador para ML Kit nativo en el APK más adelante |
| WebView Android con poca memoria | Procesar en worker, límites de resolución, liberar bitmaps |
| Descarga/compilación Android | Instalar toolchain en M0 y generar APK desde la primera fase |
| Conflictos de sync | LWW + copia de conflicto + tombstones + tests |

## 10. Esfuerzo estimado

M0 10%, M1 25%, M2 20%, M3 15%, M4 20%, M5 10%. Equivale a unas 8–10 jornadas de trabajo asistido, con entregas verificables al final de cada fase.

## 11. Decisiones para aprobar

1. **Sync**: servidor propio (recomendado) o Supabase gestionado.
2. **OCR**: Tesseract.js en web y APK (recomendado v1) o Tesseract en web + ML Kit nativo en APK.
3. **Firma APK**: generar keystore local y firmar release (recomendado) o dejar solo APK debug.
4. **Application ID**: `com.acroscanner.app`.
