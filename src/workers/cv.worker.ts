import type { Point, Quad } from "../vision/geometry";
import type {
  ColorMode,
  FilterId,
  FilterParams,
  FinishParams,
  Rgb,
  WorkerRequest,
  WorkerResponse,
} from "../vision/types";

declare function importScripts(...urls: string[]): void;

/* eslint-disable @typescript-eslint/no-explicit-any */
type CV = any;

interface WorkerScope {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage: (message: unknown) => void;
}

const scope = globalThis as unknown as WorkerScope;

// Copias locales: el worker clásico no puede resolver imports ESM en desarrollo.
const MAX_SOURCE_SIDE = 4096;
const MAX_PREVIEW_SIDE = 1600;
const MAX_FILTER_PREVIEW_SIDE = 1400;
const MAX_DETECT_SIDE = 640;

let cvPromise: Promise<{ cv: CV }> | null = null;
// La app le dice al worker dónde está OpenCV (cambia si se publica en una
// subcarpeta, por ejemplo GitHub Pages).
let opencvUrl = "/vendor/opencv.js";
let sourceMat: any = null;
let previewMat: any = null;
let warpedMat: any = null;
let warpedPreviewMat: any = null;

function respond(response: WorkerResponse): void {
  scope.postMessage(response);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function levels(cv: CV, src: any, blackPoint: number, whitePoint: number): any {
  const black = clamp(Math.round(blackPoint), 0, 120);
  const white = clamp(Math.round(whitePoint), Math.max(black + 20, 140), 255);
  const range = Math.max(1, white - black);

  const lut = new cv.Mat(1, 256, cv.CV_8UC1);
  for (let i = 0; i < 256; i += 1) {
    lut.data[i] = clamp(Math.round(((i - black) * 255) / range), 0, 255);
  }

  const dst = new cv.Mat();
  cv.LUT(src, lut, dst);
  lut.delete();
  return dst;
}

/** Divide la imagen por una versión muy difuminada para igualar la iluminación. */
function flattenBackground(cv: CV, src: any, strength: number): any {
  const background = new cv.Mat();
  const sigma = Math.max(src.cols, src.rows) / 35;
  cv.GaussianBlur(
    src,
    background,
    new cv.Size(0, 0),
    sigma,
    sigma,
    cv.BORDER_REPLICATE,
  );

  const dst = new cv.Mat();
  cv.divide(src, background, dst, strength);
  background.delete();
  return dst;
}

function sharpen(cv: CV, src: any, amount: number): any {
  const blurred = new cv.Mat();
  cv.GaussianBlur(src, blurred, new cv.Size(0, 0), 1.2);
  const dst = new cv.Mat();
  cv.addWeighted(src, 1 + amount, blurred, -amount, 0, dst);
  blurred.delete();
  return dst;
}

/** Copia de `whitenColor` en src/vision/enhance.ts (probada allí). */
function whitenColor(
  data: Uint8Array,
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

/** Copia de `contrastLut` en src/vision/enhance.ts. */
function applyContrast(cv: CV, src: any, amount: number): any {
  const factor = 1 + clamp(amount, -50, 100) / 100;
  const pivot = 160;
  const lut = new cv.Mat(1, 256, cv.CV_8UC1);
  for (let i = 0; i < 256; i += 1) {
    lut.data[i] = clampByte((i - pivot) * factor + pivot);
  }
  const dst = new cv.Mat();
  cv.LUT(src, lut, dst);
  lut.delete();
  return dst;
}

// <acabado-documento> Copia de src/vision/finish.ts (probada allí; una prueba
// comprueba que este bloque sea idéntico). No editar solo aquí.
/**
 * El fondo se calcula a tamaño reducido: a la mitad, como mucho a este lado
 * mayor. Es una imagen muy suave, así que no pierde nada y en el móvil la
 * mediana grande tarda lo mismo con una foto de 12 MP que con la vista previa.
 */
const BACKGROUND_MAX_SIDE = 800;

function clampByte(value: number): number {
  return value < 0 ? 0 : value > 255 ? 255 : Math.round(value);
}

/** Entero impar dentro de [min, max]. */
function oddSize(value: number, min: number, max: number): number {
  let size = Math.round(value);
  if (size % 2 === 0) size += 1;
  return Math.min(Math.max(size, min), max % 2 === 0 ? max - 1 : max);
}

/** Tamaño de la mediana: la doceava parte del lado mayor, impar, máximo 255. */
function backgroundKernel(longestSide: number): number {
  return oddSize(longestSide / 12, 3, 255);
}

/**
 * Tabla de niveles + gamma:
 * `salida = clip((v − negro) / (blanco − negro), 0, 1) ^ gamma × 255`.
 */
function finishLut(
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
function boostSaturation(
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
function normalizeBackground(cv: CV, src: any): any {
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
function documentFinish(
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
// </acabado-documento>

/** Aplica un preset y devuelve siempre RGBA para poder codificarlo como JPEG. */
function applyFilter(
  cv: CV,
  src: any,
  filter: FilterId,
  colorMode: ColorMode,
  params: FilterParams,
  /** Tamaño de `src` respecto a la imagen final (1 al exportar). */
  scale = 1,
): any {
  let work = new cv.Mat();
  cv.cvtColor(src, work, cv.COLOR_RGBA2RGB);

  // Primero el color elegido a blanco, sobre la imagen sin filtrar: así el
  // color que la persona tocó coincide con el que se corrige.
  if (params.whiten) {
    whitenColor(work.data, 3, params.whiten, params.whitenTolerance);
  }

  if (filter === "finish") {
    // El acabado necesita el color para igualar el fondo canal por canal; en
    // B/N termina con un umbral adaptativo.
    const finished = documentFinish(
      cv,
      work,
      params.finish,
      colorMode === "gray",
      scale,
    );
    work.delete();
    work = finished;
  } else if (colorMode === "gray") {
    const gray = new cv.Mat();
    cv.cvtColor(work, gray, cv.COLOR_RGB2GRAY);
    work.delete();
    work = gray;
  }

  if (filter === "photo") {
    const adjusted = levels(cv, work, params.blackPoint, params.whitePoint);
    work.delete();
    work = adjusted;
  } else if (filter === "docs" || filter === "strong") {
    const strong = filter === "strong";
    const flattened = flattenBackground(cv, work, strong ? 244 : 232);
    work.delete();
    work = flattened;

    // CLAHE sobre un papel casi uniforme amplifica el ruido del JPEG y deja
    // manchas grises; para documentos basta con igualar la luz y recortar el
    // fondo, que es lo que hace `flattenBackground`.

    if (strong) {
      const detailed = sharpen(cv, work, 0.35);
      work.delete();
      work = detailed;
    }

    // `flattenBackground` normaliza el papel alrededor de 232 (244 en el modo
    // fuerte); con un punto blanco más bajo el fondo queda blanco de verdad y
    // desaparecen los halos que dejaba la división alrededor del texto.
    const contrasted = levels(cv, work, strong ? 8 : 3, strong ? 233 : 226);
    work.delete();
    work = contrasted;
  }

  if (params.contrast) {
    const contrasted = applyContrast(cv, work, params.contrast);
    work.delete();
    work = contrasted;
  }

  if (params.sharpness > 0) {
    const sharpened = sharpen(cv, work, (params.sharpness / 100) * 1.5);
    work.delete();
    work = sharpened;
  }

  const output = new cv.Mat();
  if (work.channels() === 1) {
    cv.cvtColor(work, output, cv.COLOR_GRAY2RGBA);
  } else {
    cv.cvtColor(work, output, cv.COLOR_RGB2RGBA);
  }
  work.delete();
  return output;
}

async function getCv(): Promise<{ cv: CV }> {
  if (!cvPromise) {
    cvPromise = (async () => {
      importScripts(opencvUrl);
      const globalCv = (globalThis as { cv?: any }).cv;
      if (!globalCv) throw new Error("OpenCV.js no se cargó");
      if (globalCv.Mat) return { cv: globalCv };

      // El build de OpenCV expone un thenable que no siempre se resuelve; la
      // señal fiable de disponibilidad es la aparición de `cv.Mat`.
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          clearInterval(poll);
          reject(new Error("OpenCV.js tardó demasiado en inicializar"));
        }, 60_000);

        const poll = setInterval(() => {
          if (globalCv.Mat) {
            clearTimeout(timer);
            clearInterval(poll);
            resolve();
          }
        }, 50);

        globalCv.onRuntimeInitialized = () => {
          clearTimeout(timer);
          clearInterval(poll);
          resolve();
        };
      });

      return { cv: globalCv };
    })();
  }
  return cvPromise;
}

function clearMat(mat: any): void {
  if (mat) mat.delete();
}

function clearSession(): void {
  clearMat(sourceMat);
  clearMat(previewMat);
  clearMat(warpedMat);
  clearMat(warpedPreviewMat);
  sourceMat = null;
  previewMat = null;
  warpedMat = null;
  warpedPreviewMat = null;
}

function clearWarped(): void {
  clearMat(warpedMat);
  clearMat(warpedPreviewMat);
  warpedMat = null;
  warpedPreviewMat = null;
}

function resizeToMax(cv: CV, src: any, maxSide: number): any {
  const longest = Math.max(src.cols, src.rows);
  if (longest <= maxSide) return src.clone();

  const scale = maxSide / longest;
  const dst = new cv.Mat();
  cv.resize(
    src,
    dst,
    new cv.Size(
      Math.max(1, Math.round(src.cols * scale)),
      Math.max(1, Math.round(src.rows * scale)),
    ),
    0,
    0,
    cv.INTER_AREA,
  );
  return dst;
}

function matFromBitmap(cv: CV, bitmap: ImageBitmap): any {
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("No se pudo crear el lienzo de imagen");
  context.drawImage(bitmap, 0, 0);
  const imageData = context.getImageData(0, 0, bitmap.width, bitmap.height);
  return cv.matFromImageData(imageData);
}

async function matToJpeg(mat: any, quality = 0.92): Promise<Blob> {
  const canvas = new OffscreenCanvas(mat.cols, mat.rows);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No se pudo preparar la exportación");
  const imageData = new ImageData(
    new Uint8ClampedArray(mat.data),
    mat.cols,
    mat.rows,
  );
  context.putImageData(imageData, 0, 0);
  return canvas.convertToBlob({ type: "image/jpeg", quality });
}

function collectQuads(
  cv: CV,
  binary: any,
  minArea: number,
  candidates: { corners: Point[]; area: number }[],
): void {
  const contours = new cv.MatVector();
  const hierarchy = new cv.Mat();

  try {
    cv.findContours(
      binary,
      contours,
      hierarchy,
      cv.RETR_LIST,
      cv.CHAIN_APPROX_SIMPLE,
    );

    for (let i = 0; i < contours.size(); i += 1) {
      const contour = contours.get(i);
      try {
        const area = cv.contourArea(contour);
        if (area < minArea) continue;

        const perimeter = cv.arcLength(contour, true);
        const approx = new cv.Mat();
        try {
          cv.approxPolyDP(contour, approx, 0.02 * perimeter, true);
          if (
            approx.rows === 4 &&
            cv.isContourConvex(approx) &&
            approx.data32S.length >= 8
          ) {
            const corners: Point[] = [];
            for (let j = 0; j < 4; j += 1) {
              corners.push({
                x: approx.data32S[j * 2],
                y: approx.data32S[j * 2 + 1],
              });
            }
            candidates.push({ corners, area });
          }
        } finally {
          approx.delete();
        }
      } finally {
        contour.delete();
      }
    }
  } finally {
    contours.delete();
    hierarchy.delete();
  }
}

function detectQuad(
  cv: CV,
  src: any,
): { corners: Point[]; confidence: number } {
  const scale = Math.min(1, MAX_DETECT_SIDE / Math.max(src.cols, src.rows));
  const width = Math.max(2, Math.round(src.cols * scale));
  const height = Math.max(2, Math.round(src.rows * scale));

  const small = new cv.Mat();
  cv.resize(src, small, new cv.Size(width, height), 0, 0, cv.INTER_AREA);

  const gray = new cv.Mat();
  cv.cvtColor(small, gray, cv.COLOR_RGBA2GRAY);

  const blurred = new cv.Mat();
  cv.GaussianBlur(gray, blurred, new cv.Size(5, 5), 0, 0, cv.BORDER_DEFAULT);

  const candidates: { corners: Point[]; area: number }[] = [];
  const minArea = width * height * 0.05;

  const edges = new cv.Mat();
  cv.Canny(blurred, edges, 50, 150);
  const kernel = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(3, 3));
  cv.dilate(edges, edges, kernel);
  collectQuads(cv, edges, minArea, candidates);

  const otsu = new cv.Mat();
  cv.threshold(blurred, otsu, 0, 255, cv.THRESH_BINARY + cv.THRESH_OTSU);
  collectQuads(cv, otsu, minArea, candidates);

  let best: Point[] | null = null;
  let bestArea = 0;
  for (const candidate of candidates) {
    if (candidate.area > bestArea) {
      bestArea = candidate.area;
      best = candidate.corners;
    }
  }

  // Si no hay un cuadrilátero claro, se usa el mayor contorno como respaldo.
  let confidence = best ? 0.92 : 0;
  if (!best) {
    const contours = new cv.MatVector();
    const hierarchy = new cv.Mat();
    try {
      cv.findContours(
        edges,
        contours,
        hierarchy,
        cv.RETR_EXTERNAL,
        cv.CHAIN_APPROX_SIMPLE,
      );
      let largest: any = null;
      let largestArea = 0;
      for (let i = 0; i < contours.size(); i += 1) {
        const contour = contours.get(i);
        const area = cv.contourArea(contour);
        if (area > largestArea) {
          if (largest) largest.delete();
          largest = contour.clone();
          largestArea = area;
        }
        contour.delete();
      }

      if (largest) {
        try {
          const rect = cv.minAreaRect(largest);
          let points: Point[] | null = null;
          try {
            if (cv.RotatedRect?.points) {
              points = cv.RotatedRect.points(rect) as Point[];
            }
          } catch {
            points = null;
          }

          if (!points || points.length !== 4) {
            const angle = (rect.angle * Math.PI) / 180;
            const cos = Math.cos(angle);
            const sin = Math.sin(angle);
            const halfWidth = rect.size.width / 2;
            const halfHeight = rect.size.height / 2;
            const a = { x: cos * halfHeight, y: sin * halfHeight };
            const b = { x: -sin * halfWidth, y: cos * halfWidth };
            points = [
              {
                x: rect.center.x - a.x - b.x,
                y: rect.center.y - a.y - b.y,
              },
              {
                x: rect.center.x + a.x - b.x,
                y: rect.center.y + a.y - b.y,
              },
              {
                x: rect.center.x + a.x + b.x,
                y: rect.center.y + a.y + b.y,
              },
              {
                x: rect.center.x - a.x + b.x,
                y: rect.center.y - a.y + b.y,
              },
            ];
          }

          best = points;
          confidence = 0.45;
        } finally {
          largest.delete();
        }
      }
    } finally {
      contours.delete();
      hierarchy.delete();
    }
  }

  if (!best) {
    best = [
      { x: width * 0.05, y: height * 0.05 },
      { x: width * 0.95, y: height * 0.05 },
      { x: width * 0.95, y: height * 0.95 },
      { x: width * 0.05, y: height * 0.95 },
    ];
    confidence = 0;
  }

  const scaleX = src.cols / width;
  const scaleY = src.rows / height;
  const corners = best.map((point) => ({
    x: point.x * scaleX,
    y: point.y * scaleY,
  }));

  small.delete();
  gray.delete();
  blurred.delete();
  edges.delete();
  kernel.delete();
  otsu.delete();

  return { corners, confidence };
}

// --- Curvatura: bordes y líneas guía ----------------------------------------
// Copias locales de src/vision/curve.ts (probadas allí): este worker clásico no
// puede importar módulos en tiempo de ejecución.

interface GuideLine {
  left: Point;
  middle: Point;
  right: Point;
}

interface EdgeHandles {
  top: Point;
  right: Point;
  bottom: Point;
  left: Point;
}

interface Curvature {
  edges: EdgeHandles;
  guides: GuideLine[];
  verticalGuides?: GuideLine[];
}

interface CurveLines {
  top: GuideLine;
  right: GuideLine;
  bottom: GuideLine;
  left: GuideLine;
  guides: GuideLine[];
  verticalGuides: GuideLine[];
}

const STRAIGHT_TOLERANCE = 0.002;
const GUIDE_SAMPLES = 96;

function guideSag(line: GuideLine): number {
  const dx = line.right.x - line.left.x;
  const dy = line.right.y - line.left.y;
  const chord = Math.hypot(dx, dy);
  if (chord < 1e-6) return 0;
  const cross =
    (line.middle.x - line.left.x) * dy - (line.middle.y - line.left.y) * dx;
  return Math.abs(cross) / (chord * chord);
}

function curveLines(quad: Quad, curvature: Curvature): CurveLines {
  const [topLeft, topRight, bottomRight, bottomLeft] = quad;
  const { edges } = curvature;
  return {
    top: { left: topLeft, middle: edges.top, right: topRight },
    right: { left: topRight, middle: edges.right, right: bottomRight },
    bottom: { left: bottomLeft, middle: edges.bottom, right: bottomRight },
    left: { left: topLeft, middle: edges.left, right: bottomLeft },
    guides: curvature.guides,
    verticalGuides: curvature.verticalGuides ?? [],
  };
}

/** Bordes rectos y sin guías: hoja plana (una guía, aunque sea recta, se respeta). */
function linesAreFlat(lines: CurveLines | null): boolean {
  if (!lines) return true;
  if (lines.guides.length > 0 || lines.verticalGuides.length > 0) return false;
  return [lines.top, lines.right, lines.bottom, lines.left].every(
    (line) => guideSag(line) < STRAIGHT_TOLERANCE,
  );
}

function sampleGuide(line: GuideLine, samples: number): Point[] {
  const control = {
    x: 2 * line.middle.x - (line.left.x + line.right.x) / 2,
    y: 2 * line.middle.y - (line.left.y + line.right.y) / 2,
  };
  const points: Point[] = [];
  for (let index = 0; index <= samples; index += 1) {
    const t = index / samples;
    const u = 1 - t;
    points.push({
      x: u * u * line.left.x + 2 * u * t * control.x + t * t * line.right.x,
      y: u * u * line.left.y + 2 * u * t * control.y + t * t * line.right.y,
    });
  }
  return points;
}

function applyHomography(matrix: ArrayLike<number>, point: Point): Point {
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
interface CurveFunction {
  xs: Float64Array;
  ys: Float64Array;
}

/** Ordena las muestras por x. Fuera de su tramo la curva sigue recta. */
function curveFunction(points: Point[]): CurveFunction {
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
function evalCurve(curve: CurveFunction, x: number): number {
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
interface FlattenGrid {
  width: number;
  height: number;
  rows: number[];
  cols: number[];
  horizontal: CurveFunction[];
  vertical: CurveFunction[];
  nodes: Point[][];
}

interface FlattenCurves {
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
function buildFlattenGrid(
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

interface Flattener {
  /** Punto del espacio enderezado que va al píxel (u, v) del resultado. */
  map(u: number, v: number, out: Point): Point;
}

/**
 * Prepara el mapa de aplanado. Cada celda de la rejilla se rellena con un
 * parche de Coons: reproduce exactamente sus cuatro lados, así que cada guía
 * horizontal acaba en su fila y cada guía vertical en su columna, rectas.
 */
function createFlattener(grid: FlattenGrid): Flattener {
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

function matrixValues(mat: any): number[] {
  const data =
    mat.data64F && mat.data64F.length >= 9 ? mat.data64F : mat.data32F;
  return Array.from(data as ArrayLike<number>).slice(0, 9);
}

/**
 * Endereza y aplana a la vez una hoja doblada. Los cuatro lados y las líneas
 * guía se llevan al espacio enderezado con la homografía de las esquinas y
 * forman una rejilla: cada guía horizontal va a una fila del resultado y cada
 * guía vertical a una columna, rectas, igual que los bordes van al contorno.
 * Entre ellas se interpola con parches de Coons. El mapa final apunta
 * directamente a la foto original, así que el aplanado no pierde resolución.
 */
function warpQuadWithCurvature(
  cv: CV,
  src: any,
  lines: CurveLines,
  outWidth: number,
  outHeight: number,
  sourcePoints: any,
  destinationPoints: any,
): any {
  const forward = cv.getPerspectiveTransform(sourcePoints, destinationPoints);
  const inverse = cv.getPerspectiveTransform(destinationPoints, sourcePoints);
  const toOutput = matrixValues(forward);
  const toSource = matrixValues(inverse);
  forward.delete();
  inverse.delete();

  const rectified = (line: GuideLine): Point[] =>
    sampleGuide(line, GUIDE_SAMPLES).map((point) =>
      applyHomography(toOutput, point),
    );

  const flattener = createFlattener(
    buildFlattenGrid(
      {
        top: rectified(lines.top),
        bottom: rectified(lines.bottom),
        left: rectified(lines.left),
        right: rectified(lines.right),
        guides: lines.guides.map(rectified),
        verticalGuides: lines.verticalGuides.map(rectified),
      },
      outWidth,
      outHeight,
    ),
  );

  const output = new cv.Mat(outHeight, outWidth, src.type());
  const border = new cv.Scalar(255, 255, 255, 255);
  const tileWidth = 512;
  const point: Point = { x: 0, y: 0 };

  try {
    for (let start = 0; start < outWidth; start += tileWidth) {
      const currentWidth = Math.min(tileWidth, outWidth - start);
      const mapX = new cv.Mat(outHeight, currentWidth, cv.CV_32FC1);
      const mapY = new cv.Mat(outHeight, currentWidth, cv.CV_32FC1);
      const mapXData = mapX.data32F;
      const mapYData = mapY.data32F;

      for (let y = 0; y < outHeight; y += 1) {
        for (let i = 0; i < currentWidth; i += 1) {
          flattener.map(start + i, y, point);
          const w = toSource[6] * point.x + toSource[7] * point.y + toSource[8];
          const safe = Math.abs(w) < 1e-12 ? 1e-12 : w;
          const index = y * currentWidth + i;
          mapXData[index] =
            (toSource[0] * point.x + toSource[1] * point.y + toSource[2]) /
            safe;
          mapYData[index] =
            (toSource[3] * point.x + toSource[4] * point.y + toSource[5]) /
            safe;
        }
      }

      const tile = new cv.Mat();
      const region = output.roi(new cv.Rect(start, 0, currentWidth, outHeight));
      try {
        cv.remap(
          src,
          tile,
          mapX,
          mapY,
          cv.INTER_CUBIC,
          cv.BORDER_CONSTANT,
          border,
        );
        tile.copyTo(region);
      } finally {
        region.delete();
        tile.delete();
        mapX.delete();
        mapY.delete();
      }
    }
  } catch (error) {
    output.delete();
    throw error;
  }

  return output;
}

/** Gira la imagen 90° copiando los píxeles (sirve para cualquier Mat de 8 bits). */
function rotateMat90(cv: CV, src: any, clockwise: boolean): any {
  const rows = src.rows;
  const cols = src.cols;
  const channels = src.channels();
  const dst = new cv.Mat(cols, rows, src.type());
  const from = src.data as Uint8Array;
  const to = dst.data as Uint8Array;
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      // Horario: (x, y) → (rows - 1 - y, x). Antihorario: (x, y) → (y, cols - 1 - x).
      const nx = clockwise ? rows - 1 - y : y;
      const ny = clockwise ? x : cols - 1 - x;
      const source = (y * cols + x) * channels;
      const target = (ny * rows + nx) * channels;
      for (let c = 0; c < channels; c += 1) {
        to[target + c] = from[source + c];
      }
    }
  }
  return dst;
}

function warpQuad(
  cv: CV,
  src: any,
  quad: Quad,
  lines: CurveLines | null = null,
): any {
  const [topLeft, topRight, bottomRight, bottomLeft] = quad;
  const width = Math.max(
    Math.hypot(topRight.x - topLeft.x, topRight.y - topLeft.y),
    Math.hypot(bottomRight.x - bottomLeft.x, bottomRight.y - bottomLeft.y),
  );
  const height = Math.max(
    Math.hypot(bottomLeft.x - topLeft.x, bottomLeft.y - topLeft.y),
    Math.hypot(bottomRight.x - topRight.x, bottomRight.y - topRight.y),
  );

  const scale = Math.min(1, MAX_SOURCE_SIDE / Math.max(width, height, 1));
  const outWidth = Math.max(1, Math.round(width * scale));
  const outHeight = Math.max(1, Math.round(height * scale));

  const sourcePoints = cv.matFromArray(4, 1, cv.CV_32FC2, [
    topLeft.x,
    topLeft.y,
    topRight.x,
    topRight.y,
    bottomRight.x,
    bottomRight.y,
    bottomLeft.x,
    bottomLeft.y,
  ]);
  const destinationPoints = cv.matFromArray(4, 1, cv.CV_32FC2, [
    0,
    0,
    outWidth - 1,
    0,
    outWidth - 1,
    outHeight - 1,
    0,
    outHeight - 1,
  ]);

  if (lines && !linesAreFlat(lines)) {
    try {
      return warpQuadWithCurvature(
        cv,
        src,
        lines,
        outWidth,
        outHeight,
        sourcePoints,
        destinationPoints,
      );
    } finally {
      sourcePoints.delete();
      destinationPoints.delete();
    }
  }

  // Hoja plana: el enderezado de siempre, sin cambios.
  const transform = cv.getPerspectiveTransform(sourcePoints, destinationPoints);
  const output = new cv.Mat();
  cv.warpPerspective(
    src,
    output,
    transform,
    new cv.Size(outWidth, outHeight),
    cv.INTER_CUBIC,
    // Si una esquina quedó fuera de la foto (en el margen del editor), esa
    // zona sale blanca como el papel en lugar de repetir el borde.
    cv.BORDER_CONSTANT,
    new cv.Scalar(255, 255, 255, 255),
  );

  sourcePoints.delete();
  destinationPoints.delete();
  transform.delete();
  return output;
}

async function decodeBitmap(blob: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(blob, { imageOrientation: "from-image" });
  } catch {
    try {
      return await createImageBitmap(blob);
    } catch {
      throw new Error(
        "No pudimos decodificar la imagen. Prueba a convertirla a JPG o PNG.",
      );
    }
  }
}

async function handleLoad(request: {
  id: number;
  blob: Blob;
  opencvUrl: string;
}): Promise<void> {
  if (request.opencvUrl) opencvUrl = request.opencvUrl;
  const { cv } = await getCv();
  clearSession();

  const bitmap = await decodeBitmap(request.blob);

  let full: any;
  try {
    full = matFromBitmap(cv, bitmap);
  } finally {
    bitmap.close();
  }

  if (Math.max(full.cols, full.rows) > MAX_SOURCE_SIDE) {
    const resized = resizeToMax(cv, full, MAX_SOURCE_SIDE);
    full.delete();
    full = resized;
  }

  sourceMat = full;
  previewMat = resizeToMax(cv, sourceMat, MAX_PREVIEW_SIDE);
  await respondLoaded(cv, request.id);
}

/** Gira la imagen cargada 90° y vuelve a detectar el documento. */
async function handleRotate(request: {
  id: number;
  direction: "left" | "right";
}): Promise<void> {
  if (!sourceMat || !previewMat) {
    throw new Error("Primero hay que cargar una imagen");
  }
  const { cv } = await getCv();
  clearWarped();
  const clockwise = request.direction === "right";
  const rotatedSource = rotateMat90(cv, sourceMat, clockwise);
  const rotatedPreview = rotateMat90(cv, previewMat, clockwise);
  clearMat(sourceMat);
  clearMat(previewMat);
  sourceMat = rotatedSource;
  previewMat = rotatedPreview;
  await respondLoaded(cv, request.id);
}

async function respondLoaded(cv: CV, id: number): Promise<void> {
  const detection = detectQuad(cv, sourceMat);
  const scaleX = previewMat.cols / sourceMat.cols;
  const scaleY = previewMat.rows / sourceMat.rows;
  const corners = detection.corners.map((point) => ({
    x: point.x * scaleX,
    y: point.y * scaleY,
  })) as Quad;

  const preview = await matToJpeg(previewMat, 0.9);

  respond({
    id,
    ok: true,
    type: "loaded",
    preview,
    width: sourceMat.cols,
    height: sourceMat.rows,
    previewWidth: previewMat.cols,
    previewHeight: previewMat.rows,
    corners,
    confidence: detection.confidence,
  });
}

async function handleWarp(request: {
  id: number;
  corners: Quad;
  curvature?: Curvature | null;
}): Promise<void> {
  if (!sourceMat || !previewMat) {
    throw new Error("Primero hay que cargar una imagen");
  }

  const { cv } = await getCv();
  clearWarped();

  const scaleX = sourceMat.cols / previewMat.cols;
  const scaleY = sourceMat.rows / previewMat.rows;
  const sourceCorners = request.corners.map((point) => ({
    x: point.x * scaleX,
    y: point.y * scaleY,
  })) as Quad;

  const scalePoint = (point: Point): Point => ({
    x: point.x * scaleX,
    y: point.y * scaleY,
  });
  const scaleLine = (line: GuideLine): GuideLine => ({
    left: scalePoint(line.left),
    middle: scalePoint(line.middle),
    right: scalePoint(line.right),
  });
  const lines = request.curvature
    ? curveLines(sourceCorners, {
        edges: {
          top: scalePoint(request.curvature.edges.top),
          right: scalePoint(request.curvature.edges.right),
          bottom: scalePoint(request.curvature.edges.bottom),
          left: scalePoint(request.curvature.edges.left),
        },
        guides: request.curvature.guides.map(scaleLine),
        verticalGuides: (request.curvature.verticalGuides ?? []).map(scaleLine),
      })
    : null;

  warpedMat = warpQuad(cv, sourceMat, sourceCorners, lines);
  warpedPreviewMat = resizeToMax(cv, warpedMat, MAX_FILTER_PREVIEW_SIDE);
  const preview = await matToJpeg(warpedPreviewMat, 0.9);

  respond({
    id: request.id,
    ok: true,
    type: "warped",
    preview,
    width: warpedMat.cols,
    height: warpedMat.rows,
  });
}

async function handleFilterPreview(request: {
  id: number;
  filter: FilterId;
  colorMode: ColorMode;
  params: FilterParams;
}): Promise<void> {
  if (!warpedPreviewMat) {
    throw new Error("Todavía no hay una imagen enderezada");
  }

  const { cv } = await getCv();
  const filtered = applyFilter(
    cv,
    warpedPreviewMat,
    request.filter,
    request.colorMode,
    request.params,
    warpedMat ? warpedPreviewMat.cols / Math.max(1, warpedMat.cols) : 1,
  );

  try {
    const preview = await matToJpeg(filtered, 0.9);
    respond({ id: request.id, ok: true, type: "filtered", preview });
  } finally {
    filtered.delete();
  }
}

async function handleExport(request: {
  id: number;
  filter: FilterId;
  colorMode: ColorMode;
  params: FilterParams;
}): Promise<void> {
  if (!warpedMat) {
    throw new Error("Todavía no hay una imagen enderezada");
  }

  const { cv } = await getCv();
  const filtered = applyFilter(
    cv,
    warpedMat,
    request.filter,
    request.colorMode,
    request.params,
  );

  try {
    const blob = await matToJpeg(filtered, 0.92);
    respond({ id: request.id, ok: true, type: "exported", blob });
  } finally {
    filtered.delete();
  }
}

scope.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const request = event.data;

  if (request.type === "warmup") {
    if (request.opencvUrl) opencvUrl = request.opencvUrl;
    // Si la precarga falla, se reintenta al cargar la primera foto.
    getCv().catch(() => {
      cvPromise = null;
    });
    return;
  }

  const run = async (): Promise<void> => {
    switch (request.type) {
      case "load":
        await handleLoad(request);
        break;
      case "rotate":
        await handleRotate(request);
        break;
      case "warp":
        await handleWarp(request);
        break;
      case "filterPreview":
        await handleFilterPreview(request);
        break;
      case "export":
        await handleExport(request);
        break;
      case "reset":
        clearSession();
        respond({ id: request.id, ok: true, type: "reset" });
        break;
      default:
        throw new Error("Operación desconocida");
    }
  };

  run().catch((error: unknown) => {
    const message =
      error instanceof Error
        ? error.message
        : "Error desconocido en el motor de imagen";
    respond({ id: request.id, ok: false, error: message });
  });
};
