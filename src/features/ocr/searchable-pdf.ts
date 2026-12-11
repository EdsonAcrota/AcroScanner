import type { OcrResult } from "./ocr";

export interface PdfImage {
  blob: Blob;
  width: number;
  height: number;
  /**
   * Tamaño de página en puntos cuando la imagen ya es una hoja completa (A4
   * con sus márgenes). La imagen ocupa entonces toda la página, sin margen extra.
   */
  page?: { width: number; height: number };
}

export interface PdfPageInput {
  image: PdfImage;
  words?: { text: string; x0: number; y0: number; x1: number; y1: number }[];
}

const A4 = { width: 595.28, height: 841.89 };
const MARGIN = 28;

function normalizeWhitespace(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Helvetica (WinAnsi) no puede dibujar emojis ni glifos fuera de Latin-1. */
function sanitizeForWinAnsi(text: string): string {
  return text.replace(/\u00a0/g, " ").replace(/[^\u0020-\u00ff\u20ac]/g, "");
}

type PdfPage = import("pdf-lib").PDFPage;
type PdfFont = import("pdf-lib").PDFFont;

interface PdfContext {
  rgb: typeof import("pdf-lib").rgb;
}

function drawPage(
  page: PdfPage,
  font: PdfFont,
  context: PdfContext,
  input: PdfPageInput,
  jpg: import("pdf-lib").PDFImage,
): void {
  const { image, words } = input;

  const pageSize = image.page ?? A4;
  const margin = image.page ? 0 : MARGIN;
  const availableWidth = pageSize.width - margin * 2;
  const availableHeight = pageSize.height - margin * 2;
  const scale = Math.min(
    availableWidth / image.width,
    availableHeight / image.height,
  );
  const drawWidth = image.width * scale;
  const drawHeight = image.height * scale;
  const offsetX = (pageSize.width - drawWidth) / 2;
  const offsetY = (pageSize.height - drawHeight) / 2;

  page.drawImage(jpg, {
    x: offsetX,
    y: offsetY,
    width: drawWidth,
    height: drawHeight,
  });

  if (!words) return;

  for (const word of words) {
    const text = sanitizeForWinAnsi(word.text);
    if (!text.trim()) continue;

    const width = (word.x1 - word.x0) * scale;
    const height = (word.y1 - word.y0) * scale;
    if (width <= 0.5 || height <= 1) continue;

    const size = Math.max(4, height * 0.82);
    const textWidth = font.widthOfTextAtSize(text, size);
    if (textWidth <= 0) continue;

    const x = offsetX + word.x0 * scale;
    const y = offsetY + drawHeight - word.y1 * scale + height * 0.12;

    page.drawText(text, {
      x,
      y,
      size,
      font,
      color: context.rgb(0, 0, 0),
      opacity: 0,
    });
  }
}

async function buildPdf(pages: PdfPageInput[], title: string): Promise<Blob> {
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  pdf.setTitle(title);
  pdf.setProducer("AcroScanner");
  pdf.setCreator("AcroScanner");

  const font = await pdf.embedFont(StandardFonts.Helvetica);

  for (const input of pages) {
    const bytes = await input.image.blob.arrayBuffer();
    const embedded =
      input.image.blob.type === "image/png"
        ? await pdf.embedPng(bytes)
        : await pdf.embedJpg(bytes);

    const size = input.image.page ?? A4;
    const page = pdf.addPage([size.width, size.height]);
    drawPage(page, font, { rgb }, input, embedded);
  }

  const output = await pdf.save();
  const buffer = new Uint8Array(output);
  return new Blob([buffer], { type: "application/pdf" });
}

/**
 * Genera un PDF A4 con la imagen del documento y una capa de texto invisible
 * alineada con cada palabra reconocida, para que el PDF sea buscable y
 * seleccionable.
 */
export function buildSearchablePdf(
  image: PdfImage,
  ocr: OcrResult | null,
  title: string,
): Promise<Blob> {
  return buildPdf([{ image, words: ocr?.words }], title);
}

/** PDF multipágina para la biblioteca: una página A4 por imagen. */
export function buildMultipagePdf(
  pages: PdfPageInput[],
  title: string,
): Promise<Blob> {
  return buildPdf(pages, title);
}

export function buildTextFile(ocr: OcrResult): Blob {
  return new Blob([normalizeWhitespace(ocr.text)], {
    type: "text/plain;charset=utf-8",
  });
}

export function normalizeOcrText(text: string): string {
  return normalizeWhitespace(text);
}
