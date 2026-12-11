import { describe, expect, it } from "vitest";
import {
  clampView,
  contentOrigin,
  FIT_VIEW,
  fitSize,
  MAX_ZOOM,
  wheelFactor,
  zoomAround,
} from "./zoom";

const viewport = { width: 800, height: 600 };

describe("zoom del lienzo", () => {
  it("el tamaño base cabe en la ventana respetando la forma", () => {
    expect(fitSize(viewport, 0.5, 20)).toEqual({ width: 280, height: 560 });
    expect(fitSize(viewport, 2, 0)).toEqual({ width: 800, height: 400 });
  });

  it("sin zoom el contenido queda centrado y no se puede desplazar", () => {
    const base = { width: 400, height: 300 };
    expect(contentOrigin(FIT_VIEW, viewport, base)).toEqual({ x: 200, y: 150 });
    expect(
      clampView({ scale: 1, panX: 90, panY: -40 }, viewport, base),
    ).toEqual(FIT_VIEW);
  });

  it("mantiene fijo el punto bajo el cursor al acercar", () => {
    const base = { width: 400, height: 300 };
    const cursor = { x: 420, y: 280 };
    const before = contentOrigin(FIT_VIEW, viewport, base);
    const contentPoint = {
      x: (cursor.x - before.x) / 1,
      y: (cursor.y - before.y) / 1,
    };
    const next = zoomAround(FIT_VIEW, 3, cursor.x, cursor.y, viewport, base);
    const after = contentOrigin(next, viewport, base);
    expect(next.scale).toBe(3);
    expect(after.x + contentPoint.x * 3).toBeCloseTo(cursor.x);
    expect(after.y + contentPoint.y * 3).toBeCloseTo(cursor.y);
  });

  it("cerca del borde no deja ver más allá del contenido", () => {
    const base = { width: 400, height: 300 };
    const next = zoomAround(FIT_VIEW, 3, 200, 150, viewport, base);
    const origin = contentOrigin(next, viewport, base);
    expect(origin.x).toBeLessThanOrEqual(0);
    expect(origin.y).toBeLessThanOrEqual(0);
  });

  it("limita el zoom y el desplazamiento a los bordes del contenido", () => {
    const base = { width: 400, height: 300 };
    const far = clampView(
      { scale: 20, panX: 99999, panY: -99999 },
      viewport,
      base,
    );
    expect(far.scale).toBe(MAX_ZOOM);
    expect(far.panX).toBe((400 * MAX_ZOOM - 800) / 2);
    expect(far.panY).toBe(-(300 * MAX_ZOOM - 600) / 2);
    expect(
      clampView({ scale: 0.2, panX: 0, panY: 0 }, viewport, base).scale,
    ).toBe(1);
  });

  it("la rueda hacia arriba acerca y hacia abajo aleja", () => {
    expect(wheelFactor(-100, false)).toBeGreaterThan(1);
    expect(wheelFactor(100, false)).toBeLessThan(1);
    expect(wheelFactor(-10, true)).toBeGreaterThan(wheelFactor(-10, false));
  });
});
