import {
  getDb,
  newId,
  type LibraryDocument,
  type LibraryFolder,
  type LibraryPage,
  type OcrWordData,
} from "./db";
import { deleteBlob, readBlob, writeBlob } from "./storage";

export type { OcrWordData };

export interface SaveScanInput {
  title: string;
  image: Blob;
  width: number;
  height: number;
  ocrText?: string;
  ocrWords?: OcrWordData[];
  folderId?: string | null;
}

export interface DocumentDetail {
  document: LibraryDocument;
  pages: LibraryPage[];
}

function cleanTitle(title: string): string {
  const value = title.trim();
  return value || "Documento sin título";
}

export async function saveScan(input: SaveScanInput): Promise<LibraryDocument> {
  const db = getDb();
  const now = Date.now();
  const documentId = newId();
  const pageId = newId();
  const imageKey = `${documentId}/${pageId}.jpg`;

  await writeBlob(imageKey, input.image);

  const document: LibraryDocument = {
    id: documentId,
    title: cleanTitle(input.title),
    folderId: input.folderId ?? null,
    createdAt: now,
    updatedAt: now,
    pageCount: 1,
    ocrText: input.ocrText ?? "",
    deletedAt: null,
  };

  const page: LibraryPage = {
    id: pageId,
    documentId,
    order: 0,
    imageKey,
    width: input.width,
    height: input.height,
    ocrText: input.ocrText ?? "",
    ocrWords: input.ocrWords,
    createdAt: now,
  };

  await db.transaction("rw", db.documents, db.pages, async () => {
    await db.documents.add(document);
    await db.pages.add(page);
  });

  return document;
}

export async function listDocuments(options?: {
  folderId?: string | null;
  query?: string;
  trash?: boolean;
}): Promise<LibraryDocument[]> {
  const trash = options?.trash ?? false;
  const all = await getDb().documents.orderBy("updatedAt").reverse().toArray();

  const query = options?.query?.trim().toLowerCase() ?? "";
  return all.filter((document) => {
    if (trash ? document.deletedAt === null : document.deletedAt !== null) {
      return false;
    }
    if (!trash && options?.folderId !== undefined) {
      if ((document.folderId ?? null) !== (options.folderId ?? null)) {
        return false;
      }
    }
    if (query) {
      return (
        document.title.toLowerCase().includes(query) ||
        document.ocrText.toLowerCase().includes(query)
      );
    }
    return true;
  });
}

export async function getDocument(
  id: string,
): Promise<DocumentDetail | null> {
  const db = getDb();
  const document = await db.documents.get(id);
  if (!document) return null;
  const pages = await db.pages
    .where("documentId")
    .equals(id)
    .sortBy("order");
  return { document, pages };
}

export async function getPageImage(page: LibraryPage): Promise<Blob | null> {
  return readBlob(page.imageKey);
}

export async function renameDocument(
  id: string,
  title: string,
): Promise<void> {
  await getDb().documents.update(id, {
    title: cleanTitle(title),
    updatedAt: Date.now(),
  });
}

export async function moveDocument(
  id: string,
  folderId: string | null,
): Promise<void> {
  await getDb().documents.update(id, { folderId, updatedAt: Date.now() });
}

export async function trashDocument(id: string): Promise<void> {
  await getDb().documents.update(id, {
    deletedAt: Date.now(),
    updatedAt: Date.now(),
  });
}

export async function restoreDocument(id: string): Promise<void> {
  await getDb().documents.update(id, {
    deletedAt: null,
    updatedAt: Date.now(),
  });
}

export async function deleteDocument(id: string): Promise<void> {
  const db = getDb();
  const pages = await db.pages.where("documentId").equals(id).toArray();
  for (const page of pages) {
    await deleteBlob(page.imageKey);
  }
  await db.transaction(
    "rw",
    db.documents,
    db.pages,
    db.tombstones,
    async () => {
      await db.pages.where("documentId").equals(id).delete();
      await db.documents.delete(id);
      await db.tombstones.put({ id, deletedAt: Date.now() });
    },
  );
}

export async function emptyTrash(): Promise<number> {
  const trashed = await listDocuments({ trash: true });
  for (const document of trashed) {
    await deleteDocument(document.id);
  }
  return trashed.length;
}

export async function createFolder(
  name: string,
  parentId: string | null = null,
): Promise<LibraryFolder> {
  const folder: LibraryFolder = {
    id: newId(),
    name: cleanTitle(name),
    parentId,
    createdAt: Date.now(),
  };
  await getDb().folders.add(folder);
  return folder;
}

export async function listFolders(): Promise<LibraryFolder[]> {
  return getDb().folders.orderBy("createdAt").toArray();
}

export async function renameFolder(id: string, name: string): Promise<void> {
  await getDb().folders.update(id, { name: cleanTitle(name) });
}

export async function deleteFolder(id: string): Promise<void> {
  const db = getDb();
  await db.documents
    .where("folderId")
    .equals(id)
    .modify({ folderId: null });
  await db.folders.delete(id);
}
