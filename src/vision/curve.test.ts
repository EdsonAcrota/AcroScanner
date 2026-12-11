import { describe, expect, it } from "vitest";
import type { Point, Quad } from "./geometry";
import {
  addGuide,
  applyHomography,
  buildFlattenGrid,
  createFlattener,
  curveFunction,
  evalCurve,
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

  it("una guía, aunque sea recta, hace que se aplane", () => {
    const [guide] = addGuide([], quad);
    expect(isFlat(quad, { edges: defaultEdges(quad), guides: [guide] })).toBe(
      false,
    );
    const [column] = addGuide([], quad, "vertical");
    expect(
      isFlat(quad, {
        edges: defaultEdges(quad),
        guides: [],
        verticalGuides: [column],
      }),
    ).toBe(false);
  });

  it("una guía vertical se apoya en los bordes superior e inferior", () => {
    const line = defaultGuideLine(quad, 0.25, "vertical");
    expect(line.left).toEqual({ x: 250, y: 100 });
    expect(line.right).toEqual({ x: 250, y: 1000 });
    expect(line.middle).toEqual({ x: 250, y: 550 });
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

// --- Aplanado con guías -----------------------------------------------------

const W = 400;
const H = 600;

/** Curva de tres puntos ya en el espacio enderezado, muestreada. */
function curve(left: Point, middle: Point, right: Point): Point[] {
  return sampleGuide({ left, middle, right }, 96);
}

function straightFrame() {
  return {
    top: curve({ x: 0, y: 0 }, { x: W / 2 - 0.5, y: 0 }, { x: W - 1, y: 0 }),
    bottom: curve(
      { x: 0, y: H - 1 },
      { x: W / 2 - 0.5, y: H - 1 },
      { x: W - 1, y: H - 1 },
    ),
    left: curve({ x: 0, y: 0 }, { x: 0, y: H / 2 - 0.5 }, { x: 0, y: H - 1 }),
    right: curve(
      { x: W - 1, y: 0 },
      { x: W - 1, y: H / 2 - 0.5 },
      { x: W - 1, y: H - 1 },
    ),
    guides: [] as Point[][],
    verticalGuides: [] as Point[][],
  };
}

/** Distancia de un punto a una polilínea. */
function distanceToCurve(point: Point, points: Point[]): number {
  let best = Infinity;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = dx * dx + dy * dy;
    const t =
      length < 1e-12
        ? 0
        : Math.min(
            1,
            Math.max(0, ((point.x - a.x) * dx + (point.y - a.y) * dy) / length),
          );
    best = Math.min(
      best,
      Math.hypot(point.x - (a.x + dx * t), point.y - (a.y + dy * t)),
    );
  }
  return best;
}

/**
 * Dónde cae en el resultado un punto del espacio enderezado: el píxel cuyo
 * origen está más cerca (búsqueda directa, solo para las pruebas).
 */
function whereItLands(
  flattener: ReturnType<typeof createFlattener>,
  target: Point,
): Point {
  const out = { x: 0, y: 0 };
  let best = Infinity;
  let found = { x: 0, y: 0 };
  for (let v = 0; v < H; v += 1) {
    for (let u = 0; u < W; u += 1) {
      flattener.map(u, v, out);
      const d = (out.x - target.x) ** 2 + (out.y - target.y) ** 2;
      if (d < best) {
        best = d;
        found = { x: u, y: v };
      }
    }
  }
  return found;
}

describe("curveFunction / evalCurve", () => {
  it("interpola entre muestras y sigue recta fuera de ellas", () => {
    const fn = curveFunction([
      { x: 10, y: 0 },
      { x: 0, y: 10 },
      { x: 20, y: 10 },
    ]);
    expect(evalCurve(fn, 5)).toBeCloseTo(5, 9);
    expect(evalCurve(fn, 15)).toBeCloseTo(5, 9);
    expect(evalCurve(fn, 30)).toBeCloseTo(20, 9);
    expect(evalCurve(fn, -10)).toBeCloseTo(20, 9);
  });
});

describe("aplanado con guías horizontales y verticales", () => {
  it("con todo recto y sin guías no mueve nada", () => {
    const flattener = createFlattener(buildFlattenGrid(straightFrame(), W, H));
    const out = { x: 0, y: 0 };
    for (const [u, v] of [
      [0, 0],
      [123, 456],
      [W - 1, H - 1],
      [W - 1, 0],
    ]) {
      flattener.map(u, v, out);
      expect(out.x).toBeCloseTo(u, 6);
      expect(out.y).toBeCloseTo(v, 6);
    }
  });

  it("una guía horizontal curvada e inclinada queda en una sola fila", () => {
    const frame = straightFrame();
    const guide = curve(
      { x: 0, y: 280 },
      { x: W / 2, y: 345 },
      { x: W - 1, y: 320 },
    );
    frame.guides = [guide];
    const grid = buildFlattenGrid(frame, W, H);
    expect(grid.rows).toHaveLength(3);
    const row = grid.rows[1];
    expect(Number.isInteger(row)).toBe(true);
    const flattener = createFlattener(grid);

    // Toda la fila de la guía viene de la guía.
    const out = { x: 0, y: 0 };
    for (let u = 0; u < W; u += 7) {
      flattener.map(u, row, out);
      expect(distanceToCurve(out, guide)).toBeLessThan(0.01);
    }
    // Y al revés: los puntos de la guía caen todos en esa fila.
    for (const index of [0, 20, 48, 70, 96]) {
      const landed = whereItLands(flattener, guide[index]);
      expect(Math.abs(landed.y - row)).toBeLessThanOrEqual(1);
    }
  });

  it("una guía vertical queda en una sola columna", () => {
    const frame = straightFrame();
    const guide = curve(
      { x: 150, y: 0 },
      { x: 110, y: H / 2 },
      { x: 135, y: H - 1 },
    );
    frame.verticalGuides = [guide];
    const grid = buildFlattenGrid(frame, W, H);
    expect(grid.cols).toHaveLength(3);
    const column = grid.cols[1];
    const flattener = createFlattener(grid);

    const out = { x: 0, y: 0 };
    for (let v = 0; v < H; v += 9) {
      flattener.map(column, v, out);
      expect(distanceToCurve(out, guide)).toBeLessThan(0.01);
    }
    for (const index of [0, 30, 48, 80, 96]) {
      const landed = whereItLands(flattener, guide[index]);
      expect(Math.abs(landed.x - column)).toBeLessThanOrEqual(1);
    }
  });

  it("varias guías de los dos tipos con bordes curvados quedan rectas a la vez", () => {
    const frame = straightFrame();
    frame.top = curve({ x: 0, y: 0 }, { x: W / 2, y: 25 }, { x: W - 1, y: 0 });
    frame.left = curve({ x: 0, y: 0 }, { x: 18, y: H / 2 }, { x: 0, y: H - 1 });
    const guides = [
      curve({ x: 0, y: 150 }, { x: W / 2, y: 180 }, { x: W - 1, y: 145 }),
      curve({ x: 0, y: 330 }, { x: W / 2, y: 350 }, { x: W - 1, y: 310 }),
      curve({ x: 0, y: 470 }, { x: W / 2, y: 500 }, { x: W - 1, y: 480 }),
    ];
    const verticals = [
      curve({ x: 120, y: 0 }, { x: 105, y: H / 2 }, { x: 118, y: H - 1 }),
      curve({ x: 280, y: 0 }, { x: 290, y: H / 2 }, { x: 270, y: H - 1 }),
    ];
    // El orden en que se agregan no importa.
    frame.guides = [guides[2], guides[0], guides[1]];
    frame.verticalGuides = [verticals[1], verticals[0]];
    const grid = buildFlattenGrid(frame, W, H);
    expect(grid.rows).toHaveLength(5);
    expect(grid.cols).toHaveLength(4);
    const flattener = createFlattener(grid);
    const out = { x: 0, y: 0 };

    const horizontals = [frame.top, ...guides, frame.bottom];
    horizontals.forEach((points, k) => {
      for (let u = 0; u < W; u += 11) {
        flattener.map(u, grid.rows[k], out);
        expect(distanceToCurve(out, points)).toBeLessThan(0.01);
      }
    });
    const columns = [frame.left, ...verticals, frame.right];
    columns.forEach((points, j) => {
      for (let v = 0; v < H; v += 13) {
        flattener.map(grid.cols[j], v, out);
        expect(distanceToCurve(out, points)).toBeLessThan(0.01);
      }
    });
    // Los cruces de las guías caen en su fila y su columna.
    const landed = whereItLands(flattener, grid.nodes[2][1]);
    expect(landed).toEqual({ x: grid.cols[1], y: grid.rows[2] });
  });

  it("descarta una guía fuera de la hoja o encima de otra", () => {
    const frame = straightFrame();
    const flat = (y: number) =>
      curve({ x: 0, y }, { x: W / 2, y }, { x: W - 1, y });
    frame.guides = [flat(200), flat(201), flat(H + 50), flat(-20)];
    const grid = buildFlattenGrid(frame, W, H);
    expect(grid.rows).toEqual([0, 200, H - 1]);
  });
});
