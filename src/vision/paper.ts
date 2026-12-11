/** A4 a 300 ppp: 210 × 297 mm. */
export const A4_300_DPI = { width: 2480, height: 3508 } as const;

/** Medidas de la hoja A4 en milímetros (vertical). */
export const A4_MM = { width: 210, height: 297 } as const;

const MM_PER_INCH = 25.4;
const POINTS_PER_INCH = 72;

/**
 * `fit`: toda la imagen con fondo blanco. `crop`: llena el área y recorta.
 * `stretch`: estira la imagen hasta cubrir el área útil en ancho y alto, sin
 * recortar nada (puede deformarse un poco).
 */
export type A4Mode = "fit" | "crop" | "stretch";

export const A4_MODES: readonly A4Mode[] = ["fit", "crop", "stretch"];
/** `auto` elige vertical u horizontal según la forma de la hoja enderezada. */
export type A4Orientation = "auto" | "portrait" | "landscape";
export type A4Dpi = 150 | 200 | 300;

export const A4_DPI_OPTIONS: readonly A4Dpi[] = [150, 200, 300];

export interface A4Margins {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

/** Margen máximo por lado, en mm. Deja siempre al menos 90 mm de área útil. */
export const MAX_MARGIN_MM = 60;

export const MARGIN_PRESETS = [
  { id: "none", label: "Sin margen", mm: 0 },
  { id: "normal", label: "Normal 10 mm", mm: 10 },
  { id: "wide", label: "Amplio 20 mm", mm: 20 },
] as const;

export interface A4Settings {
  enabled: boolean;
  mode: A4Mode;
  orientation: A4Orientation;
  dpi: A4Dpi;
  /** Si es verdadero, los cuatro márgenes valen lo mismo que `margins.top`. */
  equalMargins: boolean;
  margins: A4Margins;
}

export const DEFAULT_A4_SETTINGS: A4Settings = {
  enabled: false,
  mode: "fit",
  orientation: "auto",
  dpi: 300,
  equalMargins: true,
  margins: { top: 10, bottom: 10, left: 10, right: 10 },
};

export interface A4Layout {
  orientation: "portrait" | "landscape";
  dpi: A4Dpi;
  /** Tamaño de la hoja en milímetros, ya girada. */
  pageMm: { width: number; height: number };
  /** Tamaño de la hoja en puntos PDF (1/72 de pulgada). */
  pagePt: { width: number; height: number };
  /** Lienzo en píxeles a la resolución elegida. */
  pagePx: { width: number; height: number };
  /** Área útil (dentro de los márgenes) en píxeles. */
  area: { x: number; y: number; width: number; height: number };
  /** Dónde se dibuja la imagen, en píxeles (en `crop` puede salirse del área). */
  image: FitRectangle;
  margins: A4Margins;
}

export function mmToPx(mm: number, dpi: number): number {
  return Math.round((mm / MM_PER_INCH) * dpi);
}

export function mmToPt(mm: number): number {
  return (mm / MM_PER_INCH) * POINTS_PER_INCH;
}

function cleanMargin(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(MAX_MARGIN_MM, Math.max(0, Math.round(value * 10) / 10));
}

/** Limita cada margen a 0…60 mm y aplica «márgenes iguales». */
export function normalizeMargins(
  margins: A4Margins,
  equal: boolean,
): A4Margins {
  if (equal) {
    const value = cleanMargin(margins.top);
    return { top: value, bottom: value, left: value, right: value };
  }
  return {
    top: cleanMargin(margins.top),
    bottom: cleanMargin(margins.bottom),
    left: cleanMargin(margins.left),
    right: cleanMargin(margins.right),
  };
}

export function resolveOrientation(
  orientation: A4Orientation,
  sourceWidth: number,
  sourceHeight: number,
): "portrait" | "landscape" {
  if (orientation !== "auto") return orientation;
  return sourceWidth > sourceHeight ? "landscape" : "portrait";
}

/**
 * Calcula la hoja A4, el área útil dentro de los márgenes y la posición de la
 * imagen enderezada. En `fit` cabe entera sin deformarse y el resto queda
 * blanco; en `crop` llena el área sin deformarse y lo que sobra se recorta; en
 * `stretch` ocupa exactamente el área útil, estirándose si hace falta.
 */
export function computeA4Layout(
  sourceWidth: number,
  sourceHeight: number,
  settings: Pick<
    A4Settings,
    "mode" | "orientation" | "dpi" | "equalMargins" | "margins"
  >,
): A4Layout {
  const orientation = resolveOrientation(
    settings.orientation,
    sourceWidth,
    sourceHeight,
  );
  const pageMm =
    orientation === "portrait"
      ? { width: A4_MM.width, height: A4_MM.height }
      : { width: A4_MM.height, height: A4_MM.width };
  const pagePx = {
    width: mmToPx(pageMm.width, settings.dpi),
    height: mmToPx(pageMm.height, settings.dpi),
  };
  const margins = normalizeMargins(settings.margins, settings.equalMargins);

  const left = mmToPx(margins.left, settings.dpi);
  const right = mmToPx(margins.right, settings.dpi);
  const top = mmToPx(margins.top, settings.dpi);
  const bottom = mmToPx(margins.bottom, settings.dpi);
  const area = {
    x: left,
    y: top,
    width: pagePx.width - left - right,
    height: pagePx.height - top - bottom,
  };

  const placed =
    settings.mode === "stretch"
      ? stretchInside(sourceWidth, sourceHeight, area.width, area.height)
      : (settings.mode === "crop" ? coverInside : fitInside)(
          sourceWidth,
          sourceHeight,
          area.width,
          area.height,
        );

  return {
    orientation,
    dpi: settings.dpi,
    pageMm,
    pagePt: { width: mmToPt(pageMm.width), height: mmToPt(pageMm.height) },
    pagePx,
    area,
    image: { ...placed, x: placed.x + area.x, y: placed.y + area.y },
    margins,
  };
}

const STORAGE_KEY = "acroscanner.a4";

function isOneOf<T>(value: unknown, options: readonly T[]): value is T {
  return options.includes(value as T);
}

/** Lee la última elección de A4. Si no hay nada guardado, A4 queda apagado. */
export function loadA4Settings(
  storage: Pick<Storage, "getItem"> | undefined = globalThis.localStorage,
): A4Settings {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_A4_SETTINGS;
    const data = JSON.parse(raw) as Partial<A4Settings>;
    const margins = data.margins ?? DEFAULT_A4_SETTINGS.margins;
    const equalMargins =
      typeof data.equalMargins === "boolean"
        ? data.equalMargins
        : DEFAULT_A4_SETTINGS.equalMargins;
    return {
      enabled: data.enabled === true,
      mode: isOneOf(data.mode, A4_MODES)
        ? data.mode
        : DEFAULT_A4_SETTINGS.mode,
      orientation: isOneOf(data.orientation, [
        "auto",
        "portrait",
        "landscape",
      ] as const)
        ? data.orientation
        : DEFAULT_A4_SETTINGS.orientation,
      dpi: isOneOf(data.dpi, A4_DPI_OPTIONS)
        ? data.dpi
        : DEFAULT_A4_SETTINGS.dpi,
      equalMargins,
      margins: normalizeMargins(
        {
          top: Number(margins.top),
          bottom: Number(margins.bottom),
          left: Number(margins.left),
          right: Number(margins.right),
        },
        equalMargins,
      ),
    };
  } catch {
    return DEFAULT_A4_SETTINGS;
  }
}

export function saveA4Settings(
  settings: A4Settings,
  storage: Pick<Storage, "setItem"> | undefined = globalThis.localStorage,
): void {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Sin almacenamiento (modo privado): simplemente no se recuerda.
  }
}

export interface FitRectangle {
  x: number;
  y: number;
  width: number;
  height: number;
  scale: number;
}

/**
 * Ajusta una imagen dentro de un lienzo sin deformarla (contain). Devuelve el
 * rectángulo centrado y la escala aplicada.
 */
export function fitInside(
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number = A4_300_DPI.width,
  targetHeight: number = A4_300_DPI.height,
): FitRectangle {
  if (sourceWidth <= 0 || sourceHeight <= 0) {
    throw new Error("La imagen no tiene dimensiones válidas");
  }
  if (targetWidth <= 0 || targetHeight <= 0) {
    throw new Error("El lienzo no tiene dimensiones válidas");
  }

  const scale = Math.min(
    targetWidth / sourceWidth,
    targetHeight / sourceHeight,
  );
  const width = Math.min(targetWidth, sourceWidth * scale);
  const height = Math.min(targetHeight, sourceHeight * scale);

  return {
    x: (targetWidth - width) / 2,
    y: (targetHeight - height) / 2,
    width,
    height,
    scale,
  };
}

/**
 * Escala una imagen para cubrir todo el lienzo sin deformarla. El sobrante
 * queda fuera del lienzo y se recorta al dibujar.
 */
export function coverInside(
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number = A4_300_DPI.width,
  targetHeight: number = A4_300_DPI.height,
): FitRectangle {
  if (sourceWidth <= 0 || sourceHeight <= 0) {
    throw new Error("La imagen no tiene dimensiones válidas");
  }
  if (targetWidth <= 0 || targetHeight <= 0) {
    throw new Error("El lienzo no tiene dimensiones válidas");
  }

  const scale = Math.max(
    targetWidth / sourceWidth,
    targetHeight / sourceHeight,
  );
  const width = sourceWidth * scale;
  const height = sourceHeight * scale;

  return {
    x: (targetWidth - width) / 2,
    y: (targetHeight - height) / 2,
    width,
    height,
    scale,
  };
}

/**
 * Estira la imagen para cubrir todo el lienzo en ancho y alto sin recortar
 * nada. Si la forma no coincide, la imagen se deforma. `scale` es la escala
 * media (raíz del producto de las dos escalas).
 */
export function stretchInside(
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number = A4_300_DPI.width,
  targetHeight: number = A4_300_DPI.height,
): FitRectangle {
  if (sourceWidth <= 0 || sourceHeight <= 0) {
    throw new Error("La imagen no tiene dimensiones válidas");
  }
  if (targetWidth <= 0 || targetHeight <= 0) {
    throw new Error("El lienzo no tiene dimensiones válidas");
  }
  return {
    x: 0,
    y: 0,
    width: targetWidth,
    height: targetHeight,
    scale: Math.sqrt(
      (targetWidth / sourceWidth) * (targetHeight / sourceHeight),
    ),
  };
}

/**
 * Escribe la resolución (ppp) en la cabecera JFIF del JPG para que al abrirlo
 * o imprimirlo mida 210 × 297 mm. Si no hay cabecera JFIF, no cambia nada.
 */
export function setJpegDpi(
  bytes: Uint8Array<ArrayBuffer>,
  dpi: number,
): Uint8Array<ArrayBuffer> {
  const isJfif =
    bytes.length > 18 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff &&
    bytes[3] === 0xe0 &&
    bytes[6] === 0x4a && // J
    bytes[7] === 0x46 && // F
    bytes[8] === 0x49 && // I
    bytes[9] === 0x46 && // F
    bytes[10] === 0x00;
  if (!isJfif) return bytes;
  const out = bytes.slice();
  out[13] = 1; // unidades: puntos por pulgada
  out[14] = (dpi >> 8) & 0xff;
  out[15] = dpi & 0xff;
  out[16] = (dpi >> 8) & 0xff;
  out[17] = dpi & 0xff;
  return out;
}

/**
 * Compone la imagen sobre una hoja A4 blanca según `layout`: tamaño real de la
 * hoja a la resolución elegida, con los márgenes en blanco.
 */
export async function composeA4(blob: Blob, layout: A4Layout): Promise<Blob> {
  const bitmap = await createImageBitmap(blob);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = layout.pagePx.width;
    canvas.height = layout.pagePx.height;

    const context = canvas.getContext("2d");
    if (!context) throw new Error("No se pudo preparar la hoja A4");

    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";

    context.save();
    context.beginPath();
    context.rect(
      layout.area.x,
      layout.area.y,
      layout.area.width,
      layout.area.height,
    );
    context.clip();
    context.drawImage(
      bitmap,
      layout.image.x,
      layout.image.y,
      layout.image.width,
      layout.image.height,
    );
    context.restore();

    const jpeg = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) =>
          result
            ? resolve(result)
            : reject(new Error("No se pudo generar la imagen A4")),
        "image/jpeg",
        0.92,
      );
    });
    const bytes = setJpegDpi(
      new Uint8Array(await jpeg.arrayBuffer()),
      layout.dpi,
    );
    return new Blob([bytes], { type: "image/jpeg" });
  } finally {
    bitmap.close();
  }
}
