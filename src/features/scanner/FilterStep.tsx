import {
  CheckIcon,
  CropIcon,
  DownloadIcon,
  LoaderIcon,
  RotateIcon,
  ScanIcon,
} from "../../components/icons";
import {
  COLOR_MODES,
  FILTERS,
  type ColorMode,
  type FilterId,
  type FilterParams,
} from "../../vision/types";
import type { A4Mode } from "../../vision/paper";

interface FilterStepProps {
  previewUrl: string | null;
  width: number;
  height: number;
  filter: FilterId;
  colorMode: ColorMode;
  params: FilterParams;
  a4: boolean;
  a4Mode: A4Mode;
  refreshing: boolean;
  exporting: "jpg" | "pdf" | null;
  onFilter: (filter: FilterId) => void;
  onColorMode: (mode: ColorMode) => void;
  onParams: (params: FilterParams) => void;
  onA4: (value: boolean) => void;
  onA4Mode: (mode: A4Mode) => void;
  onSaveJpg: () => void;
  onSavePdf: () => void;
  onAdjust: () => void;
  onRestart: () => void;
}

interface RangeFieldProps {
  label: string;
  hint: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}

function RangeField({
  label,
  hint,
  value,
  min,
  max,
  onChange,
}: RangeFieldProps) {
  return (
    <label className="block">
      <span className="flex items-baseline justify-between gap-3">
        <span className="text-xs font-semibold uppercase tracking-widest text-ink/50">
          {label}
        </span>
        <span className="text-xs font-medium text-ink/40">{hint}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="mt-2 w-full accent-teal"
      />
    </label>
  );
}

export function FilterStep({
  previewUrl,
  width,
  height,
  filter,
  colorMode,
  params,
  a4,
  a4Mode,
  refreshing,
  exporting,
  onFilter,
  onColorMode,
  onParams,
  onA4,
  onA4Mode,
  onSaveJpg,
  onSavePdf,
  onAdjust,
  onRestart,
}: FilterStepProps) {
  const saving = exporting !== null;

  return (
    <section className="mt-6 grid gap-4 lg:grid-cols-[1.15fr_0.85fr]">
      <div className="relative flex min-h-64 items-center justify-center overflow-hidden rounded-3xl border border-line bg-ink/90 p-3 sm:p-4">
        {previewUrl ? (
          <img
            src={previewUrl}
            alt="Documento con la perspectiva corregida y el filtro aplicado"
            width={width}
            height={height}
            className="max-h-[62vh] w-auto max-w-full rounded-lg object-contain shadow-2xl"
          />
        ) : (
          <LoaderIcon className="h-8 w-8 animate-spin text-white/70" />
        )}

        <span className="absolute left-3 top-3 rounded-full bg-ink/70 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-widest text-white/70 backdrop-blur">
          {a4 ? "2480 × 3508 px · A4" : `${width} × ${height} px`}
        </span>

        {refreshing && previewUrl && (
          <span className="absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-ink/70 px-2.5 py-1 text-[10px] font-semibold text-white/80 backdrop-blur">
            <LoaderIcon className="h-3 w-3 animate-spin" />
            Aplicando
          </span>
        )}
      </div>

      <div className="flex flex-col rounded-3xl border border-line bg-white/75 p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold">Acabado</h2>
            <p className="mt-0.5 text-xs text-ink/50">
              Elige cómo se verá el documento.
            </p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-mint/70 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-widest text-teal">
            <CheckIcon className="h-3 w-3" />
            Plano
          </span>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2">
          {FILTERS.map((option) => {
            const active = option.id === filter;
            return (
              <button
                key={option.id}
                type="button"
                disabled={saving}
                onClick={() => onFilter(option.id)}
                aria-pressed={active}
                className={`rounded-xl border p-3 text-left transition disabled:cursor-not-allowed disabled:opacity-60 ${
                  active
                    ? "border-teal bg-teal text-white shadow-[0_12px_25px_-18px_rgba(15,118,110,0.9)]"
                    : "border-line bg-paper/60 hover:border-teal/40 hover:bg-white"
                }`}
              >
                <span className="block text-sm font-semibold">
                  {option.label}
                </span>
                <span
                  className={`mt-0.5 block text-[11px] leading-snug ${
                    active ? "text-white/70" : "text-ink/45"
                  }`}
                >
                  {option.description}
                </span>
              </button>
            );
          })}
        </div>

        <div className="mt-4 flex items-center justify-between gap-3 border-t border-line pt-4">
          <span className="text-xs font-semibold uppercase tracking-widest text-ink/50">
            Tono
          </span>
          <div className="inline-flex rounded-xl border border-line bg-paper/70 p-1">
            {COLOR_MODES.map((mode) => {
              const active = mode.id === colorMode;
              return (
                <button
                  key={mode.id}
                  type="button"
                  disabled={saving}
                  onClick={() => onColorMode(mode.id)}
                  aria-pressed={active}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition disabled:opacity-60 ${
                    active
                      ? "bg-white text-teal shadow-sm ring-1 ring-line"
                      : "text-ink/50 hover:text-ink"
                  }`}
                >
                  {mode.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-4 rounded-xl border border-line bg-paper/50 px-3.5 py-3">
          <label className="flex items-start gap-3">
            <input
              type="checkbox"
              checked={a4}
              disabled={saving}
              onChange={(event) => onA4(event.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-teal"
            />
            <span>
              <span className="block text-xs font-semibold text-ink/75">
                Ajustar a A4
              </span>
              <span className="mt-0.5 block text-[11px] leading-relaxed text-ink/45">
                2480 × 3508 px a 300 ppp, sin estirar la imagen.
              </span>
            </span>
          </label>

          {a4 && (
            <div className="mt-3 grid grid-cols-2 gap-2 border-t border-line pt-3">
              {(
                [
                  { id: "fit", label: "Márgenes blancos" },
                  { id: "crop", label: "Recortar bordes" },
                ] as const
              ).map((option) => {
                const active = option.id === a4Mode;
                return (
                  <button
                    key={option.id}
                    type="button"
                    disabled={saving}
                    onClick={() => onA4Mode(option.id)}
                    aria-pressed={active}
                    className={`rounded-lg px-2 py-1.5 text-[11px] font-semibold transition disabled:opacity-60 ${
                      active
                        ? "bg-teal text-white"
                        : "border border-line bg-white text-ink/55 hover:border-teal/40 hover:text-teal"
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <details className="mt-4 rounded-xl border border-line bg-paper/50 px-3.5 py-3">
          <summary className="cursor-pointer text-xs font-semibold uppercase tracking-widest text-ink/50">
            Ajustes finos
          </summary>
          <div className="mt-4 space-y-4">
            <RangeField
              label="Sombras"
              hint={String(params.blackPoint)}
              value={params.blackPoint}
              min={0}
              max={80}
              onChange={(blackPoint) => onParams({ ...params, blackPoint })}
            />
            <RangeField
              label="Luces"
              hint={String(params.whitePoint)}
              value={params.whitePoint}
              min={180}
              max={255}
              onChange={(whitePoint) => onParams({ ...params, whitePoint })}
            />
          </div>
        </details>

        <div className="mt-auto space-y-2 pt-5">
          <div className="grid gap-2 sm:grid-cols-2">
            <button
              type="button"
              disabled={saving || refreshing}
              onClick={onSavePdf}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-teal px-4 py-3 text-sm font-semibold text-white shadow-[0_18px_35px_-24px_rgba(15,118,110,1)] transition hover:bg-teal/90 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {exporting === "pdf" ? (
                <LoaderIcon className="h-4 w-4 animate-spin" />
              ) : (
                <ScanIcon className="h-4 w-4" />
              )}
              {exporting === "pdf" ? "Generando PDF…" : "Guardar PDF"}
            </button>
            <button
              type="button"
              disabled={saving || refreshing}
              onClick={onSaveJpg}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-line bg-white px-4 py-3 text-sm font-semibold text-ink/70 transition hover:border-teal/40 hover:text-teal disabled:cursor-not-allowed disabled:opacity-60"
            >
              {exporting === "jpg" ? (
                <LoaderIcon className="h-4 w-4 animate-spin" />
              ) : (
                <DownloadIcon className="h-4 w-4" />
              )}
              {exporting === "jpg" ? "Generando JPG…" : "Guardar JPG"}
            </button>
          </div>
          <p className="text-center text-[11px] leading-relaxed text-ink/40">
            El PDF se genera al instante, sin OCR.
          </p>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={onAdjust}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-line bg-white px-3 py-2.5 text-xs font-semibold text-ink/70 transition hover:border-teal/40 hover:text-teal disabled:opacity-60"
            >
              <CropIcon className="h-4 w-4" />
              Esquinas
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={onRestart}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-line bg-white px-3 py-2.5 text-xs font-semibold text-ink/70 transition hover:border-teal/40 hover:text-teal disabled:opacity-60"
            >
              <RotateIcon className="h-4 w-4" />
              Nuevo escaneo
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
