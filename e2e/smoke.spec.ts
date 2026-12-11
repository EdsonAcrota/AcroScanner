import { test, expect } from "@playwright/test";

test("la portada de AcroScanner carga", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "Escanea",
  );
  await expect(
    page.getByRole("heading", { name: "De la foto al documento en tres pasos" }),
  ).toBeVisible();
});

test("el escáner abre en el paso de captura", async ({ page }) => {
  await page.goto("/");

  await page
    .getByRole("button", { name: /Escanear documento/i })
    .click();

  await expect(
    page.getByRole("heading", { name: "Nueva captura" }),
  ).toBeVisible();
  await expect(page.getByText("Arrastra una imagen aquí")).toBeVisible();

  await page.getByRole("button", { name: "Volver al inicio" }).click();
  await expect(
    page.getByRole("button", { name: /Escanear documento/i }),
  ).toBeVisible();
});
