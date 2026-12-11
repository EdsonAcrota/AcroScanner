/**
 * Arranque rápido de AcroScanner en la PC.
 *
 * 1. Si el código cambió desde la última compilación, compila la app una vez
 *    (vite build). Si no cambió, se salta este paso.
 * 2. Sirve la versión compilada (carpeta dist) en http://localhost:5173.
 * 3. Abre el navegador apenas el servidor responde, sin esperas fijas.
 *
 * Usa solo Node.js, sin dependencias extra. Para desarrollar con recarga en
 * vivo sigue existiendo `npm run dev` (iniciar-desarrollo.bat).
 */
import { spawn, spawnSync } from "node:child_process";
import { createReadStream, existsSync, readdirSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const started = Date.now();
const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const dist = join(root, "dist");
const port = Number(process.env.PORT) || 5173;
const url = `http://localhost:${port}/`;

/** Fecha de modificación más reciente dentro de una carpeta o archivo. */
function newestMtime(path) {
  if (!existsSync(path)) return 0;
  const info = statSync(path);
  if (!info.isDirectory()) return info.mtimeMs;
  let newest = info.mtimeMs;
  for (const entry of readdirSync(path)) {
    newest = Math.max(newest, newestMtime(join(path, entry)));
  }
  return newest;
}

function needsBuild() {
  const builtIndex = join(dist, "index.html");
  if (!existsSync(builtIndex)) return true;
  const builtAt = statSync(builtIndex).mtimeMs;
  const sources = [
    "src",
    "public",
    "index.html",
    "vite.config.ts",
    "package.json",
    "package-lock.json",
  ];
  return sources.some((item) => newestMtime(join(root, item)) > builtAt);
}

if (needsBuild()) {
  console.log("Hubo cambios en la app: preparando la versión nueva (solo esta vez)...");
  const vite = join(root, "node_modules", "vite", "bin", "vite.js");
  const result = spawnSync(process.execPath, [vite, "build", "--logLevel", "warn"], {
    cwd: root,
    stdio: "inherit",
  });
  if (result.status !== 0) {
    console.error("[ERROR] No se pudo preparar la app. Revisa los mensajes de arriba.");
    process.exit(1);
  }
}

const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
  ".wasm": "application/wasm",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".gz": "application/gzip",
};

function resolveFile(pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  const file = normalize(join(dist, decoded));
  if (file !== dist && !file.startsWith(dist + sep)) return null;
  if (existsSync(file) && statSync(file).isFile()) return file;
  // Rutas internas de la app (sin extensión) devuelven la página principal.
  if (!extname(decoded)) return join(dist, "index.html");
  return null;
}

const server = createServer((req, res) => {
  const { pathname } = new URL(req.url ?? "/", url);
  const file = resolveFile(pathname === "/" ? "/index.html" : pathname);
  if (!file || (req.method !== "GET" && req.method !== "HEAD")) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("No encontrado");
    return;
  }

  const info = statSync(file);
  const etag = `"${info.size.toString(16)}-${Math.floor(info.mtimeMs).toString(16)}"`;
  // Los archivos de /assets llevan una huella en el nombre: no cambian nunca.
  // El resto (incluido OpenCV) se revalida, lo que en local es instantáneo.
  const cache = pathname.startsWith("/assets/")
    ? "public, max-age=31536000, immutable"
    : "no-cache";
  const headers = {
    "Content-Type": types[extname(file).toLowerCase()] ?? "application/octet-stream",
    "Cache-Control": cache,
    ETag: etag,
  };

  if (req.headers["if-none-match"] === etag) {
    res.writeHead(304, headers);
    res.end();
    return;
  }

  res.writeHead(200, { ...headers, "Content-Length": info.size });
  if (req.method === "HEAD") {
    res.end();
    return;
  }
  createReadStream(file).pipe(res);
});

function openBrowser() {
  if (process.env.ACROSCANNER_NO_BROWSER) return;
  const command =
    process.platform === "win32"
      ? ["cmd", ["/c", "start", "", url]]
      : process.platform === "darwin"
        ? ["open", [url]]
        : ["xdg-open", [url]];
  spawn(command[0], command[1], { detached: true, stdio: "ignore" }).unref();
}

server.on("error", (error) => {
  if (error.code === "EADDRINUSE") {
    console.log(`AcroScanner ya estaba abierto en ${url}`);
    openBrowser();
    process.exit(0);
  }
  throw error;
});

server.listen(port, "localhost", () => {
  console.log(`AcroScanner listo en ${url} (${Date.now() - started} ms)`);
  console.log("Pulsa Ctrl+C para detener el servidor.");
  openBrowser();
});
