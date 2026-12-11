# Entrega M4 — Sincronización con servidor propio

**Fecha:** 2026-12-10

## Entregado

1. **Servidor de sync propio** (`server/`): Fastify 5 + SQLite nativo de Node, imágenes incluidas en la base, token Bearer y API de sincronización incremental.
2. **Docker**: `Dockerfile` + `docker-compose.yml` con volumen persistente y token por `.env`.
3. **Cliente de sync** en la app: conecta la biblioteca con el servidor, sube cambios locales, descarga los del servidor y propaga borrados definitivos mediante lápidas.
4. **Panel de sincronización** en la biblioteca: URL + token, estado, última marca y resultado del último envío.
5. **Resolución de conflictos** por último cambio gana (`updatedAt`), con cursor basado en la marca del servidor (no en el reloj del dispositivo).

## Piezas clave

| Archivo | Rol |
|---|---|
| `server/src/app.mjs` | Servidor Fastify, auth por token y CORS |
| `server/src/sync.mjs` | Lógica de sync: subidas, lápidas, delta de descarga |
| `server/src/db.mjs` | Esquema SQLite y consultas |
| `server/Dockerfile`, `server/docker-compose.yml` | Despliegue en Docker |
| `src/features/sync/sync.ts` | Cliente: payload, aplicación de cambios y cursor |
| `src/features/sync/SyncPanel.tsx` | Ajustes y ejecución desde la biblioteca |
| `src/features/library/db.ts` | Migración v2 con tabla de lápidas |

## Contrato del API

`POST /api/sync` con `Authorization: Bearer <token>`:

- Petición: `{ since, documents: [...], tombstones: [{ id }] }`
- Respuesta: `{ serverTime, documents: [...], deletedDocuments: [...] }`

Detalle completo en `server/README.md`.

## Verificación ejecutada

- `npm run build`: correcto.
- `npm test`: 24 pruebas aprobadas, incluida la integración cliente ↔ servidor (subida, descarga en un “segundo dispositivo”, borrado definitivo y token incorrecto).
- `npm test --prefix server`: 6 pruebas aprobadas del API (auth, ida y vuelta, conflictos, lápidas y validación).
- `npm run lint`: sin errores.

## Notas técnicas

- Node 24 incluye `node:sqlite`, así que el servidor no tiene dependencias nativas que compilar en Windows.
- Las imágenes viajan en base64 dentro del JSON del sync (límite de 64 MB por petición); simple y suficiente para v1.
- El servidor sella cada cambio con su propio reloj (`server_updated_at`) para el cursor; el `updatedAt` del cliente solo decide conflictos.
- El borrado definitivo crea una lápida local que se purga cuando el servidor la confirma.

## Límites de M4

- Sin compresión ni subida por partes: documentos con muchas fotos pesan.
- Sin usuarios múltiples: un token compartido por instalación.
- Sin edición de páginas ni resolución fina de conflictos por página (last-write-wins por documento).
- El APK no se ha probado en un dispositivo físico (no hay adb/equipo conectado).

## Siguiente: M5

APK final: release firmado con todo el stack, PWA offline verificada, QA y documentación de instalación.
