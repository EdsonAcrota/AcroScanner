/** A4 a 300 ppp: 210 × 297 mm. */
export const A4_300_DPI = { width: 2480, height: 3508 } as const;

export type A4Mode = "fit" | "crop";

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
 * Compone la imagen sobre un lienzo A4 blanco. En modo `fit` conserva toda la
 * imagen con márgenes; en modo `crop` llena el papel y recorta el sobrante.
 * Ninguno de los dos estira la imagen.
 */
export async function fitBlobToA4(
  blob: Blob,
  mode: A4Mode = "fit",
  target: { width: number; height: number } = A4_300_DPI,
): Promise<Blob> {
  const bitmap = await createImageBitmap(blob);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = target.width;
    canvas.height = target.height;

    const context = canvas.getContext("2d");
    if (!context) throw new Error("No se pudo preparar el lienzo A4");

    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, target.width, target.height);
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";

    const rectangle = (mode === "crop" ? coverInside : fitInside)(
      bitmap.width,
      bitmap.height,
      target.width,
      target.height,
    );
    context.drawImage(
      bitmap,
      rectangle.x,
      rectangle.y,
      rectangle.width,
      rectangle.height,
    );

    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) =>
          result
            ? resolve(result)
            : reject(new Error("No se pudo generar la imagen A4")),
        "image/jpeg",
        0.92,
      );
    });
  } finally {
    bitmap.close();
  }
}
