import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Page } from "@playwright/test";
import sharp from "sharp";
import { test, expect } from "@playwright/test";

async function scanDocument(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByRole("button", { name: /Escanear documento/i }).click();

  await page
    .locator('input[type="file"]')
    .nth(1)
    .setInputFiles(path.join(import.meta.dirname, "fixtures", "documento.jpg"));

  await expect(
    page.getByRole("heading", { name: "Ajusta las esquinas" }),
  ).toBeVisible({ timeout: 90_000 });

  const straighten = page.getByRole("button", {
    name: /Enderezar documento/i,
  });
  await expect(straighten).toBeEnabled();
  await straighten.click();

  await expect(
    page.getByRole("heading", { name: "Elige el acabado" }),
  ).toBeVisible({ timeout: 90_000 });
  await expect(page.getByAltText(/perspectiva corregida/i)).toBeVisible({
    timeout: 90_000,
  });
}

test("escanea una foto, endereza y guarda el JPG", async ({ page }) => {
  test.setTimeout(180_000);

  await scanDocument(page);

  const downloadPromise = page.waitForEvent("download", { timeout: 90_000 });
  await page.getByRole("button", { name: /Guardar JPG/i }).click();
  const download = await downloadPromise;

  expect(download.suggestedFilename()).toMatch(/-acroscanner\.jpg$/);

  const target = test.info().outputPath("escaneo.jpg");
  await download.saveAs(target);
  const metadata = await sharp(target).metadata();

  expect(metadata.format).toBe("jpeg");
  expect(metadata.width ?? 0).toBeGreaterThan(400);
  expect(metadata.height ?? 0).toBeGreaterThan(400);
  expect(metadata.width ?? 0).toBeLessThanOrEqual(4096);
  expect(metadata.height ?? 0).toBeLessThanOrEqual(4096);
});

test("reconoce texto y genera un PDF buscable", async ({ page }) => {
  test.setTimeout(300_000);

  await scanDocument(page);

  const downloadPromise = page.waitForEvent("download", { timeout: 240_000 });
  await page.getByRole("button", { name: /Guardar PDF buscable/i }).click();

  // El OCR corre en el navegador: el texto reconocido aparece en el panel.
  await expect(page.getByRole("button", { name: /Ver texto/i })).toBeVisible({
    timeout: 240_000,
  });
  await page.getByRole("button", { name: /Ver texto/i }).click();

  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/-acroscanner\.pdf$/);

  const target = test.info().outputPath("escaneo.pdf");
  await download.saveAs(target);

  const bytes = await readFile(target);
  expect(bytes.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  expect(bytes.length).toBeGreaterThan(20_000);

  const search = page.getByRole("searchbox", {
    name: /Buscar en el texto reconocido/i,
  });
  await search.fill("AcroScanner");
  await expect(page.getByText(/coincidencia/i)).toBeVisible();
});

test("usa cuadrícula, guías de curvatura, PDF directo y JPG A4", async ({ page }) => {
  test.setTimeout(240_000);

  const ocrRequests: string[] = [];
  page.on("request", (request) => {
    // Solo los recursos de Tesseract; en desarrollo los módulos viven en
    // /src/features/ocr/ y no cuentan como descarga del motor.
    if (/\/ocr\/(?:worker\.min\.js|core\/|lang\/)/.test(request.url())) {
      ocrRequests.push(request.url());
    }
  });

  await page.goto("/");
  await page.getByRole("button", { name: /Escanear documento/i }).click();
  await page
    .locator('input[type="file"]')
    .nth(1)
    .setInputFiles(path.join(import.meta.dirname, "fixtures", "documento.jpg"));

  await expect(
    page.getByRole("heading", { name: "Ajusta las esquinas" }),
  ).toBeVisible({ timeout: 90_000 });

  const editor = page
    .getByAltText(/Vista previa del documento capturado/i)
    .locator("..");
  await expect(editor.locator("svg line")).toHaveCount(4);

  const grid = page.getByLabel("Cuadrícula guía");
  await expect(grid).toBeChecked();
  await grid.uncheck();
  await expect(editor.locator("svg line")).toHaveCount(0);

  // Dos guías de curvatura (1/3 y 2/3) con tres puntos arrastrables cada una.
  await expect(editor.locator("svg path[data-guide]")).toHaveCount(2);
  await expect(page.getByRole("slider", { name: /^Guía / })).toHaveCount(6);
  await expect(page.getByText("Hoja plana")).toBeVisible();

  const middle = page.getByRole("slider", {
    name: "Guía superior, punto central",
  });
  const before = Number(await middle.getAttribute("aria-valuenow"));
  const leftBefore = await page
    .getByRole("slider", { name: "Guía superior, punto izquierdo" })
    .getAttribute("aria-valuenow");

  const box = await middle.boundingBox();
  if (!box) throw new Error("El punto central de la guía no es visible");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 40, {
    steps: 8,
  });
  await page.mouse.up();

  await expect
    .poll(async () => Number(await middle.getAttribute("aria-valuenow")))
    .toBeGreaterThan(before + 10);
  await expect(
    page.getByRole("slider", { name: "Guía superior, punto izquierdo" }),
  ).toHaveAttribute("aria-valuenow", leftBefore ?? "");
  await expect(page.getByText("Se aplanará")).toBeVisible();

  // El teclado también mueve los puntos.
  const right = page.getByRole("slider", {
    name: "Guía inferior, punto derecho",
  });
  const rightBefore = Number(await right.getAttribute("aria-valuenow"));
  await right.focus();
  await right.press("ArrowUp");
  await expect(right).toHaveAttribute("aria-valuenow", String(rightBefore - 4));

  await page.getByRole("button", { name: /Enderezar documento/i }).click();
  await expect(
    page.getByRole("heading", { name: "Elige el acabado" }),
  ).toBeVisible({ timeout: 90_000 });
  await expect(page.getByAltText(/perspectiva corregida/i)).toBeVisible({
    timeout: 90_000,
  });

  await page.getByLabel(/Ajustar a A4/i).check();
  await expect(page.getByText("2480 × 3508 px · A4")).toBeVisible();

  const pdfDownload = page.waitForEvent("download", { timeout: 90_000 });
  const started = Date.now();
  await page.getByRole("button", { name: /^Guardar PDF$/i }).click();
  const pdf = await pdfDownload;
  expect(Date.now() - started).toBeLessThan(20_000);
  expect(pdf.suggestedFilename()).toMatch(/-acroscanner\.pdf$/);

  const pdfPath = test.info().outputPath("directo.pdf");
  await pdf.saveAs(pdfPath);
  const pdfBytes = await readFile(pdfPath);
  expect(pdfBytes.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  expect(ocrRequests).toHaveLength(0);

  const jpgDownload = page.waitForEvent("download", { timeout: 90_000 });
  await page.getByRole("button", { name: /^Guardar JPG$/i }).click();
  const jpg = await jpgDownload;
  const jpgPath = test.info().outputPath("a4.jpg");
  await jpg.saveAs(jpgPath);

  const metadata = await sharp(jpgPath).metadata();
  expect(metadata.width).toBe(2480);
  expect(metadata.height).toBe(3508);
});
