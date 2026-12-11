import { useState, type MouseEvent } from "react";
import {
  ArrowLeftIcon,
  CheckIcon,
  CropIcon,
  DownloadIcon,
  LoaderIcon,
  RotateIcon,
  ScanIcon,
  SparklesIcon,
} from "../../components/icons";
import { rgbToHex } from "../../vision/enhance";
import {
  BLUE_ONLY_SATURATION,
  COLOR_MODES,
  DEFAULT_FINISH_PARAMS,
  FILTERS,
  type ColorMode,
  type FilterId,
  type FilterParams,
  type FinishParams,
} from "../../vision/types";
import {
  A4_DPI_OPTIONS,
  MARGIN_PRESETS,
  MAX_MARGIN_MM,
  normalizeMargins,
  type A4Layout,
  type A4Margins,
  type A4Settings,
} from "../../vision/paper";

interface FilterStepProps {
  previewUrl: string | null;
  /** Imagen enderezada sin filtro, para comparar. */
  originalUrl: string | null;
  width: number;
  height: number;
  filter: FilterId;
  colorMode: ColorMode;
  params: FilterParams;
  a4: A4Settings;
  /** Hoja A4 calculada para esta imagen, o `null` si A4 está apagado. */
  a4Layout: A4Layout | null;
  refreshing: boolean;
  exporting: "jpg" | "pdf" | null;
  onFilter: (filter: FilterId) => void;
  onColorMode: (mode: ColorMode) => void;
  /** `mergeKey` agrupa los movimientos de un mismo deslizador en un solo paso de deshacer. */
  onParams: (params: FilterParams, mergeKey?: string) => void;
  onPickColor: (relativeX: number, relativeY: number) => void;
  canUndo: boolean;
  onUndo: () => void;
  /** `mergeKey` agrupa varios cambios seguidos de un mismo campo al deshacer. */
  onA4: (settings: A4Settings, mergeKey?: string) => void;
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
  step?: number;
  disabled?: boolean;
  onChange: (value: number) => void;
}

function RangeField({
  label,
  hint,
  value,
  min,
  max,
  step,
  disabled,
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
        step={step}
        value={value}
        disabled={disabled}
        aria-label={label}
        onChange={(event) => onChange(Number(event.target.value))}
        className="mt-2 w-full accent-teal"
      />
    </label>
  );
}

export function FilterStep({
  previewUrl,
  originalUrl,
  width,
  height,
  filter,
  colorMode,
  params,
  a4,
  a4Layout,
  refreshing,
  exporting,
  onFilter,
  onColorMode,
  onParams,
  onPickColor,
  canUndo,
  onUndo,
  onA4,
  onSaveJpg,
  onSavePdf,
  onAdjust,
  onRestart,
}: FilterStepProps) {
  const saving = exporting !== null;
  const [picking, setPicking] = useState(false);
  const [comparing, setComparing] = useState(false);
  const shownUrl = comparing && originalUrl ? originalUrl : previewUrl;
  const enhanced =
    params.contrast !== 0 || params.sharpness !== 0 || params.whiten !== null;

  const handleImageClick = (event: MouseEvent<HTMLImageElement>) => {
    if (!picking) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    setPicking(false);
    onPickColor(Math.min(Math.max(x, 0), 1), Math.min(Math.max(y, 0), 1));
  };

  return (
    <section className="mt-6 grid gap-4 lg:grid-cols-[1.15fr_0.85fr]">
      <div className="relative flex min-h-64 items-center justify-center overflow-hidden rounded-3xl border border-line bg-ink/90 p-3 sm:p-4">
        {shownUrl && a4Layout ? (
          <A4Preview
            layout={a4Layout}
            src={shownUrl}
            alt={
              comparing
                ? "Documento enderezado sin mejoras"
                : "Documento con la perspectiva corregida y el filtro aplicado"
            }
            width={width}
            height={height}
            picking={picking}
            onClick={handleImageClick}
          />
        ) : shownUrl ? (
          <img
            src={shownUrl}
            alt={
              comparing
                ? "Documento enderezado sin mejoras"
                : "Documento con la perspectiva corregida y el filtro aplicado"
            }
            width={width}
            height={height}
            onClick={handleImageClick}
            data-testid="finish-preview"
            className={`max-h-[62vh] w-auto max-w-full rounded-lg object-contain shadow-2xl ${
              picking ? "cursor-crosshair ring-4 ring-amber-300" : ""
            }`}
          />
        ) : (
          <LoaderIcon className="h-8 w-8 animate-spin text-white/70" />
        )}

        <span className="absolute left-3 top-3 rounded-full bg-ink/70 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-widest text-white/70 backdrop-blur">
          {a4Layout
            ? `${a4Layout.pagePx.width} × ${a4Layout.pagePx.height} px · A4 ${
                a4Layout.orientation === "portrait" ? "vertical" : "horizontal"
              } · ${a4Layout.dpi} ppp`
            : `${width} × ${height} px`}
        </span>

        {picking && (
          <span className="absolute inset-x-3 bottom-3 rounded-xl bg-amber-300 px-3 py-2 text-center text-xs font-semibold text-ink shadow-lg">
            Toca el color que quieres volver blanco (por ejemplo, el fondo del
            papel)
          </span>
        )}

        {comparing && (
          <span className="absolute right-3 top-3 rounded-full bg-amber-300 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-widest text-ink">
            Original
          </span>
        )}

        {refreshing && previewUrl && !comparing && (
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
                className={`${option.id === "finish" ? "col-span-2 " : ""}rounded-xl border p-3 text-left transition disabled:cursor-not-allowed disabled:opacity-60 ${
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

        {filter === "finish" && (
          <FinishPanel
            finish={params.finish}
            blackAndWhite={colorMode === "gray"}
            disabled={saving}
            onChange={(finish, mergeKey) =>
              onParams({ ...params, finish }, mergeKey)
            }
          />
        )}

        <A4Panel
          settings={a4}
          layout={a4Layout}
          disabled={saving}
          onChange={onA4}
        />

        <div className="mt-4 rounded-xl border border-line bg-paper/50 px-3.5 py-3">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-widest text-ink/50">
              <SparklesIcon className="h-3.5 w-3.5" />
              Mejorar imagen
            </span>
            <div className="flex gap-1.5">
              <button
                type="button"
                disabled={saving || !canUndo}
                onClick={onUndo}
                className="inline-flex items-center gap-1 rounded-lg border border-line bg-white px-2 py-1 text-[11px] font-semibold text-ink/65 transition hover:border-teal/40 hover:text-teal disabled:opacity-40"
              >
                <ArrowLeftIcon className="h-3 w-3" />
                Deshacer
              </button>
              <button
                type="button"
                disabled={saving || !originalUrl}
                onPointerDown={() => setComparing(true)}
                onPointerUp={() => setComparing(false)}
                onPointerLeave={() => setComparing(false)}
                onKeyDown={(event) => {
                  if (event.key === " " || event.key === "Enter")
                    setComparing(true);
                }}
                onKeyUp={() => setComparing(false)}
                title="Mantén pulsado para ver la foto sin mejoras"
                className="rounded-lg border border-line bg-white px-2 py-1 text-[11px] font-semibold text-ink/65 transition hover:border-teal/40 hover:text-teal disabled:opacity-40"
              >
                Ver original
              </button>
            </div>
          </div>

          <div className="mt-4 space-y-4">
            <RangeField
              label="Contraste"
              hint={
                params.contrast > 0
                  ? `+${params.contrast}`
                  : String(params.contrast)
              }
              value={params.contrast}
              min={-50}
              max={100}
              disabled={saving}
              onChange={(contrast) =>
                onParams({ ...params, contrast }, "contrast")
              }
            />
            <RangeField
              label="Nitidez"
              hint={String(params.sharpness)}
              value={params.sharpness}
              min={0}
              max={100}
              disabled={saving}
              onChange={(sharpness) =>
                onParams({ ...params, sharpness }, "sharpness")
              }
            />

            <div className="border-t border-line pt-3">
              <span className="text-xs font-semibold uppercase tracking-widest text-ink/50">
                Color a blanco
              </span>
              <p className="mt-0.5 text-[11px] leading-relaxed text-ink/45">
                Toca un color de la imagen, por ejemplo el fondo del papel, y se
                volverá blanco. Las letras negras se mantienen.
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setPicking((current) => !current)}
                  aria-pressed={picking}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition disabled:opacity-60 ${
                    picking
                      ? "bg-amber-300 text-ink"
                      : "border border-line bg-white text-ink/70 hover:border-teal/40 hover:text-teal"
                  }`}
                >
                  {picking ? "Cancelar" : "Elegir color"}
                </button>
                {params.whiten && (
                  <>
                    <span
                      className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-2 py-1 text-[11px] font-medium text-ink/60"
                      data-testid="whiten-swatch"
                    >
                      <span
                        className="h-4 w-4 rounded border border-line"
                        style={{ backgroundColor: rgbToHex(params.whiten) }}
                      />
                      {rgbToHex(params.whiten)}
                    </span>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => onParams({ ...params, whiten: null })}
                      className="rounded-lg border border-line bg-white px-2 py-1 text-[11px] font-semibold text-ink/60 transition hover:border-teal/40 hover:text-teal disabled:opacity-60"
                    >
                      Quitar
                    </button>
                  </>
                )}
              </div>
              {params.whiten && (
                <div className="mt-3">
                  <RangeField
                    label="Alcance"
                    hint={String(params.whitenTolerance)}
                    value={params.whitenTolerance}
                    min={5}
                    max={120}
                    disabled={saving}
                    onChange={(whitenTolerance) =>
                      onParams(
                        { ...params, whitenTolerance },
                        "whitenTolerance",
                      )
                    }
                  />
                </div>
              )}
            </div>

            {enhanced && (
              <button
                type="button"
                disabled={saving}
                onClick={() =>
                  onParams({
                    ...params,
                    contrast: 0,
                    sharpness: 0,
                    whiten: null,
                  })
                }
                className="w-full rounded-lg border border-line bg-white px-3 py-1.5 text-[11px] font-semibold text-ink/60 transition hover:border-teal/40 hover:text-teal disabled:opacity-60"
              >
                Quitar todas las mejoras
              </button>
            )}
          </div>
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
              onChange={(blackPoint) =>
                onParams({ ...params, blackPoint }, "blackPoint")
              }
            />
            <RangeField
              label="Luces"
              hint={String(params.whitePoint)}
              value={params.whitePoint}
              min={180}
              max={255}
              onChange={(whitePoint) =>
                onParams({ ...params, whitePoint }, "whitePoint")
              }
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
              Volver a ajustar puntos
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

interface FinishPanelProps {
  finish: FinishParams;
  blackAndWhite: boolean;
  disabled: boolean;
  onChange: (finish: FinishParams, mergeKey?: string) => void;
}

/** Ajustes del «Acabado documento». */
function FinishPanel({
  finish,
  blackAndWhite,
  disabled,
  onChange,
}: FinishPanelProps) {
  const isDefault =
    JSON.stringify(finish) === JSON.stringify(DEFAULT_FINISH_PARAMS);
  const set = (patch: Partial<FinishParams>, mergeKey?: string) =>
    onChange({ ...finish, ...patch }, mergeKey);

  return (
    <div
      className="mt-4 rounded-xl border border-line bg-paper/50 px-3.5 py-3"
      data-testid="finish-panel"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-widest text-ink/50">
          Acabado documento
        </span>
        <button
          type="button"
          disabled={disabled || isDefault}
          onClick={() => onChange(DEFAULT_FINISH_PARAMS)}
          className="rounded-lg border border-line bg-white px-2 py-1 text-[11px] font-semibold text-ink/65 transition hover:border-teal/40 hover:text-teal disabled:opacity-40"
        >
          Valores por defecto
        </button>
      </div>
      <p className="mt-1 text-[11px] leading-relaxed text-ink/45">
        {blackAndWhite
          ? "Blanco y negro puro: cada punto queda blanco o negro según su zona."
          : "El papel queda blanco aunque la foto tenga sombras. Mueve los ajustes si hace falta."}
      </p>

      <div className="mt-4 space-y-4">
        <RangeField
          label="Punto negro"
          hint={`${finish.blackPoint} · más alto, texto más negro`}
          value={finish.blackPoint}
          min={0}
          max={160}
          disabled={disabled}
          onChange={(blackPoint) => set({ blackPoint }, "finish.blackPoint")}
        />
        <RangeField
          label="Punto blanco"
          hint={`${finish.whitePoint} · más bajo, fondo más limpio`}
          value={finish.whitePoint}
          min={150}
          max={255}
          disabled={disabled}
          onChange={(whitePoint) => set({ whitePoint }, "finish.whitePoint")}
        />
        <RangeField
          label="Gamma"
          hint={`${finish.gamma.toFixed(2)} · más alto, trazos finos más oscuros`}
          value={finish.gamma}
          min={0.5}
          max={2.5}
          step={0.05}
          disabled={disabled}
          onChange={(gamma) => set({ gamma }, "finish.gamma")}
        />
        {!blackAndWhite && (
          <>
            <RangeField
              label="Saturación"
              hint={`${finish.saturation.toFixed(2)} · más alto, ${
                finish.blueOnly ? "azul" : "color"
              } más intenso`}
              value={finish.saturation}
              min={1}
              max={2}
              step={0.05}
              disabled={disabled}
              onChange={(saturation) =>
                set({ saturation }, "finish.saturation")
              }
            />
            <label className="flex items-start gap-3">
              <input
                type="checkbox"
                checked={finish.blueOnly}
                disabled={disabled}
                onChange={(event) =>
                  set({
                    blueOnly: event.target.checked,
                    saturation: event.target.checked
                      ? BLUE_ONLY_SATURATION
                      : DEFAULT_FINISH_PARAMS.saturation,
                  })
                }
                className="mt-0.5 h-4 w-4 shrink-0 accent-teal"
              />
              <span>
                <span className="block text-xs font-semibold text-ink/75">
                  Reforzar solo el azul
                </span>
                <span className="mt-0.5 block text-[11px] leading-relaxed text-ink/45">
                  Aviva los sellos y la tinta azul sin tocar los demás colores.
                </span>
              </span>
            </label>
            <RangeField
              label="Nitidez del acabado"
              hint={`${(1 + finish.sharpen).toFixed(2)} / −${finish.sharpen.toFixed(2)}`}
              value={finish.sharpen}
              min={0}
              max={1}
              step={0.05}
              disabled={disabled}
              onChange={(sharpen) => set({ sharpen }, "finish.sharpen")}
            />
          </>
        )}
      </div>
    </div>
  );
}

interface A4PreviewProps {
  layout: A4Layout;
  src: string;
  alt: string;
  width: number;
  height: number;
  picking: boolean;
  onClick: (event: MouseEvent<HTMLImageElement>) => void;
}

/** Vista previa de la hoja A4 con los márgenes marcados con línea discontinua. */
function A4Preview({
  layout,
  src,
  alt,
  width,
  height,
  picking,
  onClick,
}: A4PreviewProps) {
  const { pagePx, area, image } = layout;
  const pct = (value: number, total: number) => `${(value / total) * 100}%`;
  const ratio = pagePx.width / pagePx.height;

  return (
    <div
      data-testid="a4-page"
      data-orientation={layout.orientation}
      className="relative bg-white shadow-2xl"
      style={{
        width: `min(100%, calc(62vh * ${ratio}))`,
        aspectRatio: `${pagePx.width} / ${pagePx.height}`,
      }}
    >
      <div
        className="absolute overflow-hidden"
        style={{
          left: pct(area.x, pagePx.width),
          top: pct(area.y, pagePx.height),
          width: pct(area.width, pagePx.width),
          height: pct(area.height, pagePx.height),
        }}
      >
        <img
          src={src}
          alt={alt}
          width={width}
          height={height}
          onClick={onClick}
          data-testid="finish-preview"
          className={`absolute max-w-none ${
            picking ? "cursor-crosshair ring-4 ring-amber-300" : ""
          }`}
          style={{
            left: pct(image.x - area.x, area.width),
            top: pct(image.y - area.y, area.height),
            width: pct(image.width, area.width),
            height: pct(image.height, area.height),
          }}
        />
      </div>
      <div
        data-testid="a4-margins"
        aria-hidden="true"
        className="pointer-events-none absolute border border-dashed border-teal/70"
        style={{
          left: pct(area.x, pagePx.width),
          top: pct(area.y, pagePx.height),
          width: pct(area.width, pagePx.width),
          height: pct(area.height, pagePx.height),
        }}
      />
    </div>
  );
}

interface A4PanelProps {
  settings: A4Settings;
  layout: A4Layout | null;
  disabled: boolean;
  onChange: (settings: A4Settings, mergeKey?: string) => void;
}

const MARGIN_FIELDS: { key: keyof A4Margins; label: string }[] = [
  { key: "top", label: "Superior" },
  { key: "bottom", label: "Inferior" },
  { key: "left", label: "Izquierdo" },
  { key: "right", label: "Derecho" },
];

const ORIENTATIONS = [
  { id: "auto", label: "Automática" },
  { id: "portrait", label: "Vertical" },
  { id: "landscape", label: "Horizontal" },
] as const;

const FIT_MODES = [
  { id: "fit", label: "Fondo blanco", hint: "Se ve toda la hoja" },
  { id: "crop", label: "Llenar y recortar", hint: "Sin franjas blancas" },
] as const;

function ChoiceRow<T extends string | number>({
  label,
  options,
  value,
  disabled,
  onSelect,
}: {
  label: string;
  options: readonly { id: T; label: string }[];
  value: T;
  disabled: boolean;
  onSelect: (id: T) => void;
}) {
  return (
    <div role="group" aria-label={label}>
      <span className="text-[11px] font-semibold text-ink/55">{label}</span>
      <div
        className="mt-1 grid gap-1.5"
        style={{
          gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))`,
        }}
      >
        {options.map((option) => {
          const active = option.id === value;
          return (
            <button
              key={String(option.id)}
              type="button"
              disabled={disabled}
              onClick={() => onSelect(option.id)}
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
    </div>
  );
}

/** Encuadre en hoja A4: márgenes, orientación, ajuste y resolución. */
function A4Panel({ settings, layout, disabled, onChange }: A4PanelProps) {
  const set = (patch: Partial<A4Settings>, mergeKey?: string) =>
    onChange({ ...settings, ...patch }, mergeKey);
  const { margins, equalMargins } = settings;
  const activePreset = MARGIN_PRESETS.find(
    (preset) =>
      equalMargins &&
      margins.top === preset.mm &&
      margins.bottom === preset.mm &&
      margins.left === preset.mm &&
      margins.right === preset.mm,
  );

  const setMargin = (key: keyof A4Margins, value: number) => {
    const next = equalMargins
      ? { top: value, bottom: value, left: value, right: value }
      : { ...margins, [key]: value };
    set(
      { margins: normalizeMargins(next, equalMargins) },
      `a4.margin.${equalMargins ? "all" : key}`,
    );
  };

  return (
    <div
      className="mt-4 rounded-xl border border-line bg-paper/50 px-3.5 py-3"
      data-testid="a4-panel"
    >
      <label className="flex items-start gap-3">
        <input
          type="checkbox"
          checked={settings.enabled}
          disabled={disabled}
          onChange={(event) => set({ enabled: event.target.checked })}
          className="mt-0.5 h-4 w-4 shrink-0 accent-teal"
        />
        <span>
          <span className="block text-xs font-semibold text-ink/75">
            Encuadrar en hoja A4
          </span>
          <span className="mt-0.5 block text-[11px] leading-relaxed text-ink/45">
            {layout
              ? `Hoja de ${layout.pageMm.width} × ${layout.pageMm.height} mm. El JPG y el PDF salen en ese tamaño.`
              : "Coloca el documento en una hoja de 210 × 297 mm con los márgenes que elijas."}
          </span>
        </span>
      </label>

      {settings.enabled && (
        <div className="mt-3 space-y-3 border-t border-line pt-3">
          <div role="group" aria-label="Márgenes">
            <span className="text-[11px] font-semibold text-ink/55">
              Márgenes
            </span>
            <div className="mt-1 grid grid-cols-3 gap-1.5">
              {MARGIN_PRESETS.map((preset) => {
                const active = activePreset?.id === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={disabled}
                    aria-pressed={active}
                    onClick={() =>
                      set({
                        equalMargins: true,
                        margins: {
                          top: preset.mm,
                          bottom: preset.mm,
                          left: preset.mm,
                          right: preset.mm,
                        },
                      })
                    }
                    className={`rounded-lg px-1.5 py-1.5 text-[11px] font-semibold transition disabled:opacity-60 ${
                      active
                        ? "bg-teal text-white"
                        : "border border-line bg-white text-ink/55 hover:border-teal/40 hover:text-teal"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={equalMargins}
              disabled={disabled}
              onChange={(event) =>
                set({
                  equalMargins: event.target.checked,
                  margins: normalizeMargins(margins, event.target.checked),
                })
              }
              className="h-4 w-4 shrink-0 accent-teal"
            />
            <span className="text-[11px] font-semibold text-ink/65">
              Márgenes iguales
            </span>
          </label>

          <div
            className={`grid gap-2 ${equalMargins ? "grid-cols-1" : "grid-cols-2"}`}
          >
            {(equalMargins
              ? [{ key: "top" as const, label: "Margen" }]
              : MARGIN_FIELDS
            ).map((field) => (
              <label key={field.key} className="block">
                <span className="text-[11px] font-medium text-ink/55">
                  {field.label} (mm)
                </span>
                <input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  max={MAX_MARGIN_MM}
                  step={1}
                  value={margins[field.key]}
                  disabled={disabled}
                  aria-label={`${field.label} en milímetros`}
                  onChange={(event) => {
                    if (event.target.value === "") return;
                    setMargin(field.key, Number(event.target.value));
                  }}
                  className="mt-0.5 w-full rounded-lg border border-line bg-white px-2 py-1.5 text-xs font-semibold text-ink/75 focus:border-teal focus:outline-none disabled:opacity-60"
                />
              </label>
            ))}
          </div>

          <ChoiceRow
            label="Orientación"
            options={ORIENTATIONS}
            value={settings.orientation}
            disabled={disabled}
            onSelect={(orientation) => set({ orientation })}
          />

          <div>
            <ChoiceRow
              label="Ajuste"
              options={FIT_MODES}
              value={settings.mode}
              disabled={disabled}
              onSelect={(mode) => set({ mode })}
            />
            <p className="mt-1 text-[11px] leading-relaxed text-ink/45">
              {FIT_MODES.find((mode) => mode.id === settings.mode)?.hint}. La
              imagen nunca se estira.
            </p>
          </div>

          <ChoiceRow
            label="Resolución"
            options={A4_DPI_OPTIONS.map((dpi) => ({
              id: dpi,
              label: `${dpi} ppp`,
            }))}
            value={settings.dpi}
            disabled={disabled}
            onSelect={(dpi) => set({ dpi })}
          />
        </div>
      )}
    </div>
  );
}
