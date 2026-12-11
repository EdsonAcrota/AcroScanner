import type { Point, Quad } from "./geometry";

/**
 * Curvatura de la hoja.
 *
 * - Bordes: cada lado del marco tiene un punto de curvatura (al centro del
 *   lado). El lado es la parábola que pasa por sus dos esquinas y ese punto;
 *   si el borde del papel está curvado, el usuario arrastra el punto sobre él.
 * - Líneas guía (opcionales): líneas horizontales con tres puntos (izquierdo,
 *   central y derecho) que el usuario agrega o quita y lleva sobre un renglón
 *   de texto.
 *
 * Con todo recto la hoja es plana y se usa el enderezado de siempre.
 */
export interface GuideLine {
  left: Point;
  middle: Point;
  right: Point;
}

/** Línea guía colocada por el usuario; `fraction` es su altura inicial en la hoja. */
export interface CurveGuide extends GuideLine {
  fraction: number;
}

export type GuidePointKey = keyof GuideLine;

export type EdgeKey = "top" | "right" | "bottom" | "left";

export const EDGE_KEYS: EdgeKey[] = ["top", "right", "bottom", "left"];

/** Punto de curvatura de cada lado del marco. */
export type EdgeHandles = Record<EdgeKey, Point>;

/** Lo que el worker necesita para aplanar: bordes y guías, en píxeles de la vista previa. */
export interface Curvature {
  edges: EdgeHandles;
  guides: GuideLine[];
}

/** Máximo de líneas guía que se pueden agregar. */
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

/** Guía recta a una altura dada, apoyada en los bordes izquierdo y derecho. */
export function defaultGuideLine(quad: Quad, fraction: number): CurveGuide {
  const [topLeft, topRight, bottomRight, bottomLeft] = quad;
  const left = lerp(topLeft, bottomLeft, fraction);
  const right = lerp(topRight, bottomRight, fraction);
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
export function addGuide(guides: CurveGuide[], quad: Quad): CurveGuide[] {
  if (guides.length >= MAX_GUIDES) return guides;
  return [...guides, defaultGuideLine(quad, nextGuideFraction(guides))];
}

/** Las guías acompañan a las esquinas conservando lo que movió el usuario. */
export function refitGuides(
  guides: CurveGuide[],
  previous: Quad,
  next: Quad,
): CurveGuide[] {
  return guides.map((guide) => {
    const before = defaultGuideLine(previous, guide.fraction);
    const after = defaultGuideLine(next, guide.fraction);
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
): Record<EdgeKey, GuideLine> & { guides: GuideLine[] } {
  return {
    top: edgeLine(quad, curvature.edges, "top"),
    right: edgeLine(quad, curvature.edges, "right"),
    bottom: edgeLine(quad, curvature.edges, "bottom"),
    left: edgeLine(quad, curvature.edges, "left"),
    guides: curvature.guides,
  };
}

/** Con bordes y guías rectos la hoja es plana y se usa el enderezado de siempre. */
export function isFlat(
  quad: Quad | null | undefined,
  curvature: Curvature | null | undefined,
  tolerance = STRAIGHT_TOLERANCE,
): boolean {
  if (!quad || !curvature) return true;
  const lines = curvatureLines(quad, curvature);
  return [
    lines.top,
    lines.right,
    lines.bottom,
    lines.left,
    ...lines.guides,
  ].every((line) => lineIsStraight(line, tolerance));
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

export interface ColumnProfile {
  /** Altura de la cuerda (recta entre los extremos de la curva) en cada columna. */
  base: Float32Array;
  /** Cuánto se separa la curva de su cuerda en cada columna (y hacia abajo). */
  shift: Float32Array;
}

/**
 * Perfil por columna de una curva ya llevada al espacio enderezado. Fuera del
 * tramo de la curva el desplazamiento es 0, igual que en sus extremos, así que
 * el campo resultante es continuo. Para un lado vertical se pasan los puntos
 * con x e y intercambiadas y se obtiene el perfil por fila.
 */
export function columnProfile(points: Point[], width: number): ColumnProfile {
  const base = new Float32Array(width);
  const shift = new Float32Array(width);
  if (points.length < 2 || width < 1) return { base, shift };

  const first = points[0];
  const last = points[points.length - 1];
  const span = last.x - first.x;
  const chordAt = (x: number): number =>
    Math.abs(span) < 1e-6
      ? (first.y + last.y) / 2
      : first.y + ((x - first.x) / span) * (last.y - first.y);

  const samples = points
    .map((point) => ({ x: point.x, d: point.y - chordAt(point.x) }))
    .sort((a, b) => a.x - b.x);

  let cursor = 0;
  for (let x = 0; x < width; x += 1) {
    base[x] = chordAt(x);
    if (x <= samples[0].x || x >= samples[samples.length - 1].x) {
      shift[x] = 0;
      continue;
    }
    while (cursor < samples.length - 2 && samples[cursor + 1].x < x) {
      cursor += 1;
    }
    const a = samples[cursor];
    const b = samples[cursor + 1];
    const t = b.x - a.x < 1e-6 ? 0 : (x - a.x) / (b.x - a.x);
    shift[x] = a.d + (b.d - a.d) * t;
  }
  return { base, shift };
}

export interface RowAnchor {
  base: number;
  shift: number;
}

/**
 * Fila de origen (en el espacio enderezado sin aplanar) para la fila `y` de la
 * salida, en una columna. `anchors` son las curvas horizontales en esa columna
 * (borde superior, guías y borde inferior) ordenadas por `base`. El
 * desplazamiento se interpola entre las dos curvas vecinas y se mantiene
 * constante fuera de ellas; dos curvas casi juntas usan su desplazamiento medio.
 */
export function rectifiedRow(
  y: number,
  anchors: RowAnchor[],
  minGap = 1,
): number {
  if (anchors.length === 0) return y;
  if (y <= anchors[0].base) return y + anchors[0].shift;
  const last = anchors[anchors.length - 1];
  if (y >= last.base) return y + last.shift;
  for (let index = 1; index < anchors.length; index += 1) {
    const below = anchors[index];
    if (y > below.base) continue;
    const above = anchors[index - 1];
    const gap = below.base - above.base;
    if (gap < minGap) return y + (above.shift + below.shift) / 2;
    const t = (y - above.base) / gap;
    return y + above.shift + (below.shift - above.shift) * t;
  }
  return y + last.shift;
}

/**
 * Columna de origen para la columna `x` de la salida: los lados izquierdo y
 * derecho desplazan en horizontal y su efecto se reparte linealmente a lo
 * ancho de la hoja.
 */
export function rectifiedColumn(
  x: number,
  width: number,
  leftShift: number,
  rightShift: number,
): number {
  const s = width <= 1 ? 0 : Math.min(1, Math.max(0, x / (width - 1)));
  return x + leftShift * (1 - s) + rightShift * s;
}
