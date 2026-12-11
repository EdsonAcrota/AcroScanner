import {
  changedDocuments,
  changedTombstones,
  deleteDocument,
  getDocument,
  listPages,
  replacePages,
  touchDocument,
  upsertDocument,
} from "./db.mjs";

const MAX_DOCUMENTS_PER_SYNC = 200;

function badRequest(message) {
  const error = new Error(message);
  error.statusCode = 400;
  return error;
}

function pageToJson(page) {
  return {
    id: page.id,
    order: page.position,
    width: page.width,
    height: page.height,
    ocrText: page.ocr_text,
    ocrWords: page.ocr_words ? JSON.parse(page.ocr_words) : undefined,
    mime: page.mime,
    image: Buffer.from(page.image).toString("base64"),
  };
}

function documentToJson(db, document) {
  return {
    id: document.id,
    title: document.title,
    folderId: document.folder_id,
    createdAt: document.created_at,
    updatedAt: document.updated_at,
    deletedAt: document.deleted_at,
    ocrText: document.ocr_text,
    pages: listPages(db, document.id).map(pageToJson),
  };
}

function validateDocument(document) {
  if (!document || typeof document.id !== "string" || !document.id) {
    throw badRequest("Documento sin id");
  }
  if (typeof document.title !== "string") {
    throw badRequest(`Documento ${document.id} sin título`);
  }
  for (const page of document.pages ?? []) {
    if (!page.id || typeof page.image !== "string") {
      throw badRequest(`Página inválida en el documento ${document.id}`);
    }
  }
}

/**
 * Sincronización incremental con resolución por último cambio gana
 * (updatedAt del cliente). El cursor de descarga usa la marca del servidor.
 */
export function performSync(db, body, now = Date.now()) {
  const since = Number.isFinite(body?.since) ? Number(body.since) : 0;

  for (const document of body?.documents ?? []) {
    validateDocument(document);

    const existing = getDocument(db, document.id);
    if (existing && existing.updated_at > document.updatedAt) {
      // El cliente tiene una versión vieja: se le devolverá la del servidor.
      touchDocument(db, document.id, now);
      continue;
    }

    upsertDocument(db, {
      ...document,
      serverUpdatedAt: now,
    });
    replacePages(db, document.id, document.pages ?? []);
  }

  for (const tombstone of body?.tombstones ?? []) {
    if (!tombstone?.id) continue;
    deleteDocument(db, tombstone.id, now);
  }

  const documents = changedDocuments(db, since, MAX_DOCUMENTS_PER_SYNC);
  const tombstones = changedTombstones(db, since, MAX_DOCUMENTS_PER_SYNC);

  return {
    serverTime: now,
    documents: documents.map((document) => documentToJson(db, document)),
    deletedDocuments: tombstones.map((tombstone) => ({
      id: tombstone.document_id,
      deletedAt: tombstone.deleted_at,
    })),
  };
}
