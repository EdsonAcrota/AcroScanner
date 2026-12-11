/**
 * Modelo de curvatura de página: un arco sinusoidal repartido en el ancho.
 * `curve` es la flecha máxima como fracción de la altura (±25 %).
 */
export const CURVE_MIN = -0.25;
export const CURVE_MAX = 0.25;

export function clampCurve(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(CURVE_MAX, Math.max(CURVE_MIN, value));
}

/** Desplazamiento vertical (fracción de la altura) en un x normalizado 0..1. */
export function curveOffset(x: number, curve: number): number {
  const t = Math.min(1, Math.max(0, x));
  if (t === 0 || t === 1) return 0;
  return curve * Math.sin(Math.PI * t);
}

/** Altura del punto de control en el editor de esquinas. */
export function curveHandleY(height: number, curve: number): number {
  return height / 2 + curve * height;
}
