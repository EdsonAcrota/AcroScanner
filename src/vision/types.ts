import type { Curvature } from "./curve";
import type { Quad } from "./geometry";

export const FILTERS = [
  {
    id: "original",
    label: "Original",
    description: "La imagen tal como se capturó.",
  },
  {
    id: "photo",
    label: "Foto",
    description: "Niveles y contraste natural.",
  },
  {
    id: "docs",
    label: "Documento",
    description: "Fondo blanco y texto limpio.",
  },
  {
    id: "strong",
    label: "Nítido",
    description: "Contraste alto para documentos con letra pequeña.",
  },
] as const;

export type FilterId = (typeof FILTERS)[number]["id"];

export const COLOR_MODES = [
  { id: "color", label: "Color" },
  { id: "gray", label: "B/N" },
] as const;

export type ColorMode = (typeof COLOR_MODES)[number]["id"];

/** Color RGB (0–255) elegido por la persona, por ejemplo el del papel. */
export interface Rgb {
  r: number;
  g: number;
  b: number;
}

export interface FilterParams {
  blackPoint: number;
  whitePoint: number;
  /** Contraste extra, de −50 (más suave) a 100 (más fuerte). 0 = sin cambio. */
  contrast: number;
  /** Nitidez extra, de 0 a 100. 0 = sin cambio. */
  sharpness: number;
  /** Color que se lleva a blanco (fondo del papel). null = desactivado. */
  whiten: Rgb | null;
  /** Cuánto se parecen los colores que también pasan a blanco (5–120). */
  whitenTolerance: number;
}

export const DEFAULT_FILTER_PARAMS: FilterParams = {
  blackPoint: 6,
  whitePoint: 248,
  contrast: 0,
  sharpness: 0,
  whiten: null,
  whitenTolerance: 40,
};

export const MAX_SOURCE_SIDE = 4096;
export const MAX_PREVIEW_SIDE = 1600;
export const MAX_FILTER_PREVIEW_SIDE = 1400;
export const MAX_DETECT_SIDE = 640;

export interface LoadedImage {
  preview: Blob;
  width: number;
  height: number;
  previewWidth: number;
  previewHeight: number;
  corners: Quad;
  confidence: number;
}

/** Giro de 90° a la izquierda (antihorario) o a la derecha (horario). */
export type RotateDirection = "left" | "right";

export interface WarpedImage {
  preview: Blob;
  width: number;
  height: number;
}

export type WorkerRequest =
  | { id: number; type: "load"; blob: Blob; opencvUrl: string }
  | { id: number; type: "rotate"; direction: RotateDirection }
  | {
      id: number;
      type: "warp";
      corners: Quad;
      curvature: Curvature | null;
    }
  | {
      id: number;
      type: "filterPreview";
      filter: FilterId;
      colorMode: ColorMode;
      params: FilterParams;
    }
  | {
      id: number;
      type: "export";
      filter: FilterId;
      colorMode: ColorMode;
      params: FilterParams;
    }
  | { id: number; type: "reset" }
  /** Precarga OpenCV en segundo plano; no recibe respuesta. */
  | { id: number; type: "warmup"; opencvUrl: string };

export type WorkerResponse =
  | ({ id: number; ok: true; type: "loaded" } & LoadedImage)
  | ({ id: number; ok: true; type: "warped" } & WarpedImage)
  | { id: number; ok: true; type: "filtered"; preview: Blob }
  | { id: number; ok: true; type: "exported"; blob: Blob }
  | { id: number; ok: true; type: "reset" }
  | { id: number; ok: false; error: string };

export type WorkerRequestInput =
  | { type: "load"; blob: Blob; opencvUrl: string }
  | { type: "rotate"; direction: RotateDirection }
  | { type: "warp"; corners: Quad; curvature: Curvature | null }
  | {
      type: "filterPreview";
      filter: FilterId;
      colorMode: ColorMode;
      params: FilterParams;
    }
  | {
      type: "export";
      filter: FilterId;
      colorMode: ColorMode;
      params: FilterParams;
    }
  | { type: "reset" };
