import { useCallback, useEffect, useRef } from "react";
import type {
  LoadedImage,
  WarpedImage,
  WorkerRequestInput,
  WorkerResponse,
} from "../../vision/types";
import type {
  ColorMode,
  FilterId,
  FilterParams,
  RotateDirection,
} from "../../vision/types";
import type { Curvature } from "../../vision/curve";
import { orderCorners, type Quad } from "../../vision/geometry";

type LoadedResponse = Extract<WorkerResponse, { type: "loaded" }>;
type WarpedResponse = Extract<WorkerResponse, { type: "warped" }>;
type FilteredResponse = Extract<WorkerResponse, { type: "filtered" }>;
type ExportedResponse = Extract<WorkerResponse, { type: "exported" }>;
type ResetResponse = Extract<WorkerResponse, { type: "reset" }>;

interface PendingRequest {
  resolve: (response: WorkerResponse) => void;
  reject: (error: Error) => void;
}

function toLoaded(response: LoadedResponse): LoadedImage {
  return {
    preview: response.preview,
    width: response.width,
    height: response.height,
    previewWidth: response.previewWidth,
    previewHeight: response.previewHeight,
    corners: orderCorners(response.corners),
    confidence: response.confidence,
  };
}

export interface CvWorkerApi {
  load: (blob: Blob) => Promise<LoadedImage>;
  rotate: (direction: RotateDirection) => Promise<LoadedImage>;
  warp: (corners: Quad, curvature?: Curvature | null) => Promise<WarpedImage>;
  filterPreview: (
    filter: FilterId,
    colorMode: ColorMode,
    params: FilterParams,
  ) => Promise<Blob>;
  exportJpeg: (
    filter: FilterId,
    colorMode: ColorMode,
    params: FilterParams,
  ) => Promise<Blob>;
  reset: () => Promise<void>;
}

export function useCvWorker(): CvWorkerApi {
  const workerRef = useRef<Worker | null>(null);
  const pendingRef = useRef(new Map<number, PendingRequest>());
  const counterRef = useRef(0);

  useEffect(() => {
    if (typeof Worker === "undefined") return;

    const pendingRequests = pendingRef.current;
    const worker = new Worker(
      new URL("../../workers/cv.worker.ts", import.meta.url),
      { type: "classic", name: "acroscanner-vision" },
    );

    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const response = event.data;
      const pending = pendingRequests.get(response.id);
      if (!pending) return;
      pendingRequests.delete(response.id);
      if (response.ok) {
        pending.resolve(response);
      } else {
        pending.reject(new Error(response.error));
      }
    };

    worker.onerror = (event) => {
      const error = new Error(
        event.message || "El motor de imagen se detuvo inesperadamente",
      );
      for (const pending of pendingRequests.values()) {
        pending.reject(error);
      }
      pendingRequests.clear();
    };

    workerRef.current = worker;

    // Prepara OpenCV mientras el usuario elige la foto, sin frenar la pantalla.
    const warmup = setTimeout(() => {
      worker.postMessage({
        id: 0,
        type: "warmup",
        opencvUrl: `${import.meta.env.BASE_URL}vendor/opencv.js`,
      });
    }, 300);

    return () => {
      clearTimeout(warmup);
      worker.terminate();
      workerRef.current = null;
      for (const pending of pendingRequests.values()) {
        pending.reject(new Error("Se cerró el motor de imagen"));
      }
      pendingRequests.clear();
    };
  }, []);

  const request = useCallback(
    <T extends WorkerResponse>(input: WorkerRequestInput): Promise<T> => {
      const worker = workerRef.current;
      if (!worker) {
        return Promise.reject(
          new Error("El motor de imagen todavía no está disponible"),
        );
      }

      const id = counterRef.current + 1;
      counterRef.current = id;

      return new Promise<T>((resolve, reject) => {
        pendingRef.current.set(id, {
          resolve: resolve as (response: WorkerResponse) => void,
          reject,
        });
        worker.postMessage({ ...input, id });
      });
    },
    [],
  );

  const load = useCallback(
    async (blob: Blob) => {
      return toLoaded(await request<LoadedResponse>({
          type: "load",
          blob,
          opencvUrl: `${import.meta.env.BASE_URL}vendor/opencv.js`,
        }));
    },
    [request],
  );

  const rotate = useCallback(
    async (direction: RotateDirection) =>
      toLoaded(await request<LoadedResponse>({ type: "rotate", direction })),
    [request],
  );

  const warp = useCallback(
    async (corners: Quad, curvature: Curvature | null = null) => {
      const response = await request<WarpedResponse>({
        type: "warp",
        corners,
        curvature,
      });
      return {
        preview: response.preview,
        width: response.width,
        height: response.height,
      };
    },
    [request],
  );

  const filterPreview = useCallback(
    async (filter: FilterId, colorMode: ColorMode, params: FilterParams) => {
      const response = await request<FilteredResponse>({
        type: "filterPreview",
        filter,
        colorMode,
        params,
      });
      return response.preview;
    },
    [request],
  );

  const exportJpeg = useCallback(
    async (filter: FilterId, colorMode: ColorMode, params: FilterParams) => {
      const response = await request<ExportedResponse>({
        type: "export",
        filter,
        colorMode,
        params,
      });
      return response.blob;
    },
    [request],
  );

  const reset = useCallback(async () => {
    await request<ResetResponse>({ type: "reset" });
  }, [request]);

  return { load, rotate, warp, filterPreview, exportJpeg, reset };
}
