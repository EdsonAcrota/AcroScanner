export interface Point {
  x: number;
  y: number;
}

/** Esquinas en orden: superior-izquierda, superior-derecha, inferior-derecha, inferior-izquierda. */
export type Quad = [Point, Point, Point, Point];

export function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function rotateToTopLeft(points: Point[]): Point[] {
  let index = 0;
  let best = Number.POSITIVE_INFINITY;
  let bestX = Number.POSITIVE_INFINITY;
  for (let i = 0; i < points.length; i += 1) {
    const sum = points[i].x + points[i].y;
    if (
      sum < best ||
      (sum === best && points[i].x < bestX)
    ) {
      best = sum;
      bestX = points[i].x;
      index = i;
    }
  }
  return [...points.slice(index), ...points.slice(0, index)];
}

/**
 * Ordena cuatro puntos alrededor de su centro y los rota para empezar por la
 * esquina superior-izquierda. En coordenadas de pantalla (y hacia abajo) el
 * resultado queda en sentido horario: TL, TR, BR, BL.
 */
export function orderCorners(points: Point[]): Quad {
  if (points.length !== 4) {
    throw new Error("Se necesitan exactamente cuatro esquinas");
  }

  const center = points.reduce(
    (acc, point) => ({ x: acc.x + point.x / 4, y: acc.y + point.y / 4 }),
    { x: 0, y: 0 },
  );

  const sorted = [...points].sort(
    (a, b) =>
      Math.atan2(a.y - center.y, a.x - center.x) -
      Math.atan2(b.y - center.y, b.x - center.x),
  );

  return rotateToTopLeft(sorted) as Quad;
}

/** Área con la fórmula del cordón; siempre positiva. */
export function quadArea(quad: Quad): number {
  let sum = 0;
  for (let i = 0; i < 4; i += 1) {
    const current = quad[i];
    const next = quad[(i + 1) % 4];
    sum += current.x * next.y - next.x * current.y;
  }
  return Math.abs(sum) / 2;
}

export function isConvex(quad: Quad): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i += 1) {
    const a = quad[i];
    const b = quad[(i + 1) % 4];
    const c = quad[(i + 2) % 4];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) < 1e-6) continue;
    if (sign === 0) sign = Math.sign(cross);
    else if (Math.sign(cross) !== sign) return false;
  }
  return sign !== 0;
}

export function clampPoint(point: Point, width: number, height: number): Point {
  return {
    x: Math.min(Math.max(point.x, 0), Math.max(width - 1, 0)),
    y: Math.min(Math.max(point.y, 0), Math.max(height - 1, 0)),
  };
}

/**
 * Margen del editor de esquinas alrededor de la foto, en fracción del lado
 * mayor. Los puntos pueden caer ahí (una esquina fuera de la foto) y así
 * siempre quedan a la vista y se pueden agarrar.
 */
export const EDITOR_MARGIN = 0.12;

/** Limita un punto a la foto más un margen alrededor (puede ser negativo). */
export function clampToArea(
  point: Point,
  width: number,
  height: number,
  margin: number,
): Point {
  return {
    x: Math.min(width + margin, Math.max(-margin, point.x)),
    y: Math.min(height + margin, Math.max(-margin, point.y)),
  };
}

/**
 * Tamaño de salida del enderezado: el mayor de los lados opuestos, con un
 * límite de píxeles para no agotar memoria en móviles.
 */
export function outputSize(
  quad: Quad,
  maxSide = 4096,
): { width: number; height: number } {
  const [topLeft, topRight, bottomRight, bottomLeft] = quad;
  const width = Math.max(distance(topLeft, topRight), distance(bottomLeft, bottomRight));
  const height = Math.max(distance(topLeft, bottomLeft), distance(topRight, bottomRight));

  const scale = Math.min(1, maxSide / Math.max(width, height, 1));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** Convierte esquinas de la vista previa a coordenadas de la imagen completa. */
export function scaleQuad(quad: Quad, scaleX: number, scaleY: number): Quad {
  return quad.map((point) => ({ x: point.x * scaleX, y: point.y * scaleY })) as Quad;
}
