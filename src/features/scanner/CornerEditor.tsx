import { useRef, type PointerEvent as ReactPointerEvent } from "react";
import { clampPoint, type Point, type Quad } from "../../vision/geometry";
import { clampCurve, curveHandleY, curveOffset } from "../../vision/curve";

interface CornerEditorProps {
  src: string;
  width: number;
  height: number;
  quad: Quad;
  curve: number;
  showGrid: boolean;
  onChange: (quad: Quad) => void;
  onCurve: (curve: number) => void;
}

const CORNER_LABELS = [
  "Esquina superior izquierda",
  "Esquina superior derecha",
  "Esquina inferior derecha",
  "Esquina inferior izquierda",
];

export function CornerEditor({
  src,
  width,
  height,
  quad,
  curve,
  showGrid,
  onChange,
  onCurve,
}: CornerEditorProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const draggingRef = useRef<number | null>(null);
  const draggingCurveRef = useRef(false);

  const unit = Math.max(10, Math.min(width, height) * 0.024);
  const stroke = Math.max(3, unit * 0.16);
  const curveY = curveHandleY(height, curve);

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

  const handleMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (draggingCurveRef.current) {
      event.preventDefault();
      const point = pointFromEvent(event);
      onCurve(clampCurve((point.y - height / 2) / height));
      return;
    }

    const index = draggingRef.current;
    if (index === null) return;
    event.preventDefault();
    moveCorner(index, pointFromEvent(event));
  };

  const stopDragging = () => {
    draggingRef.current = null;
    draggingCurveRef.current = false;
  };

  const handleKey = (
    index: number,
    event: React.KeyboardEvent<SVGCircleElement>,
  ) => {
    const step = event.shiftKey ? 24 : 4;
    const delta: Record<string, Point> = {
      ArrowLeft: { x: -step, y: 0 },
      ArrowRight: { x: step, y: 0 },
      ArrowUp: { x: 0, y: -step },
      ArrowDown: { x: 0, y: step },
    };
    const move = delta[event.key];
    if (!move) return;
    event.preventDefault();
    const current = quad[index];
    moveCorner(
      index,
      clampPoint(
        { x: current.x + move.x, y: current.y + move.y },
        width,
        height,
      ),
    );
  };

  const handleCurveKey = (event: React.KeyboardEvent<SVGCircleElement>) => {
    const step = event.shiftKey ? 0.05 : 0.01;
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    onCurve(clampCurve(curve + (event.key === "ArrowUp" ? -step : step)));
  };

  const guidePoints = Array.from({ length: 33 }, (_, index) => {
    const x = (index / 32) * width;
    const y = height / 2 + curveOffset(index / 32, curve) * height;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ");

  return (
    <div className="relative overflow-hidden rounded-2xl bg-ink/85">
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

        <polyline
          pointerEvents="none"
          points={guidePoints}
          fill="none"
          stroke="#fbbf24"
          strokeWidth={stroke * 0.7}
          strokeDasharray={`${unit} ${unit * 0.7}`}
          opacity={Math.abs(curve) < 0.002 ? 0.45 : 0.95}
        />

        <g
          style={{ cursor: "ns-resize" }}
          onPointerDown={(event) => {
            event.preventDefault();
            event.stopPropagation();
            draggingCurveRef.current = true;
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
        >
          <circle
            cx={width / 2}
            cy={curveY}
            r={unit * 2.4}
            fill="transparent"
            role="slider"
            aria-label="Punto de curvatura de la página"
            aria-valuemin={-25}
            aria-valuemax={25}
            aria-valuenow={Math.round(curve * 100)}
            tabIndex={0}
            className="outline-none focus-visible:stroke-amber-300 focus-visible:stroke-2"
            onKeyDown={handleCurveKey}
          />
          <circle
            cx={width / 2}
            cy={curveY}
            r={unit * 1.05}
            fill="#fff7ed"
            stroke="#d97706"
            strokeWidth={stroke}
            className="pointer-events-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.5)]"
          />
          <path
            d={`M ${width / 2 - unit * 0.45} ${curveY} q ${unit * 0.45} ${-unit * 0.35} ${unit * 0.9} 0`}
            fill="none"
            stroke="#b45309"
            strokeWidth={stroke * 0.7}
            strokeLinecap="round"
            className="pointer-events-none"
          />
        </g>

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
        Ajusta las esquinas y, si el papel está curvado, el punto central
      </p>
    </div>
  );
}
