import { describe, expect, it } from "vitest";
import { A4_300_DPI, coverInside, fitInside } from "./paper";

describe("fitInside", () => {
  it("encaja una foto horizontal sin deformarla", () => {
    const rectangle = fitInside(800, 600);

    expect(rectangle.width).toBe(2480);
    expect(rectangle.height).toBe(1860);
    expect(rectangle.scale).toBeCloseTo(3.1, 5);
    expect(rectangle.x).toBe(0);
    expect(rectangle.y).toBe((3508 - 1860) / 2);
  });

  it("encaja una foto vertical por la altura", () => {
    const rectangle = fitInside(600, 900);

    expect(rectangle.height).toBe(3508);
    expect(rectangle.width).toBeCloseTo(2338.67, 1);
    expect(rectangle.y).toBe(0);
    expect(rectangle.x).toBeGreaterThan(0);
  });

  it("mantiene la proporción original", () => {
    const rectangle = fitInside(1200, 500);

    expect(rectangle.width / rectangle.height).toBeCloseTo(1200 / 500, 6);
    expect(rectangle.width).toBeLessThanOrEqual(A4_300_DPI.width);
    expect(rectangle.height).toBeLessThanOrEqual(A4_300_DPI.height);
  });

  it("centra el contenido en ambos ejes", () => {
    const rectangle = fitInside(1000, 1000);

    expect(rectangle.x * 2 + rectangle.width).toBeCloseTo(
      A4_300_DPI.width,
      6,
    );
    expect(rectangle.y * 2 + rectangle.height).toBeCloseTo(
      A4_300_DPI.height,
      6,
    );
  });

  it("rechaza dimensiones inválidas", () => {
    expect(() => fitInside(0, 100)).toThrow();
    expect(() => fitInside(100, 0)).toThrow();
    expect(() => fitInside(100, 100, 0, 100)).toThrow();
  });
});

describe("coverInside", () => {
  it("llena el A4 y recorta el sobrante sin deformar", () => {
    const rectangle = coverInside(800, 600);

    expect(rectangle.height).toBe(3508);
    expect(rectangle.width).toBeGreaterThan(A4_300_DPI.width);
    expect(rectangle.x).toBeLessThan(0);
    expect(rectangle.y).toBe(0);
    expect(rectangle.width / rectangle.height).toBeCloseTo(800 / 600, 6);
  });

  it("centra el recorte sobrante", () => {
    const rectangle = coverInside(600, 900);

    expect(rectangle.width).toBeCloseTo(2480, 6);
    expect(rectangle.height).toBeGreaterThan(A4_300_DPI.height);
    expect(rectangle.y).toBeLessThan(0);
    expect(rectangle.x).toBeCloseTo(0, 6);
  });
});
