import { describe, expect, it } from "vitest";
import { averageColor, contrastLut, rgbToHex, whitenColor } from "./enhance";

describe("whitenColor", () => {
  it("lleva el color elegido y los parecidos a blanco puro", () => {
    const data = new Uint8Array([
      220,
      205,
      170,
      255, // papel amarillento (el elegido)
      214,
      200,
      165,
      255, // papel un poco más oscuro
      30,
      28,
      25,
      255, // letra negra
    ]);
    whitenColor(data, 4, { r: 220, g: 205, b: 170 }, 20);
    expect(Array.from(data.slice(0, 3))).toEqual([255, 255, 255]);
    expect(Array.from(data.slice(4, 7))).toEqual([255, 255, 255]);
    // El texto sigue oscuro y no toca el canal alfa.
    expect(data[8]).toBeLessThan(60);
    expect(data[9]).toBeLessThan(60);
    expect(data[10]).toBeLessThan(60);
    expect(data[11]).toBe(255);
  });

  it("corrige el tono del papel en colores lejanos sin saltos bruscos", () => {
    const data = new Uint8Array([100, 100, 100]);
    whitenColor(data, 3, { r: 200, g: 200, b: 200 }, 10);
    expect(Array.from(data)).toEqual([127, 127, 127]);
  });

  it("mezcla suave entre la tolerancia y el doble", () => {
    const data = new Uint8Array([185, 185, 185]);
    // Distancia ≈ 26, tolerancia 20 → mezcla ~30 %.
    whitenColor(data, 3, { r: 200, g: 200, b: 200 }, 20);
    expect(data[0]).toBeGreaterThan(236);
    expect(data[0]).toBeLessThan(255);
  });
});

describe("contrastLut", () => {
  it("0 no cambia nada", () => {
    const lut = contrastLut(0);
    for (let i = 0; i < 256; i += 1) expect(lut[i]).toBe(i);
  });

  it("al subirlo el texto oscuro se oscurece más", () => {
    const lut = contrastLut(50);
    expect(lut[60]).toBeLessThan(60);
    expect(lut[220]).toBeGreaterThan(220);
    expect(lut[0]).toBe(0);
    expect(lut[255]).toBe(255);
  });

  it("al bajarlo se suaviza", () => {
    const lut = contrastLut(-50);
    expect(lut[0]).toBeGreaterThan(0);
  });
});

describe("averageColor", () => {
  it("promedia un cuadrado y respeta los bordes", () => {
    const width = 3;
    const height = 2;
    const data = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < width * height; i += 1) {
      data[i * 4] = i < 3 ? 100 : 200;
      data[i * 4 + 1] = 50;
      data[i * 4 + 2] = 0;
    }
    expect(averageColor(data, width, height, 0, 0, 1)).toEqual({
      r: 150,
      g: 50,
      b: 0,
    });
  });
});

it("rgbToHex", () => {
  expect(rgbToHex({ r: 255, g: 16, b: 0 })).toBe("#ff1000");
});
