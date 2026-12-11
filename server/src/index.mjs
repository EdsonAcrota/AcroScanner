import { buildServer } from "./app.mjs";

const port = Number(process.env.PORT ?? 8787);
const host = process.env.HOST ?? "0.0.0.0";

const app = buildServer({
  dbFile: process.env.ACROSCANNER_DB ?? "data/acroscanner.sqlite",
  logger: true,
});

try {
  await app.listen({ port, host });
  console.log(`AcroScanner sync escuchando en http://${host}:${port}`);
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
