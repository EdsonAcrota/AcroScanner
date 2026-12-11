# Entrega M5 — APK final

**Fecha:** 2026-12-10

## Entregado

1. **APK release firmado** con todo el stack: captura, OpenCV.js, OCR, biblioteca y sincronización.
2. **PWA de producción** (`dist/`) con service worker, precache y caché en runtime de OpenCV/OCR.
3. Documentación completa: análisis, plan, entregas M0–M5 y manual del servidor de sync.

## Artefacto final

| Campo | Valor |
|---|---|
| APK | `artifacts/apk/AcroScanner-release-app-release.apk` |
| Paquete | `com.acroscanner.app` |
| Versión | `0.5.0` (versionCode 5) |
| Tamaño | 19,2 MB |
| SDK | minSdk 26 · target/compile 37 |
| Firma | APK Signature Scheme v2 + v3 |
| Certificado | `CN=AcroScanner, OU=Mobile, O=AcroScanner, L=Lima, ST=Lima, C=PE` |
| SHA-256 del certificado | `e121555feafa5f202bfccd5586a58d21f2133ebcbc36c09ef557e353349111aa` |
| SHA-256 del APK | `18b819908af947f3632be26656d28d126d305f6054bae95288a21dd09826ebd3` |
| zipalign | Verificación correcta |

El APK incluye OpenCV.js (10,4 MB), worker y núcleos WASM de Tesseract, idiomas español/inglés (8,2 MB) y el service worker de la PWA.

## Verificación ejecutada

- `npm run build`: PWA de producción correcta.
- `npm test`: 24 pruebas aprobadas.
- `npm test --prefix server`: 6 pruebas aprobadas.
- `npm run lint`: sin errores.
- `npm run e2e`: 5 pruebas Playwright aprobadas (portada, escáner, OCR real, JPG y biblioteca con PDF).
- `apksigner verify`, `zipalign -c` y `aapt2 dump badging`: correctos.

## QA y límites conocidos

- No se instaló en un dispositivo físico ni emulador (no hay adb/equipo conectado en este entorno). La validación del APK es de compilación, firma y contenido.
- La cámara nativa de Capacitor está integrada pero no se pudo probar en hardware.
- La sincronización se probó con el servidor en Node; la imagen Docker no se construyó (Docker no está instalado en esta máquina).
- Un documento por escaneo; sin lotes multipágina al escanear (el PDF de la biblioteca sí es multipágina).
- `npm audit` reporta vulnerabilidades de herramientas de build (workbox/vite-plugin-pwa); no se aplicó `--force` porque degrada la PWA.

## Instalación del APK

```powershell
adb install -r artifacts/apk/AcroScanner-release-app-release.apk
```

> Guarda `.secrets/acroscanner-release.jks` y su contraseña: son necesarios para publicar actualizaciones firmadas del APK.

## Servidor de sync

Instrucciones en `server/README.md` (Docker o `npm start`).
