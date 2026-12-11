import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

/**
 * Base SQLite del servidor de sincronización. Guarda metadatos de documentos,
 * páginas (imagen incluida) y lápidas de borrados definitivos.
 */
export function openDatabase(file) {
  if (file !== ":memory:") {
    mkdirSync(path.dirname(file), { recursive: true });
  }
  const db = new DatabaseSync(file);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec(`
    CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      folder_id TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      server_updated_at INTEGER NOT NULL,
      deleted_at INTEGER,
      ocr_text TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS pages (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
      position INTEGER NOT NULL,
      width INTEGER NOT NULL,
      height INTEGER NOT NULL,
      ocr_text TEXT NOT NULL DEFAULT '',
      ocr_words TEXT,
      mime TEXT NOT NULL,
      image BLOB NOT NULL
    );

    CREATE INDEX IF NOT EXISTS pages_document ON pages(document_id, position);

    CREATE TABLE IF NOT EXISTS tombstones (
      document_id TEXT PRIMARY KEY,
      deleted_at INTEGER NOT NULL
    );
  `);
  return db;
}

export function getDocument(db, id) {
  return db.prepare("SELECT * FROM documents WHERE id = ?").get(id);
}

export function listPages(db, documentId) {
  return db
    .prepare("SELECT * FROM pages WHERE document_id = ? ORDER BY position")
    .all(documentId);
}

export function upsertDocument(db, document) {
  db.prepare(
    `INSERT INTO documents (id, title, folder_id, created_at, updated_at, server_updated_at, deleted_at, ocr_text)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       title = excluded.title,
       folder_id = excluded.folder_id,
       created_at = excluded.created_at,
       updated_at = excluded.updated_at,
       server_updated_at = excluded.server_updated_at,
       deleted_at = excluded.deleted_at,
       ocr_text = excluded.ocr_text`,
  ).run(
    document.id,
    document.title,
    document.folderId ?? null,
    document.createdAt,
    document.updatedAt,
    document.serverUpdatedAt,
    document.deletedAt ?? null,
    document.ocrText ?? "",
  );
}

export function touchDocument(db, id, serverUpdatedAt) {
  db.prepare("UPDATE documents SET server_updated_at = ? WHERE id = ?").run(
    serverUpdatedAt,
    id,
  );
}

export function replacePages(db, documentId, pages) {
  db.prepare("DELETE FROM pages WHERE document_id = ?").run(documentId);
  const insert = db.prepare(
    `INSERT INTO pages (id, document_id, position, width, height, ocr_text, ocr_words, mime, image)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const [index, page] of pages.entries()) {
    insert.run(
      page.id,
      documentId,
      page.order ?? index,
      page.width,
      page.height,
      page.ocrText ?? "",
      page.ocrWords ? JSON.stringify(page.ocrWords) : null,
      page.mime ?? "image/jpeg",
      Buffer.from(page.image, "base64"),
    );
  }
}

export function deleteDocument(db, documentId, deletedAt) {
  db.prepare("DELETE FROM pages WHERE document_id = ?").run(documentId);
  db.prepare("DELETE FROM documents WHERE id = ?").run(documentId);
  db.prepare(
    `INSERT INTO tombstones (document_id, deleted_at) VALUES (?, ?)
     ON CONFLICT(document_id) DO UPDATE SET deleted_at = excluded.deleted_at`,
  ).run(documentId, deletedAt);
}

export function changedDocuments(db, since, limit = 200) {
  return db
    .prepare(
      `SELECT * FROM documents
       WHERE server_updated_at > ?
       ORDER BY server_updated_at
       LIMIT ?`,
    )
    .all(since, limit);
}

export function changedTombstones(db, since, limit = 200) {
  return db
    .prepare(
      "SELECT * FROM tombstones WHERE deleted_at > ? ORDER BY deleted_at LIMIT ?",
    )
    .all(since, limit);
}

export function maxServerTime(db) {
  const row = db
    .prepare(
      `SELECT MAX(value) AS value FROM (
         SELECT MAX(server_updated_at) AS value FROM documents
         UNION ALL SELECT MAX(deleted_at) FROM tombstones
       )`,
    )
    .get();
  return row?.value ?? 0;
}
