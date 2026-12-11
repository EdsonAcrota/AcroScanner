import Dexie, { type EntityTable } from "dexie";

export interface LibraryDocument {
  id: string;
  title: string;
  folderId: string | null;
  createdAt: number;
  updatedAt: number;
  pageCount: number;
  ocrText: string;
  deletedAt: number | null;
}

export interface OcrWordData {
  text: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface LibraryPage {
  id: string;
  documentId: string;
  order: number;
  imageKey: string;
  width: number;
  height: number;
  ocrText: string;
  ocrWords?: OcrWordData[];
  createdAt: number;
}

export interface LibraryFolder {
  id: string;
  name: string;
  parentId: string | null;
  createdAt: number;
}

export interface StoredBlob {
  key: string;
  blob: Blob;
}

export interface Tombstone {
  id: string;
  deletedAt: number;
}

class LibraryDB extends Dexie {
  documents!: EntityTable<LibraryDocument, "id">;
  pages!: EntityTable<LibraryPage, "id">;
  folders!: EntityTable<LibraryFolder, "id">;
  blobs!: EntityTable<StoredBlob, "key">;
  tombstones!: EntityTable<Tombstone, "id">;

  constructor(name = DB_NAME) {
    super(name);
    this.version(1).stores({
      documents: "id, title, folderId, createdAt, updatedAt, deletedAt",
      pages: "id, documentId, [documentId+order]",
      folders: "id, parentId, createdAt",
      blobs: "key",
    });
    this.version(2).stores({
      tombstones: "id, deletedAt",
    });
  }
}

export const DB_NAME = "acroscanner-library";

let dbInstance: LibraryDB | null = null;

export function getDb(): LibraryDB {
  if (!dbInstance) {
    dbInstance = new LibraryDB();
  }
  return dbInstance;
}

/** Para pruebas: cierra la conexión y permite recrear la base. */
export function closeDb(): void {
  dbInstance?.close();
  dbInstance = null;
}

export function createDb(name: string): LibraryDB {
  return new LibraryDB(name);
}

export function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
