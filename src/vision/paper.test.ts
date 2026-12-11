import { describe, expect, it } from "vitest";
import {
  A4_300_DPI,
  computeA4Layout,
  coverInside,
  DEFAULT_A4_SETTINGS,
  fitInside,
  loadA4Settings,
  mmToPx,
  normalizeMargins,
  saveA4Settings,
  setJpegDpi,
  stretchInside,
  type A4Settings,
} from "./paper";

describe("fitInside", () => {
  it("encaja una foto horizontal sin deformarla", () => {
    const rectangle = fitInside(800, 600);

    expect(rectangle.width).toBe(2480);
    expect(rectangle.height).toBe(1860);
    expect(rectangle.scale).toBeCloseTo(3.1, 5);
    expect(rectangle.x).toBe(0);
    expect(rectangle.y).toBe((3508 - 1860) / 2);
  });

  it("encaja una foto vertical por la altura", () => {
    const rectangle = fitInside(600, 900);

    expect(rectangle.height).toBe(3508);
    expect(rectangle.width).toBeCloseTo(2338.67, 1);
    expect(rectangle.y).toBe(0);
    expect(rectangle.x).toBeGreaterThan(0);
  });

  it("mantiene la proporción original", () => {
    const rectangle = fitInside(1200, 500);

    expect(rectangle.width / rectangle.height).toBeCloseTo(1200 / 500, 6);
    expect(rectangle.width).toBeLessThanOrEqual(A4_300_DPI.width);
    expect(rectangle.height).toBeLessThanOrEqual(A4_300_DPI.height);
  });

  it("centra el contenido en ambos ejes", () => {
    const rectangle = fitInside(1000, 1000);

    expect(rectangle.x * 2 + rectangle.width).toBeCloseTo(A4_300_DPI.width, 6);
    expect(rectangle.y * 2 + rectangle.height).toBeCloseTo(
      A4_300_DPI.height,
      6,
    );
  });

  it("rechaza dimensiones inválidas", () => {
    expect(() => fitInside(0, 100)).toThrow();
    expect(() => fitInside(100, 0)).toThrow();
    expect(() => fitInside(100, 100, 0, 100)).toThrow();
  });
});

describe("coverInside", () => {
  it("llena el A4 y recorta el sobrante sin deformar", () => {
    const rectangle = coverInside(800, 600);

    expect(rectangle.height).toBe(3508);
    expect(rectangle.width).toBeGreaterThan(A4_300_DPI.width);
    expect(rectangle.x).toBeLessThan(0);
    expect(rectangle.y).toBe(0);
    expect(rectangle.width / rectangle.height).toBeCloseTo(800 / 600, 6);
  });

  it("centra el recorte sobrante", () => {
    const rectangle = coverInside(600, 900);

    expect(rectangle.width).toBeCloseTo(2480, 6);
    expect(rectangle.height).toBeGreaterThan(A4_300_DPI.height);
    expect(rectangle.y).toBeLessThan(0);
    expect(rectangle.x).toBeCloseTo(0, 6);
  });
});

function settings(patch: Partial<A4Settings> = {}): A4Settings {
  return { ...DEFAULT_A4_SETTINGS, enabled: true, ...patch };
}

describe("computeA4Layout", () => {
  it("A4 vertical a 300 ppp mide 2480 × 3508 px y 595 × 842 pt", () => {
    const layout = computeA4Layout(
      1000,
      1400,
      settings({ margins: { top: 0, bottom: 0, left: 0, right: 0 } }),
    );

    expect(layout.orientation).toBe("portrait");
    expect(layout.pagePx).toEqual(A4_300_DPI);
    expect(layout.pagePt.width).toBeCloseTo(595.28, 1);
    expect(layout.pagePt.height).toBeCloseTo(841.89, 1);
  });

  it("cambia el tamaño en píxeles según la resolución", () => {
    expect(computeA4Layout(10, 14, settings({ dpi: 150 })).pagePx).toEqual({
      width: 1240,
      height: 1754,
    });
    expect(computeA4Layout(10, 14, settings({ dpi: 200 })).pagePx).toEqual({
      width: 1654,
      height: 2339,
    });
  });

  it("en automático pone la hoja horizontal si la imagen es más ancha", () => {
    const wide = computeA4Layout(1600, 1000, settings());
    expect(wide.orientation).toBe("landscape");
    expect(wide.pagePx).toEqual({ width: 3508, height: 2480 });
    expect(wide.pageMm).toEqual({ width: 297, height: 210 });

    expect(computeA4Layout(1000, 1600, settings()).orientation).toBe(
      "portrait",
    );
  });

  it("respeta la orientación elegida aunque la imagen no coincida", () => {
    const layout = computeA4Layout(
      1600,
      1000,
      settings({ orientation: "portrait" }),
    );
    expect(layout.orientation).toBe("portrait");
    expect(layout.pagePx).toEqual(A4_300_DPI);
  });

  it("deja libre cada margen en milímetros", () => {
    const layout = computeA4Layout(
      1000,
      1000,
      settings({
        equalMargins: false,
        margins: { top: 20, bottom: 10, left: 15, right: 5 },
      }),
    );

    expect(layout.area.x).toBe(mmToPx(15, 300));
    expect(layout.area.y).toBe(mmToPx(20, 300));
    expect(layout.pagePx.width - layout.area.x - layout.area.width).toBe(
      mmToPx(5, 300),
    );
    expect(layout.pagePx.height - layout.area.y - layout.area.height).toBe(
      mmToPx(10, 300),
    );
    expect(mmToPx(10, 300)).toBe(118);
  });

  it("con márgenes iguales usa el valor del superior en los cuatro lados", () => {
    const layout = computeA4Layout(
      800,
      1100,
      settings({
        equalMargins: true,
        margins: { top: 20, bottom: 0, left: 3, right: 50 },
      }),
    );
    expect(layout.margins).toEqual({
      top: 20,
      bottom: 20,
      left: 20,
      right: 20,
    });
    expect(layout.area.x).toBe(236);
    expect(layout.area.y).toBe(236);
  });

  it("en modo blanco la imagen cabe entera, centrada y sin deformarse", () => {
    const layout = computeA4Layout(
      2000,
      1000,
      settings({ orientation: "portrait" }),
    );
    const { image, area } = layout;

    expect(image.width / image.height).toBeCloseTo(2, 6);
    expect(image.x).toBeGreaterThanOrEqual(area.x);
    expect(image.y).toBeGreaterThanOrEqual(area.y);
    expect(image.x + image.width).toBeLessThanOrEqual(
      area.x + area.width + 1e-6,
    );
    expect(image.y + image.height).toBeLessThanOrEqual(
      area.y + area.height + 1e-6,
    );
    expect(image.width).toBeCloseTo(area.width, 6);
    expect(image.y - area.y).toBeCloseTo(
      area.y + area.height - (image.y + image.height),
      6,
    );
  });

  it("en modo recortar llena el área útil sin deformarse", () => {
    const layout = computeA4Layout(
      2000,
      1000,
      settings({ orientation: "portrait", mode: "crop" }),
    );
    const { image, area } = layout;

    expect(image.width / image.height).toBeCloseTo(2, 6);
    expect(image.height).toBeCloseTo(area.height, 6);
    expect(image.x).toBeLessThan(area.x);
    expect(image.x + image.width).toBeGreaterThan(area.x + area.width);
  });

  it("en modo rellenar sin cortar cubre el área útil exacta, estirando en ambas direcciones", () => {
    for (const [width, height] of [
      [2000, 1000],
      [800, 2400],
      [2480, 3508],
    ]) {
      const layout = computeA4Layout(
        width,
        height,
        settings({ orientation: "portrait", mode: "stretch" }),
      );
      const { image, area } = layout;
      // Ningún lado queda blanco ni se recorta: la imagen coincide con el área.
      expect(image.x).toBeCloseTo(area.x, 6);
      expect(image.y).toBeCloseTo(area.y, 6);
      expect(image.width).toBeCloseTo(area.width, 6);
      expect(image.height).toBeCloseTo(area.height, 6);
    }
  });
});

describe("stretchInside", () => {
  it("estira por separado ancho y alto aunque cambie la forma", () => {
    const rect = stretchInside(1000, 1000, 2000, 500);
    expect(rect).toMatchObject({ x: 0, y: 0, width: 2000, height: 500 });
    expect(rect.scale).toBeCloseTo(1, 6);
  });

  it("rechaza dimensiones inválidas", () => {
    expect(() => stretchInside(0, 10, 10, 10)).toThrow();
    expect(() => stretchInside(10, 10, 10, 0)).toThrow();
  });
});

describe("normalizeMargins", () => {
  it("no deja márgenes negativos ni mayores de 60 mm", () => {
    expect(
      normalizeMargins(
        { top: -5, bottom: 200, left: Number.NaN, right: 12.34 },
        false,
      ),
    ).toEqual({ top: 0, bottom: 60, left: 0, right: 12.3 });
  });
});

describe("recordar la elección", () => {
  function memoryStorage() {
    const data = new Map<string, string>();
    return {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => void data.set(key, value),
    };
  }

  it("sin nada guardado, A4 queda apagado", () => {
    expect(loadA4Settings(memoryStorage())).toEqual(DEFAULT_A4_SETTINGS);
    expect(DEFAULT_A4_SETTINGS.enabled).toBe(false);
  });

  it("devuelve la última elección guardada", () => {
    const storage = memoryStorage();
    const chosen = settings({
      dpi: 150,
      mode: "crop",
      orientation: "landscape",
      equalMargins: false,
      margins: { top: 5, bottom: 6, left: 7, right: 8 },
    });
    saveA4Settings(chosen, storage);
    expect(loadA4Settings(storage)).toEqual(chosen);
  });

  it("recuerda la opción «Rellenar sin cortar»", () => {
    const storage = memoryStorage();
    const chosen = settings({ enabled: true, mode: "stretch" });
    saveA4Settings(chosen, storage);
    expect(loadA4Settings(storage).mode).toBe("stretch");
  });

  it("ignora datos dañados", () => {
    const storage = memoryStorage();
    storage.setItem("acroscanner.a4", "{no es json");
    expect(loadA4Settings(storage)).toEqual(DEFAULT_A4_SETTINGS);
    storage.setItem(
      "acroscanner.a4",
      JSON.stringify({ enabled: true, dpi: 999, mode: "x" }),
    );
    expect(loadA4Settings(storage)).toMatchObject({
      enabled: true,
      dpi: 300,
      mode: "fit",
    });
  });
});

describe("setJpegDpi", () => {
  it("escribe la resolución en la cabecera JFIF", () => {
    const header = new Uint8Array([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
      0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
    ]);
    const out = setJpegDpi(header, 300);
    expect(out[13]).toBe(1);
    expect((out[14] << 8) | out[15]).toBe(300);
    expect((out[16] << 8) | out[17]).toBe(300);
    expect(header[13]).toBe(0);
  });

  it("no toca archivos sin cabecera JFIF", () => {
    const other = new Uint8Array(20).fill(7);
    expect(setJpegDpi(other, 300)).toBe(other);
  });
});
