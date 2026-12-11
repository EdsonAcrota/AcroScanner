# AcroScanner

App **web/PWA + APK Android** para escanear documentos: captura de documentos, detección de bordes, corrección de perspectiva, filtros de mejora, OCR, PDF buscable y biblioteca con sincronización. Una sola base de código: la PWA se empaqueta como APK con contenedor nativo (cámara y archivos del dispositivo).

## Estado

- **Fase 0 — Proyecto creado** (2026-12-10)
- **Plan técnico aprobado** (2026-12-10): `docs/03-plan-tecnico.md`.
- **Fase M0 — Base técnica completada** (2026-12-10): PWA shell, proyecto Android, toolchain y APK debug/release firmado. Detalle en `docs/04-m0-entrega.md`.
- **Fase M1 — Captura y perspectiva completada** (2026-12-10): captura/importación, detección de bordes con OpenCV.js, editor de esquinas, corrección de perspectiva y filtros. Detalle en `docs/05-m1-entrega.md`.
- **Fase M2 — OCR y PDF buscable completada** (2026-12-10): OCR local con Tesseract.js (español + inglés), PDF con capa de texto, export TXT y búsqueda en el texto reconocido. Detalle en `docs/06-m2-entrega.md`.
- **Fase M3 — Biblioteca local completada** (2026-12-10): documentos, carpetas, papelera, búsqueda por OCR y PDF multipágina con Dexie + OPFS. Detalle en `docs/07-m3-entrega.md`.
- **Fase M4 — Sincronización completada** (2026-12-10): servidor propio en Docker (Fastify + SQLite) y sync incremental con lápidas desde la app. Detalle en `docs/08-m4-entrega.md`.
- **Fase M5 — APK final entregado** (2026-12-10): release firmado v0.5.0 con todo el stack. Detalle y hashes en `docs/09-m5-entrega.md`.
- **Fase M6 — Correcciones y mejoras del escáner** (2026-12-10): apertura de imágenes en APK, PDF directo sin OCR, cuadrícula + curvatura, ajuste A4 y filtro Documento con fondo blanco. APK v0.6.0 firmado en `docs/10-m6-entrega.md`.
- **Guías de curvatura** (2026-12-11): dos líneas guía (1/3 y 2/3) con 3 puntos arrastrables cada una para aplanar hojas dobladas. Detalle en `docs/11-guias-curvatura.md`.
- **Bordes curvos, guías opcionales y giro** (2026-12-11): un punto de curvatura en cada lado del marco, líneas guía que el usuario agrega o quita (ninguna por defecto) y botones para girar la imagen 90° antes de ajustar las esquinas. Detalle en `docs/12-bordes-guias-giro.md`.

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

1. **Plan técnico**: stack, arquitectura, fases y esfuerzo. Requiere aprobación.
2. Captura + detección de bordes + perspectiva.
3. Filtros de mejora.
4. OCR + PDF/JPG + búsqueda.
5. Biblioteca + sincronización.
6. Empaquetado APK Android (misma PWA) y firma.

## Restricciones

- Código, assets, nombre y logo propios.
- Marca propia: **AcroScanner**.

## Estructura

```
AcroScanner/
├── README.md
├── docs/
│   ├── 01-prompt-inicial.md
│   ├── 03-plan-tecnico.md
│   ├── 04-m0-entrega.md
│   ├── 05-m1-entrega.md
│   ├── 06-m2-entrega.md
│   ├── 07-m3-entrega.md
│   ├── 08-m4-entrega.md
│   ├── 09-m5-entrega.md
│   ├── 10-m6-entrega.md
│   ├── 11-guias-curvatura.md
│   ├── 12-bordes-guias-giro.md
│   └── capturas/      capturas de las entregas
├── src/              PWA React: shell y, por fases, captura/visión/OCR/biblioteca
├── server/           servidor de sincronización (Fastify + SQLite + Docker)
├── public/           iconos y assets estáticos
├── e2e/              pruebas Playwright
├── scripts/          build-apk.ps1, iconos
├── android/          proyecto Capacitor (JDK 21 + SDK 37)
├── artifacts/        APK generados
└── tools/            JDK 17/21 y SDK Android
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

## Publicar en GitHub Pages

El workflow `.github/workflows/pages.yml` compila la app y la publica en
`https://edsonacrota.github.io/AcroScanner/` cada vez que cambia `main`.

1. En GitHub: **Settings → Pages → Build and deployment → Source = "GitHub Actions"** (una sola vez).
2. Unir el PR a `main` (o ejecutar el workflow a mano en la pestaña **Actions**).

Para probar en local la versión de Pages:

```powershell
$env:BASE_PATH="/AcroScanner/"; npm run build; npx vite preview
# abrir http://localhost:4173/AcroScanner/
```

OpenCV, el OCR y el worker usan rutas relativas a esa carpeta, así que la app
funciona igual en la raíz (local/Android) que en `/AcroScanner/`.
