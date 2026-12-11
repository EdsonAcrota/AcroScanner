import { readFileSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

/* eslint-disable @typescript-eslint/no-explicit-any */

let cached: Promise<{ cv: any }> | null = null;

/**
 * Carga el mismo OpenCV.js que usa la app (public/vendor/opencv.js) para
 * probar en Node las funciones que trabajan con Mats. El archivo es un script
 * UMD, así que se evalúa con su propio `module`. Se devuelve `{ cv }` porque
 * `cv` es un «thenable» y una promesa que lo devolviera directo no terminaría.
 */
export function loadOpencv(): Promise<{ cv: any }> {
  if (!cached) {
    cached = new Promise((resolve, reject) => {
      const file = path.resolve(process.cwd(), "public/vendor/opencv.js");
      const code = readFileSync(file, "utf8");
      const mod: { exports: any } = { exports: {} };
      const require = createRequire(file);
      new Function(
        "module",
        "exports",
        "require",
        "__dirname",
        "__filename",
        code,
      )(mod, mod.exports, require, path.dirname(file), file);
      const started = Date.now();
      const poll = () => {
        const cv = mod.exports;
        // `cv` tiene un `then` propio que no siempre se resuelve: se
        // entrega envuelto para que la promesa no lo espere.
        if (cv?.Mat) resolve({ cv });
        else if (Date.now() - started > 30_000)
          reject(new Error("OpenCV.js no se inicializó"));
        else setTimeout(poll, 20);
      };
      poll();
    });
  }
  return cached;
}
