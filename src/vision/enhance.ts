import type { Rgb } from "./types";

/**
 * Mejoras finales de la imagen enderezada: llevar un color a blanco
 * (normalmente el fondo del papel) y subir el contraste.
 *
 * Estas funciones trabajan sobre los bytes de la imagen y son las versiones
 * probadas; `cv.worker.ts` (worker clásico) tiene copias idénticas.
 */

function clampByte(value: number): number {
  return value < 0 ? 0 : value > 255 ? 255 : Math.round(value);
}

/**
 * Lleva `color` a blanco puro en una imagen RGB o RGBA (bytes intercalados).
 *
 * 1. Equilibrio de blancos: cada canal se multiplica para que `color` quede en
 *    255, así el papel amarillento o gris pasa a blanco y el texto conserva su
 *    tono relativo.
 * 2. Los píxeles que se parecen a `color` (distancia menor que `tolerance`)
 *    pasan a blanco puro; entre `tolerance` y el doble se mezclan
 *    suavemente para no dejar bordes duros.
 */
export function whitenColor(
  data: Uint8Array | Uint8ClampedArray,
  channels: number,
  color: Rgb,
  tolerance: number,
): void {
  const gainR = Math.min(255 / Math.max(color.r, 1), 4);
  const gainG = Math.min(255 / Math.max(color.g, 1), 4);
  const gainB = Math.min(255 / Math.max(color.b, 1), 4);
  const tol = Math.max(1, tolerance);
  const tolSq = tol * tol;
  const outerSq = 4 * tolSq;

  for (let i = 0; i + 2 < data.length; i += channels) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const dr = r - color.r;
    const dg = g - color.g;
    const db = b - color.b;
    const distSq = dr * dr + dg * dg + db * db;

    if (distSq <= tolSq) {
      data[i] = 255;
      data[i + 1] = 255;
      data[i + 2] = 255;
      continue;
    }

    let nr = r * gainR;
    let ng = g * gainG;
    let nb = b * gainB;
    if (distSq < outerSq) {
      // 0 justo en el borde de la tolerancia, 1 al doble de distancia.
      const t = (Math.sqrt(distSq) - tol) / tol;
      nr = 255 + (nr - 255) * t;
      ng = 255 + (ng - 255) * t;
      nb = 255 + (nb - 255) * t;
    }
    data[i] = clampByte(nr);
    data[i + 1] = clampByte(ng);
    data[i + 2] = clampByte(nb);
  }
}

/**
 * Tabla de 256 valores para el contraste. Pivota en 160 (más cerca del papel
 * que del gris medio) para que al subirlo el texto se oscurezca más de lo que
 * se aclara el fondo. `amount` va de −50 a 100.
 */
export function contrastLut(amount: number): Uint8Array {
  const factor = 1 + Math.max(-50, Math.min(100, amount)) / 100;
  const pivot = 160;
  const lut = new Uint8Array(256);
  for (let i = 0; i < 256; i += 1) {
    lut[i] = clampByte((i - pivot) * factor + pivot);
  }
  return lut;
}

/** Color medio de un cuadrado de `radius` píxeles alrededor de (x, y). */
export function averageColor(
  data: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  x: number,
  y: number,
  radius = 3,
): Rgb {
  let r = 0;
  let g = 0;
  let b = 0;
  let count = 0;
  const cx = Math.round(x);
  const cy = Math.round(y);
  for (let yy = cy - radius; yy <= cy + radius; yy += 1) {
    if (yy < 0 || yy >= height) continue;
    for (let xx = cx - radius; xx <= cx + radius; xx += 1) {
      if (xx < 0 || xx >= width) continue;
      const index = (yy * width + xx) * 4;
      r += data[index];
      g += data[index + 1];
      b += data[index + 2];
      count += 1;
    }
  }
  if (count === 0) return { r: 255, g: 255, b: 255 };
  return {
    r: Math.round(r / count),
    g: Math.round(g / count),
    b: Math.round(b / count),
  };
}

export function rgbToHex(color: Rgb): string {
  return `#${[color.r, color.g, color.b]
    .map((value) => clampByte(value).toString(16).padStart(2, "0"))
    .join("")}`;
}
