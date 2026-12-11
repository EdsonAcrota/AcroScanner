# Servidor de sincronización de AcroScanner

API mínima de sincronización entre dispositivos: Fastify + SQLite (nativo de Node) + imágenes en la misma base.

## Arranque local

```powershell
cd server
npm install
$env:ACROSCANNER_TOKEN = "elige-un-token-largo"
npm start
# http://localhost:8787/api/health
```

Variables:

| Variable | Default | Descripción |
|---|---|---|
| `PORT` | `8787` | Puerto HTTP |
| `HOST` | `0.0.0.0` | Interfaz |
| `ACROSCANNER_TOKEN` | vacío | Token Bearer exigido por `/api/sync` (vacío = sin auth, solo para desarrollo) |
| `ACROSCANNER_DB` | `data/acroscanner.sqlite` | Ruta de la base SQLite |

## API

- `GET /api/health` → `{ ok: true }`
- `POST /api/sync` con `Authorization: Bearer <token>`:

```json
{
  "since": 0,
  "documents": [
    {
      "id": "doc-1",
      "title": "Acta",
      "folderId": null,
      "createdAt": 1000,
      "updatedAt": 1000,
      "deletedAt": null,
      "ocrText": "Hola mundo",
      "pages": [
        {
          "id": "page-1",
          "order": 0,
          "width": 800,
          "height": 1000,
          "ocrText": "Hola mundo",
          "ocrWords": [],
          "mime": "image/jpeg",
          "image": "<base64>"
        }
      ]
    }
  ],
  "tombstones": [{ "id": "doc-2" }]
}
```

Respuesta:

```json
{
  "serverTime": 1765000000000,
  "documents": [],
  "deletedDocuments": [{ "id": "doc-2", "deletedAt": 1765000000000 }]
}
```

- Resolución de conflictos: gana el `updatedAt` más reciente del cliente.
- El cursor de descarga (`since`) usa la marca del servidor, no el reloj del dispositivo.

## Docker

```powershell
docker compose up -d --build
```

El token se define en `.env` (ver `.env.example`); la base persiste en el volumen `acroscanner-data`.

## Pruebas

```powershell
cd server
npm test
```
