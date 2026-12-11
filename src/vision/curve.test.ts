import { describe, expect, it } from "vitest";
import {
  CURVE_MAX,
  CURVE_MIN,
  clampCurve,
  curveHandleY,
  curveOffset,
} from "./curve";

describe("clampCurve", () => {
  it("limita la curvatura al rango permitido", () => {
    expect(clampCurve(0.5)).toBe(CURVE_MAX);
    expect(clampCurve(-0.5)).toBe(CURVE_MIN);
    expect(clampCurve(0.1)).toBe(0.1);
  });

  it("descarta valores no finitos", () => {
    expect(clampCurve(Number.NaN)).toBe(0);
    expect(clampCurve(Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe("curveOffset", () => {
  it("es cero en los bordes y máxima en el centro", () => {
    expect(curveOffset(0, 0.2)).toBe(0);
    expect(curveOffset(1, 0.2)).toBe(0);
    expect(curveOffset(0.5, 0.2)).toBeCloseTo(0.2, 5);
  });

  it("invierte el signo con la curvatura", () => {
    expect(curveOffset(0.25, 0.1)).toBeCloseTo(0.1 * Math.SQRT1_2, 5);
    expect(curveOffset(0.25, -0.1)).toBeCloseTo(-0.1 * Math.SQRT1_2, 5);
  });

  it("un punto fuera del rango se trata como borde", () => {
    expect(curveOffset(-3, 0.2)).toBe(0);
    expect(curveOffset(4, 0.2)).toBe(0);
  });
});

describe("curveHandleY", () => {
  it("coloca el punto en el centro con curvatura cero", () => {
    expect(curveHandleY(1000, 0)).toBe(500);
  });

  it("baja el punto con curvatura positiva", () => {
    expect(curveHandleY(1000, 0.2)).toBe(700);
    expect(curveHandleY(1000, -0.2)).toBe(300);
  });
});
