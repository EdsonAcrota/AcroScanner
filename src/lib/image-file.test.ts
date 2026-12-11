import { afterEach, describe, expect, it, vi } from "vitest";
import { prepareImageBlob, validateImageFile } from "./image-file";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function file(name: string, type: string, size = 16): File {
  return new File([new Uint8Array(size)], name, { type });
}

describe("validateImageFile", () => {
  it("acepta una imagen sin MIME si la extensión es válida", () => {
    expect(validateImageFile(file("foto.jpg", ""))).toBeNull();
    expect(validateImageFile(file("escaneo.HEIC", ""))).toBeNull();
  });

  it("rechaza archivos que no son imágenes", () => {
    expect(validateImageFile(file("notas.txt", "text/plain"))).toMatch(
      /no parece una imagen/i,
    );
  });

  it("rechaza archivos vacíos o demasiado grandes", () => {
    expect(validateImageFile(file("vacia.jpg", "image/jpeg", 0))).toMatch(
      /vacía/i,
    );
    expect(
      validateImageFile(file("grande.jpg", "image/jpeg", 51 * 1024 * 1024)),
    ).toMatch(/50 MB/);
  });
});

describe("prepareImageBlob", () => {
  it("conserva el original si el hilo principal puede decodificarlo", async () => {
    const close = vi.fn();
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn().mockResolvedValue({ width: 800, height: 600, close }),
    );

    const source = new Blob([new Uint8Array(32)], { type: "image/heic" });
    const result = await prepareImageBlob(source);

    expect(result).toBe(source);
    expect(close).toHaveBeenCalled();
  });

  it("no vuelve a decodificar un JPEG en web", async () => {
    const bitmap = vi.fn();
    vi.stubGlobal("createImageBitmap", bitmap);

    const source = new Blob([new Uint8Array(32)], { type: "image/jpeg" });
    const result = await prepareImageBlob(source);

    expect(result).toBe(source);
    expect(bitmap).not.toHaveBeenCalled();
  });

  it("normaliza a JPEG cuando el WebView no puede decodificar el original", async () => {
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      value: vi.fn(() => "blob:acroscanner"),
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      value: vi.fn(),
    });

    class FakeImage {
      naturalWidth = 800;
      naturalHeight = 600;
      decoding = "";
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;

      set src(_value: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
    vi.stubGlobal("Image", FakeImage);

    const drawImage = vi.fn();
    const toBlob = vi.fn((callback: BlobCallback) =>
      callback(new Blob(["jpeg"], { type: "image/jpeg" })),
    );
    const context = {
      fillStyle: "",
      fillRect: vi.fn(),
      imageSmoothingQuality: "low",
      drawImage,
    };
    const originalCreateElement = document.createElement.bind(document) as (
      tagName: string,
    ) => HTMLElement;
    vi.spyOn(document, "createElement").mockImplementation(((
      tagName: string,
    ) => {
      if (tagName === "canvas") {
        return {
          width: 0,
          height: 0,
          getContext: () => context,
          toBlob,
        } as unknown as HTMLElement;
      }
      return originalCreateElement(tagName);
    }) as typeof document.createElement);

    const source = new Blob([new Uint8Array(32)], { type: "image/heic" });
    const result = await prepareImageBlob(source);

    expect(result.type).toBe("image/jpeg");
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 800, 600);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:acroscanner");
  });

  it("explica el fallo cuando ningún decodificador puede abrir el archivo", async () => {
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      value: vi.fn(() => "blob:roto"),
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      value: vi.fn(),
    });

    class BrokenImage {
      naturalWidth = 0;
      naturalHeight = 0;
      decoding = "";
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;

      set src(_value: string) {
        queueMicrotask(() => this.onerror?.());
      }
    }
    vi.stubGlobal("Image", BrokenImage);

    await expect(
      prepareImageBlob(new Blob([new Uint8Array(8)], { type: "image/heic" })),
    ).rejects.toThrow(/no pudimos abrir esta imagen/i);
  });

  it("rechaza blobs vacíos antes de intentar decodificar", async () => {
    await expect(
      prepareImageBlob(new Blob([], { type: "image/jpeg" })),
    ).rejects.toThrow(/vacía/i);
  });
});
