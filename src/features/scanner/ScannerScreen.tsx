import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { averageColor } from "../../vision/enhance";
import {
  ArrowLeftIcon,
  CheckIcon,
  CloseIcon,
  LoaderIcon,
} from "../../components/icons";
import {
  isNativeApp,
  pickNativeImage,
  prepareImageBlob,
  saveBlob,
  saveJpeg,
  takeNativePhoto,
  validateImageFile,
} from "../../lib/image-file";
import { OcrPanel } from "../ocr/OcrPanel";
import { buildSearchablePdf } from "../ocr/searchable-pdf";
import { saveScan } from "../library/library";
import { useObjectUrl } from "../../lib/use-object-url";
import {
  addGuide,
  defaultEdges,
  isFlat,
  refitEdges,
  refitGuides,
  type CurveGuide,
  type EdgeHandles,
} from "../../vision/curve";
import { isConvex, quadArea, type Quad } from "../../vision/geometry";
import {
  composeA4,
  computeA4Layout,
  loadA4Settings,
  saveA4Settings,
  type A4Settings,
} from "../../vision/paper";
import {
  DEFAULT_FILTER,
  DEFAULT_FILTER_PARAMS,
  type ColorMode,
  type FilterId,
  type FilterParams,
  type LoadedImage,
  type RotateDirection,
  type WarpedImage,
} from "../../vision/types";
import { CaptureStep } from "./CaptureStep";
import { AdjustStep } from "./AdjustStep";
import { FilterStep } from "./FilterStep";
import { useCvWorker } from "./useCvWorker";

type Step = "capture" | "adjust" | "filter";

/** Ajustes del acabado que se pueden deshacer. */
interface FinishSettings {
  filter: FilterId;
  colorMode: ColorMode;
  params: FilterParams;
  a4: A4Settings;
}

const MAX_UNDO = 40;

interface ScannerScreenProps {
  onExit: () => void;
}

const STEPS: { id: Step; label: string }[] = [
  { id: "capture", label: "Captura" },
  { id: "adjust", label: "Esquinas" },
  { id: "filter", label: "Acabado" },
];

const STEP_TITLES: Record<Step, string> = {
  capture: "Nueva captura",
  adjust: "Ajusta las esquinas",
  filter: "Elige el acabado",
};

function errorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "Algo salió mal. Inténtalo de nuevo.";
}

function fileBaseName(file: File | null): string {
  const raw = file?.name.replace(/\.[^.]+$/, "") ?? "documento";
  const clean = raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return clean || "documento";
}

export function ScannerScreen({ onExit }: ScannerScreenProps) {
  const { load, rotate, warp, filterPreview, exportJpeg, reset } =
    useCvWorker();
  const native = isNativeApp();

  const [step, setStep] = useState<Step>("capture");
  const [image, setImage] = useState<LoadedImage | null>(null);
  const [quad, setQuad] = useState<Quad | null>(null);
  const [edges, setEdges] = useState<EdgeHandles | null>(null);
  const [guides, setGuides] = useState<CurveGuide[]>([]);
  const [verticalGuides, setVerticalGuides] = useState<CurveGuide[]>([]);
  const [showGrid, setShowGrid] = useState(true);
  const [warped, setWarped] = useState<WarpedImage | null>(null);
  const [filter, setFilter] = useState<FilterId>(DEFAULT_FILTER);
  const [colorMode, setColorMode] = useState<ColorMode>("color");
  const [params, setParams] = useState<FilterParams>(DEFAULT_FILTER_PARAMS);
  /** Encuadre en hoja A4: se recuerda la última elección (apagado al inicio). */
  const [a4, setA4] = useState<A4Settings>(() => loadA4Settings());
  const [history, setHistory] = useState<FinishSettings[]>([]);
  const lastChangeKey = useRef<string | null>(null);
  const [filteredPreview, setFilteredPreview] = useState<Blob | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [exporting, setExporting] = useState<"jpg" | "pdf" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [baseName, setBaseName] = useState("documento");

  const previewUrl = useObjectUrl(image?.preview ?? null);
  const warpedUrl = useObjectUrl(warped?.preview ?? null);
  const filteredUrl = useObjectUrl(filteredPreview);

  const cornersValid = useMemo(() => {
    if (!image || !quad) return false;
    return (
      isConvex(quad) &&
      quadArea(quad) > image.previewWidth * image.previewHeight * 0.02
    );
  }, [image, quad]);

  const openBlob = useCallback(
    async (blob: Blob) => {
      setBusy("Preparando imagen…");
      setError(null);
      try {
        const prepared = await prepareImageBlob(blob);
        const loaded = await load(prepared);
        setImage(loaded);
        setQuad(loaded.corners);
        setEdges(defaultEdges(loaded.corners));
        setGuides([]);
        setVerticalGuides([]);
        setShowGrid(true);
        setWarped(null);
        setFilteredPreview(null);
        setStep("adjust");
      } catch (cause) {
        setError(errorMessage(cause));
      } finally {
        setBusy(null);
      }
    },
    [load],
  );

  const handleFile = useCallback(
    (file: File) => {
      const problem = validateImageFile(file);
      if (problem) {
        setError(problem);
        return;
      }
      setBaseName(fileBaseName(file));
      void openBlob(file);
    },
    [openBlob],
  );

  const handleNativeCamera = useCallback(async () => {
    setError(null);
    setBusy("Abriendo cámara…");
    try {
      const photo = await takeNativePhoto();
      if (!photo) return;
      setBaseName("documento");
      await openBlob(photo);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy((current) => (current === "Abriendo cámara…" ? null : current));
    }
  }, [openBlob]);

  const handleNativeGallery = useCallback(async () => {
    setError(null);
    setBusy("Abriendo galería…");
    try {
      const photo = await pickNativeImage();
      if (!photo) return;
      setBaseName("documento");
      await openBlob(photo);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy((current) => (current === "Abriendo galería…" ? null : current));
    }
  }, [openBlob]);

  const handleRotate = useCallback(
    async (direction: RotateDirection) => {
      if (!image) return;
      setBusy("Girando la imagen…");
      setError(null);
      try {
        const rotated = await rotate(direction);
        setImage(rotated);
        setQuad(rotated.corners);
        setEdges(defaultEdges(rotated.corners));
        setGuides([]);
        setVerticalGuides([]);
        setWarped(null);
        setFilteredPreview(null);
      } catch (cause) {
        setError(errorMessage(cause));
      } finally {
        setBusy(null);
      }
    },
    [image, rotate],
  );

  const curvature = useMemo(
    () => (edges ? { edges, guides, verticalGuides } : null),
    [edges, guides, verticalGuides],
  );
  const flatPage = isFlat(quad, curvature);

  const handleWarp = useCallback(async () => {
    if (!quad || !cornersValid) return;
    setBusy("Corrigiendo la perspectiva…");
    setError(null);
    try {
      const result = await warp(
        quad,
        curvature && !flatPage ? curvature : null,
      );
      setWarped(result);
      setFilteredPreview(null);
      setStep("filter");
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(null);
    }
  }, [quad, cornersValid, curvature, flatPage, warp]);

  /**
   * Vuelve al paso de puntos conservando esquinas, bordes curvos y guías tal
   * como estaban al pulsar «Enderezar», para retocarlos sin empezar de cero.
   */
  const handleAdjust = useCallback(() => {
    if (!image) return;
    setStep("adjust");
  }, [image]);

  /**
   * Cambia el acabado guardando el estado anterior para «Deshacer». Los
   * movimientos seguidos de un mismo deslizador (`mergeKey`) cuentan como un
   * solo paso.
   */
  const changeFinish = useCallback(
    (next: Partial<FinishSettings>, mergeKey: string | null = null) => {
      if (mergeKey === null || mergeKey !== lastChangeKey.current) {
        setHistory((current) => [
          ...current.slice(-(MAX_UNDO - 1)),
          { filter, colorMode, params, a4 },
        ]);
      }
      lastChangeKey.current = mergeKey;
      if (next.filter !== undefined) setFilter(next.filter);
      if (next.colorMode !== undefined) setColorMode(next.colorMode);
      if (next.params !== undefined) setParams(next.params);
      if (next.a4 !== undefined) setA4(next.a4);
    },
    [filter, colorMode, params, a4],
  );

  const handleUndo = useCallback(() => {
    const previous = history[history.length - 1];
    if (!previous) return;
    setHistory(history.slice(0, -1));
    lastChangeKey.current = null;
    setFilter(previous.filter);
    setColorMode(previous.colorMode);
    setParams(previous.params);
    setA4(previous.a4);
  }, [history]);

  useEffect(() => {
    saveA4Settings(a4);
  }, [a4]);

  const a4Layout = useMemo(
    () =>
      a4.enabled && warped
        ? computeA4Layout(warped.width, warped.height, a4)
        : null,
    [a4, warped],
  );

  const handlePickColor = useCallback(
    async (relativeX: number, relativeY: number) => {
      if (!warped) return;
      try {
        const bitmap = await createImageBitmap(warped.preview);
        const canvas = document.createElement("canvas");
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const context = canvas.getContext("2d");
        if (!context) throw new Error("No se pudo leer el color");
        context.drawImage(bitmap, 0, 0);
        bitmap.close();
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
        const color = averageColor(
          pixels.data,
          canvas.width,
          canvas.height,
          relativeX * (canvas.width - 1),
          relativeY * (canvas.height - 1),
          Math.max(2, Math.round(canvas.width / 250)),
        );
        changeFinish({ params: { ...params, whiten: color } });
      } catch (cause) {
        setError(errorMessage(cause));
      }
    },
    [warped, params, changeFinish],
  );

  const handleQuadChange = useCallback(
    (next: Quad) => {
      if (quad) {
        setEdges((current) =>
          current ? refitEdges(current, quad, next) : current,
        );
        setGuides((current) => refitGuides(current, quad, next));
        setVerticalGuides((current) =>
          refitGuides(current, quad, next, "vertical"),
        );
      }
      setQuad(next);
    },
    [quad],
  );

  const edgesCurved =
    quad && edges ? !isFlat(quad, { edges, guides: [] }) : false;

  const straightenEdges = useCallback(() => {
    if (quad) setEdges(defaultEdges(quad));
  }, [quad]);

  const handleAddGuide = useCallback(() => {
    if (quad) setGuides((current) => addGuide(current, quad));
  }, [quad]);

  const handleAddVerticalGuide = useCallback(() => {
    if (quad)
      setVerticalGuides((current) => addGuide(current, quad, "vertical"));
  }, [quad]);

  const handleRestart = useCallback(() => {
    setStep("capture");
    setImage(null);
    setQuad(null);
    setEdges(null);
    setGuides([]);
    setVerticalGuides([]);
    setShowGrid(true);
    setWarped(null);
    setFilteredPreview(null);
    setFilter(DEFAULT_FILTER);
    setColorMode("color");
    setParams(DEFAULT_FILTER_PARAMS);
    setHistory([]);
    lastChangeKey.current = null;
    setError(null);
    void reset().catch(() => undefined);
  }, [reset]);

  /**
   * Imagen final para cualquier exportación. Si A4 está activo se compone
   * sobre una hoja A4 real (tamaño según la resolución) con los márgenes
   * elegidos, sin estirar la foto; el PDF usa entonces una página del mismo
   * tamaño y orientación.
   */
  const renderFinalImage = useCallback(async () => {
    if (!warped) throw new Error("Todavía no hay una imagen enderezada");
    const filtered = await exportJpeg(filter, colorMode, params);
    if (!a4Layout) {
      return { blob: filtered, width: warped.width, height: warped.height };
    }
    return {
      blob: await composeA4(filtered, a4Layout),
      width: a4Layout.pagePx.width,
      height: a4Layout.pagePx.height,
      page: a4Layout.pagePt,
    };
  }, [warped, exportJpeg, filter, colorMode, params, a4Layout]);

  const handleSave = useCallback(async () => {
    if (!warped) return;
    setExporting("jpg");
    setError(null);
    try {
      const image = await renderFinalImage();
      const outcome = await saveJpeg(image.blob, `${baseName}-acroscanner.jpg`);
      setToast(
        outcome === "downloaded"
          ? "JPG descargado"
          : "JPG listo para guardar o compartir",
      );
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setExporting(null);
    }
  }, [warped, renderFinalImage, baseName]);

  const handleSavePdf = useCallback(async () => {
    if (!warped) return;
    setExporting("pdf");
    setError(null);
    try {
      const image = await renderFinalImage();
      const blob = await buildSearchablePdf(
        image,
        null,
        `${baseName} · AcroScanner`,
      );
      const outcome = await saveBlob(blob, `${baseName}-acroscanner.pdf`);
      setToast(
        outcome === "downloaded"
          ? "PDF descargado"
          : "PDF listo para guardar o compartir",
      );
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setExporting(null);
    }
  }, [warped, renderFinalImage, baseName]);

  useEffect(() => {
    if (step !== "filter" || !warped) return;

    let cancelled = false;
    setRefreshing(true);
    const timer = window.setTimeout(() => {
      filterPreview(filter, colorMode, params)
        .then((blob) => {
          if (!cancelled) setFilteredPreview(blob);
        })
        .catch((cause: unknown) => {
          if (!cancelled) setError(errorMessage(cause));
        })
        .finally(() => {
          if (!cancelled) setRefreshing(false);
        });
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [step, warped, filter, colorMode, params, filterPreview]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const stepIndex = STEPS.findIndex((item) => item.id === step);
  const displayUrl = step === "filter" ? (filteredUrl ?? warpedUrl) : null;

  const errorBox = error && (
    <div
      role="alert"
      className="flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-xs leading-relaxed text-red-700 shadow-lg"
    >
      <p>{error}</p>
      <button
        type="button"
        onClick={() => setError(null)}
        aria-label="Cerrar aviso"
        className="shrink-0 rounded-md p-1 transition hover:bg-red-100"
      >
        <CloseIcon className="h-4 w-4" />
      </button>
    </div>
  );
  const stepLabels = STEPS.map((item) => item.label);

  const overlays = (
    <>
      {busy && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/25 px-6 backdrop-blur-sm"
          role="status"
          aria-live="polite"
        >
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-line bg-white px-8 py-7 shadow-xl">
            <LoaderIcon className="h-7 w-7 animate-spin text-teal" />
            <p className="text-sm font-medium text-ink/70">{busy}</p>
          </div>
        </div>
      )}

      {toast && (
        <div
          role="status"
          className="fixed inset-x-4 bottom-20 z-[60] mx-auto flex max-w-sm items-center gap-2.5 rounded-xl bg-ink px-4 py-3 text-sm font-medium text-white shadow-xl sm:inset-x-auto sm:bottom-6 sm:right-6"
        >
          <CheckIcon className="h-4 w-4 text-emerald-300" />
          {toast}
        </div>
      )}
    </>
  );

  if (step === "adjust" && image && previewUrl && quad && edges) {
    return (
      <>
        <AdjustStep
          title={STEP_TITLES.adjust}
          steps={stepLabels}
          stepIndex={stepIndex}
          onExit={onExit}
          notice={errorBox}
          image={image}
          previewUrl={previewUrl}
          quad={quad}
          edges={edges}
          guides={guides}
          verticalGuides={verticalGuides}
          showGrid={showGrid}
          busy={busy !== null}
          cornersValid={cornersValid}
          flatPage={flatPage}
          edgesCurved={edgesCurved}
          onShowGrid={setShowGrid}
          onQuad={handleQuadChange}
          onEdges={setEdges}
          onGuides={setGuides}
          onVerticalGuides={setVerticalGuides}
          onStraightenEdges={straightenEdges}
          onAddGuide={handleAddGuide}
          onAddVerticalGuide={handleAddVerticalGuide}
          onRotate={(direction) => void handleRotate(direction)}
          onWarp={() => void handleWarp()}
          onRestart={handleRestart}
        />
        {overlays}
      </>
    );
  }

  if (step === "filter" && warped) {
    return (
      <>
        <FilterStep
          title={STEP_TITLES.filter}
          steps={stepLabels}
          stepIndex={stepIndex}
          onExit={onExit}
          notice={errorBox}
          ocrPanel={
            <OcrPanel
              key={`${filter}-${colorMode}-${JSON.stringify(params)}-${JSON.stringify(a4)}`}
              baseName={baseName}
              onToast={setToast}
              onSaveToLibrary={async (ocr) => {
                const image = await renderFinalImage();
                await saveScan({
                  title: baseName,
                  image: image.blob,
                  width: image.width,
                  height: image.height,
                  ocrText: ocr?.text ?? "",
                  ocrWords: ocr?.words,
                });
                setToast("Documento guardado en la biblioteca");
              }}
              getFinalImage={renderFinalImage}
            />
          }
          previewUrl={displayUrl}
          originalUrl={warpedUrl}
          width={warped.width}
          height={warped.height}
          filter={filter}
          colorMode={colorMode}
          params={params}
          a4={a4}
          a4Layout={a4Layout}
          refreshing={refreshing}
          exporting={exporting}
          onFilter={(next) => changeFinish({ filter: next })}
          onColorMode={(next) => changeFinish({ colorMode: next })}
          onParams={(next, mergeKey) =>
            changeFinish({ params: next }, mergeKey ?? null)
          }
          onPickColor={(x, y) => void handlePickColor(x, y)}
          canUndo={history.length > 0}
          onUndo={handleUndo}
          onA4={(next, mergeKey) =>
            changeFinish({ a4: next }, mergeKey ?? null)
          }
          onSaveJpg={() => void handleSave()}
          onSavePdf={() => void handleSavePdf()}
          onAdjust={handleAdjust}
          onRestart={handleRestart}
        />
        {overlays}
      </>
    );
  }

  return (
    <main className="mx-auto w-full max-w-5xl px-4 pb-16 pt-6 sm:px-8 sm:pt-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-widest text-ink/45">
            Escáner
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
            {STEP_TITLES[step]}
          </h1>
        </div>
        <button
          type="button"
          onClick={onExit}
          aria-label="Volver al inicio"
          className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white/70 px-3 py-2 text-xs font-semibold text-ink/65 transition hover:border-teal/40 hover:text-teal"
        >
          <ArrowLeftIcon className="h-4 w-4" />
          Inicio
        </button>
      </div>

      <ol
        className="mt-5 flex items-center gap-2"
        aria-label="Pasos del escaneo"
      >
        {STEPS.map((item, index) => {
          const done = index < stepIndex;
          const active = index === stepIndex;
          return (
            <li key={item.id} className="flex flex-1 items-center gap-2">
              <span
                className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${
                  active
                    ? "bg-teal text-white"
                    : done
                      ? "bg-mint text-teal"
                      : "bg-line/70 text-ink/40"
                }`}
              >
                {done ? <CheckIcon className="h-3.5 w-3.5" /> : index + 1}
              </span>
              <span
                className={`text-xs font-medium ${
                  active ? "text-ink" : "text-ink/40"
                }`}
              >
                {item.label}
              </span>
              {index < STEPS.length - 1 && (
                <span
                  className={`h-px flex-1 ${done ? "bg-teal/40" : "bg-line"}`}
                  aria-hidden="true"
                />
              )}
            </li>
          );
        })}
      </ol>

      {errorBox && <div className="mt-4">{errorBox}</div>}

      <CaptureStep
        native={native}
        busy={busy !== null}
        onFile={handleFile}
        onNativeCamera={() => void handleNativeCamera()}
        onNativeGallery={() => void handleNativeGallery()}
      />

      {overlays}
    </main>
  );
}
