import { describe, expect, it } from "vitest";
import type { Quad } from "./geometry";
import {
  addGuide,
  applyHomography,
  columnProfile,
  defaultEdges,
  defaultGuideLine,
  edgeLine,
  framePath,
  guideControl,
  guidePoint,
  guideSag,
  isFlat,
  MAX_GUIDES,
  nextGuideFraction,
  rectifiedColumn,
  rectifiedRow,
  refitEdges,
  refitGuides,
  sampleGuide,
  type CurveGuide,
  type GuideLine,
} from "./curve";

const quad: Quad = [
  { x: 100, y: 100 },
  { x: 700, y: 100 },
  { x: 700, y: 1000 },
  { x: 100, y: 1000 },
];

describe("puntos de curvatura de los bordes", () => {
  it("empiezan en el centro de cada lado", () => {
    expect(defaultEdges(quad)).toEqual({
      top: { x: 400, y: 100 },
      right: { x: 700, y: 550 },
      bottom: { x: 400, y: 1000 },
      left: { x: 100, y: 550 },
    });
  });

  it("cada lado es la curva esquina → punto → esquina", () => {
    const edges = defaultEdges(quad);
    expect(edgeLine(quad, edges, "left")).toEqual({
      left: { x: 100, y: 100 },
      middle: { x: 100, y: 550 },
      right: { x: 100, y: 1000 },
    });
    expect(edgeLine(quad, edges, "bottom").left).toEqual({ x: 100, y: 1000 });
  });

  it("con bordes rectos y sin guías la hoja es plana", () => {
    expect(isFlat(quad, { edges: defaultEdges(quad), guides: [] })).toBe(true);
    expect(isFlat(null, null)).toBe(true);
  });

  it("un borde curvado hace que se aplane", () => {
    const edges = { ...defaultEdges(quad), top: { x: 400, y: 140 } };
    expect(isFlat(quad, { edges, guides: [] })).toBe(false);
  });

  it("mover el punto a lo largo del lado no lo curva", () => {
    const edges = { ...defaultEdges(quad), top: { x: 450, y: 100 } };
    expect(isFlat(quad, { edges, guides: [] })).toBe(true);
  });

  it("acompañan a las esquinas conservando lo que movió el usuario", () => {
    const edges = { ...defaultEdges(quad), right: { x: 730, y: 550 } };
    const moved: Quad = [
      { x: 100, y: 100 },
      { x: 760, y: 100 },
      { x: 760, y: 1000 },
      { x: 100, y: 1000 },
    ];
    const next = refitEdges(edges, quad, moved);
    expect(next.right).toEqual({ x: 790, y: 550 });
    expect(next.top).toEqual({ x: 430, y: 100 });
    expect(next.left).toEqual({ x: 100, y: 550 });
  });

  it("el marco se dibuja con un tramo curvo por lado", () => {
    const path = framePath(quad, defaultEdges(quad));
    expect(path.startsWith("M 100 100")).toBe(true);
    expect(path.match(/Q /g)).toHaveLength(4);
    expect(path.endsWith("Z")).toBe(true);
  });
});

describe("líneas guía opcionales", () => {
  it("no hay guías hasta que el usuario las agrega", () => {
    expect(isFlat(quad, { edges: defaultEdges(quad), guides: [] })).toBe(true);
  });

  it("la primera guía va al centro y las siguientes al mayor hueco", () => {
    expect(nextGuideFraction([])).toBe(0.5);
    let guides: CurveGuide[] = addGuide([], quad);
    expect(guides[0].left).toEqual({ x: 100, y: 550 });
    expect(guides[0].middle).toEqual({ x: 400, y: 550 });
    guides = addGuide(guides, quad);
    expect(guides[1].fraction).toBe(0.25);
    guides = addGuide(guides, quad);
    expect(guides[2].fraction).toBe(0.75);
  });

  it("no pasa del máximo de guías", () => {
    let guides: CurveGuide[] = [];
    for (let i = 0; i < MAX_GUIDES + 3; i += 1) guides = addGuide(guides, quad);
    expect(guides).toHaveLength(MAX_GUIDES);
  });

  it("sigue los bordes de una hoja inclinada", () => {
    const tilted: Quad = [
      { x: 0, y: 0 },
      { x: 600, y: 60 },
      { x: 660, y: 960 },
      { x: 30, y: 900 },
    ];
    const line = defaultGuideLine(tilted, 1 / 3);
    expect(line.left.x).toBeCloseTo(10, 5);
    expect(line.left.y).toBeCloseTo(300, 5);
    expect(line.right.x).toBeCloseTo(620, 5);
    expect(line.right.y).toBeCloseTo(360, 5);
  });

  it("una guía curvada hace que se aplane", () => {
    const [guide] = addGuide([], quad);
    const curved = { ...guide, middle: { x: 400, y: 600 } };
    expect(isFlat(quad, { edges: defaultEdges(quad), guides: [curved] })).toBe(
      false,
    );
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
    const guides = addGuide(addGuide([], quad), quad);
    guides[0] = { ...guides[0], middle: { x: 400, y: 580 } };
    const moved: Quad = [
      { x: 100, y: 130 },
      { x: 700, y: 130 },
      { x: 700, y: 1030 },
      { x: 100, y: 1030 },
    ];
    const next = refitGuides(guides, quad, moved);
    expect(next[0].left).toEqual({ x: 100, y: 580 });
    expect(next[0].middle).toEqual({ x: 400, y: 610 });
    expect(next[1].right).toEqual({ x: 700, y: 355 });
    expect(next[1].fraction).toBe(0.25);
  });
});

describe("applyHomography", () => {
  it("la identidad no mueve el punto", () => {
    expect(
      applyHomography([1, 0, 0, 0, 1, 0, 0, 0, 1], { x: 3, y: 4 }),
    ).toEqual({ x: 3, y: 4 });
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
  it("con curvas rectas no cambia la fila", () => {
    const anchors = [
      { base: 0, shift: 0 },
      { base: 100, shift: 0 },
      { base: 200, shift: 0 },
    ];
    expect(rectifiedRow(150, anchors)).toBe(150);
    expect(rectifiedRow(150, [])).toBe(150);
  });

  it("lleva cada curva a su cuerda e interpola entre vecinas", () => {
    const anchors = [
      { base: 0, shift: 10 },
      { base: 100, shift: 20 },
      { base: 200, shift: 40 },
    ];
    expect(rectifiedRow(0, anchors)).toBe(10);
    expect(rectifiedRow(50, anchors)).toBe(65);
    expect(rectifiedRow(100, anchors)).toBe(120);
    expect(rectifiedRow(150, anchors)).toBe(180);
    expect(rectifiedRow(200, anchors)).toBe(240);
  });

  it("fuera de las curvas mantiene el desplazamiento del extremo", () => {
    const anchors = [
      { base: 10, shift: 5 },
      { base: 90, shift: -5 },
    ];
    expect(rectifiedRow(0, anchors)).toBe(5);
    expect(rectifiedRow(100, anchors)).toBe(95);
  });

  it("si dos curvas casi coinciden usa el desplazamiento medio", () => {
    const anchors = [
      { base: 100, shift: 10 },
      { base: 100.5, shift: 30 },
      { base: 300, shift: 0 },
    ];
    expect(rectifiedRow(100.2, anchors)).toBeCloseTo(120.2, 6);
  });
});

describe("rectifiedColumn", () => {
  it("reparte el desplazamiento de los lados a lo ancho", () => {
    expect(rectifiedColumn(0, 101, 10, -20)).toBe(10);
    expect(rectifiedColumn(100, 101, 10, -20)).toBe(80);
    expect(rectifiedColumn(50, 101, 10, -20)).toBe(45);
    expect(rectifiedColumn(50, 101, 0, 0)).toBe(50);
  });
});
