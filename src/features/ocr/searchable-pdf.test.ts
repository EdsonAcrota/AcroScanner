import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { PDFDocument } from "pdf-lib";
import type { OcrResult } from "./ocr";
import {
  buildSearchablePdf,
  buildTextFile,
  normalizeOcrText,
} from "./searchable-pdf";

async function sampleJpeg(): Promise<{
  blob: Blob;
  width: number;
  height: number;
}> {
  const buffer = await sharp({
    create: {
      width: 800,
      height: 600,
      channels: 3,
      background: { r: 240, g: 238, b: 230 },
    },
  })
    .jpeg()
    .toBuffer();
  return {
    blob: new Blob([buffer], { type: "image/jpeg" }),
    width: 800,
    height: 600,
  };
}

const ocr: OcrResult = {
  text: "Informe anual AcroScanner\nLima, Perú",
  confidence: 88,
  words: [
    { text: "Informe", x0: 100, y0: 50, x1: 220, y1: 80 },
    { text: "anual", x0: 230, y0: 50, x1: 310, y1: 80 },
    { text: "AcroScanner", x0: 100, y0: 100, x1: 260, y1: 130 },
  ],
};

describe("buildSearchablePdf", () => {
  it("con una hoja A4 ya compuesta usa su tamaño y la imagen ocupa toda la página", async () => {
    const image = await sampleJpeg();
    const blob = await buildSearchablePdf(
      { ...image, page: { width: 841.89, height: 595.28 } },
      null,
      "Horizontal",
    );
    const pdf = await PDFDocument.load(
      new Uint8Array(await blob.arrayBuffer()),
    );
    const page = pdf.getPage(0);
    expect(Math.round(page.getWidth())).toBe(842);
    expect(Math.round(page.getHeight())).toBe(595);
  });

  it("genera un PDF A4 con la imagen y la capa de texto", async () => {
    const image = await sampleJpeg();
    const blob = await buildSearchablePdf(image, ocr, "Prueba");

    expect(blob.type).toBe("application/pdf");
    expect(blob.size).toBeGreaterThan(1000);

    const bytes = new Uint8Array(await blob.arrayBuffer());
    expect(String.fromCharCode(...bytes.slice(0, 5))).toBe("%PDF-");

    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBe(1);
    const page = pdf.getPage(0);
    expect(Math.round(page.getWidth())).toBe(595);
    expect(Math.round(page.getHeight())).toBe(842);

    const contents = page.node.Contents();
    expect(contents).toBeTruthy();
    const resolved = pdf.context.lookup(contents as never) as unknown;
    const refs: unknown[] = Array.isArray(resolved)
      ? resolved
      : Array.isArray((resolved as { asArray?: () => unknown[] })?.asArray?.())
        ? (resolved as { asArray: () => unknown[] }).asArray()
        : [contents];

    const text = refs
      .map((ref) => {
        const stream = pdf.context.lookup(ref as never) as unknown as {
          contents: Uint8Array;
        };
        return Buffer.from(inflateSync(Buffer.from(stream.contents))).toString(
          "latin1",
        );
      })
      .join("\n");

    const drawn = [...text.matchAll(/<([0-9A-Fa-f]+)> Tj/g)]
      .map((match) => Buffer.from(match[1], "hex").toString("latin1"))
      .join(" ");

    for (const word of ocr.words) {
      expect(drawn).toContain(word.text);
    }
  });

  it("genera el PDF directo sin OCR en menos de 2 segundos", async () => {
    const image = await sampleJpeg();
    const start = performance.now();
    const blob = await buildSearchablePdf(image, null, "Solo imagen");
    const elapsed = performance.now() - start;

    expect(blob.size).toBeGreaterThan(1000);
    expect(elapsed).toBeLessThan(2000);

    const pdf = await PDFDocument.load(
      new Uint8Array(await blob.arrayBuffer()),
    );
    expect(pdf.getPageCount()).toBe(1);
    expect(Math.round(pdf.getPage(0).getWidth())).toBe(595);
    expect(Math.round(pdf.getPage(0).getHeight())).toBe(842);
  });
});

describe("buildTextFile", () => {
  it("entrega el texto normalizado como TXT", async () => {
    const blob = buildTextFile({
      ...ocr,
      text: "  Linea uno  \r\n\r\n\r\n Linea   dos ",
    });
    expect(blob.type).toContain("text/plain");
    expect(await blob.text()).toBe("Linea uno\n\nLinea dos");
  });

  it("normaliza espacios y saltos repetidos", () => {
    expect(normalizeOcrText("  a   b \n\n\n\n c ")).toBe("a b\n\nc");
  });
});
