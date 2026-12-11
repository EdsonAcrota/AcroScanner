import { getDb } from "./db";

/**
 * Almacén de imágenes: OPFS cuando el navegador lo ofrece (web y WebView) y
 * una tabla Dexie como respaldo (tests y navegadores antiguos).
 */

function opfsAvailable(): boolean {
  return (
    typeof navigator !== "undefined" &&
    !!navigator.storage &&
    typeof navigator.storage.getDirectory === "function"
  );
}

const FOLDER = "acroscanner";

async function opfsFile(
  key: string,
  create: boolean,
): Promise<FileSystemFileHandle | null> {
  const root = await navigator.storage.getDirectory();
  const folder = await root.getDirectoryHandle(FOLDER, { create });
  try {
    return await folder.getFileHandle(key, { create });
  } catch {
    return null;
  }
}

export async function writeBlob(key: string, blob: Blob): Promise<void> {
  if (opfsAvailable()) {
    const handle = await opfsFile(key, true);
    if (handle) {
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return;
    }
  }
  await getDb().blobs.put({ key, blob });
}

export async function readBlob(key: string): Promise<Blob | null> {
  if (opfsAvailable()) {
    const handle = await opfsFile(key, false);
    if (handle) {
      return handle.getFile();
    }
  }
  const stored = await getDb().blobs.get(key);
  return stored?.blob ?? null;
}

export async function deleteBlob(key: string): Promise<void> {
  if (opfsAvailable()) {
    try {
      const root = await navigator.storage.getDirectory();
      const folder = await root.getDirectoryHandle(FOLDER, { create: false });
      await folder.removeEntry(key);
      return;
    } catch {
      // Puede no existir en OPFS; se intenta el respaldo.
    }
  }
  await getDb().blobs.delete(key);
}