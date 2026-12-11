import type { Worker } from "tesseract.js";

export interface OcrWord {
  text: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface OcrResult {
  text: string;
  words: OcrWord[];
  confidence: number;
}

export type OcrProgress = (progress: number, status: string) => void;

let workerPromise: Promise<Worker> | null = null;
let progressListener: OcrProgress | null = null;

function getWorker(): Promise<Worker> {
  if (!workerPromise) {
    workerPromise = import("tesseract.js")
      .then(({ createWorker }) =>
        createWorker("spa+eng", 1, {
          workerPath: `${import.meta.env.BASE_URL}ocr/worker.min.js`,
          corePath: `${import.meta.env.BASE_URL}ocr/core`,
          langPath: `${import.meta.env.BASE_URL}ocr/lang`,
          logger: (message) => {
            if (progressListener && typeof message.progress === "number") {
              progressListener(message.progress, String(message.status ?? ""));
            }
          },
        }),
      )
      .catch((error: unknown) => {
        workerPromise = null;
        throw error;
      });
  }
  return workerPromise;
}

/** Reconoce el texto de una imagen. El worker se reutiliza entre llamadas. */
export async function recognizeText(
  blob: Blob,
  onProgress?: OcrProgress,
): Promise<OcrResult> {
  progressListener = onProgress ?? null;

  try {
    const worker = await getWorker();
    const { data } = await worker.recognize(blob, {}, { blocks: true });

    const words: OcrWord[] = [];
    for (const block of data.blocks ?? []) {
      for (const paragraph of block.paragraphs ?? []) {
        for (const line of paragraph.lines ?? []) {
          for (const word of line.words ?? []) {
            const text = word.text.trim();
            if (!text) continue;
            words.push({
              text,
              x0: word.bbox.x0,
              y0: word.bbox.y0,
              x1: word.bbox.x1,
              y1: word.bbox.y1,
            });
          }
        }
      }
    }

    return {
      text: data.text ?? "",
      words,
      confidence: data.confidence ?? 0,
    };
  } finally {
    progressListener = null;
  }
}
