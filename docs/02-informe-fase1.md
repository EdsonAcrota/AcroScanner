# Informe Fase 1 — Análisis de Notebloc 6.0.4

**Muestra:** XAPK 6.0.4 (versionCode 90000604, 30-oct-2026), SHA-256 `357597…da872`; APK base `24be74…e7e3`. Firma v2/v3 autoconsistente (certificado SHA-256 `cbd2d2…5dd1b`). 6 DEX + split arm64 con OpenCV 3, libharu, PDFium, `libimageproc` y `libnms`. App Java/Kotlin; el grueso del código extra son SDK de anuncios y analítica.

**Captura.** `CameraActivity` usa Fotoapparat (Camera1/2) con flash, zoom, enfoque y modos single/multi; también importa imágenes de galería. No hay detección de bordes en vivo: se captura y luego se procesa.

**Bordes y perspectiva.** `PSDetectPageBorderTask` decodifica la imagen, la reduce a 640×640 y llama a `PSOpenCV.detectPageBorder` (JNI → OpenCV). Devuelve 8 floats con las 4 esquinas y hasta cuatro conjuntos de líneas de borde; se guardan en `process.info` (JSON) y el usuario puede ajustar el cuadrilátero. `PSTransformPageTask` aplica `perspectiveTransformRect` nativo y genera el JPEG enderezado (lado máximo 100.000 px). Los ajustes manuales y el modo “fit to image” también están soportados.

**Filtros.** `PSEnhanceType`: Original, Photo, Docs (nivel 1) y Notebloc (nivel 2); `PSColorType`: Color o B/N (escala de grises). `enhanceDocument` y `enhancePhoto` son JNI (`libimageproc` + OpenCV); Photo recibe blackPoint/whitePoint ajustables. La UI muestra esos cuatro presets y el selector Color/B/N.

**OCR.** ML Kit on-device (`TextRecognition.DEFAULT_OPTIONS`) sobre `result.jpg`. Agrupa líneas por posición, las ordena y guarda el texto en `page.c_ocr`; se usa para la búsqueda interna. El PDF exportado es **solo imagen**: no incrusta capa de texto. El texto se puede exportar aparte como TXT.

**PDF/JPG.** PDF multipágina con libharu (`com.draekko.libharu`), tamaño de papel, márgenes, orientación y compresión JPEG; visor con PDFium. Exportación JPG y TXT; la carpeta temporal de compartición caduca a los 60 minutos.

**Modelo de datos.** SQLite: `document_group`, `document` (las carpetas son filas con `i_is_directory` y `i_directory_id`), `page` (OCR, nota, markup, estado/trash, etags), `paper_size` y tablas `sync_*`. Por página: `.original/`, `process.info`, `result.jpg`, `thumbnail.jpg`, `markup.jpg`; backup propio `.nb-bak`.

**Sincronización.** Google Drive (Drive API): JSON por carpeta/documento/página y JPG en `NoteblocData/data` y `/image`, con MD5/etag, resolución de conflictos e historial. No es sincronización en tiempo real.

**Lectura para AcroScanner.** El pipeline es reproducible en web: OpenCV.js para bordes, perspectiva y filtros; OCR con Tesseract.js; PDF con pdf-lib (añadiendo capa de texto invisible, mejora sobre el original); biblioteca offline y sync propia. La app Android se obtiene empaquetando la misma PWA con Capacitor.

**Evidencia REA:** inventario base `ev_84fc4530…8ae82`; firma `ev_017b74c3…67ce`; split arm64 `ev_29232e22…17216`; paquete Android `ev_14b4931a…3cb64`; esquema SQLite `ev_0a6ed05c…8089`.
