# Entrega M0 — Base técnica

**Fecha:** 2026-12-10

## Entregado

1. **PWA AcroScanner** (React 19 + TypeScript + Vite 8 + Tailwind 4) con shell de producto, manifiesto, service worker e iconos propios.
2. **Proyecto Android Capacitor 9** (`com.acroscanner.app`), minSdk 26, target/compileSdk 37, iconos y splash de AcroScanner.
3. **Toolchain Android portable** en `tools/`: JDK 21 Temurin, SDK 37, platform-tools, build-tools.
4. **Firma release**: keystore en `.secrets/acroscanner-release.jks`; credenciales en `android/keystore.properties` (ambos fuera de git).
5. **Scripts**: `scripts/build-apk.ps1`, `scripts/make-icons.mjs`, `scripts/make-android-assets.mjs`.

## Artefactos

| Artefacto | Ruta | SHA-256 |
|---|---|---|
| APK release firmado | `artifacts/apk/AcroScanner-release-app-release.apk` | `09bd7479b7b5fa233095446ea0faeb04b0164fba4fbc6d7372c2c2a9b80c43a2` |
| APK debug | `artifacts/apk/AcroScanner-debug-app-debug.apk` | `cc056fdf5b5aeef3bf22ce5c00390cfefaf6eeb66568b7bd47c9c36a2d1a88b3` |

- Paquete: `com.acroscanner.app`, versión `0.1.0` (versionCode 1).
- Firma release: APK Signature Scheme v2 y v3; `zipalign` correcto.
- Certificado release SHA-256: `e121555feafa5f202bfccd5586a58d21f2133ebcbc36c09ef557e353349111aa`.
- Tamaño del release: 3,3 MB.

> Guarda el keystore y su contraseña: sin ellos no se pueden publicar actualizaciones del APK.

## Toolchain

| Componente | Versión / ruta |
|---|---|
| Node / npm | 24.22.1 / 11.x |
| JDK Gradle | Temurin 21.0.13.1+2 (`tools/jdk21/`) |
| JDK sdkmanager/JADX | Temurin 17.0.18+8 (`tools/jdk17/`) |
| Android SDK | `tools/android-sdk/` (platform 37.0, build-tools 37.0.0 y 36.0.0, platform-tools 37.0.3) |
| Gradle / AGP | 9.8.2 / 9.4.1 |

## Verificación ejecutada

- `npm run build`: PWA con 14 entradas precacheadas (~281 KiB).
- `npm test`: 2 pruebas Vitest aprobadas.
- `npm run lint`: sin errores.
- `npm run e2e`: 1 prueba Playwright aprobada.
- `gradlew assembleDebug` y `assembleRelease`: correctos.
- `apksigner verify` y `zipalign -c`: correctos.

## Límites de M0

- La UI es un shell informativo; la cámara sigue deshabilitada.
- No hay captura, visión, OCR, biblioteca ni sync todavía.
- El APK no se ha instalado en un dispositivo físico (no hay adb/equipo conectado); la verificación es de build y firma.

## Siguiente: M1

Captura/importación, detección de bordes y editor de esquinas, corrección de perspectiva, filtros Original/Photo/Docs/Notebloc, guardado de original y resultado. La cámara nativa de Capacitor se activa en esta fase.
