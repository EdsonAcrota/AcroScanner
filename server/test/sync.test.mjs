import assert from "node:assert/strict";
import { test } from "node:test";
import { buildServer } from "../src/app.mjs";

const TOKEN = "secreto-de-prueba";

function sampleDocument(overrides = {}) {
  return {
    id: "doc-1",
    title: "Acta",
    folderId: null,
    createdAt: 1000,
    updatedAt: 1000,
    deletedAt: null,
    ocrText: "Hola mundo",
    pages: [
      {
        id: "page-1",
        order: 0,
        width: 2,
        height: 3,
        ocrText: "Hola mundo",
        ocrWords: [{ text: "Hola", x0: 0, y0: 0, x1: 1, y1: 1 }],
        mime: "image/jpeg",
        image: Buffer.from([1, 2, 3, 4]).toString("base64"),
      },
    ],
    ...overrides,
  };
}

async function withServer(run) {
  const app = buildServer({ dbFile: ":memory:", token: TOKEN, logger: false });
  await app.ready();
  try {
    await run(app);
  } finally {
    await app.close();
  }
}

test("health responde sin token", async () => {
  await withServer(async (app) => {
    const response = await app.inject({ method: "GET", url: "/api/health" });
    assert.equal(response.statusCode, 200);
    assert.equal(response.json().ok, true);
  });
});

test("sync rechaza token inválido", async () => {
  await withServer(async (app) => {
    const response = await app.inject({
      method: "POST",
      url: "/api/sync",
      headers: { authorization: "Bearer otro" },
      payload: { since: 0 },
    });
    assert.equal(response.statusCode, 401);
  });
});

test("sube un documento y otro cliente lo descarga", async () => {
  await withServer(async (app) => {
    const upload = await app.inject({
      method: "POST",
      url: "/api/sync",
      headers: { authorization: `Bearer ${TOKEN}` },
      payload: { since: 0, documents: [sampleDocument()] },
    });
    assert.equal(upload.statusCode, 200);
    const uploaded = upload.json();
    assert.equal(uploaded.documents.length, 1);
    assert.equal(uploaded.documents[0].title, "Acta");
    assert.equal(
      Buffer.from(uploaded.documents[0].pages[0].image, "base64").toString("hex"),
      "01020304",
    );

    const download = await app.inject({
      method: "POST",
      url: "/api/sync",
      headers: { authorization: `Bearer ${TOKEN}` },
      payload: { since: 0 },
    });
    const result = download.json();
    assert.equal(result.documents.length, 1);
    assert.equal(result.documents[0].ocrText, "Hola mundo");

    const empty = await app.inject({
      method: "POST",
      url: "/api/sync",
      headers: { authorization: `Bearer ${TOKEN}` },
      payload: { since: result.serverTime },
    });
    assert.equal(empty.json().documents.length, 0);
  });
});

test("la versión más nueva gana el conflicto", async () => {
  await withServer(async (app) => {
    const sync = (document) =>
      app
        .inject({
          method: "POST",
          url: "/api/sync",
          headers: { authorization: `Bearer ${TOKEN}` },
          payload: { since: 0, documents: [document] },
        })
        .then((response) => response.json());

    await sync(sampleDocument({ title: "Nueva", updatedAt: 2000 }));
    const result = await sync(sampleDocument({ title: "Vieja", updatedAt: 1000 }));

    const document = result.documents.find((item) => item.id === "doc-1");
    assert.equal(document.title, "Nueva");
  });
});

test("una lápida borra el documento en los demás clientes", async () => {
  await withServer(async (app) => {
    await app.inject({
      method: "POST",
      url: "/api/sync",
      headers: { authorization: `Bearer ${TOKEN}` },
      payload: { since: 0, documents: [sampleDocument()] },
    });

    const removal = await app.inject({
      method: "POST",
      url: "/api/sync",
      headers: { authorization: `Bearer ${TOKEN}` },
      payload: { since: 0, tombstones: [{ id: "doc-1" }] },
    });
    const result = removal.json();
    assert.deepEqual(
      result.deletedDocuments.map((item) => item.id),
      ["doc-1"],
    );
    assert.equal(
      result.documents.filter((item) => item.id === "doc-1").length,
      0,
    );
  });
});

test("rechaza un documento sin id", async () => {
  await withServer(async (app) => {
    const response = await app.inject({
      method: "POST",
      url: "/api/sync",
      headers: { authorization: `Bearer ${TOKEN}` },
      payload: { since: 0, documents: [{ title: "Sin id" }] },
    });
    assert.equal(response.statusCode, 400);
  });
});
