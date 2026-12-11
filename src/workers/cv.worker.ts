import type { Point, Quad } from "../vision/geometry";
import type {
  ColorMode,
  FilterId,
  FilterParams,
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

function clampByte(value: number): number {
  return value < 0 ? 0 : value > 255 ? 255 : Math.round(value);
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

/** Aplica un preset y devuelve siempre RGBA para poder codificarlo como JPEG. */
function applyFilter(
  cv: CV,
  src: any,
  filter: FilterId,
  colorMode: ColorMode,
  params: FilterParams,
): any {
  let work = new cv.Mat();
  cv.cvtColor(src, work, cv.COLOR_RGBA2RGB);

  // Primero el color elegido a blanco, sobre la imagen sin filtrar: así el
  // color que la persona tocó coincide con el que se corrige.
  if (params.whiten) {
    whitenColor(work.data, 3, params.whiten, params.whitenTolerance);
  }

  if (colorMode === "gray") {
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
}

interface CurveLines {
  top: GuideLine;
  right: GuideLine;
  bottom: GuideLine;
  left: GuideLine;
  guides: GuideLine[];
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
  };
}

function linesAreFlat(lines: CurveLines | null): boolean {
  if (!lines) return true;
  return [
    lines.top,
    lines.right,
    lines.bottom,
    lines.left,
    ...lines.guides,
  ].every((line) => guideSag(line) < STRAIGHT_TOLERANCE);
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

function columnProfile(
  points: Point[],
  width: number,
): { base: Float32Array; shift: Float32Array } {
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

function matrixValues(mat: any): number[] {
  const data =
    mat.data64F && mat.data64F.length >= 9 ? mat.data64F : mat.data32F;
  return Array.from(data as ArrayLike<number>).slice(0, 9);
}

/**
 * Endereza y aplana a la vez una hoja doblada. Los cuatro lados y las líneas
 * guía se llevan al espacio enderezado con la homografía de las esquinas. Por
 * columna, los lados superior e inferior y las guías dan cuánto se separa cada
 * curva de su cuerda, y ese desplazamiento vertical se interpola entre curvas
 * vecinas; los lados izquierdo y derecho dan un desplazamiento horizontal por
 * fila que se reparte a lo ancho. El mapa final apunta directamente a la foto
 * original, así que el aplanado no pierde resolución.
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
  const swap = (point: Point): Point => ({ x: point.y, y: point.x });

  const horizontal = [lines.top, ...lines.guides, lines.bottom].map((line) =>
    columnProfile(rectified(line), outWidth),
  );
  const left = columnProfile(rectified(lines.left).map(swap), outHeight).shift;
  const right = columnProfile(
    rectified(lines.right).map(swap),
    outHeight,
  ).shift;
  const minGap = Math.max(4, outHeight * 0.02);
  const lastColumn = Math.max(1, outWidth - 1);

  const output = new cv.Mat(outHeight, outWidth, src.type());
  const border = new cv.Scalar(255, 255, 255, 255);
  const tileWidth = 512;
  const anchors = horizontal.map(() => ({ base: 0, shift: 0 }));

  try {
    for (let start = 0; start < outWidth; start += tileWidth) {
      const currentWidth = Math.min(tileWidth, outWidth - start);
      const mapX = new cv.Mat(outHeight, currentWidth, cv.CV_32FC1);
      const mapY = new cv.Mat(outHeight, currentWidth, cv.CV_32FC1);
      const mapXData = mapX.data32F;
      const mapYData = mapY.data32F;

      for (let i = 0; i < currentWidth; i += 1) {
        const x = start + i;
        for (let k = 0; k < horizontal.length; k += 1) {
          anchors[k].base = horizontal[k].base[x];
          anchors[k].shift = horizontal[k].shift[x];
        }
        anchors.sort((a, b) => a.base - b.base);
        const s = Math.min(1, x / lastColumn);
        const first = anchors[0];
        const last = anchors[anchors.length - 1];
        let segment = 1;

        for (let y = 0; y < outHeight; y += 1) {
          let rectifiedY: number;
          if (y <= first.base) {
            rectifiedY = y + first.shift;
          } else if (y >= last.base) {
            rectifiedY = y + last.shift;
          } else {
            while (segment < anchors.length - 1 && anchors[segment].base < y) {
              segment += 1;
            }
            const above = anchors[segment - 1];
            const below = anchors[segment];
            const gap = below.base - above.base;
            rectifiedY =
              gap < minGap
                ? y + (above.shift + below.shift) / 2
                : y +
                  above.shift +
                  ((below.shift - above.shift) * (y - above.base)) / gap;
          }
          const rectifiedX = x + left[y] * (1 - s) + right[y] * s;

          const w =
            toSource[6] * rectifiedX + toSource[7] * rectifiedY + toSource[8];
          const safe = Math.abs(w) < 1e-12 ? 1e-12 : w;
          const index = y * currentWidth + i;
          mapXData[index] =
            (toSource[0] * rectifiedX +
              toSource[1] * rectifiedY +
              toSource[2]) /
            safe;
          mapYData[index] =
            (toSource[3] * rectifiedX +
              toSource[4] * rectifiedY +
              toSource[5]) /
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
