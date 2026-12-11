import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";
import type { Plugin } from "vite";

/**
 * Vite transforma los workers clásicos como módulos y añade `export {};` al
 * final, lo que rompe `new Worker(..., { type: "classic" })` en desarrollo.
 * El worker de visión debe ser clásico porque OpenCV.js se carga con
 * `importScripts`, así que se retira ese export solo en desarrollo.
 */
function classicWorkerScript(): Plugin {
  return {
    name: "acroscanner:classic-worker-script",
    enforce: "post",
    transform(code, id) {
      if (!id.includes("worker_file") || !id.includes("type=classic")) {
        return null;
      }
      const next = code
        .replace(/\nexport \{\};\s*(?=\/\/# sourceMappingURL)/, "\n")
        .replace(/\nexport \{\};\s*$/, "");
      return next === code ? null : { code: next, map: null };
    },
  };
}

/**
 * Carpeta donde se publica la app. En local y en Android es la raíz ("/");
 * para GitHub Pages el workflow usa BASE_PATH=/AcroScanner/.
 */
const base = process.env.BASE_PATH || "/";

export default defineConfig({
  base,
  plugins: [
    react(),
    tailwindcss(),
    classicWorkerScript(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: [
        "favicon.svg",
        "icons/icon-192.png",
        "icons/icon-512.png",
        "icons/maskable-512.png",
      ],
      manifest: {
        name: "AcroScanner",
        short_name: "AcroScanner",
        description: "Escáner de documentos offline para web y Android",
        lang: "es",
        theme_color: "#10201c",
        background_color: "#f3f5f0",
        display: "standalone",
        orientation: "portrait",
        start_url: base,
        scope: base,
        icons: [
          { src: "icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icons/icon-512.png", sizes: "512x512", type: "image/png" },
          {
            src: "icons/maskable-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,woff2,wasm}"],
        globIgnores: ["vendor/opencv.js", "ocr/**"],
        navigateFallback: `${base}index.html`,
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        runtimeCaching: [
          {
            urlPattern: /\/vendor\/opencv\.js$/,
            handler: "CacheFirst",
            options: {
              cacheName: "acroscanner-vision",
              expiration: { maxEntries: 2, maxAgeSeconds: 60 * 60 * 24 * 120 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            urlPattern: /\/ocr\//,
            handler: "CacheFirst",
            options: {
              cacheName: "acroscanner-ocr",
              expiration: { maxEntries: 12, maxAgeSeconds: 60 * 60 * 24 * 120 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
  test: {
    environment: "jsdom",
    setupFiles: "./src/test/setup.ts",
    globals: true,
    css: true,
    exclude: ["**/node_modules/**", "**/dist/**", "e2e/**", "server/**"],
  },
});
