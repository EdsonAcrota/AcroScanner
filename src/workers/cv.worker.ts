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

/**
 * Corrige la curvatura vertical de la página con un desplazamiento sinusoidal
 * por columna: el centro se mueve `curve * alto` y los bordes quedan fijos.
 * `curve` positivo endereza un texto que cae hacia abajo en el centro.
 */
function unwarpCurve(cv: CV, src: any, curve: number): any {
  const height = src.rows;
  const width = src.cols;
  if (Math.abs(curve) < 0.002 || height < 2 || width < 2) return src;

  const amplitude = curve * height;
  const columns = new Float32Array(width);
  for (let x = 0; x < width; x += 1) {
    columns[x] =
      amplitude * Math.sin((Math.PI * x) / Math.max(1, width - 1));
  }

  // Se amplía el lienzo lo suficiente para que la curvatura no recorte el
  // documento y los huecos se rellenan de blanco (papel), no con bordes
  // repetidos. La ampliación evita perder el título al subir el centro.
  const maxShift = Math.ceil(Math.abs(amplitude));
  const outputHeight = height + maxShift * 2;

  // Se remapea por franjas verticales: los mapas de una imagen de 4096 px
  // ocupan más de 130 MB y el WebView de Android puede quedarse sin memoria.
  const corrected = new cv.Mat(outputHeight, width, src.type());
  const border = new cv.Scalar(255, 255, 255, 255);
  const tileWidth = 512;

  try {
    for (let start = 0; start < width; start += tileWidth) {
      const currentWidth = Math.min(tileWidth, width - start);
      const mapX = new cv.Mat(outputHeight, currentWidth, cv.CV_32FC1);
      const mapY = new cv.Mat(outputHeight, currentWidth, cv.CV_32FC1);

      for (let y = 0; y < outputHeight; y += 1) {
        const row = y * currentWidth;
        for (let i = 0; i < currentWidth; i += 1) {
          const x = start + i;
          mapX.data32F[row + i] = x;
          mapY.data32F[row + i] = y - maxShift + columns[x];
        }
      }

      const tile = new cv.Mat();
      const region = corrected.roi(
        new cv.Rect(start, 0, currentWidth, outputHeight),
      );
      try {
        cv.remap(
          src,
          tile,
          mapX,
          mapY,
          cv.INTER_LINEAR,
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
    corrected.delete();
    throw error;
  }

  src.delete();
  return corrected;
}

function warpQuad(cv: CV, src: any, quad: Quad, curve = 0): any {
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
  return unwarpCurve(cv, output, curve);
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
  curve?: number;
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

  warpedMat = warpQuad(cv, sourceMat, sourceCorners, request.curve ?? 0);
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
