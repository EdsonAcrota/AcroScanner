import { getDb, type LibraryDocument, type LibraryPage } from "../library/db";
import { deleteBlob, readBlob, writeBlob } from "../library/storage";

export interface SyncSettings {
  serverUrl: string;
  token: string;
}

export interface SyncStats {
  uploaded: number;
  downloaded: number;
  deleted: number;
  serverTime: number;
}

interface RemotePage {
  id: string;
  order: number;
  width: number;
  height: number;
  ocrText: string;
  ocrWords?: LibraryPage["ocrWords"];
  mime: string;
  image: string;
}

interface RemoteDocument {
  id: string;
  title: string;
  folderId: string | null;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  ocrText: string;
  pages: RemotePage[];
}

interface SyncResponse {
  serverTime: number;
  documents: RemoteDocument[];
  deletedDocuments: { id: string; deletedAt: number }[];
}

const SETTINGS_KEY = "acroscanner-sync";
const CURSOR_KEY = "acroscanner-sync-cursor";

export function loadSyncSettings(): SyncSettings | null {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SyncSettings>;
    if (!parsed.serverUrl || !parsed.token) return null;
    return { serverUrl: parsed.serverUrl, token: parsed.token };
  } catch {
    return null;
  }
}

export function saveSyncSettings(settings: SyncSettings | null): void {
  if (!settings) {
    localStorage.removeItem(SETTINGS_KEY);
    localStorage.removeItem(CURSOR_KEY);
    return;
  }
  localStorage.setItem(
    SETTINGS_KEY,
    JSON.stringify({
      serverUrl: settings.serverUrl.replace(/\/+$/, ""),
      token: settings.token,
    }),
  );
}

function cursorKey(serverUrl: string): string {
  return `${CURSOR_KEY}:${serverUrl.replace(/\/+$/, "")}`;
}

export function loadCursor(serverUrl: string): number {
  return Number(localStorage.getItem(cursorKey(serverUrl)) ?? 0) || 0;
}

async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function documentPayload(document: LibraryDocument) {
  const db = getDb();
  const pages = await db.pages
    .where("documentId")
    .equals(document.id)
    .sortBy("order");

  const remotePages = [];
  for (const page of pages) {
    const image = await readBlob(page.imageKey);
    if (!image) continue;
    remotePages.push({
      id: page.id,
      order: page.order,
      width: page.width,
      height: page.height,
      ocrText: page.ocrText,
      ocrWords: page.ocrWords,
      mime: image.type || "image/jpeg",
      image: await blobToBase64(image),
    });
  }

  return {
    id: document.id,
    title: document.title,
    folderId: document.folderId,
    createdAt: document.createdAt,
    updatedAt: document.updatedAt,
    deletedAt: document.deletedAt,
    ocrText: document.ocrText,
    pages: remotePages,
  };
}

async function applyRemoteDocument(
  remote: RemoteDocument,
): Promise<"saved" | "skipped"> {
  const db = getDb();
  const local = await db.documents.get(remote.id);
  if (local && local.updatedAt > remote.updatedAt) {
    return "skipped";
  }

  await db.transaction(
    "rw",
    db.documents,
    db.pages,
    db.blobs,
    async () => {
      const existingPages = await db.pages
        .where("documentId")
        .equals(remote.id)
        .toArray();
      const remoteIds = new Set(remote.pages.map((page) => page.id));
      for (const page of existingPages) {
        if (!remoteIds.has(page.id)) {
          await deleteBlob(page.imageKey);
          await db.pages.delete(page.id);
        }
      }

      for (const page of remote.pages) {
        const imageKey = `${remote.id}/${page.id}.jpg`;
        const stored = await readBlob(imageKey);
        if (!stored) {
          const bytes = Uint8Array.from(atob(page.image), (char) =>
            char.charCodeAt(0),
          );
          await writeBlob(
            imageKey,
            new Blob([bytes], { type: page.mime || "image/jpeg" }),
          );
        }
        await db.pages.put({
          id: page.id,
          documentId: remote.id,
          order: page.order,
          imageKey,
          width: page.width,
          height: page.height,
          ocrText: page.ocrText,
          ocrWords: page.ocrWords,
          createdAt: remote.createdAt,
        });
      }

      await db.documents.put({
        id: remote.id,
        title: remote.title,
        folderId: remote.folderId,
        createdAt: remote.createdAt,
        updatedAt: remote.updatedAt,
        pageCount: remote.pages.length,
        ocrText: remote.ocrText,
        deletedAt: remote.deletedAt,
      });
    },
  );

  return "saved";
}

/**
 * Sincroniza la biblioteca con el servidor propio: sube cambios locales desde
 * el último cursor, descarga los del servidor y resuelve conflictos por
 * `updatedAt`.
 */
export async function syncLibrary(
  settings: SyncSettings,
): Promise<SyncStats> {
  const db = getDb();
  const serverUrl = settings.serverUrl.replace(/\/+$/, "");
  const since = loadCursor(serverUrl);

  const changed = await db.documents
    .where("updatedAt")
    .above(since)
    .toArray();
  const documents = [];
  for (const document of changed) {
    documents.push(await documentPayload(document));
  }

  const tombstones = await db.tombstones.toArray();

  const response = await fetch(`${serverUrl}/api/sync`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${settings.token}`,
    },
    body: JSON.stringify({ since, documents, tombstones }),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(
      response.status === 401
        ? "El servidor rechazó el token."
        : `El servidor respondió ${response.status}. ${detail.slice(0, 140)}`,
    );
  }

  const result = (await response.json()) as SyncResponse;

  let downloaded = 0;
  for (const remote of result.documents) {
    if ((await applyRemoteDocument(remote)) === "saved") downloaded += 1;
  }

  let deleted = 0;
  for (const item of result.deletedDocuments) {
    const pages = await db.pages
      .where("documentId")
      .equals(item.id)
      .toArray();
    for (const page of pages) {
      await deleteBlob(page.imageKey);
    }
    await db.transaction(
      "rw",
      db.documents,
      db.pages,
      db.tombstones,
      async () => {
        await db.pages.where("documentId").equals(item.id).delete();
        await db.documents.delete(item.id);
        await db.tombstones.delete(item.id);
      },
    );
    deleted += 1;
  }

  for (const tombstone of tombstones) {
    await db.tombstones.delete(tombstone.id);
  }

  localStorage.setItem(cursorKey(serverUrl), String(result.serverTime));

  return {
    uploaded: documents.length,
    downloaded,
    deleted,
    serverTime: result.serverTime,
  };
}
