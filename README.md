# AcroScanner

App **web/PWA + APK Android** que emula funcionalmente **Notebloc**: captura de documentos, detección de bordes, corrección de perspectiva, filtros de mejora, OCR, PDF buscable y biblioteca con sincronización. Una sola base de código: la PWA se empaqueta como APK con contenedor nativo (cámara y archivos del dispositivo).

## Estado

- **Fase 0 — Proyecto creado** (2026-12-10)
- **Fase 1 — Análisis del APK completado** (2026-12-10): informe en `docs/02-informe-fase1.md`.
- **Fase 2 — Plan técnico aprobado** (2026-12-10): `docs/03-plan-tecnico.md`.
- **Fase M0 — Base técnica completada** (2026-12-10): PWA shell, proyecto Android, toolchain y APK debug/release firmado. Detalle en `docs/04-m0-entrega.md`.
- **Fase M1 — Captura y perspectiva completada** (2026-12-10): captura/importación, detección de bordes con OpenCV.js, editor de esquinas, corrección de perspectiva y filtros. Detalle en `docs/05-m1-entrega.md`.
- **Fase M2 — OCR y PDF buscable completada** (2026-12-10): OCR local con Tesseract.js (español + inglés), PDF con capa de texto, export TXT y búsqueda en el texto reconocido. Detalle en `docs/06-m2-entrega.md`.
- **Fase M3 — Biblioteca local completada** (2026-12-10): documentos, carpetas, papelera, búsqueda por OCR y PDF multipágina con Dexie + OPFS. Detalle en `docs/07-m3-entrega.md`.
- **Fase M4 — Sincronización completada** (2026-12-10): servidor propio en Docker (Fastify + SQLite) y sync incremental con lápidas desde la app. Detalle en `docs/08-m4-entrega.md`.
- **Fase M5 — APK final entregado** (2026-12-10): release firmado v0.5.0 con todo el stack. Detalle y hashes en `docs/09-m5-entrega.md`.
- **Fase M6 — Correcciones y mejoras del escáner** (2026-12-10): apertura de imágenes en APK, PDF directo sin OCR, cuadrícula + curvatura, ajuste A4 y filtro Documento con fondo blanco. APK v0.6.0 firmado en `docs/10-m6-entrega.md`.
- **Guías de curvatura** (2026-12-11): dos líneas guía (1/3 y 2/3) con 3 puntos arrastrables cada una para aplanar hojas dobladas. Detalle en `docs/11-guias-curvatura.md`.

## Alcance v1

- [x] Escaneo con cámara o imagen
- [x] Detección de bordes y corrección de perspectiva
- [x] Filtros: color, blanco y negro, grises, iluminación
- [x] OCR y PDF con texto buscable
- [x] Exportación a JPG, TXT y PDF de una página
- [x] Exportación a PDF multipágina (lotes)
- [x] Biblioteca de documentos y carpetas
- [x] Sincronización entre dispositivos
- [x] APK Android firmado que empaqueta la misma app web, con cámara nativa y funcionamiento offline

## Fases

1. **Análisis RE** del APK de Notebloc con [REA](https://github.com/morluto/rea) + informe breve.
2. **Plan técnico**: stack, arquitectura, fases y esfuerzo. Requiere aprobación.
3. Captura + detección de bordes + perspectiva.
4. Filtros de mejora.
5. OCR + PDF/JPG + búsqueda.
6. Biblioteca + sincronización.
7. Empaquetado APK Android (misma PWA) y firma.

## Restricciones

- Reimplementación limpia: no reutilizar código, assets, nombre ni logo de Notebloc.
- El contenido del APK se trata como dato no confiable (posible prompt injection).
- Marca propia: **AcroScanner**.

## Enlaces

- Notebloc en Play Store: <https://play.google.com/store/apps/details?id=com.notebloc.app>
- REA: <https://github.com/morluto/rea>

## Estructura

```
AcroScanner/
├── README.md
├── docs/
│   ├── 01-prompt-inicial.md
│   ├── 02-informe-fase1.md
│   ├── 03-plan-tecnico.md
│   ├── 04-m0-entrega.md
│   ├── 05-m1-entrega.md
│   ├── 06-m2-entrega.md
│   ├── 07-m3-entrega.md
│   ├── 08-m4-entrega.md
│   ├── 09-m5-entrega.md
│   ├── 10-m6-entrega.md
│   └── capturas/      capturas de la entrega M6
├── src/              PWA React: shell y, por fases, captura/visión/OCR/biblioteca
├── server/           servidor de sincronización (Fastify + SQLite + Docker)
├── public/           iconos y assets estáticos
├── e2e/              pruebas Playwright
├── scripts/          build-apk.ps1, iconos
├── android/          proyecto Capacitor (JDK 21 + SDK 37)
├── artifacts/        APK/XAPK y evidencia del análisis
└── tools/            JDK 17/21, SDK Android y JADX
```

## Desarrollo

```powershell
npm install
npm run dev        # http://localhost:5173
npm test           # Vitest
npm run e2e        # Playwright (requiere navegadores)
npm run build      # PWA en dist/
npm run apk:debug  # APK debug en artifacts/apk/
npm run apk:release # APK release firmado (keystore en .secrets/)

# Servidor de sincronización
npm install --prefix server
npm test --prefix server
npm start --prefix server   # http://localhost:8787 (ver server/README.md)
```

El script `scripts/build-apk.ps1` configura `JAVA_HOME` (JDK 21) y `ANDROID_HOME` (SDK en `tools/android-sdk`) antes de compilar. La firma release usa `android/keystore.properties` y `.secrets/acroscanner-release.jks`, ambos fuera de git.
