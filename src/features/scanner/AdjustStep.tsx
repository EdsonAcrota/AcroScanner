import type { ReactNode } from "react";
import {
  CheckIcon,
  CloseIcon,
  CropIcon,
  GridIcon,
  GuidesIcon,
  ImagePlusIcon,
  LoaderIcon,
  RotateLeftIcon,
  RotateRightIcon,
  SparklesIcon,
} from "../../components/icons";
import {
  MAX_GUIDES,
  type CurveGuide,
  type EdgeHandles,
} from "../../vision/curve";
import { EDITOR_MARGIN, type Quad } from "../../vision/geometry";
import type { LoadedImage, RotateDirection } from "../../vision/types";
import { CornerEditor } from "./CornerEditor";
import { EditorShell, Help, IconButton, SmallButton } from "./EditorUi";
import { ZoomCanvas } from "./ZoomCanvas";

interface AdjustStepProps {
  title: string;
  steps: string[];
  stepIndex: number;
  onExit: () => void;
  notice?: ReactNode;
  image: LoadedImage;
  previewUrl: string;
  quad: Quad;
  edges: EdgeHandles;
  guides: CurveGuide[];
  verticalGuides: CurveGuide[];
  showGrid: boolean;
  busy: boolean;
  cornersValid: boolean;
  flatPage: boolean;
  edgesCurved: boolean;
  onShowGrid: (show: boolean) => void;
  onQuad: (quad: Quad) => void;
  onEdges: (edges: EdgeHandles) => void;
  onGuides: (guides: CurveGuide[]) => void;
  onVerticalGuides: (guides: CurveGuide[]) => void;
  onStraightenEdges: () => void;
  onAddGuide: () => void;
  onAddVerticalGuide: () => void;
  onRotate: (direction: RotateDirection) => void;
  onWarp: () => void;
  onRestart: () => void;
}

/** Paso de puntos: marco, bordes curvos y líneas guía sobre un lienzo con zoom. */
export function AdjustStep({
  title,
  steps,
  stepIndex,
  onExit,
  notice,
  image,
  previewUrl,
  quad,
  edges,
  guides,
  verticalGuides,
  showGrid,
  busy,
  cornersValid,
  flatPage,
  edgesCurved,
  onShowGrid,
  onQuad,
  onEdges,
  onGuides,
  onVerticalGuides,
  onStraightenEdges,
  onAddGuide,
  onAddVerticalGuide,
  onRotate,
  onWarp,
  onRestart,
}: AdjustStepProps) {
  const width = image.previewWidth;
  const height = image.previewHeight;
  const margin = Math.round(Math.max(width, height) * EDITOR_MARGIN);
  const aspect = (width + margin * 2) / (height + margin * 2);
  const detection =
    image.confidence >= 0.8
      ? "Automática"
      : image.confidence >= 0.4
        ? "Aproximada"
        : "Manual";

  const tools = (
    <>
      <IconButton
        label="Girar a la izquierda"
        tooltip="Girar 90° a la izquierda"
        dark
        disabled={busy}
        onClick={() => onRotate("left")}
      >
        <RotateLeftIcon className="h-[18px] w-[18px]" />
      </IconButton>
      <IconButton
        label="Girar a la derecha"
        tooltip="Girar 90° a la derecha"
        dark
        disabled={busy}
        onClick={() => onRotate("right")}
      >
        <RotateRightIcon className="h-[18px] w-[18px]" />
      </IconButton>
      <IconButton
        label="Cuadrícula guía"
        tooltip={showGrid ? "Ocultar cuadrícula" : "Mostrar cuadrícula"}
        dark
        pressed={showGrid}
        onClick={() => onShowGrid(!showGrid)}
      >
        <GridIcon className="h-[18px] w-[18px]" />
      </IconButton>
    </>
  );

  const actions = (
    <>
      <IconButton
        label="Elegir otra imagen"
        side="bottom"
        disabled={busy}
        onClick={onRestart}
      >
        <ImagePlusIcon className="h-[18px] w-[18px]" />
      </IconButton>
      <button
        type="button"
        disabled={!cornersValid || busy}
        onClick={onWarp}
        className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-teal px-3 text-[13px] font-semibold text-white shadow-[0_10px_24px_-12px_rgba(15,118,110,0.9)] transition hover:bg-teal/90 disabled:cursor-not-allowed disabled:opacity-50 sm:px-4"
      >
        {busy ? (
          <LoaderIcon className="h-4 w-4 animate-spin" />
        ) : (
          <CheckIcon className="h-4 w-4" />
        )}
        <span>
          Enderezar<span className="max-sm:sr-only"> documento</span>
        </span>
      </button>
    </>
  );

  const canvas = (
    <ZoomCanvas
      aspect={aspect}
      label="Área de ajuste de puntos"
      tools={tools}
      padding={12}
      overlay={
        !cornersValid && (
          <p className="pointer-events-none absolute inset-x-3 top-3 mx-auto max-w-sm rounded-xl bg-amber-300 px-3 py-2 text-center text-xs font-semibold text-ink shadow-lg">
            El marco se cruza o es demasiado pequeño. Ajusta las esquinas para
            continuar.
          </p>
        )
      }
    >
      {(zoom) => (
        <CornerEditor
          src={previewUrl}
          width={width}
          height={height}
          quad={quad}
          edges={edges}
          guides={guides}
          verticalGuides={verticalGuides}
          showGrid={showGrid}
          zoom={zoom}
          onChange={onQuad}
          onEdges={onEdges}
          onGuides={onGuides}
          onVerticalGuides={onVerticalGuides}
        />
      )}
    </ZoomCanvas>
  );

  const frameSection = (
    <div className="space-y-4">
      <div className="flex items-start gap-2.5 rounded-xl bg-mint/60 px-3 py-2.5 text-[12px] leading-relaxed text-teal">
        <SparklesIcon className="mt-0.5 h-4 w-4 shrink-0" />
        {image.confidence >= 0.8
          ? "Detectamos el documento automáticamente."
          : "Ajusta manualmente las esquinas para un mejor resultado."}
      </div>

      <div>
        <span className="text-[12px] font-semibold text-ink/75">
          Cuatro esquinas
        </span>
        <Help>
          Mueve los puntos hasta que el marco abrace solo el papel. Puedes
          llevarlos al borde oscuro si la esquina queda fuera de la foto. Acerca
          la imagen con la rueda, pellizcando o con + para ubicarlos con
          precisión.
        </Help>
      </div>

      <div className="border-t border-line/70 pt-4">
        <span className="flex items-baseline justify-between gap-3">
          <span className="text-[12px] font-semibold text-ink/75">
            Curvatura de los bordes
          </span>
          <span
            className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
              flatPage
                ? "bg-ink/[0.05] text-ink/55"
                : "bg-amber-100 text-amber-800"
            }`}
          >
            {flatPage ? "Hoja plana" : "Se aplanará"}
          </span>
        </span>
        <Help>
          Cada lado del marco tiene un rombo en su centro. Si el borde del papel
          está curvado, arrástralo sobre el borde.
        </Help>
        {edgesCurved && (
          <SmallButton className="mt-2" onClick={onStraightenEdges}>
            Enderezar bordes
          </SmallButton>
        )}
      </div>

      <dl className="grid grid-cols-2 gap-2 border-t border-line/70 pt-4 text-[11.5px]">
        <div className="rounded-lg bg-ink/[0.035] px-3 py-2">
          <dt className="text-ink/50">Resolución original</dt>
          <dd className="mt-0.5 font-semibold tabular-nums text-ink/80">
            {image.width} × {image.height}
          </dd>
        </div>
        <div className="rounded-lg bg-ink/[0.035] px-3 py-2">
          <dt className="text-ink/50">Detección</dt>
          <dd className="mt-0.5 font-semibold text-ink/80">{detection}</dd>
        </div>
      </dl>
    </div>
  );

  const guidesSection = (
    <div className="space-y-5">
      <GuideList
        title="Líneas guía horizontales"
        help="Opcional. Lleva sus tres puntos sobre un renglón de texto: en el resultado quedará como una línea horizontal recta."
        chip="Guía"
        removeLabel="Quitar línea guía"
        addLabel="+ Agregar línea horizontal"
        tone="amber"
        count={guides.length}
        onAdd={onAddGuide}
        onRemove={(index) => onGuides(guides.filter((_, i) => i !== index))}
        onClear={() => onGuides([])}
      />
      <GuideList
        title="Líneas guía verticales"
        help="Opcional. Lleva sus tres puntos sobre un margen o una columna: en el resultado quedará como una línea vertical recta."
        chip="Vertical"
        removeLabel="Quitar línea guía vertical"
        addLabel="+ Agregar línea vertical"
        tone="sky"
        count={verticalGuides.length}
        onAdd={onAddVerticalGuide}
        onRemove={(index) =>
          onVerticalGuides(verticalGuides.filter((_, i) => i !== index))
        }
        onClear={() => onVerticalGuides([])}
      />
    </div>
  );

  const guideCount = guides.length + verticalGuides.length;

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
          id: "marco",
          title: "Marco",
          icon: <CropIcon className="h-[18px] w-[18px]" />,
          content: frameSection,
        },
        {
          id: "guias",
          title: "Líneas guía",
          icon: <GuidesIcon className="h-[18px] w-[18px]" />,
          badge: guideCount === 0 ? "Ninguna" : String(guideCount),
          content: guidesSection,
        },
      ]}
    />
  );
}

const GUIDE_TONES = {
  amber: {
    chip: "border-amber-200 bg-amber-50 text-amber-800 hover:border-red-200 hover:bg-red-50 hover:text-red-700",
    dot: "bg-amber-400",
  },
  sky: {
    chip: "border-sky-200 bg-sky-50 text-sky-800 hover:border-red-200 hover:bg-red-50 hover:text-red-700",
    dot: "bg-sky-400",
  },
} as const;

/** Lista de líneas guía de un tipo: agregar, quitar una o quitar todas. */
function GuideList({
  title,
  help,
  chip,
  removeLabel,
  addLabel,
  tone,
  count,
  onAdd,
  onRemove,
  onClear,
}: {
  title: string;
  help: string;
  chip: string;
  removeLabel: string;
  addLabel: string;
  tone: keyof typeof GUIDE_TONES;
  count: number;
  onAdd: () => void;
  onRemove: (index: number) => void;
  onClear: () => void;
}) {
  return (
    <div>
      <span className="flex items-center justify-between gap-3">
        <span className="inline-flex items-center gap-2 text-[12px] font-semibold text-ink/75">
          <span
            className={`h-2 w-2 rounded-full ${GUIDE_TONES[tone].dot}`}
            aria-hidden="true"
          />
          {title}
        </span>
        <span className="text-[11px] font-medium tabular-nums text-ink/45">
          {count === 0 ? "Ninguna" : `${count} de ${MAX_GUIDES}`}
        </span>
      </span>
      <Help>{help}</Help>
      {count > 0 && (
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {Array.from({ length: count }, (_, index) => (
            <li key={index}>
              <button
                type="button"
                onClick={() => onRemove(index)}
                aria-label={`${removeLabel} ${index + 1}`}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${GUIDE_TONES[tone].chip}`}
              >
                {chip} {index + 1}
                <CloseIcon className="h-3 w-3" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-2.5 flex flex-wrap gap-2">
        <SmallButton disabled={count >= MAX_GUIDES} onClick={onAdd}>
          {addLabel}
        </SmallButton>
        {count > 1 && (
          <SmallButton onClick={onClear}>
            <CloseIcon className="h-3 w-3" />
            Quitar todas
          </SmallButton>
        )}
      </div>
    </div>
  );
}
