import { describe, expect, it } from "vitest";
import type { Quad } from "./geometry";
import {
  applyHomography,
  columnProfile,
  defaultGuides,
  guideControl,
  guidePoint,
  guideSag,
  guidesAreStraight,
  rectifiedRow,
  refitGuides,
  sampleGuide,
  type GuideLine,
} from "./curve";

const quad: Quad = [
  { x: 100, y: 100 },
  { x: 700, y: 100 },
  { x: 700, y: 1000 },
  { x: 100, y: 1000 },
];

describe("defaultGuides", () => {
  it("coloca dos guías a 1/3 y 2/3 de la altura con 3 puntos sobre los bordes", () => {
    const [top, bottom] = defaultGuides(quad);
    expect(top.left).toEqual({ x: 100, y: 400 });
    expect(top.right).toEqual({ x: 700, y: 400 });
    expect(top.middle).toEqual({ x: 400, y: 400 });
    expect(bottom.left).toEqual({ x: 100, y: 700 });
    expect(bottom.right).toEqual({ x: 700, y: 700 });
    expect(bottom.middle).toEqual({ x: 400, y: 700 });
  });

  it("sigue los bordes de una hoja inclinada", () => {
    const tilted: Quad = [
      { x: 0, y: 0 },
      { x: 600, y: 60 },
      { x: 660, y: 960 },
      { x: 30, y: 900 },
    ];
    const [top] = defaultGuides(tilted);
    expect(top.left.x).toBeCloseTo(10, 5);
    expect(top.left.y).toBeCloseTo(300, 5);
    expect(top.right.x).toBeCloseTo(620, 5);
    expect(top.right.y).toBeCloseTo(360, 5);
  });

  it("las guías iniciales son rectas", () => {
    expect(guidesAreStraight(defaultGuides(quad))).toBe(true);
  });
});

describe("curva por tres puntos", () => {
  const line: GuideLine = {
    left: { x: 0, y: 100 },
    middle: { x: 300, y: 160 },
    right: { x: 600, y: 100 },
  };

  it("pasa por los tres puntos", () => {
    expect(guidePoint(line, 0)).toEqual(line.left);
    expect(guidePoint(line, 1)).toEqual(line.right);
    const middle = guidePoint(line, 0.5);
    expect(middle.x).toBeCloseTo(300, 6);
    expect(middle.y).toBeCloseTo(160, 6);
  });

  it("el punto de control duplica la flecha", () => {
    expect(guideControl(line)).toEqual({ x: 300, y: 220 });
  });

  it("mide la flecha como fracción de la cuerda", () => {
    expect(guideSag(line)).toBeCloseTo(0.1, 6);
    expect(guidesAreStraight([line, line])).toBe(false);
  });

  it("muestrea de izquierda a derecha", () => {
    const samples = sampleGuide(line, 8);
    expect(samples).toHaveLength(9);
    expect(samples[0]).toEqual(line.left);
    expect(samples[8]).toEqual(line.right);
    for (let i = 1; i < samples.length; i += 1) {
      expect(samples[i].x).toBeGreaterThan(samples[i - 1].x);
    }
  });
});

describe("refitGuides", () => {
  it("las guías acompañan a las esquinas conservando lo que movió el usuario", () => {
    const guides = defaultGuides(quad);
    guides[0] = { ...guides[0], middle: { x: 400, y: 430 } };
    const moved: Quad = [
      { x: 100, y: 130 },
      { x: 700, y: 130 },
      { x: 700, y: 1030 },
      { x: 100, y: 1030 },
    ];
    const next = refitGuides(guides, quad, moved);
    expect(next[0].left).toEqual({ x: 100, y: 430 });
    expect(next[0].middle).toEqual({ x: 400, y: 460 });
    expect(next[1].right).toEqual({ x: 700, y: 730 });
  });
});

describe("applyHomography", () => {
  it("la identidad no mueve el punto", () => {
    expect(applyHomography([1, 0, 0, 0, 1, 0, 0, 0, 1], { x: 3, y: 4 })).toEqual(
      { x: 3, y: 4 },
    );
  });

  it("divide por la coordenada homogénea", () => {
    const point = applyHomography([2, 0, 0, 0, 2, 0, 0, 0, 2], { x: 3, y: 4 });
    expect(point).toEqual({ x: 3, y: 4 });
  });
});

describe("columnProfile", () => {
  it("es cero en una guía recta", () => {
    const profile = columnProfile(
      [
        { x: 0, y: 50 },
        { x: 50, y: 50 },
        { x: 99, y: 50 },
      ],
      100,
    );
    expect(Array.from(profile.shift).every((value) => value === 0)).toBe(true);
    expect(profile.base[40]).toBeCloseTo(50, 6);
  });

  it("recoge la flecha en el centro y vale cero en los extremos", () => {
    const line: GuideLine = {
      left: { x: 0, y: 100 },
      middle: { x: 300, y: 130 },
      right: { x: 600, y: 100 },
    };
    const profile = columnProfile(sampleGuide(line, 64), 601);
    expect(profile.shift[0]).toBe(0);
    expect(profile.shift[600]).toBe(0);
    expect(profile.shift[300]).toBeCloseTo(30, 1);
    expect(profile.base[300]).toBeCloseTo(100, 6);
  });
});

describe("rectifiedRow", () => {
  it("con guías rectas no cambia la fila", () => {
    const top = { base: 100, shift: 0 };
    const bottom = { base: 200, shift: 0 };
    expect(rectifiedRow(150, top, bottom)).toBe(150);
  });

  it("lleva cada guía a su cuerda e interpola entre ambas", () => {
    const top = { base: 100, shift: 20 };
    const bottom = { base: 200, shift: 40 };
    expect(rectifiedRow(100, top, bottom)).toBe(120);
    expect(rectifiedRow(200, top, bottom)).toBe(240);
    expect(rectifiedRow(150, top, bottom)).toBe(180);
    expect(rectifiedRow(0, top, bottom)).toBe(0);
  });

  it("si las guías se cruzan usa el desplazamiento medio", () => {
    const top = { base: 200, shift: 10 };
    const bottom = { base: 100, shift: 30 };
    expect(rectifiedRow(50, top, bottom)).toBe(70);
  });
});
