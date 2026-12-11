import type { Point, Quad } from "./geometry";

/**
 * Curvatura de la hoja.
 *
 * - Bordes: cada lado del marco tiene un punto de curvatura (al centro del
 *   lado). El lado es la parábola que pasa por sus dos esquinas y ese punto;
 *   si el borde del papel está curvado, el usuario arrastra el punto sobre él.
 * - Líneas guía (opcionales): líneas horizontales con tres puntos (izquierdo,
 *   central y derecho) que el usuario lleva sobre un renglón de texto, y
 *   líneas verticales (punto superior, central e inferior) que lleva sobre un
 *   margen o una columna. En el resultado cada guía horizontal queda como una
 *   línea horizontal recta y cada guía vertical como una línea vertical recta.
 *
 * Con bordes rectos y sin guías la hoja es plana y se usa el enderezado de
 * siempre.
 */
/**
 * Curva de tres puntos. En una guía vertical `left` es el punto superior y
 * `right` el inferior.
 */
export interface GuideLine {
  left: Point;
  middle: Point;
  right: Point;
}

/**
 * Línea guía colocada por el usuario; `fraction` es su posición inicial en la
 * hoja: la altura en una guía horizontal, el avance de izquierda a derecha en
 * una vertical.
 */
export interface CurveGuide extends GuideLine {
  fraction: number;
}

export type GuidePointKey = keyof GuideLine;

export type EdgeKey = "top" | "right" | "bottom" | "left";

export const EDGE_KEYS: EdgeKey[] = ["top", "right", "bottom", "left"];

/** Punto de curvatura de cada lado del marco. */
export type EdgeHandles = Record<EdgeKey, Point>;

export type GuideDirection = "horizontal" | "vertical";

/** Lo que el worker necesita para aplanar: bordes y guías, en píxeles de la vista previa. */
export interface Curvature {
  edges: EdgeHandles;
  /** Guías horizontales: cada una queda como una fila recta del resultado. */
  guides: GuideLine[];
  /** Guías verticales: cada una queda como una columna recta del resultado. */
  verticalGuides?: GuideLine[];
}

/** Máximo de líneas guía de cada tipo que se pueden agregar. */
export const MAX_GUIDES = 6;

/** Por debajo de esta flecha (fracción de la cuerda) una curva se considera recta. */
export const STRAIGHT_TOLERANCE = 0.002;

function lerp(a: Point, b: Point, t: number): Point {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

function midpoint(a: Point, b: Point): Point {
  return lerp(a, b, 0.5);
}

function offset(point: Point, from: Point, to: Point): Point {
  return { x: to.x + (point.x - from.x), y: to.y + (point.y - from.y) };
}

// --- Bordes -----------------------------------------------------------------

/** Esquinas de inicio y fin de cada lado (de izquierda a derecha, de arriba abajo). */
export function edgeEnds(quad: Quad, key: EdgeKey): [Point, Point] {
  const [topLeft, topRight, bottomRight, bottomLeft] = quad;
  switch (key) {
    case "top":
      return [topLeft, topRight];
    case "right":
      return [topRight, bottomRight];
    case "bottom":
      return [bottomLeft, bottomRight];
    case "left":
      return [topLeft, bottomLeft];
  }
}

/** Bordes rectos: cada punto de curvatura en el centro de su lado. */
export function defaultEdges(quad: Quad): EdgeHandles {
  const edges = {} as EdgeHandles;
  for (const key of EDGE_KEYS) {
    const [start, end] = edgeEnds(quad, key);
    edges[key] = midpoint(start, end);
  }
  return edges;
}

/** Al mover una esquina, cada punto conserva su desplazamiento respecto al centro del lado. */
export function refitEdges(
  edges: EdgeHandles,
  previous: Quad,
  next: Quad,
): EdgeHandles {
  const before = defaultEdges(previous);
  const after = defaultEdges(next);
  const result = {} as EdgeHandles;
  for (const key of EDGE_KEYS) {
    result[key] = offset(edges[key], before[key], after[key]);
  }
  return result;
}

/** El lado como curva de tres puntos: esquina, punto de curvatura, esquina. */
export function edgeLine(
  quad: Quad,
  edges: EdgeHandles,
  key: EdgeKey,
): GuideLine {
  const [left, right] = edgeEnds(quad, key);
  return { left, middle: edges[key], right };
}

/** Trazo SVG del marco con sus lados curvos. */
export function framePath(quad: Quad, edges: EdgeHandles): string {
  const [topLeft, topRight, bottomRight, bottomLeft] = quad;
  const q = (start: Point, middle: Point, end: Point): string => {
    const control = guideControl({ left: start, middle, right: end });
    return `Q ${control.x} ${control.y} ${end.x} ${end.y}`;
  };
  return [
    `M ${topLeft.x} ${topLeft.y}`,
    q(topLeft, edges.top, topRight),
    q(topRight, edges.right, bottomRight),
    q(bottomRight, edges.bottom, bottomLeft),
    q(bottomLeft, edges.left, topLeft),
    "Z",
  ].join(" ");
}

// --- Líneas guía ------------------------------------------------------------

/**
 * Guía recta en una posición dada. La horizontal se apoya en los bordes
 * izquierdo y derecho; la vertical, en los bordes superior e inferior.
 */
export function defaultGuideLine(
  quad: Quad,
  fraction: number,
  direction: GuideDirection = "horizontal",
): CurveGuide {
  const [topLeft, topRight, bottomRight, bottomLeft] = quad;
  const left =
    direction === "horizontal"
      ? lerp(topLeft, bottomLeft, fraction)
      : lerp(topLeft, topRight, fraction);
  const right =
    direction === "horizontal"
      ? lerp(topRight, bottomRight, fraction)
      : lerp(bottomLeft, bottomRight, fraction);
  return { fraction, left, middle: midpoint(left, right), right };
}

/** Altura para una guía nueva: el centro del mayor hueco libre de la hoja. */
export function nextGuideFraction(guides: CurveGuide[]): number {
  const stops = [0, ...guides.map((guide) => guide.fraction), 1].sort(
    (a, b) => a - b,
  );
  let best = 0.5;
  let widest = -1;
  for (let index = 1; index < stops.length; index += 1) {
    const gap = stops[index] - stops[index - 1];
    if (gap > widest + 1e-9) {
      widest = gap;
      best = (stops[index] + stops[index - 1]) / 2;
    }
  }
  return best;
}

/** Agrega una guía recta en el mayor hueco libre (sin pasar de MAX_GUIDES). */
export function addGuide(
  guides: CurveGuide[],
  quad: Quad,
  direction: GuideDirection = "horizontal",
): CurveGuide[] {
  if (guides.length >= MAX_GUIDES) return guides;
  return [
    ...guides,
    defaultGuideLine(quad, nextGuideFraction(guides), direction),
  ];
}

/** Las guías acompañan a las esquinas conservando lo que movió el usuario. */
export function refitGuides(
  guides: CurveGuide[],
  previous: Quad,
  next: Quad,
  direction: GuideDirection = "horizontal",
): CurveGuide[] {
  return guides.map((guide) => {
    const before = defaultGuideLine(previous, guide.fraction, direction);
    const after = defaultGuideLine(next, guide.fraction, direction);
    return {
      fraction: guide.fraction,
      left: offset(guide.left, before.left, after.left),
      middle: offset(guide.middle, before.middle, after.middle),
      right: offset(guide.right, before.right, after.right),
    };
  });
}

// --- Curvas de tres puntos --------------------------------------------------

/**
 * Punto de control de la Bézier cuadrática que pasa por `middle` en t = 0.5.
 * Sirve tanto para dibujar la curva en SVG (comando Q) como para muestrearla.
 */
export function guideControl(line: GuideLine): Point {
  return {
    x: 2 * line.middle.x - (line.left.x + line.right.x) / 2,
    y: 2 * line.middle.y - (line.left.y + line.right.y) / 2,
  };
}

/** Punto de la curva en t ∈ [0, 1]: t = 0 inicio, 0.5 punto central, 1 fin. */
export function guidePoint(line: GuideLine, t: number): Point {
  const control = guideControl(line);
  const u = 1 - t;
  return {
    x: u * u * line.left.x + 2 * u * t * control.x + t * t * line.right.x,
    y: u * u * line.left.y + 2 * u * t * control.y + t * t * line.right.y,
  };
}

/** Muestras ordenadas del inicio al fin de la curva. */
export function sampleGuide(line: GuideLine, samples = 64): Point[] {
  const count = Math.max(2, Math.round(samples));
  return Array.from({ length: count + 1 }, (_, index) =>
    guidePoint(line, index / count),
  );
}

/** Flecha: distancia del punto central a la cuerda, en fracción de la cuerda. */
export function guideSag(line: GuideLine): number {
  const dx = line.right.x - line.left.x;
  const dy = line.right.y - line.left.y;
  const chord = Math.hypot(dx, dy);
  if (chord < 1e-6) return 0;
  const cross =
    (line.middle.x - line.left.x) * dy - (line.middle.y - line.left.y) * dx;
  return Math.abs(cross) / (chord * chord);
}

export function lineIsStraight(
  line: GuideLine,
  tolerance = STRAIGHT_TOLERANCE,
): boolean {
  return guideSag(line) < tolerance;
}

/** Curvatura lista para el worker en el marco `quad`. */
export function curvatureLines(
  quad: Quad,
  curvature: Curvature,
): Record<EdgeKey, GuideLine> & {
  guides: GuideLine[];
  verticalGuides: GuideLine[];
} {
  return {
    top: edgeLine(quad, curvature.edges, "top"),
    right: edgeLine(quad, curvature.edges, "right"),
    bottom: edgeLine(quad, curvature.edges, "bottom"),
    left: edgeLine(quad, curvature.edges, "left"),
    guides: curvature.guides,
    verticalGuides: curvature.verticalGuides ?? [],
  };
}

/**
 * Con bordes rectos y sin guías la hoja es plana y se usa el enderezado de
 * siempre. Una guía, aunque sea recta, se respeta: queda horizontal (o
 * vertical) en el resultado aunque en la foto esté inclinada.
 */
export function isFlat(
  quad: Quad | null | undefined,
  curvature: Curvature | null | undefined,
  tolerance = STRAIGHT_TOLERANCE,
): boolean {
  if (!quad || !curvature) return true;
  const lines = curvatureLines(quad, curvature);
  if (lines.guides.length > 0 || lines.verticalGuides.length > 0) return false;
  return [lines.top, lines.right, lines.bottom, lines.left].every((line) =>
    lineIsStraight(line, tolerance),
  );
}

// --- Aplanado ---------------------------------------------------------------

/** Aplica una homografía 3×3 (fila mayor) a un punto. */
export function applyHomography(
  matrix: ArrayLike<number>,
  point: Point,
): Point {
  const w = matrix[6] * point.x + matrix[7] * point.y + matrix[8];
  const safe = Math.abs(w) < 1e-12 ? 1e-12 : w;
  return {
    x: (matrix[0] * point.x + matrix[1] * point.y + matrix[2]) / safe,
    y: (matrix[3] * point.x + matrix[4] * point.y + matrix[5]) / safe,
  };
}

/**
 * Curva muestreada como función: `ys[i]` es el valor en `xs[i]`. Una curva
 * horizontal se guarda como y = f(x); una vertical, como x = g(y) (con los
 * ejes intercambiados).
 */
export interface CurveFunction {
  xs: Float64Array;
  ys: Float64Array;
}

/** Ordena las muestras por x. Fuera de su tramo la curva sigue recta. */
export function curveFunction(points: Point[]): CurveFunction {
  const sorted = [...points].sort((a, b) => a.x - b.x);
  const xs: number[] = [];
  const ys: number[] = [];
  for (const point of sorted) {
    if (xs.length > 0 && point.x - xs[xs.length - 1] < 1e-9) continue;
    xs.push(point.x);
    ys.push(point.y);
  }
  if (xs.length === 1) {
    xs.push(xs[0] + 1);
    ys.push(ys[0]);
  }
  return { xs: Float64Array.from(xs), ys: Float64Array.from(ys) };
}

/** Valor de la curva en `x`, interpolando entre muestras. */
export function evalCurve(curve: CurveFunction, x: number): number {
  const { xs, ys } = curve;
  const n = xs.length;
  if (n === 0) return 0;
  let a: number;
  if (x <= xs[0]) a = 0;
  else if (x >= xs[n - 1]) a = n - 2;
  else {
    let lo = 0;
    let hi = n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (xs[mid] <= x) lo = mid;
      else hi = mid;
    }
    a = lo;
  }
  const dx = xs[a + 1] - xs[a];
  const t = Math.abs(dx) < 1e-12 ? 0 : (x - xs[a]) / dx;
  return ys[a] + (ys[a + 1] - ys[a]) * t;
}

/** Media de la curva: la fila (o columna) del resultado donde quedará recta. */
function curveMean(points: Point[]): number {
  let sum = 0;
  for (const point of points) sum += point.y;
  return points.length === 0 ? 0 : sum / points.length;
}

const swapAxes = (point: Point): Point => ({ x: point.y, y: point.x });

/** Cruce de una curva horizontal y = f(x) con una vertical x = g(y). */
function crossing(
  horizontal: CurveFunction,
  vertical: CurveFunction,
  start: number,
): Point {
  let x = start;
  for (let step = 0; step < 60; step += 1) {
    const next = evalCurve(vertical, evalCurve(horizontal, x));
    if (Math.abs(next - x) < 1e-7) {
      x = next;
      break;
    }
    x = next;
  }
  return { x, y: evalCurve(horizontal, x) };
}

/**
 * Rejilla de aplanado en el espacio enderezado por las esquinas (0…width-1 ×
 * 0…height-1). Las curvas horizontales son el borde superior, las guías
 * horizontales y el borde inferior; cada una tiene su fila de destino en
 * `rows`. Las verticales son el borde izquierdo, las guías verticales y el
 * borde derecho, con su columna de destino en `cols`. `nodes[k][j]` es el
 * cruce de la horizontal k con la vertical j.
 */
export interface FlattenGrid {
  width: number;
  height: number;
  rows: number[];
  cols: number[];
  horizontal: CurveFunction[];
  vertical: CurveFunction[];
  nodes: Point[][];
}

export interface FlattenCurves {
  top: Point[];
  bottom: Point[];
  left: Point[];
  right: Point[];
  guides: Point[][];
  verticalGuides: Point[][];
}

/**
 * Elige el destino de cada guía (su altura media, o su posición media en las
 * verticales), las ordena y descarta las que quedan fuera de la hoja o casi
 * encima de otra, porque no se pueden enderezar las dos a la vez.
 */
function placeGuides(
  guides: Point[][],
  size: number,
  minGap: number,
): { target: number; points: Point[] }[] {
  const placed = guides
    .filter((points) => points.length >= 2)
    // Fila (o columna) entera: la guía cae justo sobre una fila de píxeles.
    .map((points) => ({ target: Math.round(curveMean(points)), points }))
    .sort((a, b) => a.target - b.target);
  const kept: { target: number; points: Point[] }[] = [];
  let previous = 0;
  for (const guide of placed) {
    if (guide.target - previous < minGap) continue;
    if (size - 1 - guide.target < minGap) continue;
    kept.push(guide);
    previous = guide.target;
  }
  return kept;
}

/** Arma la rejilla con las curvas ya llevadas al espacio enderezado. */
export function buildFlattenGrid(
  curves: FlattenCurves,
  width: number,
  height: number,
): FlattenGrid {
  const rowGap = Math.max(2, height * 0.01);
  const colGap = Math.max(2, width * 0.01);
  const horizontalGuides = placeGuides(curves.guides, height, rowGap);
  const verticalGuides = placeGuides(
    curves.verticalGuides.map((points) => points.map(swapAxes)),
    width,
    colGap,
  );

  const rows = [0, ...horizontalGuides.map((g) => g.target), height - 1];
  const cols = [0, ...verticalGuides.map((g) => g.target), width - 1];
  const horizontal = [
    curves.top,
    ...horizontalGuides.map((g) => g.points),
    curves.bottom,
  ].map(curveFunction);
  const vertical = [
    curves.left.map(swapAxes),
    ...verticalGuides.map((g) => g.points),
    curves.right.map(swapAxes),
  ].map(curveFunction);

  const nodes = horizontal.map((h, k) =>
    vertical.map((v) => crossing(h, v, evalCurve(v, rows[k]))),
  );
  return { width, height, rows, cols, horizontal, vertical, nodes };
}

/** Celda y posición dentro de ella (0…1) de cada píxel a lo largo de un eje. */
function cellsAlong(
  stops: number[],
  size: number,
): { cell: Int32Array; at: Float64Array } {
  const cell = new Int32Array(size);
  const at = new Float64Array(size);
  let index = 0;
  for (let p = 0; p < size; p += 1) {
    while (index < stops.length - 2 && p > stops[index + 1]) index += 1;
    const span = stops[index + 1] - stops[index];
    cell[p] = index;
    at[p] =
      span < 1e-9 ? 0 : Math.min(1, Math.max(0, (p - stops[index]) / span));
  }
  return { cell, at };
}

export interface Flattener {
  /** Punto del espacio enderezado que va al píxel (u, v) del resultado. */
  map(u: number, v: number, out: Point): Point;
}

/**
 * Prepara el mapa de aplanado. Cada celda de la rejilla se rellena con un
 * parche de Coons: reproduce exactamente sus cuatro lados, así que cada guía
 * horizontal acaba en su fila y cada guía vertical en su columna, rectas.
 */
export function createFlattener(grid: FlattenGrid): Flattener {
  const { width, height, rows, cols, horizontal, vertical, nodes } = grid;
  const across = cellsAlong(cols, width);
  const down = cellsAlong(rows, height);

  // Punto de cada curva horizontal en cada columna, y de cada vertical en cada fila.
  const hx = horizontal.map(() => new Float64Array(width));
  const hy = horizontal.map(() => new Float64Array(width));
  for (let k = 0; k < horizontal.length; k += 1) {
    for (let u = 0; u < width; u += 1) {
      const j = across.cell[u];
      const s = across.at[u];
      const x = nodes[k][j].x + (nodes[k][j + 1].x - nodes[k][j].x) * s;
      hx[k][u] = x;
      hy[k][u] = evalCurve(horizontal[k], x);
    }
  }
  const vx = vertical.map(() => new Float64Array(height));
  const vy = vertical.map(() => new Float64Array(height));
  for (let j = 0; j < vertical.length; j += 1) {
    for (let v = 0; v < height; v += 1) {
      const k = down.cell[v];
      const t = down.at[v];
      const y = nodes[k][j].y + (nodes[k + 1][j].y - nodes[k][j].y) * t;
      vy[j][v] = y;
      vx[j][v] = evalCurve(vertical[j], y);
    }
  }

  return {
    map(u: number, v: number, out: Point): Point {
      const j = across.cell[u];
      const s = across.at[u];
      const k = down.cell[v];
      const t = down.at[v];
      const a = nodes[k][j];
      const b = nodes[k][j + 1];
      const c = nodes[k + 1][j];
      const d = nodes[k + 1][j + 1];
      const w00 = (1 - s) * (1 - t);
      const w10 = s * (1 - t);
      const w01 = (1 - s) * t;
      const w11 = s * t;
      out.x =
        (1 - t) * hx[k][u] +
        t * hx[k + 1][u] +
        (1 - s) * vx[j][v] +
        s * vx[j + 1][v] -
        (w00 * a.x + w10 * b.x + w01 * c.x + w11 * d.x);
      out.y =
        (1 - t) * hy[k][u] +
        t * hy[k + 1][u] +
        (1 - s) * vy[j][v] +
        s * vy[j + 1][v] -
        (w00 * a.y + w10 * b.y + w01 * c.y + w11 * d.y);
      return out;
    },
  };
}
