import { Capacitor } from "@capacitor/core";

export const MAX_FILE_BYTES = 50 * 1024 * 1024;
export const MAX_IMAGE_SIDE = 4096;

const IMAGE_NAME = /\.(jpe?g|png|webp|heic|heif|avif|bmp|gif|tiff?)$/i;

/** Formatos que Chrome/WebView decodifican de forma nativa. */
const WEB_DECODABLE = /^image\/(?:jpe?g|png|webp|gif|bmp|avif)$/i;

function looksLikeImage(file: File): boolean {
  if (file.type.startsWith("image/")) return true;
  // Algunos selectores de Android entregan el archivo sin tipo MIME; el
  // nombre es la única pista disponible.
  return IMAGE_NAME.test(file.name);
}

export function isImageFile(file: File): boolean {
  return looksLikeImage(file);
}

export function validateImageFile(file: File): string | null {
  if (!looksLikeImage(file)) {
    return "El archivo no parece una imagen. Elige un JPG, PNG o WebP.";
  }
  if (file.size > MAX_FILE_BYTES) {
    return "La imagen supera los 50 MB. Prueba con una foto más ligera.";
  }
  if (file.size === 0) {
    return "La imagen está vacía o no se pudo leer. Prueba con otra.";
  }
  return null;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("No se pudo leer la imagen"));
    reader.onload = () => {
      const result = String(reader.result ?? "");
      const comma = result.indexOf(",");
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.readAsDataURL(blob);
  });
}

function dataUrlToBlob(dataUrl: string): Blob {
  const comma = dataUrl.indexOf(",");
  if (comma < 0) throw new Error("La imagen llegó incompleta");
  const meta = dataUrl.slice(0, comma);
  const mime = /^data:([^;]+)/i.exec(meta)?.[1] ?? "image/jpeg";
  const binary = atob(dataUrl.slice(comma + 1));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/**
 * En web descarga el archivo. En Android lo escribe en la caché y abre la hoja
 * de compartir para guardarlo en Documentos o enviarlo.
 */
export async function saveBlob(
  blob: Blob,
  filename: string,
): Promise<"downloaded" | "shared"> {
  if (!Capacitor.isNativePlatform()) {
    triggerDownload(blob, filename);
    return "downloaded";
  }

  const [{ Filesystem, Directory }, { Share }] = await Promise.all([
    import("@capacitor/filesystem"),
    import("@capacitor/share"),
  ]);

  const data = await blobToBase64(blob);
  const written = await Filesystem.writeFile({
    path: `exports/${filename}`,
    data,
    directory: Directory.Cache,
    recursive: true,
  });

  await Share.share({
    title: "AcroScanner",
    text: "Documento escaneado con AcroScanner",
    url: written.uri,
    dialogTitle: "Guardar o compartir documento",
  });

  return "shared";
}

export function saveJpeg(
  blob: Blob,
  filename: string,
): Promise<"downloaded" | "shared"> {
  return saveBlob(blob, filename);
}

function isCancellation(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /cancel/i.test(message);
}

/**
 * Pide una foto a la cámara o a la galería nativa. El plugin de Android
 * decodifica el original (incluido HEIC) y devuelve siempre un JPEG.
 */
async function takeNativePicture(
  source: "camera" | "photos",
): Promise<Blob | null> {
  const { Camera, CameraResultType, CameraSource } = await import(
    "@capacitor/camera"
  );

  try {
    const photo = await Camera.getPhoto({
      resultType: CameraResultType.DataUrl,
      source: source === "photos" ? CameraSource.Photos : CameraSource.Camera,
      quality: 92,
      width: MAX_IMAGE_SIDE,
      height: MAX_IMAGE_SIDE,
      correctOrientation: true,
      saveToGallery: false,
    });

    if (photo.dataUrl) return dataUrlToBlob(photo.dataUrl);

    // Respaldo por si el plugin devolviera solo la ruta web.
    if (photo.webPath) {
      const response = await fetch(photo.webPath);
      if (!response.ok) {
        throw new Error("No se pudo leer la foto desde la cámara");
      }
      return await response.blob();
    }

    return null;
  } catch (error) {
    if (isCancellation(error)) return null;
    throw error;
  }
}

/** Abre la cámara nativa de Android. Devuelve null si el usuario cancela. */
export function takeNativePhoto(): Promise<Blob | null> {
  return takeNativePicture("camera");
}

/** Abre la galería nativa de Android. Devuelve null si el usuario cancela. */
export function pickNativeImage(): Promise<Blob | null> {
  return takeNativePicture("photos");
}

async function loadImageElement(
  blob: Blob,
): Promise<{ image: HTMLImageElement; release: () => void }> {
  const url = URL.createObjectURL(blob);
  const image = new Image();
  image.decoding = "async";

  const loaded = new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () =>
      reject(new Error("La imagen no se pudo decodificar"));
  });

  // Los manejadores se registran antes de asignar `src`: con un blob en caché
  // el navegador puede completar la carga de inmediato.
  image.src = url;

  try {
    await loaded;
    if (!image.naturalWidth || !image.naturalHeight) {
      throw new Error("La imagen no tiene dimensiones");
    }
    return { image, release: () => URL.revokeObjectURL(url) };
  } catch {
    URL.revokeObjectURL(url);
    throw new Error("La imagen no se pudo decodificar");
  }
}

/**
 * Convierte cualquier imagen que el navegador pueda mostrar en un JPEG
 * orientado y con un tamaño razonable. Es la red de seguridad para fotos
 * HEIC o archivos que `createImageBitmap` no acepta en el WebView.
 */
async function normalizeImage(blob: Blob): Promise<Blob> {
  const { image, release } = await loadImageElement(blob);
  try {
    const width = image.naturalWidth;
    const height = image.naturalHeight;
    if (!width || !height) throw new Error("La imagen no tiene dimensiones");

    const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(width, height));
    const targetWidth = Math.max(1, Math.round(width * scale));
    const targetHeight = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("No se pudo preparar el lienzo de imagen");

    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, targetWidth, targetHeight);
    context.imageSmoothingQuality = "high";
    context.drawImage(image, 0, 0, targetWidth, targetHeight);

    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) =>
          result
            ? resolve(result)
            : reject(new Error("No se pudo convertir la imagen")),
        "image/jpeg",
        0.92,
      );
    });
  } finally {
    release();
  }
}

/**
 * Deja la imagen en un formato que el motor OpenCV pueda abrir con seguridad.
 * Si el navegador ya la decodifica, se conserva el original; si no, se
 * normaliza a JPEG en el hilo principal (donde sí está disponible `<img>`).
 */
export async function prepareImageBlob(blob: Blob): Promise<Blob> {
  if (blob.size === 0) {
    throw new Error("La imagen está vacía o no se pudo leer.");
  }

  const jpeg = blob.type === "image/jpeg" || blob.type === "image/jpg";

  // En Android, la cámara y la galería nativas ya entregan un JPEG
  // decodificado por el sistema: no hace falta recomprimirlo.
  if (isNativeApp() && jpeg) return blob;

  // En web, los formatos habituales ya se decodifican sin ayuda; evitar una
  // segunda decodificación ahorra memoria con fotos grandes.
  if (!isNativeApp() && WEB_DECODABLE.test(blob.type)) return blob;

  // En Android el worker no siempre puede decodificar el archivo original
  // (HEIC, MIME vacío, blobs del proveedor). Se normaliza a JPEG en el hilo
  // principal, donde `<img>` usa el decodificador del WebView.
  if (!isNativeApp() && typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(blob);
      bitmap.close();
      return blob;
    } catch {
      // El navegador no pudo decodificarla: se intenta por <img> y lienzo.
    }
  }

  try {
    return await normalizeImage(blob);
  } catch {
    throw new Error(
      "No pudimos abrir esta imagen. El formato no es compatible o el archivo está dañado; prueba con una foto JPG o PNG.",
    );
  }
}

export function isNativeApp(): boolean {
  return Capacitor.isNativePlatform();
}
