import type { Point, Quad } from "../vision/geometry";
import type {
  ColorMode,
  FilterId,
  FilterParams,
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

/** Aplica un preset y devuelve siempre RGBA para poder codificarlo como JPEG. */
function applyFilter(
  cv: CV,
  src: any,
  filter: FilterId,
  colorMode: ColorMode,
  params: FilterParams,
): any {
  let work = new cv.Mat();
  if (colorMode === "gray") {
    cv.cvtColor(src, work, cv.COLOR_RGBA2GRAY);
  } else {
    cv.cvtColor(src, work, cv.COLOR_RGBA2RGB);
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
      importScripts("/vendor/opencv.js");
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
  cv.threshold(
    blurred,
    otsu,
    0,
    255,
    cv.THRESH_BINARY + cv.THRESH_OTSU,
  );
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

// --- Guías de curvatura -----------------------------------------------------
// Copias locales de src/vision/curve.ts (probadas allí): este worker clásico no
// puede importar módulos en tiempo de ejecución.

interface GuideLine {
  left: Point;
  middle: Point;
  right: Point;
}

type CurveGuides = [GuideLine, GuideLine];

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

function guidesAreStraight(guides: CurveGuides | null | undefined): boolean {
  if (!guides) return true;
  return guides.every((line) => guideSag(line) < STRAIGHT_TOLERANCE);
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
  const data = mat.data64F && mat.data64F.length >= 9 ? mat.data64F : mat.data32F;
  return Array.from(data as ArrayLike<number>).slice(0, 9);
}

/**
 * Endereza y aplana a la vez una hoja doblada. Cada guía se lleva al espacio
 * enderezado con la homografía de las esquinas; por columna se mide cuánto se
 * separa de su cuerda y ese desplazamiento se interpola (y prolonga) entre las
 * dos guías. El mapa final apunta directamente a la foto original, así que el
 * aplanado no pierde resolución ni recorta lo que quedó fuera del marco.
 */
function warpQuadWithGuides(
  cv: CV,
  src: any,
  guides: CurveGuides,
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

  const [top, bottom] = guides.map((line) =>
    columnProfile(
      sampleGuide(line, GUIDE_SAMPLES).map((point) =>
        applyHomography(toOutput, point),
      ),
      outWidth,
    ),
  );
  const minGap = Math.max(4, outHeight * 0.05);

  const output = new cv.Mat(outHeight, outWidth, src.type());
  const border = new cv.Scalar(255, 255, 255, 255);
  const tileWidth = 512;

  try {
    for (let start = 0; start < outWidth; start += tileWidth) {
      const currentWidth = Math.min(tileWidth, outWidth - start);
      const mapX = new cv.Mat(outHeight, currentWidth, cv.CV_32FC1);
      const mapY = new cv.Mat(outHeight, currentWidth, cv.CV_32FC1);
      const mapXData = mapX.data32F;
      const mapYData = mapY.data32F;

      for (let i = 0; i < currentWidth; i += 1) {
        const x = start + i;
        const topBase = top.base[x];
        const topShift = top.shift[x];
        const gap = bottom.base[x] - topBase;
        const slope = gap < minGap ? 0 : (bottom.shift[x] - topShift) / gap;
        const flat = gap < minGap ? (topShift + bottom.shift[x]) / 2 : 0;

        const a = toSource[0] * x + toSource[2];
        const b = toSource[3] * x + toSource[5];
        const c = toSource[6] * x + toSource[8];

        for (let y = 0; y < outHeight; y += 1) {
          const rectifiedY =
            gap < minGap
              ? y + flat
              : y + topShift + slope * (y - topBase);
          const w = c + toSource[7] * rectifiedY;
          const safe = Math.abs(w) < 1e-12 ? 1e-12 : w;
          const index = y * currentWidth + i;
          mapXData[index] = (a + toSource[1] * rectifiedY) / safe;
          mapYData[index] = (b + toSource[4] * rectifiedY) / safe;
        }
      }

      const tile = new cv.Mat();
      const region = output.roi(
        new cv.Rect(start, 0, currentWidth, outHeight),
      );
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

function warpQuad(
  cv: CV,
  src: any,
  quad: Quad,
  guides: CurveGuides | null = null,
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

  if (!guidesAreStraight(guides)) {
    try {
      return warpQuadWithGuides(
        cv,
        src,
        guides as CurveGuides,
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
  const transform = cv.getPerspectiveTransform(
    sourcePoints,
    destinationPoints,
  );
  const output = new cv.Mat();
  cv.warpPerspective(
    src,
    output,
    transform,
    new cv.Size(outWidth, outHeight),
    cv.INTER_CUBIC,
    cv.BORDER_REPLICATE,
    new cv.Scalar(),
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

async function handleLoad(request: { id: number; blob: Blob }): Promise<void> {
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

  const detection = detectQuad(cv, sourceMat);
  const scaleX = previewMat.cols / sourceMat.cols;
  const scaleY = previewMat.rows / sourceMat.rows;
  const corners = detection.corners.map((point) => ({
    x: point.x * scaleX,
    y: point.y * scaleY,
  })) as Quad;

  const preview = await matToJpeg(previewMat, 0.9);

  respond({
    id: request.id,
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
  guides?: CurveGuides | null;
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
  const sourceGuides = request.guides
    ? (request.guides.map((line) => ({
        left: scalePoint(line.left),
        middle: scalePoint(line.middle),
        right: scalePoint(line.right),
      })) as CurveGuides)
    : null;

  warpedMat = warpQuad(cv, sourceMat, sourceCorners, sourceGuides);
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

  const run = async (): Promise<void> => {
    switch (request.type) {
      case "load":
        await handleLoad(request);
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
