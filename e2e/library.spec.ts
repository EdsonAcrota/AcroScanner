import path from "node:path";
import { test, expect } from "@playwright/test";

test("guarda un escaneo en la biblioteca y exporta su PDF", async ({ page }) => {
  test.setTimeout(240_000);

  await page.goto("/");
  await page.getByRole("button", { name: /Escanear documento/i }).click();

  await page
    .locator('input[type="file"]')
    .nth(1)
    .setInputFiles(path.join(import.meta.dirname, "fixtures", "documento.jpg"));

  await expect(
    page.getByRole("heading", { name: "Ajusta las esquinas" }),
  ).toBeVisible({ timeout: 90_000 });

  await page.getByRole("button", { name: /Enderezar documento/i }).click();
  await expect(
    page.getByRole("heading", { name: "Elige el acabado" }),
  ).toBeVisible({ timeout: 90_000 });

  await page.getByRole("button", { name: /Guardar en biblioteca/i }).click();
  await expect(
    page.getByText("Documento guardado en la biblioteca"),
  ).toBeVisible({ timeout: 60_000 });

  // El editor ocupa toda la pantalla: se sale con la flecha de inicio.
  await page.getByRole("button", { name: "Volver al inicio" }).click();
  await page
    .getByRole("navigation", { name: "Secciones" })
    .getByRole("button", { name: "Biblioteca" })
    .click();

  await expect(
    page.getByRole("heading", { name: "Tus documentos" }),
  ).toBeVisible();

  const documentButton = page.getByRole("button", { name: /documento/i }).first();
  await documentButton.click();

  await expect(
    page.getByRole("button", { name: /Exportar PDF/i }),
  ).toBeVisible();

  const downloadPromise = page.waitForEvent("download", { timeout: 60_000 });
  await page.getByRole("button", { name: /Exportar PDF/i }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/-acroscanner\.pdf$/);

  const target = test.info().outputPath("biblioteca.pdf");
  await download.saveAs(target);

  const { readFile } = await import("node:fs/promises");
  const bytes = await readFile(target);
  expect(bytes.subarray(0, 5).toString("latin1")).toBe("%PDF-");
});
