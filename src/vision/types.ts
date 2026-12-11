import type { Curvature } from "./curve";
import type { Quad } from "./geometry";

export const FILTERS = [
  {
    id: "finish",
    label: "Acabado documento",
    description:
      "Quita sombras, deja el papel blanco parejo, oscurece el texto y aviva los sellos.",
  },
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

/**
 * Ajustes del «Acabado documento»: fondo blanco parejo, curva de niveles con
 * gamma, saturación y nitidez. Los valores por defecto son los que mejor
 * funcionan en fotos de oficios y resoluciones con sello.
 */
export interface FinishParams {
  /** Todo lo que quede igual o por debajo pasa a negro puro (0–160). */
  blackPoint: number;
  /** Todo lo que quede igual o por encima pasa a blanco puro (150–255). */
  whitePoint: number;
  /** Más de 1 oscurece los tonos medios (trazos finos, tinta clara). */
  gamma: number;
  /** Multiplica la saturación (1 = sin cambio). */
  saturation: number;
  /** Si es true, la saturación solo se aplica a los tonos azules (sellos). */
  blueOnly: boolean;
  /** Nitidez: salida = (1 + s)·imagen − s·desenfoque. 0 = sin cambio. */
  sharpen: number;
}

export const DEFAULT_FINISH_PARAMS: FinishParams = {
  blackPoint: 90,
  whitePoint: 232,
  gamma: 1.35,
  saturation: 1.1,
  blueOnly: false,
  sharpen: 0.4,
};

/** Refuerzo de color que se propone al marcar «solo azul». */
export const BLUE_ONLY_SATURATION = 1.5;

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
  /** Ajustes del filtro «Acabado documento». */
  finish: FinishParams;
}

export const DEFAULT_FILTER_PARAMS: FilterParams = {
  blackPoint: 6,
  whitePoint: 248,
  contrast: 0,
  sharpness: 0,
  whiten: null,
  whitenTolerance: 40,
  finish: DEFAULT_FINISH_PARAMS,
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
