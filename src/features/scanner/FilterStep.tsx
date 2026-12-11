import { useState, type MouseEvent, type ReactNode } from "react";
import {
  AutoOrientIcon,
  CompareIcon,
  CropIcon,
  DownloadIcon,
  FileTextIcon,
  LandscapeIcon,
  LoaderIcon,
  PageIcon,
  PipetteIcon,
  PortraitIcon,
  RotateIcon,
  SlidersIcon,
  SparklesIcon,
  UndoIcon,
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
  type A4Mode,
  type A4Settings,
} from "../../vision/paper";
import {
  EditorShell,
  FieldLabel,
  Help,
  IconButton,
  Segmented,
  SmallButton,
} from "./EditorUi";
import { ZoomCanvas } from "./ZoomCanvas";

interface FilterStepProps {
  /** Título, pasos y salida del editor. */
  title: string;
  steps: string[];
  stepIndex: number;
  onExit: () => void;
  notice?: ReactNode;
  /** Panel de texto (OCR) que se muestra en su propia sección. */
  ocrPanel: ReactNode;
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

/** Deslizador limpio con su valor a la derecha. */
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
  const fill = ((value - min) / (max - min)) * 100;
  return (
    <label className="block">
      <FieldLabel value={hint}>{label}</FieldLabel>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-label={label}
        onChange={(event) => onChange(Number(event.target.value))}
        className="slider mt-1"
        style={{ "--fill": `${fill}%` } as React.CSSProperties}
      />
    </label>
  );
}

export function FilterStep({
  title,
  steps,
  stepIndex,
  onExit,
  notice,
  ocrPanel,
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
  const alt = comparing
    ? "Documento enderezado sin mejoras"
    : "Documento con la perspectiva corregida y el filtro aplicado";
  const aspect = a4Layout
    ? a4Layout.pagePx.width / a4Layout.pagePx.height
    : width / height;
  const activeFilter = FILTERS.find((option) => option.id === filter);

  const handleImageClick = (event: MouseEvent<HTMLImageElement>) => {
    if (!picking) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    setPicking(false);
    onPickColor(Math.min(Math.max(x, 0), 1), Math.min(Math.max(y, 0), 1));
  };

  const canvasTools = (
    <>
      <IconButton
        label="Deshacer"
        tooltip="Deshacer el último cambio"
        dark
        disabled={saving || !canUndo}
        onClick={onUndo}
      >
        <UndoIcon className="h-[18px] w-[18px]" />
      </IconButton>
      <IconButton
        label="Ver original"
        tooltip="Mantén pulsado para ver la foto sin mejoras"
        dark
        pressed={comparing}
        disabled={saving || !originalUrl}
        onPointerDown={() => setComparing(true)}
        onPointerUp={() => setComparing(false)}
        onPointerLeave={() => setComparing(false)}
        onKeyDown={(event) => {
          if (event.key === " " || event.key === "Enter") setComparing(true);
        }}
        onKeyUp={() => setComparing(false)}
      >
        <CompareIcon className="h-[18px] w-[18px]" />
      </IconButton>
    </>
  );

  const sizeLabel = a4Layout
    ? `${a4Layout.pagePx.width} × ${a4Layout.pagePx.height} px · A4 ${
        a4Layout.orientation === "portrait" ? "vertical" : "horizontal"
      } · ${a4Layout.dpi} ppp`
    : `${width} × ${height} px`;

  const overlay = (
    <>
      {comparing && (
        <span className="pointer-events-none absolute right-3 top-3 rounded-full bg-amber-300 px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-wider text-ink">
          Original
        </span>
      )}

      {refreshing && previewUrl && !comparing && (
        <span className="pointer-events-none absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-black/45 px-2.5 py-1 text-[10.5px] font-semibold text-white/80 backdrop-blur">
          <LoaderIcon className="h-3 w-3 animate-spin" />
          Aplicando
        </span>
      )}

      {picking && (
        <span className="pointer-events-none absolute inset-x-3 top-12 mx-auto max-w-sm rounded-xl bg-amber-300 px-3 py-2 text-center text-xs font-semibold text-ink shadow-lg">
          Toca el color que quieres volver blanco (por ejemplo, el fondo del
          papel)
        </span>
      )}
    </>
  );

  const canvas = (
    <ZoomCanvas
      aspect={aspect}
      label="Vista previa del acabado"
      tools={canvasTools}
      overlay={overlay}
      info={sizeLabel}
      padding={24}
    >
      {() =>
        shownUrl && a4Layout ? (
          <A4Preview
            layout={a4Layout}
            src={shownUrl}
            alt={alt}
            width={width}
            height={height}
            picking={picking}
            onClick={handleImageClick}
          />
        ) : shownUrl ? (
          <img
            src={shownUrl}
            alt={alt}
            width={width}
            height={height}
            draggable={false}
            onClick={handleImageClick}
            data-testid="finish-preview"
            className={`h-full w-full rounded-[3px] object-fill shadow-[0_24px_60px_-18px_rgba(0,0,0,0.85)] ${
              picking ? "cursor-crosshair ring-4 ring-amber-300" : ""
            }`}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center">
            <LoaderIcon className="h-8 w-8 animate-spin text-white/70" />
          </div>
        )
      }
    </ZoomCanvas>
  );

  const actions = (
    <>
      <IconButton
        label="Volver a ajustar puntos"
        side="bottom"
        disabled={saving}
        onClick={onAdjust}
      >
        <CropIcon className="h-[18px] w-[18px]" />
      </IconButton>
      <IconButton
        label="Nuevo escaneo"
        side="bottom"
        disabled={saving}
        onClick={onRestart}
      >
        <RotateIcon className="h-[18px] w-[18px]" />
      </IconButton>
      <span className="mx-0.5 h-6 w-px bg-line" aria-hidden="true" />
      <button
        type="button"
        disabled={saving || refreshing}
        onClick={onSaveJpg}
        className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-line bg-white px-2.5 text-[13px] font-semibold text-ink/75 transition hover:border-teal/40 hover:text-teal disabled:cursor-not-allowed disabled:opacity-50 sm:px-3"
      >
        {exporting === "jpg" ? (
          <LoaderIcon className="h-4 w-4 animate-spin" />
        ) : (
          <DownloadIcon className="h-4 w-4" />
        )}
        {exporting === "jpg" ? (
          <span>
            <span className="max-sm:sr-only">Generando </span>JPG…
          </span>
        ) : (
          <span>
            <span className="max-sm:sr-only">Guardar </span>JPG
          </span>
        )}
      </button>
      <button
        type="button"
        disabled={saving || refreshing}
        onClick={onSavePdf}
        className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-teal px-2.5 text-[13px] font-semibold text-white shadow-[0_10px_24px_-12px_rgba(15,118,110,0.9)] transition hover:bg-teal/90 disabled:cursor-not-allowed disabled:opacity-50 sm:px-3.5"
      >
        {exporting === "pdf" ? (
          <LoaderIcon className="h-4 w-4 animate-spin" />
        ) : (
          <FileTextIcon className="h-4 w-4" />
        )}
        {exporting === "pdf" ? (
          <span>
            <span className="max-sm:sr-only">Generando </span>PDF…
          </span>
        ) : (
          <span>
            <span className="max-sm:sr-only">Guardar </span>PDF
          </span>
        )}
      </button>
    </>
  );

  const finishSection = (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2">
        {FILTERS.map((option) => {
          const active = option.id === filter;
          return (
            <button
              key={option.id}
              type="button"
              disabled={saving}
              onClick={() => onFilter(option.id)}
              aria-pressed={active}
              className={`group rounded-xl border p-3 text-left transition duration-150 disabled:cursor-not-allowed disabled:opacity-60 ${
                active
                  ? "border-teal bg-teal/[0.06] ring-1 ring-teal"
                  : "border-line bg-white hover:border-teal/40"
              }`}
            >
              <span className="flex items-center gap-2">
                <FilterSwatch id={option.id} />
                <span
                  className={`text-[13px] font-semibold ${active ? "text-teal" : "text-ink/85"}`}
                >
                  {option.label}
                </span>
              </span>
              <span className="mt-1.5 block text-[11px] leading-snug text-ink/50">
                {option.description}
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex items-center justify-between gap-3">
        <FieldLabel>Tono</FieldLabel>
        <div className="w-40">
          <Segmented
            label="Tono"
            options={COLOR_MODES}
            value={colorMode}
            disabled={saving}
            onSelect={onColorMode}
          />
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
    </div>
  );

  const enhanceSection = (
    <div className="space-y-4">
      <RangeField
        label="Contraste"
        hint={
          params.contrast > 0 ? `+${params.contrast}` : String(params.contrast)
        }
        value={params.contrast}
        min={-50}
        max={100}
        disabled={saving}
        onChange={(contrast) => onParams({ ...params, contrast }, "contrast")}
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

      <div className="border-t border-line/70 pt-4">
        <FieldLabel>Color a blanco</FieldLabel>
        <Help>
          Toca un color de la imagen, por ejemplo el fondo del papel, y se
          volverá blanco. Las letras negras se mantienen.
        </Help>
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => setPicking((current) => !current)}
            aria-pressed={picking}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-semibold transition disabled:opacity-60 ${
              picking
                ? "bg-amber-300 text-ink"
                : "border border-line bg-white text-ink/70 hover:border-teal/40 hover:text-teal"
            }`}
          >
            <PipetteIcon className="h-3.5 w-3.5" />
            {picking ? "Cancelar" : "Elegir color"}
          </button>
          {params.whiten && (
            <>
              <span
                className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-2 py-1 text-[11px] font-medium tabular-nums text-ink/60"
                data-testid="whiten-swatch"
              >
                <span
                  className="h-4 w-4 rounded border border-line"
                  style={{ backgroundColor: rgbToHex(params.whiten) }}
                />
                {rgbToHex(params.whiten)}
              </span>
              <SmallButton
                disabled={saving}
                onClick={() => onParams({ ...params, whiten: null })}
              >
                Quitar
              </SmallButton>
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
                onParams({ ...params, whitenTolerance }, "whitenTolerance")
              }
            />
          </div>
        )}
      </div>

      {enhanced && (
        <SmallButton
          className="w-full justify-center"
          disabled={saving}
          onClick={() =>
            onParams({ ...params, contrast: 0, sharpness: 0, whiten: null })
          }
        >
          Quitar todas las mejoras
        </SmallButton>
      )}
    </div>
  );

  return (
    <EditorShell
      title={title}
      steps={steps}
      stepIndex={stepIndex}
      onBack={onExit}
      notice={notice}
      actions={actions}
      canvas={canvas}
      sections={[
        {
          id: "acabado",
          title: "Acabado",
          icon: <SparklesIcon className="h-[18px] w-[18px]" />,
          badge: activeFilter?.label,
          content: finishSection,
        },
        {
          id: "mejoras",
          title: "Mejoras",
          icon: <SlidersIcon className="h-[18px] w-[18px]" />,
          badge: enhanced ? "Con cambios" : undefined,
          content: enhanceSection,
        },
        {
          id: "a4",
          title: "Hoja A4",
          icon: <PageIcon className="h-[18px] w-[18px]" />,
          badge: a4.enabled ? "Activa" : "Apagada",
          content: (
            <A4Panel
              settings={a4}
              layout={a4Layout}
              disabled={saving}
              onChange={onA4}
            />
          ),
        },
        {
          id: "texto",
          title: "Texto y PDF",
          icon: <FileTextIcon className="h-[18px] w-[18px]" />,
          content: (
            <div className="space-y-3">
              <Help>
                «Guardar PDF», arriba, genera el PDF al instante, sin OCR.
              </Help>
              {ocrPanel}
            </div>
          ),
        },
      ]}
    />
  );
}

/** Muestra pequeña del estilo de cada acabado. */
function FilterSwatch({ id }: { id: FilterId }) {
  return (
    <span
      aria-hidden="true"
      className={`relative inline-block h-6 w-5 shrink-0 overflow-hidden rounded-[4px] ring-1 ring-ink/10 ${
        id === "finish"
          ? "bg-white"
          : "bg-gradient-to-br from-[#e9dfc8] via-[#d9cdb3] to-[#a89c84]"
      }`}
    >
      <span className="absolute inset-x-1 top-1.5 h-[2px] rounded bg-ink/70" />
      <span className="absolute inset-x-1 top-[11px] h-[2px] rounded bg-ink/60" />
      <span className="absolute left-1 right-2 top-4 h-[2px] rounded bg-ink/60" />
      {id === "finish" && (
        <span className="absolute bottom-0.5 right-0.5 h-2 w-2 rounded-full border border-blue-600" />
      )}
    </span>
  );
}

interface FinishPanelProps {
  finish: FinishParams;
  blackAndWhite: boolean;
  disabled: boolean;
  onChange: (finish: FinishParams, mergeKey?: string) => void;
}

/** Ajustes del acabado «Documento». */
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
      className="space-y-4 border-t border-line/70 pt-4"
      data-testid="finish-panel"
    >
      <div className="flex items-start justify-between gap-3">
        <p className="text-[11.5px] leading-relaxed text-ink/50">
          {blackAndWhite
            ? "Blanco y negro puro: cada punto queda blanco o negro según su zona."
            : "El papel queda blanco aunque la foto tenga sombras. Mueve los ajustes si hace falta."}
        </p>
        <SmallButton
          className="shrink-0"
          disabled={disabled || isDefault}
          onClick={() => onChange(DEFAULT_FINISH_PARAMS)}
        >
          Valores por defecto
        </SmallButton>
      </div>

      <RangeField
        label="Punto negro"
        hint={`${finish.blackPoint} · texto más negro →`}
        value={finish.blackPoint}
        min={0}
        max={160}
        disabled={disabled}
        onChange={(blackPoint) => set({ blackPoint }, "finish.blackPoint")}
      />
      <RangeField
        label="Punto blanco"
        hint={`${finish.whitePoint} · ← fondo más limpio`}
        value={finish.whitePoint}
        min={150}
        max={255}
        disabled={disabled}
        onChange={(whitePoint) => set({ whitePoint }, "finish.whitePoint")}
      />
      <RangeField
        label="Gamma"
        hint={`${finish.gamma.toFixed(2)} · trazos finos más oscuros →`}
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
            hint={`${finish.saturation.toFixed(2)} · ${
              finish.blueOnly ? "azul" : "color"
            } más intenso →`}
            value={finish.saturation}
            min={1}
            max={2}
            step={0.05}
            disabled={disabled}
            onChange={(saturation) => set({ saturation }, "finish.saturation")}
          />
          <label className="flex items-start gap-3 rounded-xl bg-ink/[0.035] p-3">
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
              <span className="block text-[12px] font-semibold text-ink/80">
                Reforzar solo el azul
              </span>
              <span className="mt-0.5 block text-[11px] leading-relaxed text-ink/50">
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

/**
 * Vista previa de la hoja A4 con los márgenes marcados con línea discontinua.
 * Ocupa todo su contenedor, que ya tiene la forma de la hoja.
 */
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

  return (
    <div
      data-testid="a4-page"
      data-orientation={layout.orientation}
      className="relative h-full w-full bg-white shadow-[0_24px_60px_-18px_rgba(0,0,0,0.85)]"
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
          draggable={false}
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
  {
    id: "auto",
    label: "Automática",
    tooltip: "Automática: según la forma del documento",
    icon: <AutoOrientIcon className="h-[18px] w-[18px]" />,
  },
  {
    id: "portrait",
    label: "Vertical",
    tooltip: "Hoja vertical",
    icon: <PortraitIcon className="h-[18px] w-[18px]" />,
  },
  {
    id: "landscape",
    label: "Horizontal",
    tooltip: "Hoja horizontal",
    icon: <LandscapeIcon className="h-[18px] w-[18px]" />,
  },
] as const;

const FIT_MODES: { id: A4Mode; label: string; hint: string }[] = [
  {
    id: "fit",
    label: "Fondo blanco",
    hint: "Se ve todo el documento, sin deformarse; lo que falta queda en blanco.",
  },
  {
    id: "crop",
    label: "Llenar y recortar",
    hint: "Llena el área sin deformarse; lo que sobra en un lado se recorta.",
  },
  {
    id: "stretch",
    label: "Rellenar sin cortar",
    hint: "Se estira a lo ancho y a lo alto hasta llenar el área, sin recortar nada. Puede deformarse un poco.",
  },
];

/** Dibujo pequeño de cada forma de encuadre. */
function FitModeGlyph({ mode }: { mode: A4Mode }) {
  return (
    <svg
      viewBox="0 0 28 36"
      className="h-9 w-7"
      aria-hidden="true"
      focusable="false"
    >
      <rect
        x="1"
        y="1"
        width="26"
        height="34"
        rx="2"
        fill="#fff"
        stroke="currentColor"
        strokeOpacity="0.35"
      />
      {mode === "fit" && (
        <rect
          x="4"
          y="11"
          width="20"
          height="14"
          rx="1"
          fill="currentColor"
          fillOpacity="0.55"
        />
      )}
      {mode === "crop" && (
        <>
          <rect
            x="-6"
            y="4"
            width="40"
            height="28"
            rx="1"
            fill="currentColor"
            fillOpacity="0.2"
          />
          <rect
            x="4"
            y="4"
            width="20"
            height="28"
            rx="1"
            fill="currentColor"
            fillOpacity="0.55"
          />
        </>
      )}
      {mode === "stretch" && (
        <>
          <rect
            x="4"
            y="4"
            width="20"
            height="28"
            rx="1"
            fill="currentColor"
            fillOpacity="0.55"
          />
          <path
            d="M8 18h12M8 18l2-2M8 18l2 2M20 18l-2-2M20 18l-2 2M14 9v18M14 9l-2 2M14 9l2 2M14 27l-2-2M14 27l2-2"
            stroke="#fff"
            strokeWidth="1.3"
            fill="none"
            strokeLinecap="round"
          />
        </>
      )}
    </svg>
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
    <div className="space-y-4" data-testid="a4-panel">
      <label className="flex cursor-pointer items-start gap-3">
        <span className="relative mt-0.5 inline-flex shrink-0">
          <input
            type="checkbox"
            checked={settings.enabled}
            disabled={disabled}
            onChange={(event) => set({ enabled: event.target.checked })}
            className="peer h-5 w-9 cursor-pointer appearance-none rounded-full bg-ink/20 transition checked:bg-teal disabled:opacity-50"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform duration-150 peer-checked:translate-x-4"
          />
        </span>
        <span>
          <span className="block text-[12.5px] font-semibold text-ink/85">
            Encuadrar en hoja A4
          </span>
          <span className="mt-0.5 block text-[11.5px] leading-relaxed text-ink/50">
            {layout
              ? `Hoja de ${layout.pageMm.width} × ${layout.pageMm.height} mm. El JPG y el PDF salen en ese tamaño.`
              : "Coloca el documento en una hoja de 210 × 297 mm con los márgenes que elijas."}
          </span>
        </span>
      </label>

      {settings.enabled && (
        <div className="animate-panel space-y-4 border-t border-line/70 pt-4">
          <div className="flex items-center justify-between gap-3">
            <FieldLabel>Orientación</FieldLabel>
            <div
              role="group"
              aria-label="Orientación"
              className="flex gap-0.5 rounded-xl bg-ink/[0.05] p-1"
            >
              {ORIENTATIONS.map((option) => (
                <IconButton
                  key={option.id}
                  label={option.label}
                  tooltip={option.tooltip}
                  pressed={settings.orientation === option.id}
                  disabled={disabled}
                  onClick={() => set({ orientation: option.id })}
                  className="h-8 w-9"
                >
                  {option.icon}
                </IconButton>
              ))}
            </div>
          </div>

          <div>
            <FieldLabel>Ajuste</FieldLabel>
            <div
              role="group"
              aria-label="Ajuste"
              className="mt-1.5 grid grid-cols-3 gap-1.5"
            >
              {FIT_MODES.map((mode) => {
                const active = settings.mode === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    disabled={disabled}
                    aria-pressed={active}
                    title={mode.hint}
                    onClick={() => set({ mode: mode.id })}
                    className={`flex flex-col items-center gap-1 rounded-xl border px-1 pb-2 pt-2.5 text-center text-[11px] font-semibold leading-tight transition duration-150 disabled:opacity-50 ${
                      active
                        ? "border-teal bg-teal/[0.06] text-teal ring-1 ring-teal"
                        : "border-line bg-white text-ink/60 hover:border-teal/40 hover:text-ink"
                    }`}
                  >
                    <FitModeGlyph mode={mode.id} />
                    {mode.label}
                  </button>
                );
              })}
            </div>
            <Help>
              {FIT_MODES.find((mode) => mode.id === settings.mode)?.hint}
            </Help>
          </div>

          <div>
            <FieldLabel>Márgenes</FieldLabel>
            <div className="mt-1.5">
              <Segmented
                label="Márgenes"
                options={MARGIN_PRESETS.map((preset) => ({
                  id: preset.id,
                  label: preset.label,
                }))}
                value={activePreset?.id ?? ("" as never)}
                disabled={disabled}
                onSelect={(id) => {
                  const preset = MARGIN_PRESETS.find((item) => item.id === id);
                  if (!preset) return;
                  set({
                    equalMargins: true,
                    margins: {
                      top: preset.mm,
                      bottom: preset.mm,
                      left: preset.mm,
                      right: preset.mm,
                    },
                  });
                }}
              />
            </div>

            <label className="mt-3 flex items-center gap-2">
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
              <span className="text-[12px] font-medium text-ink/70">
                Márgenes iguales
              </span>
            </label>

            <div
              className={`mt-2.5 grid gap-2 ${equalMargins ? "grid-cols-1" : "grid-cols-2"}`}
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
                    className="mt-0.5 w-full rounded-lg border border-line bg-white px-2.5 py-1.5 text-[12.5px] font-semibold tabular-nums text-ink/80 transition focus:border-teal focus:outline-none focus:ring-2 focus:ring-teal/20 disabled:opacity-60"
                  />
                </label>
              ))}
            </div>
          </div>

          <div>
            <FieldLabel>Resolución</FieldLabel>
            <div className="mt-1.5">
              <Segmented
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
          </div>
        </div>
      )}
    </div>
  );
}
