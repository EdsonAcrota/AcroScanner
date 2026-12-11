# Entrega M6 — Correcciones del APK y mejoras del escáner

Fecha: 2026-12-10  
Versión: `0.6.0` (versionCode 6)  
Paquete: `com.acroscanner.app`

## Resumen

Se cerraron las cuatro observaciones del usuario:

1. Abrir imágenes en el APK ya no depende del decodificador del WebView: cámara y galería usan el selector nativo, que entrega siempre un JPEG.
2. El resultado del escáner tiene un botón **Guardar PDF** que genera el PDF al instante, sin cargar Tesseract.
3. El editor de esquinas incorpora una cuadrícula de guía (2 líneas por eje, ocultable) y un punto de curvatura arrastrable para páginas combadas.
4. El acabado incluye **Ajustar a A4** a 2480 × 3508 px (300 ppp), con márgenes blancos o recorte, sin deformar la imagen.

Además se corrigió el preset **Documento**, que dejaba el papel gris y halos blancos alrededor del texto.

## 1. APK: «The source image could not be decoded.»

### Causa raíz

En Android, el botón **Importar imagen** abría un `<input type="file">` del WebView y pasaba el `File` crudo al worker de visión. El worker decodificaba con:

```ts
createImageBitmap(blob, { imageOrientation: "from-image" })
```

Ese único intento falla en el WebView con fotos HEIC/HEIF, archivos del proveedor de galería o blobs sin MIME fiable, y el error se mostraba como *«The source image could not be decoded.»* No había reintento ni una ruta alterna de decodificación.

Archivos implicados antes del arreglo:

- `src/features/scanner/ScannerScreen.tsx`: entregaba el archivo del selector directamente.
- `src/workers/cv.worker.ts`: `handleLoad` usaba `createImageBitmap` sin respaldo.

### Arreglo

- **Galería y cámara nativas** (`@capacitor/camera`): se pide `CameraResultType.DataUrl`; el plugin de Android decodifica el original con `BitmapFactory` y devuelve un JPEG orientado. La galería nativa se usa en el APK; la web conserva el selector de archivos.
- **`prepareImageBlob`** (`src/lib/image-file.ts`): en Android normaliza a JPEG cualquier imagen que no sea ya JPEG (máximo 4096 px, fondo blanco) usando `<img>` + lienzo; en web conserva el original si `createImageBitmap` puede abrirlo y, si no, aplica el mismo respaldo.
- **Worker** (`src/workers/cv.worker.ts`): reintenta `createImageBitmap` sin opciones y devuelve un mensaje en español si tampoco puede.
- **Validación** (`validateImageFile`): acepta archivos sin MIME si la extensión es de imagen.

### Verificación

- Pruebas unitarias de `prepareImageBlob`: conserva JPEG decodificable, normaliza HEIC cuando falla el decodificador y explica el fallo cuando ningún decodificador abre el archivo.
- Flujo web importar → esquinas → enderezar → guardar cubierto por Playwright.
- **Pendiente de dispositivo físico**: no hay adb/emulador en este equipo. Pasos manuales al final.

## 2. PDF directo, sin OCR

En **Elige el acabado** hay dos botones: **Guardar PDF** y **Guardar JPG**.

- `handleSavePdf` exporta la imagen final y llama a `buildSearchablePdf(image, null, título)`, que solo importa `pdf-lib` bajo demanda.
- No se importa `tesseract.js` ni se descargan `worker.min.js`, `core/` o `lang/`.
- Se conserva el PDF A4 y el PDF buscable con OCR existente.

Verificación:

- Prueba unitaria: PDF directo válido en menos de 2 s.
- E2E: descarga un PDF válido y comprueba que no hubo ninguna petición a los recursos de Tesseract.

## 3. Cuadrícula y curvatura

- `CornerEditor` dibuja **dos líneas verticales y dos horizontales** (tercios), con casilla **Cuadrícula guía** para mostrarla u ocultarla.
- Un **punto central de curvatura** se arrastra con ratón/táctil; también responde a las flechas del teclado (rol `slider`). Hay un control de rango equivalente en el panel, con botón **Quitar**.
- El desplazamiento es sinusoidal por columna: los bordes quedan fijos y el centro se mueve hasta ±25 % de la altura.
- El lienzo se amplía verticalmente lo justo para que la curvatura no recorte el documento; los huecos se rellenan de blanco (papel), no repitiendo el borde.
- `warp(quad, curve)` aplica el remapeo después de la corrección de perspectiva. Para no agotar la memoria del WebView, el remapeo se hace por franjas verticales de 512 px.
- Con `curve = 0` la función retorna la imagen original sin tocarla: el resultado es idéntico al de M5.

Verificación:

- Pruebas de `clampCurve`, `curveOffset` y `curveHandleY`.
- E2E: cuadrícula visible con 4 líneas, se oculta, el punto de curvatura llega a 10 % y el flujo sigue hasta el PDF/JPG.

## 4. Ajustar a A4

- Tamaño objetivo: **2480 × 3508 px** (A4 a 300 ppp).
- Dos modos, sin estirar nunca la imagen:
  - **Márgenes blancos**: ajusta la imagen completa y centra el sobrante.
  - **Recortar bordes**: escala para cubrir el A4 y recorta el excedente.
- La opción se mantiene durante el documento actual y el JPG guardado en la biblioteca ya queda en A4; el PDF de biblioteca sigue siendo A4.
- El badge del acabado muestra `2480 × 3508 px · A4` cuando está activo.

Verificación:

- Pruebas de `fitInside` y `coverInside` (proporción, centrado y recorte).
- E2E: activa A4, descarga el JPG y `sharp` confirma 2480 × 3508 px.

## 5. Calidad del filtro Documento

Al revisar las capturas se vio que el preset **Documento** dejaba el papel gris y un halo blanco alrededor del texto. La causa era `CLAHE` sobre una superficie casi uniforme: amplificaba el ruido del JPEG y el gradiente del fondo. Se retiró `CLAHE` de ese preset; `flattenBackground` + `levels` dejan ahora el papel blanco, el texto nítido y conservan el color. El resultado se comprobó con el JPG exportado.

## Capturas

| Esquinas | Curvatura | Acabado A4 |
| --- | --- | --- |
| ![Cuadrícula y punto de curvatura](capturas/m6-esquinas.png) | ![Punto de curvatura al 12 %](capturas/m6-curvatura.png) | ![Acabado con Ajustar a A4](capturas/m6-acabado.png) |

## Pruebas y compilación

| Comprobación | Resultado |
| --- | --- |
| `npm run build` | OK |
| `npm test` | 46 pruebas en 8 archivos, todas en verde |
| `npm run lint` | Sin avisos |
| `npm run e2e` | 6 pruebas Playwright, todas en verde |
| Servidor de sync | 6 pruebas (sin cambios en M6) |

## APK release

- Archivo: `artifacts/apk/AcroScanner-release-app-release.apk`
- Tamaño: 20 105 796 bytes (19,17 MiB)
- SHA-256: `38068815e09daeafa3470fb0c7fcdeca392a7c335051e0ef1dbd8f4a492178a4`
- `apksigner`: v2 y v3, certificado `CN=AcroScanner` (RSA 4096)
- `zipalign -c -v 4`: correcto
- `aapt2`: `versionCode=6`, `versionName=0.6.0`, `minSdk=26`, `targetSdk=37`
- Gradle se ejecuta con `--no-daemon`; si Windows bloquea `packageRelease`, el script detiene Gradle, limpia la carpeta incremental y reintenta una vez.

## Verificación manual pendiente en dispositivo

1. Instalar el APK release.
2. **Escanear documento → Importar imagen**: elegir una foto de la galería (incluida HEIC) y confirmar que aparece el editor de esquinas sin error.
3. **Tomar foto**: capturar y confirmar el mismo flujo.
4. En esquinas: mostrar/ocultar la cuadrícula, arrastrar el punto central con curvatura ±10 %, enderezar y comprobar que las líneas de texto se ven rectas.
5. En acabado: **Guardar PDF** sin esperar OCR; comprobar que el PDF se abre y pesa lo esperado.
6. Activar **Ajustar a A4** y guardar JPG; comprobar dimensiones 2480 × 3508 y que la imagen no está estirada.
7. Repetir en web (`iniciar-web.bat`) para confirmar paridad.

## Archivos principales tocados

- `src/lib/image-file.ts`, `src/lib/image-file.test.ts`
- `src/workers/cv.worker.ts`
- `src/features/scanner/ScannerScreen.tsx`
- `src/features/scanner/CaptureStep.tsx`
- `src/features/scanner/CornerEditor.tsx`
- `src/features/scanner/FilterStep.tsx`
- `src/features/scanner/useCvWorker.ts`
- `src/vision/curve.ts`, `src/vision/curve.test.ts`
- `src/vision/paper.ts`, `src/vision/paper.test.ts`
- `src/vision/types.ts`
- `src/features/ocr/searchable-pdf.test.ts`
- `e2e/scanner.spec.ts`
- `scripts/build-apk.ps1`
- `android/app/build.gradle`, `package.json`, `package-lock.json`

## Criterios de terminado

- [x] Abrir imagen en APK: ruta nativa JPEG + normalización + respaldo del worker.
- [x] PDF directo sin OCR en web y APK.
- [x] Cuadrícula con 2 líneas por eje, ocultable.
- [x] Punto de curvatura utilizable con ratón, táctil y teclado.
- [x] Curvatura 0 conserva el comportamiento anterior.
- [x] A4 2480 × 3508 sin deformar, con márgenes o recorte.
- [x] Filtro Documento con papel blanco y sin halos alrededor del texto.
- [x] Build, tests, lint y e2e en verde.
- [x] APK release firmado y verificado.
- [ ] Prueba en dispositivo físico (no disponible en este equipo).
