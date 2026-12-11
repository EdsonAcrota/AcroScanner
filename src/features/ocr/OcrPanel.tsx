import { useMemo, useState } from "react";
import {
  CheckIcon,
  DownloadIcon,
  LoaderIcon,
  ScanIcon,
} from "../../components/icons";
import { saveBlob } from "../../lib/image-file";
import { recognizeText, type OcrResult } from "./ocr";
import {
  buildSearchablePdf,
  buildTextFile,
  normalizeOcrText,
} from "./searchable-pdf";

export interface FinalImage {
  blob: Blob;
  width: number;
  height: number;
  /** Tamaño de página en puntos si la imagen ya es una hoja A4 completa. */
  page?: { width: number; height: number };
}

interface OcrPanelProps {
  getFinalImage: () => Promise<FinalImage>;
  baseName: string;
  onToast: (message: string) => void;
  onSaveToLibrary?: (ocr: OcrResult | null) => Promise<void>;
}

type Job = "pdf" | "txt" | null;

interface ProgressState {
  value: number;
  status: string;
}

const STAGE_LABELS: Record<string, string> = {
  "loading tesseract core": "Cargando motor OCR",
  "initializing tesseract": "Iniciando OCR",
  "loading language traineddata": "Cargando idioma",
  "initializing api": "Preparando reconocimiento",
  "recognizing text": "Reconociendo texto",
};

function stageLabel(status: string): string {
  return STAGE_LABELS[status] ?? "Procesando";
}

function HighlightedText({ text, query }: { text: string; query: string }) {
  const parts = useMemo(() => {
    const term = query.trim();
    if (!term) return [{ text, match: false }];

    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(`(${escaped})`, "gi");
    return text
      .split(regex)
      .filter((part) => part.length > 0)
      .map((part) => ({
        text: part,
        match: part.toLowerCase() === term.toLowerCase(),
      }));
  }, [text, query]);

  const matches = parts.filter((part) => part.match).length;

  return (
    <div>
      {query.trim() && (
        <p className="mb-1.5 text-[11px] font-medium text-ink/45">
          {matches === 0
            ? "Sin coincidencias"
            : `${matches} coincidencia${matches === 1 ? "" : "s"}`}
        </p>
      )}
      <p className="max-h-40 overflow-y-auto whitespace-pre-wrap rounded-lg bg-paper/70 px-3 py-2 text-xs leading-relaxed text-ink/70">
        {parts.map((part, index) =>
          part.match ? (
            <mark key={index} className="rounded bg-amber-200 px-0.5 text-ink">
              {part.text}
            </mark>
          ) : (
            <span key={index}>{part.text}</span>
          ),
        )}
      </p>
    </div>
  );
}

export function OcrPanel({
  getFinalImage,
  baseName,
  onToast,
  onSaveToLibrary,
}: OcrPanelProps) {
  const [ocr, setOcr] = useState<OcrResult | null>(null);
  const [job, setJob] = useState<Job>(null);
  const [progress, setProgress] = useState<ProgressState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [showText, setShowText] = useState(false);

  const runJob = async (kind: Exclude<Job, null>) => {
    setJob(kind);
    setError(null);
    try {
      const image = await getFinalImage();
      let result = ocr;
      if (!result) {
        result = await recognizeText(image.blob, (value, status) => {
          setProgress({ value, status });
        });
        setOcr(result);
      }

      const text = normalizeOcrText(result.text);
      if (kind === "txt") {
        await saveBlob(buildTextFile(result), `${baseName}-acroscanner.txt`);
        onToast("TXT descargado");
      } else {
        const pdfBlob = await buildSearchablePdf(
          image,
          result,
          `${baseName} · AcroScanner`,
        );
        await saveBlob(pdfBlob, `${baseName}-acroscanner.pdf`);
        onToast("PDF buscable descargado");
      }

      if (!text) setError("No se reconoció texto en el documento.");
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "No se pudo procesar el texto del documento.",
      );
    } finally {
      setJob(null);
      setProgress(null);
    }
  };

  const busy = job !== null;
  const percent = progress ? Math.round(progress.value * 100) : null;

  return (
    <section className="mt-4 rounded-3xl border border-line bg-white/75 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold">Texto y PDF</h2>
          <p className="mt-0.5 text-xs text-ink/50">
            Reconoce el texto y genera un PDF buscable o un TXT. El OCR corre en
            tu dispositivo.
          </p>
        </div>
        {ocr && (
          <span className="inline-flex items-center gap-1 rounded-full bg-mint/70 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-widest text-teal">
            <CheckIcon className="h-3 w-3" />
            {Math.round(ocr.confidence)}% confianza
          </span>
        )}
      </div>

      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => void runJob("pdf")}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-teal px-4 py-3 text-sm font-semibold text-white shadow-[0_18px_35px_-24px_rgba(15,118,110,1)] transition hover:bg-teal/90 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {job === "pdf" ? (
            <LoaderIcon className="h-4 w-4 animate-spin" />
          ) : (
            <ScanIcon className="h-4 w-4" />
          )}
          {job === "pdf" ? "Generando PDF…" : "Guardar PDF buscable"}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void runJob("txt")}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-line bg-white px-4 py-3 text-sm font-semibold text-ink/70 transition hover:border-teal/40 hover:text-teal disabled:cursor-not-allowed disabled:opacity-60"
        >
          {job === "txt" ? (
            <LoaderIcon className="h-4 w-4 animate-spin" />
          ) : (
            <DownloadIcon className="h-4 w-4" />
          )}
          {job === "txt" ? "Reconociendo…" : "Guardar TXT"}
        </button>
      </div>

      {onSaveToLibrary && (
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setJob("pdf");
            setError(null);
            try {
              await onSaveToLibrary(ocr);
            } catch (cause) {
              setError(
                cause instanceof Error
                  ? cause.message
                  : "No se pudo guardar en la biblioteca.",
              );
            } finally {
              setJob(null);
            }
          }}
          className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-line bg-paper/60 px-4 py-2.5 text-xs font-semibold text-ink/65 transition hover:border-teal/40 hover:text-teal disabled:cursor-not-allowed disabled:opacity-60"
        >
          <CheckIcon className="h-4 w-4" />
          Guardar en biblioteca
        </button>
      )}

      {busy && (
        <div className="mt-3" role="status" aria-live="polite">
          <div className="flex items-center justify-between text-[11px] font-medium text-ink/55">
            <span>
              {progress ? stageLabel(progress.status) : "Preparando…"}
            </span>
            {percent !== null && <span>{percent}%</span>}
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-line/70">
            <div
              className="h-full rounded-full bg-teal transition-all"
              style={{ width: `${percent ?? 4}%` }}
            />
          </div>
        </div>
      )}

      {error && (
        <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs leading-relaxed text-red-700">
          {error}
        </p>
      )}

      {ocr && (
        <div className="mt-4 border-t border-line pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setShowText(true);
              }}
              onFocus={() => setShowText(true)}
              placeholder="Buscar en el texto reconocido…"
              aria-label="Buscar en el texto reconocido"
              className="min-w-0 flex-1 rounded-xl border border-line bg-paper/60 px-3 py-2 text-xs outline-none transition placeholder:text-ink/35 focus:border-teal/50 focus:bg-white"
            />
            <button
              type="button"
              onClick={() => setShowText((current) => !current)}
              aria-expanded={showText}
              className="rounded-xl border border-line bg-white px-3 py-2 text-xs font-semibold text-ink/60 transition hover:border-teal/40 hover:text-teal"
            >
              {showText ? "Ocultar texto" : "Ver texto"}
            </button>
          </div>

          {showText && (
            <div className="mt-3">
              <HighlightedText text={ocr.text} query={query} />
            </div>
          )}
        </div>
      )}
    </section>
  );
}
