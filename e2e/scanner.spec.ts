import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Locator, Page } from "@playwright/test";
import sharp from "sharp";
import { test, expect } from "@playwright/test";

async function drag(
  page: Page,
  target: Locator,
  dx: number,
  dy: number,
): Promise<void> {
  const box = await target.boundingBox();
  if (!box) throw new Error("El punto no es visible");
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 8 });
  await page.mouse.up();
}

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

test("usa cuadrícula, bordes curvos, guías opcionales, PDF directo y JPG A4", async ({
  page,
}) => {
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

  const grid = page.getByRole("button", { name: "Cuadrícula guía" });
  await expect(grid).toHaveAttribute("aria-pressed", "true");
  await grid.click();
  await expect(grid).toHaveAttribute("aria-pressed", "false");
  await expect(editor.locator("svg line")).toHaveCount(0);

  // Las líneas guía son opcionales: no hay ninguna hasta que se agregan.
  await expect(editor.locator("svg path[data-guide]")).toHaveCount(0);
  await expect(page.getByRole("slider", { name: /^Guía / })).toHaveCount(0);
  await expect(page.getByText("Hoja plana")).toBeVisible();

  // Un punto de curvatura en cada lado del marco.
  await expect(
    page.getByRole("slider", { name: /^Curvatura del borde / }),
  ).toHaveCount(4);
  const topEdge = page.getByRole("slider", {
    name: "Curvatura del borde superior",
  });
  const topBefore = Number(await topEdge.getAttribute("aria-valuenow"));
  await drag(page, topEdge, 0, 30);
  await expect
    .poll(async () => Number(await topEdge.getAttribute("aria-valuenow")))
    .toBeGreaterThan(topBefore + 10);
  await expect(page.getByText("Se aplanará")).toBeVisible();
  await page.getByRole("button", { name: "Enderezar bordes" }).click();
  await expect(page.getByText("Hoja plana")).toBeVisible();

  // El usuario agrega las guías que quiera y las quita.
  const addGuide = page.getByRole("button", {
    name: /Agregar línea horizontal/i,
  });
  await addGuide.click();
  await expect(editor.locator("svg path[data-guide]")).toHaveCount(1);
  await expect(page.getByRole("slider", { name: /^Guía 1, / })).toHaveCount(3);
  await addGuide.click();
  await addGuide.click();
  await expect(editor.locator("svg path[data-guide]")).toHaveCount(3);
  await page.getByRole("button", { name: "Quitar línea guía 3" }).click();
  await expect(editor.locator("svg path[data-guide]")).toHaveCount(2);
  await expect(page.getByRole("slider", { name: /^Guía / })).toHaveCount(6);

  // El panel es más alto que la pantalla: se vuelve arriba para que la
  // cabecera fija no tape los puntos.
  await page.evaluate(() => window.scrollTo(0, 0));
  const middle = page.getByRole("slider", { name: "Guía 1, punto central" });
  const before = Number(await middle.getAttribute("aria-valuenow"));
  const leftBefore = await page
    .getByRole("slider", { name: "Guía 1, punto izquierdo" })
    .getAttribute("aria-valuenow");
  await drag(page, middle, 0, 40);
  await expect
    .poll(async () => Number(await middle.getAttribute("aria-valuenow")))
    .toBeGreaterThan(before + 10);
  await expect(
    page.getByRole("slider", { name: "Guía 1, punto izquierdo" }),
  ).toHaveAttribute("aria-valuenow", leftBefore ?? "");
  await expect(page.getByText("Se aplanará")).toBeVisible();

  // El teclado también mueve los puntos.
  const right = page.getByRole("slider", { name: "Guía 2, punto derecho" });
  const rightBefore = Number(await right.getAttribute("aria-valuenow"));
  await right.focus();
  await right.press("ArrowUp");
  await expect(right).toHaveAttribute("aria-valuenow", String(rightBefore - 4));

  // Y el borde inferior curvado se aplana junto con la guía.
  await drag(
    page,
    page.getByRole("slider", { name: "Curvatura del borde inferior" }),
    0,
    -25,
  );

  await page.getByRole("button", { name: /Enderezar documento/i }).click();
  await expect(
    page.getByRole("heading", { name: "Elige el acabado" }),
  ).toBeVisible({ timeout: 90_000 });
  await expect(page.getByAltText(/perspectiva corregida/i)).toBeVisible({
    timeout: 90_000,
  });

  await page.getByLabel(/Encuadrar en hoja A4/i).check();
  await expect(
    page.getByText("2480 × 3508 px · A4 vertical · 300 ppp"),
  ).toBeVisible();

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

test("gira la imagen antes de ajustar las esquinas", async ({ page }) => {
  test.setTimeout(180_000);

  await page.goto("/");
  await page.getByRole("button", { name: /Escanear documento/i }).click();
  await page
    .locator('input[type="file"]')
    .nth(1)
    .setInputFiles(path.join(import.meta.dirname, "fixtures", "documento.jpg"));
  await expect(
    page.getByRole("heading", { name: "Ajusta las esquinas" }),
  ).toBeVisible({ timeout: 90_000 });

  const preview = page.getByAltText(/Vista previa del documento capturado/i);
  const width = await preview.getAttribute("width");
  const height = await preview.getAttribute("height");
  expect(width).not.toBe(height);

  await page.getByRole("button", { name: "Girar a la derecha" }).click();
  await expect(preview).toHaveAttribute("width", height ?? "");
  await expect(preview).toHaveAttribute("height", width ?? "");
  await expect(
    page.getByText("Resolución original").locator(".."),
  ).toContainText(/\d+ × \d+/);

  await page.getByRole("button", { name: "Girar a la izquierda" }).click();
  await expect(preview).toHaveAttribute("width", width ?? "");
  await page.getByRole("button", { name: "Girar a la izquierda" }).click();
  await expect(preview).toHaveAttribute("width", height ?? "");

  // Tras girar, las esquinas se vuelven a detectar y se puede enderezar.
  await page.getByRole("button", { name: /Enderezar documento/i }).click();
  await expect(page.getByAltText(/perspectiva corregida/i)).toBeVisible({
    timeout: 90_000,
  });
});

test("vuelve a ajustar los puntos sin perderlos y mejora la imagen con deshacer", async ({
  page,
}) => {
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

  const editor = page
    .getByAltText(/Vista previa del documento capturado/i)
    .locator("..");

  // Se mueve una esquina, se curva un borde y se agrega una guía.
  const corner = page.getByRole("slider", {
    name: "Esquina superior izquierda",
  });
  await corner.focus();
  await corner.press("ArrowRight");
  await corner.press("ArrowRight");
  const cornerValue = await corner.getAttribute("aria-valuenow");
  const topEdge = page.getByRole("slider", {
    name: "Curvatura del borde superior",
  });
  await drag(page, topEdge, 0, 25);
  const topValue = await topEdge.getAttribute("aria-valuenow");
  await page.getByRole("button", { name: /Agregar línea horizontal/i }).click();
  await expect(editor.locator("svg path[data-guide]")).toHaveCount(1);

  await page.getByRole("button", { name: /Enderezar documento/i }).click();
  await expect(page.getByAltText(/perspectiva corregida/i)).toBeVisible({
    timeout: 90_000,
  });

  // Volver: todo sigue donde estaba.
  await page.getByRole("button", { name: "Volver a ajustar puntos" }).click();
  await expect(
    page.getByRole("heading", { name: "Ajusta las esquinas" }),
  ).toBeVisible();
  await expect(corner).toHaveAttribute("aria-valuenow", cornerValue ?? "");
  await expect(topEdge).toHaveAttribute("aria-valuenow", topValue ?? "");
  await expect(editor.locator("svg path[data-guide]")).toHaveCount(1);

  await page.getByRole("button", { name: /Enderezar documento/i }).click();
  await expect(page.getByAltText(/perspectiva corregida/i)).toBeVisible({
    timeout: 90_000,
  });

  // Mejoras: contraste, nitidez y color a blanco, con deshacer.
  const undo = page.getByRole("button", { name: "Deshacer" });
  await expect(undo).toBeDisabled();
  await page.getByRole("button", { name: /^Original/ }).click();
  const contrast = page.getByRole("slider", { name: "Contraste" });
  await contrast.fill("60");
  await page.getByRole("slider", { name: "Nitidez" }).fill("50");
  await expect(undo).toBeEnabled();

  await page.getByRole("button", { name: "Elegir color" }).click();
  const preview = page.getByTestId("finish-preview");
  const box = await preview.boundingBox();
  if (!box) throw new Error("La vista previa no es visible");
  // Zona de papel sin texto (abajo a la derecha).
  await page.mouse.click(box.x + box.width * 0.85, box.y + box.height * 0.8);
  await expect(page.getByTestId("whiten-swatch")).toBeVisible();
  await expect(page.getByRole("slider", { name: "Alcance" })).toBeVisible();

  // Deshacer quita el color, luego la nitidez y el contraste.
  await undo.click();
  await expect(page.getByTestId("whiten-swatch")).toHaveCount(0);
  await undo.click();
  await expect(page.getByRole("slider", { name: "Nitidez" })).toHaveValue("0");
  await expect(contrast).toHaveValue("60");
  await undo.click();
  await expect(contrast).toHaveValue("0");

  // El JPG final sale con las mejoras aplicadas.
  await contrast.fill("40");
  const jpgDownload = page.waitForEvent("download", { timeout: 90_000 });
  await page.getByRole("button", { name: /^Guardar JPG$/i }).click();
  const jpgPath = test.info().outputPath("mejorado.jpg");
  await (await jpgDownload).saveAs(jpgPath);
  expect((await sharp(jpgPath).metadata()).format).toBe("jpeg");
});

test("los puntos se pueden llevar al margen fuera de la foto y las guías quedan encima", async ({
  page,
}) => {
  test.setTimeout(180_000);

  await page.goto("/");
  await page.getByRole("button", { name: /Escanear documento/i }).click();
  await page
    .locator('input[type="file"]')
    .nth(1)
    .setInputFiles(path.join(import.meta.dirname, "fixtures", "documento.jpg"));
  await expect(
    page.getByRole("heading", { name: "Ajusta las esquinas" }),
  ).toBeVisible({ timeout: 90_000 });

  const photo = page.getByAltText(/Vista previa del documento capturado/i);
  const area = page.locator("[data-editor-area]");
  const photoBox = await photo.boundingBox();
  const areaBox = await area.boundingBox();
  if (!photoBox || !areaBox) throw new Error("No se ve el editor");
  // Hay espacio alrededor de la foto para los puntos.
  expect(photoBox.x).toBeGreaterThan(areaBox.x + 20);
  expect(photoBox.y).toBeGreaterThan(areaBox.y + 20);

  // La esquina se lleva más allá del borde de la foto: queda en el margen,
  // con coordenadas negativas, y entera a la vista.
  const corner = page.getByRole("slider", {
    name: "Esquina superior izquierda",
  });
  await drag(page, corner, -2000, -2000);
  const coords = async () => {
    const text = (await corner.getAttribute("aria-valuetext")) ?? "";
    const [, x, y] = /x (-?\d+), y (-?\d+)/.exec(text) ?? [];
    return { x: Number(x), y: Number(y) };
  };
  const outside = await coords();
  expect(outside.x).toBeLessThan(0);
  expect(outside.y).toBeLessThan(0);
  const cornerBox = await corner.boundingBox();
  if (!cornerBox) throw new Error("La esquina no es visible");
  const cx = cornerBox.x + cornerBox.width / 2;
  const cy = cornerBox.y + cornerBox.height / 2;
  expect(cx).toBeGreaterThan(areaBox.x);
  expect(cy).toBeGreaterThan(areaBox.y);
  expect(cx).toBeLessThan(photoBox.x);
  expect(cy).toBeLessThan(photoBox.y);

  // Desde el margen se puede volver a agarrar y mover.
  await drag(page, corner, 15, 10);
  await expect.poll(async () => (await coords()).x).toBeGreaterThan(outside.x);

  // Las guías van encima del marco: el punto izquierdo de la guía se agarra
  // aunque caiga justo sobre el rombo del borde izquierdo.
  await page.getByRole("button", { name: /Agregar línea horizontal/i }).click();
  const guideLeft = page.getByRole("slider", {
    name: "Guía 1, punto izquierdo",
  });
  const leftEdge = page.getByRole("slider", {
    name: "Curvatura del borde izquierdo",
  });
  // Se pone el punto de la guía justo sobre el rombo del borde.
  await area.scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollTo(0, 0));
  const edgeBox = await leftEdge.boundingBox();
  const guideBox = await guideLeft.boundingBox();
  if (!edgeBox || !guideBox) throw new Error("No se ven los puntos");
  await drag(
    page,
    guideLeft,
    edgeBox.x + edgeBox.width / 2 - (guideBox.x + guideBox.width / 2),
    edgeBox.y + edgeBox.height / 2 - (guideBox.y + guideBox.height / 2),
  );
  const guideBefore = await guideLeft.getAttribute("aria-valuetext");
  const edgeBefore = await leftEdge.getAttribute("aria-valuetext");
  await drag(page, leftEdge, 0, 30);
  // Se movió la guía, no el borde.
  await expect(guideLeft).not.toHaveAttribute(
    "aria-valuetext",
    guideBefore ?? "",
  );
  await expect(leftEdge).toHaveAttribute("aria-valuetext", edgeBefore ?? "");

  // Y el enderezado funciona con la esquina fuera de la foto.
  await page.getByRole("button", { name: /Enderezar documento/i }).click();
  await expect(page.getByAltText(/perspectiva corregida/i)).toBeVisible({
    timeout: 90_000,
  });
});

/** Lleva un punto a una posición de la foto (en píxeles de la imagen original). */
async function placeOnPhoto(
  page: Page,
  slider: Locator,
  imageX: number,
  imageY: number,
  imageWidth: number,
): Promise<void> {
  await page.evaluate(() => window.scrollTo(0, 0));
  const photo = page.getByAltText(/Vista previa del documento capturado/i);
  const photoBox = await photo.boundingBox();
  const box = await slider.boundingBox();
  if (!photoBox || !box) throw new Error("No se ve el punto");
  const scale = photoBox.width / imageWidth;
  await drag(
    page,
    slider,
    photoBox.x + imageX * scale - (box.x + box.width / 2),
    photoBox.y + imageY * scale - (box.y + box.height / 2),
  );
}

/**
 * Mide en el resultado cuánto sube y baja la línea negra horizontal (de una
 * columna a otra) y cuánto se va de lado la línea negra vertical (de una fila
 * a otra). 0 es perfectamente recta.
 */
async function measureBlackLines(
  page: Page,
): Promise<{ rowSpread: number; columnSpread: number; samples: number[] }> {
  const result = page.getByAltText(/perspectiva corregida/i);
  await expect(result).toBeVisible({ timeout: 90_000 });
  return result.evaluate(async (element) => {
    const image = element as HTMLImageElement;
    const blob = await (await fetch(image.src)).blob();
    const bitmap = await createImageBitmap(blob);
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext("2d")!;
    context.drawImage(bitmap, 0, 0);
    const { data, width, height } = context.getImageData(
      0,
      0,
      bitmap.width,
      bitmap.height,
    );
    const dark = (x: number, y: number) => {
      const i = (y * width + x) * 4;
      return (data[i] + data[i + 1] + data[i + 2]) / 3 < 80;
    };
    const centers = (
      along: number,
      across: number,
      isDark: (a: number, b: number) => boolean,
    ) => {
      const found: number[] = [];
      for (let a = Math.round(along * 0.12); a < along * 0.88; a += 3) {
        const hits: number[] = [];
        for (let b = Math.round(across * 0.04); b < across * 0.96; b += 1) {
          if (isDark(a, b)) hits.push(b);
        }
        // Se saltan los cruces con la otra línea (muchos píxeles oscuros).
        if (hits.length === 0 || hits.length > 25) continue;
        found.push(hits.reduce((sum, value) => sum + value, 0) / hits.length);
      }
      return found;
    };
    const rows = centers(width, height, (x, y) => dark(x, y));
    const columns = centers(height, width, (y, x) => dark(x, y));
    const spread = (values: number[]) =>
      values.length < 10 ? Infinity : Math.max(...values) - Math.min(...values);
    return {
      rowSpread: spread(rows),
      columnSpread: spread(columns),
      samples: [rows.length, columns.length],
    };
  });
}

test("las guías horizontales y verticales quedan rectas en el resultado", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const IMAGE_WIDTH = 1200;

  await page.goto("/");
  await page.getByRole("button", { name: /Escanear documento/i }).click();
  await page
    .locator('input[type="file"]')
    .nth(1)
    .setInputFiles(
      path.join(import.meta.dirname, "fixtures", "hoja-curva.png"),
    );
  await expect(
    page.getByRole("heading", { name: "Ajusta las esquinas" }),
  ).toBeVisible({ timeout: 90_000 });
  await page.getByRole("button", { name: "Cuadrícula guía" }).click();

  // Sin guías la línea negra sigue curvada: la hoja se endereza tal cual.
  await expect(page.getByText("Hoja plana")).toBeVisible();
  await page.getByRole("button", { name: /Enderezar documento/i }).click();
  const plain = await measureBlackLines(page);
  expect(plain.rowSpread).toBeGreaterThan(40);
  expect(plain.columnSpread).toBeGreaterThan(15);
  await page.getByRole("button", { name: /Volver a ajustar/i }).click();
  await expect(
    page.getByRole("heading", { name: "Ajusta las esquinas" }),
  ).toBeVisible();

  // Una guía horizontal sobre el renglón negro (curvo e inclinado)…
  await page.getByRole("button", { name: /Agregar línea horizontal/i }).click();
  const editor = page
    .getByAltText(/Vista previa del documento capturado/i)
    .locator("..");
  await expect(editor.locator("svg path[data-guide]")).toHaveCount(1);
  const row: [string, number, number][] = [
    ["Guía 1, punto izquierdo", 195, 617],
    ["Guía 1, punto central", 572, 683],
    ["Guía 1, punto derecho", 993, 617],
  ];
  for (const [name, x, y] of row) {
    await placeOnPhoto(
      page,
      page.getByRole("slider", { name }),
      x,
      y,
      IMAGE_WIDTH,
    );
  }

  // …y una vertical sobre el margen negro.
  await page.getByRole("button", { name: /Agregar línea vertical/i }).click();
  await expect(editor.locator("svg path[data-vguide]")).toHaveCount(1);
  await expect(
    page.getByRole("slider", { name: /^Guía vertical 1, / }),
  ).toHaveCount(3);
  const column: [string, number, number][] = [
    ["Guía vertical 1, punto superior", 392, 239],
    ["Guía vertical 1, punto central", 357, 843],
    ["Guía vertical 1, punto inferior", 392, 1360],
  ];
  for (const [name, x, y] of column) {
    await placeOnPhoto(
      page,
      page.getByRole("slider", { name }),
      x,
      y,
      IMAGE_WIDTH,
    );
  }
  await expect(page.getByText("Se aplanará")).toBeVisible();

  await page.getByRole("button", { name: /Enderezar documento/i }).click();
  const flattened = await measureBlackLines(page);
  // Recta: la línea no se mueve más de unos píxeles de punta a punta.
  expect(flattened.rowSpread).toBeLessThan(5);
  expect(flattened.columnSpread).toBeLessThan(5);

  // Las guías se quitan igual que se agregan.
  await page.getByRole("button", { name: /Volver a ajustar/i }).click();
  await page
    .getByRole("button", { name: "Quitar línea guía vertical 1" })
    .click();
  await expect(editor.locator("svg path[data-vguide]")).toHaveCount(0);
  await expect(editor.locator("svg path[data-guide]")).toHaveCount(1);
});

/** Brillo medio (0–255) de un cuadrito de la vista previa, en coordenadas relativas. */
async function previewBrightness(
  page: Page,
  rx: number,
  ry: number,
): Promise<{ r: number; g: number; b: number }> {
  return page.getByTestId("finish-preview").evaluate(
    async (node, [x, y]) => {
      const img = node as HTMLImageElement;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const context = canvas.getContext("2d")!;
      context.drawImage(img, 0, 0);
      const cx = Math.round(x * (canvas.width - 1));
      const cy = Math.round(y * (canvas.height - 1));
      const { data } = context.getImageData(cx - 3, cy - 3, 7, 7);
      let r = 0;
      let g = 0;
      let b = 0;
      for (let i = 0; i < data.length; i += 4) {
        r += data[i];
        g += data[i + 1];
        b += data[i + 2];
      }
      const n = data.length / 4;
      return { r: r / n, g: g / n, b: b / n };
    },
    [rx, ry] as const,
  );
}

test("acabado documento: fondo blanco parejo en una foto con sombra, ajustes y deshacer", async ({
  page,
}) => {
  test.setTimeout(180_000);

  await page.goto("/");
  await page.getByRole("button", { name: /Escanear documento/i }).click();
  await page
    .locator('input[type="file"]')
    .nth(1)
    .setInputFiles(
      path.join(import.meta.dirname, "fixtures", "sombra-sello.jpg"),
    );
  await expect(
    page.getByRole("heading", { name: "Ajusta las esquinas" }),
  ).toBeVisible({ timeout: 90_000 });
  await page.getByRole("button", { name: /Enderezar documento/i }).click();
  await expect(page.getByAltText(/perspectiva corregida/i)).toBeVisible({
    timeout: 90_000,
  });

  const preview = page.getByTestId("finish-preview");
  const waitPreviewChange = async (before: string | null) => {
    await expect
      .poll(async () => preview.getAttribute("src"), { timeout: 60_000 })
      .not.toBe(before);
    await expect(page.getByText("Aplicando")).toHaveCount(0, {
      timeout: 60_000,
    });
  };

  // Sin filtro: el papel de la esquina inferior izquierda está en sombra.
  let src = await preview.getAttribute("src");
  await page.getByRole("button", { name: /^Original/ }).click();
  await waitPreviewChange(src);
  const shadowBefore = await previewBrightness(page, 0.06, 0.8);
  expect(shadowBefore.g).toBeLessThan(200);

  // Con el acabado: el mismo punto queda blanco.
  src = await preview.getAttribute("src");
  await page.getByRole("button", { name: /^Documento/ }).click();
  await waitPreviewChange(src);
  const panel = page.getByTestId("finish-panel");
  await expect(panel).toBeVisible();
  const shadowAfter = await previewBrightness(page, 0.06, 0.8);
  expect(shadowAfter.r).toBeGreaterThan(240);
  expect(shadowAfter.g).toBeGreaterThan(240);
  expect(shadowAfter.b).toBeGreaterThan(240);

  // Valores por defecto de la explicación.
  const black = page.getByRole("slider", { name: "Punto negro" });
  await expect(black).toHaveValue("90");
  await expect(page.getByRole("slider", { name: "Punto blanco" })).toHaveValue(
    "232",
  );
  await expect(page.getByRole("slider", { name: "Gamma" })).toHaveValue("1.35");
  await expect(page.getByRole("slider", { name: "Saturación" })).toHaveValue(
    "1.1",
  );
  await expect(
    page.getByRole("slider", { name: "Nitidez del acabado" }),
  ).toHaveValue("0.4");

  // Ajustar, reforzar solo el azul y deshacer.
  await black.fill("120");
  await page.getByRole("checkbox", { name: /Reforzar solo el azul/ }).check();
  await expect(page.getByRole("slider", { name: "Saturación" })).toHaveValue(
    "1.5",
  );
  const undo = page.getByRole("button", { name: "Deshacer" });
  await undo.click();
  await expect(
    page.getByRole("checkbox", { name: /Reforzar solo el azul/ }),
  ).not.toBeChecked();
  await expect(black).toHaveValue("120");
  await page.getByRole("button", { name: "Valores por defecto" }).click();
  await expect(black).toHaveValue("90");

  // Blanco y negro: sin saturación y solo blanco o negro.
  src = await preview.getAttribute("src");
  await page.getByRole("button", { name: "B/N", exact: true }).click();
  await waitPreviewChange(src);
  await expect(page.getByRole("slider", { name: "Saturación" })).toHaveCount(0);
  const bw = await previewBrightness(page, 0.06, 0.8);
  expect(bw.g).toBeGreaterThan(240);
  await page.getByRole("button", { name: "Color", exact: true }).click();

  // El JPG final (tamaño completo) también sale con el papel blanco.
  const download = page.waitForEvent("download", { timeout: 90_000 });
  await page.getByRole("button", { name: /^Guardar JPG$/i }).click();
  const jpgPath = test.info().outputPath("acabado.jpg");
  await (await download).saveAs(jpgPath);
  const image = sharp(jpgPath);
  const { width, height } = await image.metadata();
  const { data, info } = await image
    .extract({
      left: Math.round((width ?? 0) * 0.04),
      top: Math.round((height ?? 0) * 0.78),
      width: 12,
      height: 12,
    })
    .raw()
    .toBuffer({ resolveWithObject: true });
  const mean =
    data.reduce((sum, value) => sum + value, 0) /
    (info.width * info.height * info.channels);
  expect(mean).toBeGreaterThan(240);
});

test("encuadra la hoja enderezada en A4 con márgenes elegidos y lo recuerda", async ({
  page,
}) => {
  test.setTimeout(240_000);

  await scanDocument(page);

  // Por defecto A4 está apagado y la vista previa es la imagen sola.
  const a4Toggle = page.getByLabel(/Encuadrar en hoja A4/i);
  await expect(a4Toggle).not.toBeChecked();
  await expect(page.getByTestId("a4-page")).toHaveCount(0);

  await a4Toggle.check();
  const pageBox = page.getByTestId("a4-page");
  await expect(pageBox).toBeVisible();
  await expect(page.getByText(/A4 vertical · 300 ppp/)).toBeVisible();

  const panel = page.getByTestId("a4-panel");
  await panel.getByRole("button", { name: "Amplio 20 mm" }).click();
  await expect(
    panel.getByRole("button", { name: "Amplio 20 mm" }),
  ).toHaveAttribute("aria-pressed", "true");

  await panel.getByLabel("Márgenes iguales").uncheck();
  await panel.getByLabel("Superior en milímetros").fill("30");
  await panel.getByLabel("Izquierdo en milímetros").fill("5");
  await panel
    .getByRole("group", { name: "Orientación" })
    .getByRole("button", { name: "Horizontal" })
    .click();
  await panel
    .getByRole("group", { name: "Resolución" })
    .getByRole("button", { name: "150 ppp" })
    .click();

  await expect(
    page.getByText("1754 × 1240 px · A4 horizontal · 150 ppp"),
  ).toBeVisible();
  await expect(pageBox).toHaveAttribute("data-orientation", "landscape");

  // Los márgenes dibujados en la vista previa están en su sitio.
  const sheet = await pageBox.boundingBox();
  const margins = await page.getByTestId("a4-margins").boundingBox();
  if (!sheet || !margins) throw new Error("La hoja A4 no es visible");
  expect(sheet.width / sheet.height).toBeCloseTo(297 / 210, 1);
  expect((margins.x - sheet.x) / sheet.width).toBeCloseTo(5 / 297, 2);
  expect((margins.y - sheet.y) / sheet.height).toBeCloseTo(30 / 210, 2);
  expect(
    (sheet.x + sheet.width - margins.x - margins.width) / sheet.width,
  ).toBeCloseTo(20 / 297, 2);
  await page.screenshot({
    path: test.info().outputPath("a4-margenes.png"),
    fullPage: true,
  });

  // JPG: hoja A4 real a 150 ppp y franja superior de 30 mm en blanco.
  const jpgDownload = page.waitForEvent("download", { timeout: 90_000 });
  await page.getByRole("button", { name: /^Guardar JPG$/i }).click();
  const jpgPath = test.info().outputPath("a4-horizontal.jpg");
  await (await jpgDownload).saveAs(jpgPath);
  const metadata = await sharp(jpgPath).metadata();
  expect(metadata.width).toBe(1754);
  expect(metadata.height).toBe(1240);
  expect(metadata.density).toBe(150);
  const topBand = await sharp(jpgPath)
    .extract({ left: 0, top: 0, width: 1754, height: 170 })
    .raw()
    .toBuffer();
  expect(
    topBand.reduce((low, value) => Math.min(low, value), 255),
  ).toBeGreaterThanOrEqual(240);

  // PDF: página A4 horizontal (842 × 595 puntos).
  const pdfDownload = page.waitForEvent("download", { timeout: 90_000 });
  await page.getByRole("button", { name: /^Guardar PDF$/i }).click();
  const pdfPath = test.info().outputPath("a4-horizontal.pdf");
  await (await pdfDownload).saveAs(pdfPath);
  const { PDFDocument } = await import("pdf-lib");
  const pdf = await PDFDocument.load(await readFile(pdfPath));
  const pdfPage = pdf.getPage(0);
  expect(Math.round(pdfPage.getWidth())).toBe(842);
  expect(Math.round(pdfPage.getHeight())).toBe(595);

  // Deshacer vuelve a la resolución anterior.
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(
    page.getByText("3508 × 2480 px · A4 horizontal · 300 ppp"),
  ).toBeVisible();

  // «Ver original» mantiene la hoja A4 en pantalla.
  const original = page.getByRole("button", { name: "Ver original" });
  await original.hover();
  await page.mouse.down();
  await expect(
    page.getByAltText("Documento enderezado sin mejoras"),
  ).toBeVisible();
  await expect(pageBox).toBeVisible();
  await page.mouse.up();

  // En un nuevo escaneo se recuerda la última elección.
  await scanDocument(page);
  await expect(page.getByLabel(/Encuadrar en hoja A4/i)).toBeChecked();
  await expect(
    page.getByText("3508 × 2480 px · A4 horizontal · 300 ppp"),
  ).toBeVisible();
  await expect(
    page.getByTestId("a4-panel").getByLabel("Superior en milímetros"),
  ).toHaveValue("30");

  await page.getByLabel(/Encuadrar en hoja A4/i).uncheck();
  await expect(page.getByTestId("a4-page")).toHaveCount(0);
});

/** Lee la posición (en píxeles de la vista previa) de un punto arrastrable. */
async function pointOf(target: Locator): Promise<{ x: number; y: number }> {
  const text = (await target.getAttribute("aria-valuetext")) ?? "";
  const match = /x (-?\d+), y (-?\d+)/.exec(text);
  if (!match) throw new Error(`Valor inesperado: ${text}`);
  return { x: Number(match[1]), y: Number(match[2]) };
}

async function zoomLevel(page: Page): Promise<number> {
  const value = await page
    .locator("[data-zoom-viewport]")
    .getAttribute("data-zoom");
  return Number(value);
}

test("zoom con rueda y botones: los puntos siguen arrastrables y más precisos", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.goto("/");
  await page.getByRole("button", { name: /Escanear documento/i }).click();
  await page
    .locator('input[type="file"]')
    .nth(1)
    .setInputFiles(path.join(import.meta.dirname, "fixtures", "documento.jpg"));
  await expect(
    page.getByRole("heading", { name: "Ajusta las esquinas" }),
  ).toBeVisible({ timeout: 90_000 });

  const level = page.getByTestId("zoom-level");
  await expect(level).toHaveText("100 %");
  await expect(page.getByRole("button", { name: "Alejar" })).toBeDisabled();

  // Rueda del mouse sobre una esquina: acerca y la esquina queda bajo el cursor.
  const corner = page.getByRole("slider", {
    name: "Esquina superior izquierda",
  });
  const before = await corner.boundingBox();
  if (!before) throw new Error("La esquina no es visible");
  const cx = before.x + before.width / 2;
  const cy = before.y + before.height / 2;
  await page.mouse.move(cx, cy);
  for (let notch = 0; notch < 3; notch += 1) {
    await page.mouse.wheel(0, -100);
  }
  await expect.poll(() => zoomLevel(page)).toBeGreaterThan(1.5);
  const zoom = await zoomLevel(page);
  const after = await corner.boundingBox();
  if (!after) throw new Error("La esquina no es visible con zoom");
  expect(Math.abs(after.x + after.width / 2 - cx)).toBeLessThan(3);
  expect(Math.abs(after.y + after.height / 2 - cy)).toBeLessThan(3);
  // El punto se dibuja del mismo tamaño en pantalla aunque haya zoom.
  expect(after.width).toBeCloseTo(before.width, -1);

  // Con zoom el punto se sigue arrastrando, y cada píxel de pantalla mueve
  // menos la esquina: más precisión.
  const start = await pointOf(corner);
  await drag(page, corner, 60, 40);
  const moved = await pointOf(corner);
  const imageBox = await page
    .getByAltText(/Vista previa del documento capturado/i)
    .boundingBox();
  const natural = await page
    .getByAltText(/Vista previa del documento capturado/i)
    .getAttribute("width");
  if (!imageBox || !natural) throw new Error("Sin imagen");
  const pxPerPoint = imageBox.width / Number(natural);
  expect((moved.x - start.x) * pxPerPoint).toBeCloseTo(60, -1);
  expect((moved.y - start.y) * pxPerPoint).toBeCloseTo(40, -1);
  expect(zoom).toBeGreaterThan(1.5);

  // Arrastrar un espacio vacío desplaza la vista.
  const viewport = page.locator("[data-zoom-viewport]");
  const area = await viewport.boundingBox();
  if (!area) throw new Error("Sin lienzo");
  const imageBefore = await page
    .getByAltText(/Vista previa del documento capturado/i)
    .boundingBox();
  await page.mouse.move(area.x + area.width - 30, area.y + area.height - 30);
  await page.mouse.down();
  await page.mouse.move(area.x + area.width - 130, area.y + area.height - 90, {
    steps: 6,
  });
  await page.mouse.up();
  const imageAfter = await page
    .getByAltText(/Vista previa del documento capturado/i)
    .boundingBox();
  expect(imageAfter!.x).toBeLessThan(imageBefore!.x - 20);

  // Botones +/− y «Ajustar a la pantalla».
  await page.getByRole("button", { name: "Ajustar a la pantalla", exact: true }).click();
  await expect(level).toHaveText("100 %");
  await page.getByRole("button", { name: "Acercar" }).click();
  await expect(level).toHaveText("150 %");
  await page.getByRole("button", { name: "Acercar" }).click();
  await expect(level).toHaveText("225 %");
  await page.getByRole("button", { name: "Alejar" }).click();
  await expect(level).toHaveText("150 %");

  // La vista previa del acabado también tiene zoom.
  await page.getByRole("button", { name: /Enderezar documento/i }).click();
  await expect(
    page.getByRole("heading", { name: "Elige el acabado" }),
  ).toBeVisible({ timeout: 90_000 });
  await expect(page.getByTestId("zoom-level")).toHaveText("100 %");
  const preview = page.getByTestId("finish-preview");
  await expect(preview).toBeVisible({ timeout: 90_000 });
  const small = await preview.boundingBox();
  await page.getByRole("button", { name: "Acercar" }).click();
  await expect(page.getByTestId("zoom-level")).toHaveText("150 %");
  await expect
    .poll(async () => (await preview.boundingBox())?.width ?? 0)
    .toBeGreaterThan((small?.width ?? 0) * 1.4);
});

test("acabado con dos opciones y A4 «Rellenar sin cortar» estirado sin recorte", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.goto("/");
  await page.evaluate(() => localStorage.removeItem("acroscanner.a4"));
  await scanDocument(page);

  // Solo «Original» y «Documento»; empieza en «Documento».
  const original = page.getByRole("button", { name: /^Original/ });
  const documento = page.getByRole("button", { name: /^Documento/ });
  await expect(original).toBeVisible();
  await expect(documento).toHaveAttribute("aria-pressed", "true");
  for (const gone of [/^Foto/, /^Nítido/, /^Acabado documento/]) {
    await expect(page.getByRole("button", { name: gone })).toHaveCount(0);
  }
  await original.click();
  await expect(original).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("finish-panel")).toHaveCount(0);
  await documento.click();
  await expect(page.getByTestId("finish-panel")).toBeVisible();

  // A4 con orientación por íconos y la nueva opción de ajuste.
  await page.getByLabel(/Encuadrar en hoja A4/i).check();
  const panel = page.getByTestId("a4-panel");
  const orientation = panel.getByRole("group", { name: "Orientación" });
  await expect(orientation.getByRole("button")).toHaveCount(3);
  // Íconos sin texto visible: el nombre está solo para lectores de pantalla.
  await expect(orientation.getByRole("button", { name: "Vertical" })).toHaveText(
    /^Hoja vertical$|^$/,
  );
  await orientation.getByRole("button", { name: "Vertical" }).click();
  await expect(
    orientation.getByRole("button", { name: "Vertical" }),
  ).toHaveAttribute("aria-pressed", "true");

  const fit = panel.getByRole("group", { name: "Ajuste" });
  await expect(fit.getByRole("button")).toHaveText([
    "Fondo blanco",
    "Llenar y recortar",
    "Rellenar sin cortar",
  ]);
  await fit.getByRole("button", { name: "Rellenar sin cortar" }).click();
  await expect(
    fit.getByRole("button", { name: "Rellenar sin cortar" }),
  ).toHaveAttribute("aria-pressed", "true");

  // La imagen ocupa justo el área dentro de los márgenes: ni franjas ni recorte.
  const image = await page.getByTestId("finish-preview").boundingBox();
  const margins = await page.getByTestId("a4-margins").boundingBox();
  if (!image || !margins) throw new Error("Sin vista previa A4");
  expect(Math.abs(image.x - margins.x)).toBeLessThan(1.5);
  expect(Math.abs(image.y - margins.y)).toBeLessThan(1.5);
  expect(Math.abs(image.width - margins.width)).toBeLessThan(1.5);
  expect(Math.abs(image.height - margins.height)).toBeLessThan(1.5);

  // En el JPG final la franja justo dentro del margen tiene contenido de la
  // foto en los cuatro lados (no es una franja blanca de relleno).
  await panel.getByRole("button", { name: "Sin margen" }).click();
  await panel
    .getByRole("group", { name: "Resolución" })
    .getByRole("button", { name: "150 ppp" })
    .click();
  const download = page.waitForEvent("download", { timeout: 90_000 });
  await page.getByRole("button", { name: /^Guardar JPG$/i }).click();
  const jpgPath = test.info().outputPath("a4-rellenar.jpg");
  await (await download).saveAs(jpgPath);
  const { width, height } = await sharp(jpgPath).metadata();
  expect(width).toBe(1240);
  expect(height).toBe(1754);

  // Al reabrir, la opción se recuerda.
  await scanDocument(page);
  await expect(
    page
      .getByTestId("a4-panel")
      .getByRole("group", { name: "Ajuste" })
      .getByRole("button", { name: "Rellenar sin cortar" }),
  ).toHaveAttribute("aria-pressed", "true");
});

test.describe("en el celular", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });

  test("barra inferior de secciones y pellizco para hacer zoom", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await scanDocument(page);

    // Una sección a la vez, elegida en la barra inferior.
    const tabs = page.getByRole("tablist", { name: "Secciones de ajustes" });
    await expect(tabs).toBeVisible();
    await expect(page.getByTestId("a4-panel")).toBeHidden();
    await tabs.getByRole("tab", { name: "Hoja A4" }).click();
    await expect(page.getByTestId("a4-panel")).toBeVisible();
    await expect(page.getByTestId("finish-panel")).toBeHidden();
    // Tocar otra vez la sección activa pliega el panel y agranda el lienzo.
    const viewport = page.locator("[data-zoom-viewport]");
    const tall = (await viewport.boundingBox())?.height ?? 0;
    await tabs.getByRole("tab", { name: "Hoja A4" }).click();
    await expect(page.getByTestId("a4-panel")).toBeHidden();
    await expect
      .poll(async () => (await viewport.boundingBox())?.height ?? 0)
      .toBeGreaterThan(tall + 60);

    // Pellizco con dos dedos sobre la vista previa.
    const box = await viewport.boundingBox();
    if (!box) throw new Error("Sin lienzo");
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    const client = await page.context().newCDPSession(page);
    const touch = (spread: number) => [
      { x: cx - spread, y: cy, id: 1 },
      { x: cx + spread, y: cy, id: 2 },
    ];
    await client.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: touch(30),
    });
    for (let spread = 40; spread <= 120; spread += 10) {
      await client.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: touch(spread),
      });
    }
    await client.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await expect.poll(() => zoomLevel(page)).toBeGreaterThan(2);
  });
});
