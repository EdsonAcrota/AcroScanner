import { useRef, type PointerEvent as ReactPointerEvent } from "react";
import {
  clampToArea,
  EDITOR_MARGIN,
  type Point,
  type Quad,
} from "../../vision/geometry";
import {
  EDGE_KEYS,
  framePath,
  guideControl,
  type CurveGuide,
  type EdgeHandles,
  type EdgeKey,
  type GuideDirection,
  type GuidePointKey,
} from "../../vision/curve";

interface CornerEditorProps {
  src: string;
  width: number;
  height: number;
  quad: Quad;
  edges: EdgeHandles;
  guides: CurveGuide[];
  verticalGuides: CurveGuide[];
  showGrid: boolean;
  onChange: (quad: Quad) => void;
  onEdges: (edges: EdgeHandles) => void;
  onGuides: (guides: CurveGuide[]) => void;
  onVerticalGuides: (guides: CurveGuide[]) => void;
}

const CORNER_LABELS = [
  "Esquina superior izquierda",
  "Esquina superior derecha",
  "Esquina inferior derecha",
  "Esquina inferior izquierda",
];

const EDGE_NAMES: Record<EdgeKey, string> = {
  top: "superior",
  right: "derecho",
  bottom: "inferior",
  left: "izquierdo",
};

const GUIDE_POINT_KEYS: GuidePointKey[] = ["left", "middle", "right"];
const GUIDE_POINT_NAMES: Record<
  GuideDirection,
  Record<GuidePointKey, string>
> = {
  horizontal: {
    left: "punto izquierdo",
    middle: "punto central",
    right: "punto derecho",
  },
  vertical: {
    left: "punto superior",
    middle: "punto central",
    right: "punto inferior",
  },
};

const GUIDE_STYLE: Record<
  GuideDirection,
  { line: string; fill: string; stroke: string; label: string }
> = {
  horizontal: {
    line: "#fbbf24",
    fill: "#fff7ed",
    stroke: "#d97706",
    label: "Guía",
  },
  vertical: {
    line: "#38bdf8",
    fill: "#f0f9ff",
    stroke: "#0284c7",
    label: "Guía vertical",
  },
};

interface GuideHandle {
  direction: GuideDirection;
  line: number;
  key: GuidePointKey;
}

type Dragging =
  | { kind: "corner"; index: number }
  | { kind: "edge"; key: EdgeKey }
  | { kind: "guide"; handle: GuideHandle };

export function CornerEditor({
  src,
  width,
  height,
  quad,
  edges,
  guides,
  verticalGuides,
  showGrid,
  onChange,
  onEdges,
  onGuides,
  onVerticalGuides,
}: CornerEditorProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const draggingRef = useRef<Dragging | null>(null);

  const unit = Math.max(10, Math.min(width, height) * 0.024);
  const stroke = Math.max(3, unit * 0.16);
  const margin = Math.round(Math.max(width, height) * EDITOR_MARGIN);
  // Hasta dónde llega un punto: casi todo el margen, sin que su círculo se
  // corte en el borde del área.
  const reach = Math.max(0, margin - unit * 1.2);
  const areaWidth = width + margin * 2;
  const areaHeight = height + margin * 2;

  const pointFromEvent = (event: ReactPointerEvent): Point => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) {
      return { x: 0, y: 0 };
    }
    return clampToArea(
      {
        x: ((event.clientX - rect.left) / rect.width) * areaWidth - margin,
        y: ((event.clientY - rect.top) / rect.height) * areaHeight - margin,
      },
      width,
      height,
      reach,
    );
  };

  const moveCorner = (index: number, point: Point) => {
    const next = quad.map((current, i) =>
      i === index ? point : current,
    ) as Quad;
    onChange(next);
  };

  const moveEdge = (key: EdgeKey, point: Point) => {
    onEdges({ ...edges, [key]: point });
  };

  const guidesOf = (direction: GuideDirection) =>
    direction === "horizontal" ? guides : verticalGuides;

  const moveGuidePoint = (
    { direction, line, key }: GuideHandle,
    point: Point,
  ) => {
    const next = guidesOf(direction).map((current, index) =>
      index === line ? { ...current, [key]: point } : current,
    );
    if (direction === "horizontal") onGuides(next);
    else onVerticalGuides(next);
  };

  const handleMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    const dragging = draggingRef.current;
    if (!dragging) return;
    event.preventDefault();
    const point = pointFromEvent(event);
    if (dragging.kind === "corner") moveCorner(dragging.index, point);
    else if (dragging.kind === "edge") moveEdge(dragging.key, point);
    else moveGuidePoint(dragging.handle, point);
  };

  const startDragging = (
    event: ReactPointerEvent<SVGCircleElement | SVGRectElement>,
    dragging: Dragging,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    draggingRef.current = dragging;
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const stopDragging = () => {
    draggingRef.current = null;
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
    return clampToArea(
      { x: current.x + move.x, y: current.y + move.y },
      width,
      height,
      reach,
    );
  };

  const handleKey = (
    index: number,
    event: React.KeyboardEvent<SVGCircleElement>,
  ) => {
    const next = keyMove(quad[index], event);
    if (next) moveCorner(index, next);
  };

  const handleEdgeKey = (
    key: EdgeKey,
    event: React.KeyboardEvent<SVGCircleElement>,
  ) => {
    const next = keyMove(edges[key], event);
    if (next) moveEdge(key, next);
  };

  const handleGuideKey = (
    handle: GuideHandle,
    event: React.KeyboardEvent<SVGCircleElement>,
  ) => {
    const next = keyMove(
      guidesOf(handle.direction)[handle.line][handle.key],
      event,
    );
    if (next) moveGuidePoint(handle, next);
  };

  return (
    <div className="self-start">
      <div
        data-editor-area=""
        className="relative mx-auto w-full overflow-hidden rounded-2xl bg-ink/85 [background-image:radial-gradient(rgba(255,255,255,0.09)_1px,transparent_1px)] [background-size:14px_14px]"
        style={{
          aspectRatio: `${areaWidth} / ${areaHeight}`,
          // Toda el área (foto + margen) cabe en la pantalla sin desplazarse.
          maxWidth: `calc((100dvh - 7rem) * ${areaWidth / areaHeight})`,
        }}
      >
        <img
          src={src}
          alt="Vista previa del documento capturado"
          width={width}
          height={height}
          draggable={false}
          className="absolute select-none shadow-[0_0_0_1px_rgba(255,255,255,0.25)]"
          style={{
            left: `${(margin / areaWidth) * 100}%`,
            top: `${(margin / areaHeight) * 100}%`,
            width: `${(width / areaWidth) * 100}%`,
            height: `${(height / areaHeight) * 100}%`,
          }}
        />
        <svg
          ref={svgRef}
          viewBox={`${-margin} ${-margin} ${areaWidth} ${areaHeight}`}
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

          <path
            data-frame=""
            d={framePath(quad, edges)}
            fill="rgba(45, 212, 191, 0.18)"
            stroke="#fbbf24"
            strokeWidth={stroke}
            strokeLinejoin="round"
          />

          {EDGE_KEYS.map((key) => {
            const point = edges[key];
            const size = unit * 1.3;
            return (
              <g key={`edge-${key}`}>
                <rect
                  x={point.x - size / 2}
                  y={point.y - size / 2}
                  width={size}
                  height={size}
                  rx={size * 0.2}
                  transform={`rotate(45 ${point.x} ${point.y})`}
                  fill="#ecfeff"
                  stroke="#0f766e"
                  strokeWidth={stroke}
                  className="pointer-events-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.5)]"
                />
                <circle
                  cx={point.x}
                  cy={point.y}
                  r={unit * 1.9}
                  fill="transparent"
                  role="slider"
                  aria-label={`Curvatura del borde ${EDGE_NAMES[key]}`}
                  aria-valuemin={-margin}
                  aria-valuemax={Math.round(
                    (key === "left" || key === "right" ? width : height) +
                      margin,
                  )}
                  aria-valuenow={Math.round(
                    key === "left" || key === "right" ? point.x : point.y,
                  )}
                  aria-valuetext={`x ${Math.round(point.x)}, y ${Math.round(point.y)}`}
                  tabIndex={0}
                  className="cursor-grab touch-none outline-none active:cursor-grabbing focus-visible:stroke-amber-300 focus-visible:stroke-2"
                  onPointerDown={(event) =>
                    startDragging(event, { kind: "edge", key })
                  }
                  onKeyDown={(event) => handleEdgeKey(key, event)}
                />
              </g>
            );
          })}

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
                aria-valuemin={-margin}
                aria-valuemax={Math.round(Math.max(width, height) + margin)}
                aria-valuenow={Math.round(point.x + point.y)}
                aria-valuetext={`x ${Math.round(point.x)}, y ${Math.round(point.y)}`}
                tabIndex={0}
                className="cursor-grab touch-none outline-none active:cursor-grabbing focus-visible:stroke-amber-300 focus-visible:stroke-2"
                onPointerDown={(event) =>
                  startDragging(event, { kind: "corner", index })
                }
                onKeyDown={(event) => handleKey(index, event)}
              />
            </g>
          ))}

          {/* Las líneas guía van al final: quedan por encima del marco y de sus
            puntos, así sus tres puntos siempre se pueden agarrar. */}
          {(["vertical", "horizontal"] as GuideDirection[]).map((direction) => {
            const lines = guidesOf(direction);
            const style = GUIDE_STYLE[direction];
            const lineAttribute =
              direction === "horizontal" ? "data-guide" : "data-vguide";
            return (
              <g
                key={direction}
                data-guides={direction === "horizontal" ? "" : undefined}
                data-vguides={direction === "vertical" ? "" : undefined}
              >
                {lines.map((line, lineIndex) => {
                  const control = guideControl(line);
                  return (
                    <path
                      key={`${direction}-${lineIndex}`}
                      {...{ [lineAttribute]: lineIndex + 1 }}
                      pointerEvents="none"
                      d={`M ${line.left.x} ${line.left.y} Q ${control.x} ${control.y} ${line.right.x} ${line.right.y}`}
                      fill="none"
                      stroke={style.line}
                      strokeWidth={stroke * 0.7}
                      strokeDasharray={`${unit} ${unit * 0.7}`}
                      strokeLinecap="round"
                    />
                  );
                })}

                {lines.map((line, lineIndex) =>
                  GUIDE_POINT_KEYS.map((key) => {
                    const point = line[key];
                    const handle: GuideHandle = {
                      direction,
                      line: lineIndex,
                      key,
                    };
                    const horizontal = direction === "horizontal";
                    return (
                      <g key={`${direction}-${lineIndex}-${key}`}>
                        <circle
                          cx={point.x}
                          cy={point.y}
                          r={unit * 0.8}
                          fill={style.fill}
                          stroke={style.stroke}
                          strokeWidth={stroke}
                          className="pointer-events-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.5)]"
                        />
                        <circle
                          cx={point.x}
                          cy={point.y}
                          r={unit * 1.9}
                          fill="transparent"
                          role="slider"
                          aria-label={`${style.label} ${lineIndex + 1}, ${GUIDE_POINT_NAMES[direction][key]}`}
                          aria-valuemin={-margin}
                          aria-valuemax={Math.round(
                            (horizontal ? height : width) + margin,
                          )}
                          aria-valuenow={Math.round(
                            horizontal ? point.y : point.x,
                          )}
                          aria-valuetext={`x ${Math.round(point.x)}, y ${Math.round(point.y)}`}
                          tabIndex={0}
                          className="cursor-grab touch-none outline-none active:cursor-grabbing focus-visible:stroke-amber-300 focus-visible:stroke-2"
                          onPointerDown={(event) =>
                            startDragging(event, { kind: "guide", handle })
                          }
                          onKeyDown={(event) => handleGuideKey(handle, event)}
                        />
                      </g>
                    );
                  }),
                )}
              </g>
            );
          })}
        </svg>
      </div>
      <p className="mt-2 px-3 text-center text-[11px] font-medium text-ink/55">
        Ajusta las esquinas; si el papel está curvado, arrastra los rombos de
        los bordes o agrega líneas guía: cada una quedará recta en el resultado,
        horizontal o vertical. Puedes llevar un punto al borde oscuro si la
        esquina queda fuera de la foto.
      </p>
    </div>
  );
}
