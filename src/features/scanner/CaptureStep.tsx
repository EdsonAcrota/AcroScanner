import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import {
  CameraIcon,
  ImagePlusIcon,
  LoaderIcon,
  ScanIcon,
  ShieldIcon,
} from "../../components/icons";

interface CaptureStepProps {
  native: boolean;
  busy: boolean;
  onFile: (file: File) => void;
  onNativeCamera: () => void;
  onNativeGallery: () => void;
}

export function CaptureStep({
  native,
  busy,
  onFile,
  onNativeCamera,
  onNativeGallery,
}: CaptureStepProps) {
  const cameraRef = useRef<HTMLInputElement>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);

  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) onFile(file);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragOver(false);
    const file = event.dataTransfer.files?.[0];
    if (file) onFile(file);
  };

  return (
    <section className="mt-6 rounded-3xl border border-line bg-white/75 p-4 shadow-[0_24px_70px_-55px_rgba(16,32,28,0.55)] sm:p-7">
      <div className="grid gap-3 sm:grid-cols-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            if (native) onNativeCamera();
            else cameraRef.current?.click();
          }}
          className="group flex items-center gap-4 rounded-2xl border border-teal/30 bg-mint/50 p-4 text-left transition hover:border-teal/60 hover:bg-mint/80 disabled:cursor-not-allowed disabled:opacity-60 sm:flex-col sm:items-start sm:p-5"
        >
          <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-teal text-white shadow-[0_12px_24px_-16px_rgba(15,118,110,1)]">
            <CameraIcon className="h-6 w-6" />
          </span>
          <span>
            <span className="block text-sm font-semibold">Tomar foto</span>
            <span className="mt-1 block text-xs leading-relaxed text-ink/55">
              Abre la cámara y encuadra el documento.
            </span>
          </span>
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() => {
            if (native) onNativeGallery();
            else importRef.current?.click();
          }}
          className="group flex items-center gap-4 rounded-2xl border border-line bg-paper/70 p-4 text-left transition hover:border-teal/40 hover:bg-white disabled:cursor-not-allowed disabled:opacity-60 sm:flex-col sm:items-start sm:p-5"
        >
          <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white text-teal ring-1 ring-line">
            <ImagePlusIcon className="h-6 w-6" />
          </span>
          <span>
            <span className="block text-sm font-semibold">Importar imagen</span>
            <span className="mt-1 block text-xs leading-relaxed text-ink/55">
              Elige una foto o captura de tu galería.
            </span>
          </span>
        </button>
      </div>

      <div
        onDragOver={(event) => {
          event.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
        className={`mt-3 flex flex-col items-center justify-center rounded-2xl border border-dashed px-5 py-7 text-center transition ${
          dragOver
            ? "border-teal bg-mint/60"
            : "border-line bg-paper/50"
        }`}
      >
        <ScanIcon className="h-7 w-7 text-ink/30" />
        <p className="mt-3 text-sm font-medium text-ink/70">
          Arrastra una imagen aquí
        </p>
        <button
          type="button"
          disabled={busy}
          onClick={() => importRef.current?.click()}
          className="mt-1 text-xs font-semibold text-teal underline-offset-4 hover:underline disabled:opacity-60"
        >
          o elige un archivo
        </button>
        <p className="mt-3 text-[11px] text-ink/40">
          {native
            ? "JPG, PNG o HEIC · máximo 50 MB"
            : "JPG, PNG o WebP · máximo 50 MB"}
        </p>
      </div>

      <p className="mt-5 flex items-start gap-2 rounded-xl bg-mint/50 px-3.5 py-3 text-xs leading-relaxed text-teal">
        <ShieldIcon className="mt-0.5 h-4 w-4 shrink-0" />
        La imagen se procesa en tu dispositivo. Nada se sube a un servidor.
      </p>

      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={pick}
      />
      <input
        ref={importRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={pick}
      />

      {busy && (
        <p className="mt-4 inline-flex items-center gap-2 text-xs font-medium text-ink/55">
          <LoaderIcon className="h-4 w-4 animate-spin text-teal" />
          Preparando imagen…
        </p>
      )}
    </section>
  );
}
