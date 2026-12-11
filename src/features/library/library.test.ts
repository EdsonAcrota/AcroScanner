import "fake-indexeddb/auto";
import Dexie from "dexie";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { closeDb, DB_NAME } from "./db";
import {
  createFolder,
  deleteDocument,
  emptyTrash,
  getDocument,
  getPageImage,
  listDocuments,
  listFolders,
  moveDocument,
  renameDocument,
  restoreDocument,
  saveScan,
  trashDocument,
} from "./library";

function imageBlob(): Blob {
  return new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], {
    type: "image/jpeg",
  });
}

describe("biblioteca", () => {
  beforeEach(async () => {
    closeDb();
    await Dexie.delete(DB_NAME);
  });

  afterEach(() => {
    closeDb();
  });

  it("guarda un escaneo y recupera su imagen y texto", async () => {
    const document = await saveScan({
      title: "  Acta de reunión  ",
      image: imageBlob(),
      width: 800,
      height: 1000,
      ocrText: "Acta de la reunión anual",
    });

    expect(document.title).toBe("Acta de reunión");
    expect(document.pageCount).toBe(1);

    const found = await getDocument(document.id);
    expect(found?.pages).toHaveLength(1);
    expect(found?.pages[0].width).toBe(800);

    // jsdom no conserva Blobs a través de IndexedDB; basta comprobar que se
    // guardó y recuperó algo. El contenido real se valida en el e2e.
    const image = await getPageImage(found!.pages[0]);
    expect(image).toBeTruthy();
  });

  it("busca por título y por texto reconocido", async () => {
    await saveScan({
      title: "Factura de luz",
      image: imageBlob(),
      width: 100,
      height: 100,
      ocrText: "Total a pagar 120 soles",
    });
    await saveScan({
      title: "Apuntes",
      image: imageBlob(),
      width: 100,
      height: 100,
      ocrText: "La fotosíntesis ocurre en los cloroplastos",
    });

    expect(await listDocuments({ query: "factura" })).toHaveLength(1);
    const byText = await listDocuments({ query: "cloroplastos" });
    expect(byText).toHaveLength(1);
    expect(byText[0].title).toBe("Apuntes");
    expect(await listDocuments()).toHaveLength(2);
  });

  it("renombra, mueve, envía a la papelera y restaura", async () => {
    const folder = await createFolder("Notas");
    expect(await listFolders()).toHaveLength(1);

    const document = await saveScan({
      title: "Recibo",
      image: imageBlob(),
      width: 10,
      height: 10,
    });

    await renameDocument(document.id, "Recibo de agua");
    await moveDocument(document.id, folder.id);

    const moved = await listDocuments({ folderId: folder.id });
    expect(moved[0].title).toBe("Recibo de agua");

    await trashDocument(document.id);
    expect(await listDocuments()).toHaveLength(0);
    expect(await listDocuments({ trash: true })).toHaveLength(1);

    await restoreDocument(document.id);
    expect(await listDocuments({ trash: true })).toHaveLength(0);
    expect(await listDocuments({ folderId: folder.id })).toHaveLength(1);
  });

  it("vacía la papelera eliminando páginas e imágenes", async () => {
    const document = await saveScan({
      title: "Borrador",
      image: imageBlob(),
      width: 10,
      height: 10,
    });
    await trashDocument(document.id);

    expect(await emptyTrash()).toBe(1);
    expect(await getDocument(document.id)).toBeNull();
    expect(await listDocuments({ trash: true })).toHaveLength(0);
  });

  it("elimina definitivamente un documento", async () => {
    const document = await saveScan({
      title: "Temporal",
      image: imageBlob(),
      width: 10,
      height: 10,
    });
    await deleteDocument(document.id);
    expect(await getDocument(document.id)).toBeNull();
  });
});
