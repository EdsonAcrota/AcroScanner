import "fake-indexeddb/auto";
import Dexie from "dexie";
import { Blob as NodeBlob } from "node:buffer";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { closeDb, DB_NAME } from "../library/db";
import { getDocument, saveScan } from "../library/library";
// @ts-expect-error el servidor es JS sin tipos
import { buildServer } from "../../../server/src/app.mjs";

interface TestServer {
  url: string;
  close: () => Promise<void>;
}

const TOKEN = "token-de-prueba";

async function startServer(): Promise<TestServer> {
  const app = buildServer({ dbFile: ":memory:", token: TOKEN, logger: false });
  await app.listen({ port: 0, host: "127.0.0.1" });
  const address = app.server.address();
  return {
    url: `http://127.0.0.1:${address.port}`,
    close: () => app.close(),
  };
}

function imageBlob(): Blob {
  // Blob de Node: jsdom no puede clonar su propio Blob en IndexedDB.
  return new NodeBlob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], {
    type: "image/jpeg",
  }) as unknown as Blob;
}

describe("sincronización cliente ↔ servidor", () => {
  let server: TestServer;

  beforeEach(async () => {
    closeDb();
    await Dexie.delete(DB_NAME);
    localStorage.clear();
    server = await startServer();
    const { getDb } = await import("../library/db");
    void getDb;
  });

  afterEach(async () => {
    await server.close();
    closeDb();
  });

  it("sube la biblioteca local y la descarga en un segundo dispositivo", async () => {
    const { syncLibrary } = await import("./sync");

    await saveScan({
      title: "Informe",
      image: imageBlob(),
      width: 100,
      height: 200,
      ocrText: "texto del informe",
    });

    const first = await syncLibrary({
      serverUrl: server.url,
      token: TOKEN,
    });
    expect(first.uploaded).toBe(1);
    expect(first.serverTime).toBeGreaterThan(0);

    // "Otro dispositivo": base local vacía y cursor en cero.
    closeDb();
    await Dexie.delete(DB_NAME);
    localStorage.clear();

    const second = await syncLibrary({
      serverUrl: server.url,
      token: TOKEN,
    });
    expect(second.downloaded).toBe(1);

    const documents = await (await import("../library/library")).listDocuments();
    expect(documents).toHaveLength(1);
    expect(documents[0].title).toBe("Informe");
    expect(documents[0].ocrText).toBe("texto del informe");

    const detail = await getDocument(documents[0].id);
    expect(detail?.pages).toHaveLength(1);
  });

  it("propaga el borrado definitivo entre dispositivos", async () => {
    const { syncLibrary } = await import("./sync");
    const { deleteDocument } = await import("../library/library");

    const saved = await saveScan({
      title: "Temporal",
      image: imageBlob(),
      width: 10,
      height: 10,
    });

    await syncLibrary({ serverUrl: server.url, token: TOKEN });
    await deleteDocument(saved.id);
    await syncLibrary({ serverUrl: server.url, token: TOKEN });

    closeDb();
    await Dexie.delete(DB_NAME);
    localStorage.clear();

    const result = await syncLibrary({ serverUrl: server.url, token: TOKEN });
    expect(result.deleted).toBe(1);

    const documents = await (await import("../library/library")).listDocuments();
    expect(documents).toHaveLength(0);
  });

  it("rechaza un token incorrecto", async () => {
    const { syncLibrary } = await import("./sync");
    await expect(
      syncLibrary({ serverUrl: server.url, token: "malo" }),
    ).rejects.toThrow(/token/i);
  });
});
