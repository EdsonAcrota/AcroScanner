import { describe, expect, it } from "vitest";
import {
  clampPoint,
  clampToArea,
  isConvex,
  orderCorners,
  outputSize,
  quadArea,
  scaleQuad,
  type Quad,
} from "./geometry";

describe("orderCorners", () => {
  it("ordena esquinas desordenadas como TL, TR, BR, BL", () => {
    const ordered = orderCorners([
      { x: 90, y: 95 },
      { x: 5, y: 8 },
      { x: 100, y: 4 },
      { x: 2, y: 100 },
    ]);

    expect(ordered[0]).toEqual({ x: 5, y: 8 });
    expect(ordered[1]).toEqual({ x: 100, y: 4 });
    expect(ordered[2]).toEqual({ x: 90, y: 95 });
    expect(ordered[3]).toEqual({ x: 2, y: 100 });
  });

  it("admite un cuadrilátero girado", () => {
    const ordered = orderCorners([
      { x: 60, y: 10 },
      { x: 110, y: 60 },
      { x: 60, y: 110 },
      { x: 10, y: 60 },
    ]);

    expect(ordered[0]).toEqual({ x: 10, y: 60 });
    expect(ordered[1]).toEqual({ x: 60, y: 10 });
    expect(ordered[2]).toEqual({ x: 110, y: 60 });
    expect(ordered[3]).toEqual({ x: 60, y: 110 });
  });

  it("rechaza un número distinto de cuatro puntos", () => {
    expect(() => orderCorners([{ x: 0, y: 0 }])).toThrow();
  });
});

describe("quadArea", () => {
  it("calcula el área de un cuadrado", () => {
    const square: Quad = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ];
    expect(quadArea(square)).toBe(100);
  });
});

describe("isConvex", () => {
  it("acepta un rectángulo", () => {
    const rect: Quad = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ];
    expect(isConvex(rect)).toBe(true);
  });

  it("rechaza un cuadrilátero cruzado", () => {
    const bowtie: Quad = [
      { x: 0, y: 0 },
      { x: 10, y: 10 },
      { x: 10, y: 0 },
      { x: 0, y: 10 },
    ];
    expect(isConvex(bowtie)).toBe(false);
  });
});

describe("outputSize", () => {
  it("usa el mayor de los lados opuestos", () => {
    const quad: Quad = [
      { x: 0, y: 0 },
      { x: 200, y: 0 },
      { x: 200, y: 100 },
      { x: 0, y: 100 },
    ];
    expect(outputSize(quad)).toEqual({ width: 200, height: 100 });
  });

  it("limita el lado mayor", () => {
    const quad: Quad = [
      { x: 0, y: 0 },
      { x: 8000, y: 0 },
      { x: 8000, y: 4000 },
      { x: 0, y: 4000 },
    ];
    expect(outputSize(quad, 4096)).toEqual({ width: 4096, height: 2048 });
  });
});

describe("clampPoint y scaleQuad", () => {
  it("mantiene el punto dentro de la imagen", () => {
    expect(clampPoint({ x: -5, y: 120 }, 100, 100)).toEqual({ x: 0, y: 99 });
  });

  it("deja el punto en el margen alrededor de la foto, sin pasarse", () => {
    expect(clampToArea({ x: -5, y: 108 }, 100, 100, 10)).toEqual({
      x: -5,
      y: 108,
    });
    expect(clampToArea({ x: -50, y: 300 }, 100, 100, 10)).toEqual({
      x: -10,
      y: 110,
    });
  });

  it("escala las cuatro esquinas", () => {
    const quad: Quad = [
      { x: 1, y: 2 },
      { x: 3, y: 4 },
      { x: 5, y: 6 },
      { x: 7, y: 8 },
    ];
    expect(scaleQuad(quad, 2, 3)[3]).toEqual({ x: 14, y: 24 });
  });
});
