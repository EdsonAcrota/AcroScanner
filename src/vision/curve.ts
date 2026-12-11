import type { Point, Quad } from "./geometry";

/**
 * Guías de curvatura: dos líneas horizontales sobre la hoja, a 1/3 y 2/3 de
 * su altura, cada una con tres puntos (izquierdo, central y derecho). La línea
 * es la parábola que pasa por sus tres puntos; si la hoja está doblada, el
 * usuario arrastra los puntos sobre un renglón de texto y esa curvatura se
 * usa para aplanar la página.
 */
export interface GuideLine {
  left: Point;
  middle: Point;
  right: Point;
}

export type CurveGuides = [GuideLine, GuideLine];

export type GuidePointKey = keyof GuideLine;

/** Altura de cada guía como fracción de la hoja (de arriba hacia abajo). */
export const GUIDE_FRACTIONS = [1 / 3, 2 / 3] as const;

/** Por debajo de esta flecha (fracción de la cuerda) la guía se considera recta. */
export const STRAIGHT_TOLERANCE = 0.002;

function lerp(a: Point, b: Point, t: number): Point {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

function midpoint(a: Point, b: Point): Point {
  return lerp(a, b, 0.5);
}

/** Guía recta apoyada en los bordes izquierdo y derecho de la hoja. */
export function defaultGuideLine(quad: Quad, fraction: number): GuideLine {
  const [topLeft, topRight, bottomRight, bottomLeft] = quad;
  const left = lerp(topLeft, bottomLeft, fraction);
  const right = lerp(topRight, bottomRight, fraction);
  return { left, middle: midpoint(left, right), right };
}

/** Las dos guías iniciales, a 1/3 y 2/3 de la altura, sobre los bordes detectados. */
export function defaultGuides(quad: Quad): CurveGuides {
  return [
    defaultGuideLine(quad, GUIDE_FRACTIONS[0]),
    defaultGuideLine(quad, GUIDE_FRACTIONS[1]),
  ];
}

/**
 * Cuando se mueve una esquina, las guías la acompañan: cada punto conserva su
 * desplazamiento respecto a la posición por defecto del marco anterior.
 */
export function refitGuides(
  guides: CurveGuides,
  previous: Quad,
  next: Quad,
): CurveGuides {
  const before = defaultGuides(previous);
  const after = defaultGuides(next);
  return guides.map((line, index) => {
    const move = (key: GuidePointKey): Point => ({
      x: after[index][key].x + (line[key].x - before[index][key].x),
      y: after[index][key].y + (line[key].y - before[index][key].y),
    });
    return { left: move("left"), middle: move("middle"), right: move("right") };
  }) as CurveGuides;
}

/**
 * Punto de control de la Bézier cuadrática que pasa por `middle` en t = 0.5.
 * Sirve tanto para dibujar la guía en SVG (comando Q) como para muestrearla.
 */
export function guideControl(line: GuideLine): Point {
  return {
    x: 2 * line.middle.x - (line.left.x + line.right.x) / 2,
    y: 2 * line.middle.y - (line.left.y + line.right.y) / 2,
  };
}

/** Punto de la guía en t ∈ [0, 1]: t = 0 izquierdo, 0.5 central, 1 derecho. */
export function guidePoint(line: GuideLine, t: number): Point {
  const control = guideControl(line);
  const u = 1 - t;
  return {
    x: u * u * line.left.x + 2 * u * t * control.x + t * t * line.right.x,
    y: u * u * line.left.y + 2 * u * t * control.y + t * t * line.right.y,
  };
}

/** Muestras ordenadas de izquierda a derecha a lo largo de la guía. */
export function sampleGuide(line: GuideLine, samples = 64): Point[] {
  const count = Math.max(2, Math.round(samples));
  return Array.from({ length: count + 1 }, (_, index) =>
    guidePoint(line, index / count),
  );
}

/** Flecha de la guía: distancia del punto central a la cuerda, en fracción de la cuerda. */
export function guideSag(line: GuideLine): number {
  const dx = line.right.x - line.left.x;
  const dy = line.right.y - line.left.y;
  const chord = Math.hypot(dx, dy);
  if (chord < 1e-6) return 0;
  const cross =
    (line.middle.x - line.left.x) * dy - (line.middle.y - line.left.y) * dx;
  return Math.abs(cross) / (chord * chord);
}

/** Con las dos guías rectas la hoja es plana y se usa el enderezado de siempre. */
export function guidesAreStraight(
  guides: CurveGuides | null | undefined,
  tolerance = STRAIGHT_TOLERANCE,
): boolean {
  if (!guides) return true;
  return guides.every((line) => guideSag(line) < tolerance);
}

/** Aplica una homografía 3×3 (fila mayor) a un punto. */
export function applyHomography(matrix: ArrayLike<number>, point: Point): Point {
  const w = matrix[6] * point.x + matrix[7] * point.y + matrix[8];
  const safe = Math.abs(w) < 1e-12 ? 1e-12 : w;
  return {
    x: (matrix[0] * point.x + matrix[1] * point.y + matrix[2]) / safe,
    y: (matrix[3] * point.x + matrix[4] * point.y + matrix[5]) / safe,
  };
}

export interface ColumnProfile {
  /** Altura de la cuerda (recta entre los extremos de la guía) en cada columna. */
  base: Float32Array;
  /** Cuánto se separa la guía de su cuerda en cada columna (y hacia abajo). */
  shift: Float32Array;
}

/**
 * Perfil por columna de una guía ya llevada al espacio enderezado. Fuera del
 * tramo de la guía el desplazamiento es 0, igual que en sus extremos, así que
 * el campo resultante es continuo.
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

/**
 * Fila de origen (en el espacio enderezado sin aplanar) para la fila `y` de la
 * salida. El desplazamiento se interpola linealmente entre las dos guías y se
 * prolonga hacia arriba y hacia abajo; con guías rectas devuelve `y`.
 */
export function rectifiedRow(
  y: number,
  top: { base: number; shift: number },
  bottom: { base: number; shift: number },
  minGap = 1,
): number {
  const gap = bottom.base - top.base;
  if (gap < minGap) return y + (top.shift + bottom.shift) / 2;
  const t = (y - top.base) / gap;
  return y + top.shift + (bottom.shift - top.shift) * t;
}
