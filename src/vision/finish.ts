import type { FinishParams } from "./types";

/**
 * «Acabado documento»: deja el papel blanco parejo, oscurece el texto y aviva
 * los sellos de color.
 *
 * 1. Quitar la iluminación desigual: para cada canal se calcula la «foto del
 *    papel vacío» (dilatación que borra el texto + mediana grande + desenfoque)
 *    y se divide el canal entre ella. El papel queda en 255 y la tinta conserva
 *    su color relativo.
 * 2. Curva de niveles + gamma (tabla de 256 valores) en los tres canales.
 * 3. Más saturación (toda la imagen o solo los azules).
 * 4. Nitidez (máscara de enfoque).
 * En blanco y negro, los pasos 3 y 4 se cambian por un umbral adaptativo.
 *
 * Estas son las versiones probadas; `cv.worker.ts` (worker clásico, no puede
 * importar código) tiene copias idénticas.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */
type CV = any;

/**
 * El fondo se calcula a tamaño reducido: a la mitad, como mucho a este lado
 * mayor. Es una imagen muy suave, así que no pierde nada y en el móvil la
 * mediana grande tarda lo mismo con una foto de 12 MP que con la vista previa.
 */
export const BACKGROUND_MAX_SIDE = 800;

function clampByte(value: number): number {
  return value < 0 ? 0 : value > 255 ? 255 : Math.round(value);
}

/** Entero impar dentro de [min, max]. */
export function oddSize(value: number, min: number, max: number): number {
  let size = Math.round(value);
  if (size % 2 === 0) size += 1;
  return Math.min(Math.max(size, min), max % 2 === 0 ? max - 1 : max);
}

/** Tamaño de la mediana: la doceava parte del lado mayor, impar, máximo 255. */
export function backgroundKernel(longestSide: number): number {
  return oddSize(longestSide / 12, 3, 255);
}

/**
 * Tabla de niveles + gamma:
 * `salida = clip((v − negro) / (blanco − negro), 0, 1) ^ gamma × 255`.
 */
export function finishLut(
  blackPoint: number,
  whitePoint: number,
  gamma: number,
): Uint8Array {
  const black = Math.min(Math.max(Math.round(blackPoint), 0), 254);
  const white = Math.max(black + 1, Math.min(Math.round(whitePoint), 255));
  const exponent = Math.max(0.1, gamma);
  const range = white - black;
  const lut = new Uint8Array(256);
  for (let v = 0; v < 256; v += 1) {
    const t = Math.min(Math.max((v - black) / range, 0), 1);
    lut[v] = clampByte(Math.pow(t, exponent) * 255);
  }
  return lut;
}

/**
 * Multiplica la saturación de una imagen HSV de OpenCV (H 0–179, S y V
 * 0–255, 3 canales intercalados). Con `blueOnly` solo cambia los píxeles de
 * tono azul (H 100–130) que ya tienen algo de color (S ≥ 40).
 */
export function boostSaturation(
  hsv: Uint8Array | Uint8ClampedArray,
  factor: number,
  blueOnly: boolean,
): void {
  for (let i = 0; i + 2 < hsv.length; i += 3) {
    if (blueOnly) {
      const hue = hsv[i];
      if (hue < 100 || hue > 130 || hsv[i + 1] < 40) continue;
    }
    hsv[i + 1] = clampByte(hsv[i + 1] * factor);
  }
}

/**
 * Paso 1: divide cada canal entre su fondo para que el papel quede en 255 en
 * toda la hoja, aunque la foto tenga sombras o degradados. `src` es RGB o gris
 * de 8 bits; devuelve una Mat nueva del mismo tipo.
 */
export function normalizeBackground(cv: CV, src: any): any {
  const longest = Math.max(src.cols, src.rows);
  const scale = Math.min(0.5, BACKGROUND_MAX_SIDE / longest);
  const small = new cv.Mat();
  cv.resize(
    src,
    small,
    new cv.Size(
      Math.max(1, Math.round(src.cols * scale)),
      Math.max(1, Math.round(src.rows * scale)),
    ),
    0,
    0,
    cv.INTER_AREA,
  );

  // Dilatar borra el texto oscuro y deja solo el papel.
  const kernel = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(7, 7));
  const paper = new cv.Mat();
  cv.dilate(small, paper, kernel, new cv.Point(-1, -1), 1, cv.BORDER_REPLICATE);
  kernel.delete();
  small.delete();

  // La mediana grande deja la «foto del papel vacío» con sus sombras.
  const median = new cv.Mat();
  cv.medianBlur(
    paper,
    median,
    backgroundKernel(Math.max(paper.cols, paper.rows)),
  );
  paper.delete();

  // σ = 5 a la mitad del tamaño; se ajusta si se redujo más.
  const sigma = Math.max(1, (5 * scale) / 0.5);
  const smooth = new cv.Mat();
  cv.GaussianBlur(
    median,
    smooth,
    new cv.Size(0, 0),
    sigma,
    sigma,
    cv.BORDER_REPLICATE,
  );
  median.delete();

  const background = new cv.Mat();
  cv.resize(
    smooth,
    background,
    new cv.Size(src.cols, src.rows),
    0,
    0,
    cv.INTER_LINEAR,
  );
  smooth.delete();

  const dst = new cv.Mat();
  cv.divide(src, background, dst, 255);
  background.delete();
  return dst;
}

/**
 * Pipeline completo. `src` es RGB de 8 bits. `scale` es el tamaño de `src`
 * respecto a la imagen final (1 al exportar, menos en la vista previa) para
 * que el umbral de B/N se vea igual en la previa y en el archivo.
 * Devuelve una Mat nueva: RGB en color, un canal en B/N.
 */
export function documentFinish(
  cv: CV,
  src: any,
  params: FinishParams,
  blackAndWhite: boolean,
  scale = 1,
): any {
  const flat = normalizeBackground(cv, src);

  const lut = cv.matFromArray(
    1,
    256,
    cv.CV_8UC1,
    Array.from(finishLut(params.blackPoint, params.whitePoint, params.gamma)),
  );
  let work = new cv.Mat();
  cv.LUT(flat, lut, work);
  lut.delete();
  flat.delete();

  if (blackAndWhite) {
    const gray = new cv.Mat();
    if (work.channels() === 1) work.copyTo(gray);
    else cv.cvtColor(work, gray, cv.COLOR_RGB2GRAY);
    work.delete();
    const bw = new cv.Mat();
    cv.adaptiveThreshold(
      gray,
      bw,
      255,
      cv.ADAPTIVE_THRESH_GAUSSIAN_C,
      cv.THRESH_BINARY,
      oddSize(25 * scale, 3, 255),
      12,
    );
    gray.delete();
    return bw;
  }

  if (work.channels() === 3 && Math.abs(params.saturation - 1) > 0.001) {
    const hsv = new cv.Mat();
    cv.cvtColor(work, hsv, cv.COLOR_RGB2HSV);
    boostSaturation(hsv.data, params.saturation, params.blueOnly);
    cv.cvtColor(hsv, work, cv.COLOR_HSV2RGB);
    hsv.delete();
  }

  if (params.sharpen > 0) {
    const blurred = new cv.Mat();
    cv.GaussianBlur(
      work,
      blurred,
      new cv.Size(0, 0),
      1,
      1,
      cv.BORDER_REPLICATE,
    );
    const sharp = new cv.Mat();
    cv.addWeighted(
      work,
      1 + params.sharpen,
      blurred,
      -params.sharpen,
      0,
      sharp,
    );
    blurred.delete();
    work.delete();
    work = sharp;
  }

  return work;
}
