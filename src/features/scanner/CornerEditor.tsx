import { useRef, type PointerEvent as ReactPointerEvent } from "react";
import { clampPoint, type Point, type Quad } from "../../vision/geometry";
import {
  guideControl,
  type CurveGuides,
  type GuidePointKey,
} from "../../vision/curve";

interface CornerEditorProps {
  src: string;
  width: number;
  height: number;
  quad: Quad;
  guides: CurveGuides;
  showGrid: boolean;
  onChange: (quad: Quad) => void;
  onGuides: (guides: CurveGuides) => void;
}

const CORNER_LABELS = [
  "Esquina superior izquierda",
  "Esquina superior derecha",
  "Esquina inferior derecha",
  "Esquina inferior izquierda",
];

const GUIDE_NAMES = ["superior", "inferior"] as const;
const GUIDE_POINT_KEYS: GuidePointKey[] = ["left", "middle", "right"];
const GUIDE_POINT_NAMES: Record<GuidePointKey, string> = {
  left: "punto izquierdo",
  middle: "punto central",
  right: "punto derecho",
};

interface GuideHandle {
  line: 0 | 1;
  key: GuidePointKey;
}

export function CornerEditor({
  src,
  width,
  height,
  quad,
  guides,
  showGrid,
  onChange,
  onGuides,
}: CornerEditorProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const draggingRef = useRef<number | null>(null);
  const draggingGuideRef = useRef<GuideHandle | null>(null);

  const unit = Math.max(10, Math.min(width, height) * 0.024);
  const stroke = Math.max(3, unit * 0.16);

  const pointFromEvent = (event: ReactPointerEvent): Point => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) {
      return { x: 0, y: 0 };
    }
    return clampPoint(
      {
        x: ((event.clientX - rect.left) / rect.width) * width,
        y: ((event.clientY - rect.top) / rect.height) * height,
      },
      width,
      height,
    );
  };

  const moveCorner = (index: number, point: Point) => {
    const next = quad.map((current, i) =>
      i === index ? point : current,
    ) as Quad;
    onChange(next);
  };

  const moveGuidePoint = ({ line, key }: GuideHandle, point: Point) => {
    const next = guides.map((current, index) =>
      index === line ? { ...current, [key]: point } : current,
    ) as CurveGuides;
    onGuides(next);
  };

  const handleMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    const guide = draggingGuideRef.current;
    if (guide) {
      event.preventDefault();
      moveGuidePoint(guide, pointFromEvent(event));
      return;
    }

    const index = draggingRef.current;
    if (index === null) return;
    event.preventDefault();
    moveCorner(index, pointFromEvent(event));
  };

  const stopDragging = () => {
    draggingRef.current = null;
    draggingGuideRef.current = null;
  };

  const keyMove = (
    current: Point,
    event: React.KeyboardEvent<SVGCircleElement>,
  ): Point | null => {
    const step = event.shiftKey ? 24 : 4;
    const delta: Record<string, Point> = {
      ArrowLeft: { x: -step, y: 0 },
      ArrowRight: { x: step, y: 0 },
      ArrowUp: { x: 0, y: -step },
      ArrowDown: { x: 0, y: step },
    };
    const move = delta[event.key];
    if (!move) return null;
    event.preventDefault();
    return clampPoint(
      { x: current.x + move.x, y: current.y + move.y },
      width,
      height,
    );
  };

  const handleKey = (
    index: number,
    event: React.KeyboardEvent<SVGCircleElement>,
  ) => {
    const next = keyMove(quad[index], event);
    if (next) moveCorner(index, next);
  };

  const handleGuideKey = (
    handle: GuideHandle,
    event: React.KeyboardEvent<SVGCircleElement>,
  ) => {
    const next = keyMove(guides[handle.line][handle.key], event);
    if (next) moveGuidePoint(handle, next);
  };

  return (
    <div className="relative self-start overflow-hidden rounded-2xl bg-ink/85">
      <img
        src={src}
        alt="Vista previa del documento capturado"
        width={width}
        height={height}
        draggable={false}
        className="block h-auto w-full select-none"
      />
      <svg
        ref={svgRef}
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        className="absolute inset-0 h-full w-full touch-none"
        onPointerMove={handleMove}
        onPointerUp={stopDragging}
        onPointerCancel={stopDragging}
      >
        {showGrid && (
          <g
            pointerEvents="none"
            stroke="rgba(255, 255, 255, 0.42)"
            strokeWidth={stroke * 0.45}
            strokeDasharray={`${unit * 0.9} ${unit * 0.7}`}
          >
            <line x1={width / 3} y1={0} x2={width / 3} y2={height} />
            <line
              x1={(width * 2) / 3}
              y1={0}
              x2={(width * 2) / 3}
              y2={height}
            />
            <line x1={0} y1={height / 3} x2={width} y2={height / 3} />
            <line
              x1={0}
              y1={(height * 2) / 3}
              x2={width}
              y2={(height * 2) / 3}
            />
          </g>
        )}

        <polygon
          points={quad.map((point) => `${point.x},${point.y}`).join(" ")}
          fill="rgba(45, 212, 191, 0.18)"
          stroke="#fbbf24"
          strokeWidth={stroke}
          strokeLinejoin="round"
        />

        {guides.map((line, lineIndex) => {
          const control = guideControl(line);
          return (
            <path
              key={`guide-${lineIndex}`}
              data-guide={GUIDE_NAMES[lineIndex]}
              pointerEvents="none"
              d={`M ${line.left.x} ${line.left.y} Q ${control.x} ${control.y} ${line.right.x} ${line.right.y}`}
              fill="none"
              stroke="#fbbf24"
              strokeWidth={stroke * 0.7}
              strokeDasharray={`${unit} ${unit * 0.7}`}
              strokeLinecap="round"
            />
          );
        })}

        {guides.map((line, lineIndex) =>
          GUIDE_POINT_KEYS.map((key) => {
            const point = line[key];
            const handle: GuideHandle = {
              line: lineIndex as 0 | 1,
              key,
            };
            return (
              <g key={`guide-${lineIndex}-${key}`}>
                <circle
                  cx={point.x}
                  cy={point.y}
                  r={unit * 0.8}
                  fill="#fff7ed"
                  stroke="#d97706"
                  strokeWidth={stroke}
                  className="pointer-events-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.5)]"
                />
                <circle
                  cx={point.x}
                  cy={point.y}
                  r={unit * 1.9}
                  fill="transparent"
                  role="slider"
                  aria-label={`Guía ${GUIDE_NAMES[lineIndex]}, ${GUIDE_POINT_NAMES[key]}`}
                  aria-valuemin={0}
                  aria-valuemax={Math.round(height)}
                  aria-valuenow={Math.round(point.y)}
                  aria-valuetext={`x ${Math.round(point.x)}, y ${Math.round(point.y)}`}
                  tabIndex={0}
                  className="cursor-grab touch-none outline-none active:cursor-grabbing focus-visible:stroke-amber-300 focus-visible:stroke-2"
                  onPointerDown={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    draggingGuideRef.current = handle;
                    event.currentTarget.setPointerCapture(event.pointerId);
                  }}
                  onKeyDown={(event) => handleGuideKey(handle, event)}
                />
              </g>
            );
          }),
        )}

        {quad.map((point, index) => (
          <g key={index}>
            <circle
              cx={point.x}
              cy={point.y}
              r={unit}
              fill="#ffffff"
              stroke="#0f766e"
              strokeWidth={stroke}
              className="pointer-events-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.5)]"
            />
            <circle
              cx={point.x}
              cy={point.y}
              r={unit * 0.32}
              fill="#0f766e"
              className="pointer-events-none"
            />
            <circle
              cx={point.x}
              cy={point.y}
              r={unit * 2.2}
              fill="transparent"
              role="slider"
              aria-label={CORNER_LABELS[index]}
              aria-valuemin={0}
              aria-valuemax={Math.round(Math.max(width, height))}
              aria-valuenow={Math.round(point.x + point.y)}
              tabIndex={0}
              className="cursor-grab touch-none outline-none active:cursor-grabbing focus-visible:stroke-amber-300 focus-visible:stroke-2"
              onPointerDown={(event) => {
                event.preventDefault();
                event.stopPropagation();
                draggingRef.current = index;
                event.currentTarget.setPointerCapture(event.pointerId);
              }}
              onKeyDown={(event) => handleKey(index, event)}
            />
          </g>
        ))}
      </svg>

      <p className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink/70 to-transparent px-3 pb-2 pt-8 text-center text-[11px] font-medium text-white/85">
        Ajusta las esquinas y, si el papel está doblado, lleva los puntos de las guías sobre un renglón
      </p>
    </div>
  );
}
