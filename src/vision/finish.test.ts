// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { loadOpencv } from "../test/loadOpencv";
import {
  backgroundKernel,
  boostSaturation,
  documentFinish,
  finishLut,
  normalizeBackground,
  oddSize,
} from "./finish";
import { DEFAULT_FINISH_PARAMS } from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any */

describe("finishLut", () => {
  const lut = finishLut(90, 232, 1.35);

  it("pasa a negro puro todo lo que está en el punto negro o debajo", () => {
    expect(lut[0]).toBe(0);
    expect(lut[60]).toBe(0);
    expect(lut[90]).toBe(0);
  });

  it("pasa a blanco puro todo lo que está en el punto blanco o encima", () => {
    expect(lut[232]).toBe(255);
    expect(lut[245]).toBe(255);
    expect(lut[255]).toBe(255);
  });

  it("sigue la fórmula clip((v − 90)/(232 − 90))^1.35 × 255", () => {
    for (const v of [100, 140, 161, 200, 231]) {
      const expected = Math.round(Math.pow((v - 90) / 142, 1.35) * 255);
      expect(lut[v]).toBe(expected);
    }
  });

  it("con gamma mayor que 1 oscurece los tonos medios", () => {
    const linear = finishLut(90, 232, 1);
    expect(lut[161]).toBeLessThan(linear[161]);
    expect(linear[161]).toBe(Math.round((71 / 142) * 255));
  });

  it("es creciente y aguanta valores extremos", () => {
    for (let v = 1; v < 256; v += 1)
      expect(lut[v]).toBeGreaterThanOrEqual(lut[v - 1]);
    const odd = finishLut(250, 100, 0);
    expect(odd[249]).toBe(0);
    expect(odd[255]).toBe(255);
  });
});

describe("boostSaturation", () => {
  it("multiplica la saturación y no pasa de 255", () => {
    const hsv = new Uint8Array([10, 100, 200, 60, 240, 50]);
    boostSaturation(hsv, 1.1, false);
    expect(Array.from(hsv)).toEqual([10, 110, 200, 60, 255, 50]);
  });

  it("con «solo azul» cambia únicamente los tonos azules con color", () => {
    const hsv = new Uint8Array([
      115,
      100,
      150, // azul de sello
      20,
      100,
      150, // naranja
      115,
      20,
      240, // casi gris azulado (papel)
    ]);
    boostSaturation(hsv, 1.5, true);
    expect(Array.from(hsv)).toEqual([
      115, 150, 150, 20, 100, 150, 115, 20, 240,
    ]);
  });
});

describe("tamaños", () => {
  it("la mediana es la doceava parte del lado mayor, impar y como mucho 255", () => {
    expect(backgroundKernel(700)).toBe(59);
    expect(backgroundKernel(5000)).toBe(255);
    expect(backgroundKernel(10)).toBe(3);
    expect(oddSize(25 * 0.4, 3, 255)).toBe(11);
  });
});

describe("normalizeBackground y documentFinish con OpenCV", () => {
  let cv: any;
  beforeAll(async () => {
    ({ cv } = await loadOpencv());
  }, 60_000);

  /**
   * Hoja de papel crema con una sombra fuerte que oscurece la izquierda,
   * líneas de texto negro y un sello azul.
   */
  function shadowedPage(width: number, height: number): any {
    const mat = new cv.Mat(height, width, cv.CV_8UC3);
    const data: Uint8Array = mat.data;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        // De 45 % de luz a la izquierda a 100 % a la derecha, más un degradado vertical.
        const light =
          (0.45 + 0.55 * (x / (width - 1))) * (0.9 + 0.1 * (y / (height - 1)));
        let r = 238;
        let g = 232;
        let b = 218;
        const textRow = y % 40 >= 18 && y % 40 < 22 && x > 30 && x < width - 30;
        const dx = x - width * 0.7;
        const dy = y - height * 0.7;
        const stamp = Math.hypot(dx, dy) < 50 && Math.hypot(dx, dy) > 38;
        if (textRow) [r, g, b] = [40, 38, 36];
        else if (stamp) [r, g, b] = [70, 90, 190];
        const i = (y * width + x) * 3;
        data[i] = Math.round(r * light);
        data[i + 1] = Math.round(g * light);
        data[i + 2] = Math.round(b * light);
      }
    }
    return mat;
  }

  function pixel(mat: any, x: number, y: number): number[] {
    const i = (y * mat.cols + x) * mat.channels();
    return Array.from(mat.data.slice(i, i + mat.channels()));
  }

  it("deja el papel cerca de 255 en toda la hoja aunque tenga sombra", () => {
    const src = shadowedPage(600, 400);
    // Antes: el papel en la sombra está muy oscuro.
    expect(pixel(src, 10, 10)[0]).toBeLessThan(110);

    const flat = normalizeBackground(cv, src);
    // Papel (filas sin texto) en la sombra, al centro y en la zona clara.
    for (const [x, y] of [
      [10, 10],
      [60, 8],
      [300, 30],
      [580, 390],
      [150, 270],
    ]) {
      for (const value of pixel(flat, x, y))
        expect(value).toBeGreaterThanOrEqual(245);
    }
    // El texto sigue oscuro, también dentro de la sombra.
    expect(pixel(flat, 60, 20)[0]).toBeLessThan(80);
    expect(pixel(flat, 400, 60)[0]).toBeLessThan(80);
    src.delete();
    flat.delete();
  });

  it("el acabado deja texto negro, papel blanco y el sello azul", () => {
    const src = shadowedPage(600, 400);
    const out = documentFinish(cv, src, DEFAULT_FINISH_PARAMS, false);
    expect(out.channels()).toBe(3);
    expect(pixel(out, 10, 10)).toEqual([255, 255, 255]);
    expect(pixel(out, 60, 20)[0]).toBeLessThan(20);
    // Borde del sello (radio ~44 px): el azul domina claramente.
    const [r, g, b] = pixel(
      out,
      Math.round(600 * 0.7 + 44),
      Math.round(400 * 0.7),
    );
    expect(b).toBeGreaterThan(r + 60);
    expect(b).toBeGreaterThan(g + 40);
    src.delete();
    out.delete();
  });

  it("en blanco y negro solo deja 0 y 255", () => {
    const src = shadowedPage(300, 200);
    const out = documentFinish(cv, src, DEFAULT_FINISH_PARAMS, true, 0.5);
    expect(out.channels()).toBe(1);
    const values = new Set<number>(out.data);
    expect([...values].sort((a, b) => a - b)).toEqual([0, 255]);
    expect(pixel(out, 5, 5)[0]).toBe(255);
    expect(pixel(out, 60, 20)[0]).toBe(0);
    src.delete();
    out.delete();
  });
});

describe("copia en el worker", () => {
  it("cv.worker.ts tiene exactamente las mismas funciones que finish.ts", () => {
    const read = (file: string) =>
      readFileSync(path.resolve(process.cwd(), file), "utf8");
    const tested = read("src/vision/finish.ts");
    const worker = read("src/workers/cv.worker.ts");
    const body = tested
      .slice(tested.indexOf("/**\n * El fondo se calcula"))
      .replace(/export (const|function) /g, "$1 ")
      .trim();
    const copy = worker
      .slice(
        worker.indexOf("// <acabado-documento>"),
        worker.indexOf("// </acabado-documento>"),
      )
      .split("\n")
      .slice(2)
      .join("\n")
      .trim();
    expect(copy).toBe(body);
  });
});
