import Fastify from "fastify";
import cors from "@fastify/cors";
import { openDatabase } from "./db.mjs";
import { performSync } from "./sync.mjs";

/**
 * Crea el servidor Fastify. `options.dbFile` permite usar :memory: en tests.
 */
export function buildServer(options = {}) {
  const db = openDatabase(options.dbFile ?? ":memory:");
  const token = options.token ?? process.env.ACROSCANNER_TOKEN ?? "";

  const app = Fastify({
    logger: options.logger ?? false,
    bodyLimit: 64 * 1024 * 1024,
  });

  app.register(cors, { origin: true });

  app.get("/api/health", async () => ({ ok: true, service: "acroscanner-sync" }));

  app.addHook("preHandler", async (request, reply) => {
    if (!request.url.startsWith("/api/sync")) return;
    if (!token) return;
    const header = request.headers.authorization ?? "";
    if (header !== `Bearer ${token}`) {
      await reply.code(401).send({ error: "Token inválido" });
    }
  });

  app.post("/api/sync", async (request) => performSync(db, request.body));

  app.addHook("onClose", async () => {
    db.close();
  });

  return app;
}
