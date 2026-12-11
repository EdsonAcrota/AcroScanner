import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { FitScreenIcon, ZoomInIcon, ZoomOutIcon } from "../../components/icons";
import { IconButton } from "./EditorUi";
import {
  clampView,
  contentOrigin,
  FIT_VIEW,
  fitSize,
  MAX_ZOOM,
  MIN_ZOOM,
  wheelFactor,
  ZOOM_STEP,
  zoomAround,
  type Size,
  type ZoomView,
} from "./zoom";

interface ZoomCanvasProps {
  /** Ancho / alto del contenido. */
  aspect: number;
  /** Nombre del área de trabajo para lectores de pantalla. */
  label: string;
  /** Recibe el zoom actual para mantener los puntos del mismo tamaño. */
  children: (zoom: number) => ReactNode;
  /** Herramientas que se muestran junto a los controles de zoom. */
  tools?: ReactNode;
  /** Avisos sobre el lienzo (no se amplían). */
  overlay?: ReactNode;
  /** Dato corto a la izquierda de la barra (por ejemplo, el tamaño). */
  info?: ReactNode;
  /** Separación entre el contenido y el borde con zoom 1. */
  padding?: number;
}

/** Píxeles que el contenido ampliado puede separarse del borde de la ventana. */
const PAN_SLACK = 48;

/**
 * Lienzo de trabajo con zoom: rueda del mouse, pellizco con dos dedos y
 * botones +/−. Con zoom, arrastrar un espacio vacío desplaza la vista; los
 * puntos del contenido siguen siendo arrastrables porque detienen el evento.
 */
export function ZoomCanvas({
  aspect,
  label,
  children,
  tools,
  overlay,
  info,
  padding = 24,
}: ZoomCanvasProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState<Size>({ width: 0, height: 0 });
  const [view, setView] = useState<ZoomView>(FIT_VIEW);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{
    view: ZoomView;
    distance: number;
    midX: number;
    midY: number;
    moved: boolean;
  } | null>(null);
  const suppressClick = useRef(false);

  const base = fitSize(viewport, aspect, padding);
  const ready = viewport.width > 0 && viewport.height > 0;

  useLayoutEffect(() => {
    const element = viewportRef.current;
    if (!element) return;
    const update = () =>
      setViewport({
        width: element.clientWidth,
        height: element.clientHeight,
      });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Si cambia la ventana o la forma del contenido, el desplazamiento se ajusta.
  useEffect(() => {
    setView((current) => clampView(current, viewport, base, PAN_SLACK));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewport.width, viewport.height, aspect]);

  const localPoint = (clientX: number, clientY: number) => {
    const rect = viewportRef.current?.getBoundingClientRect();
    return {
      x: clientX - (rect?.left ?? 0),
      y: clientY - (rect?.top ?? 0),
    };
  };

  const zoomTo = useCallback(
    (scale: number, x?: number, y?: number) => {
      setView((current) =>
        zoomAround(
          current,
          scale,
          x ?? viewport.width / 2,
          y ?? viewport.height / 2,
          viewport,
          base,
          PAN_SLACK,
        ),
      );
    },
    [viewport, base],
  );

  // La rueda necesita un oyente no pasivo para poder evitar el desplazamiento
  // de la página.
  useEffect(() => {
    const element = viewportRef.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = element.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
      setView((current) =>
        zoomAround(
          current,
          current.scale * wheelFactor(delta, event.ctrlKey),
          x,
          y,
          { width: rect.width, height: rect.height },
          fitSize({ width: rect.width, height: rect.height }, aspect, padding),
          PAN_SLACK,
        ),
      );
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, [aspect, padding]);

  const startGesture = () => {
    const points = [...pointers.current.values()];
    if (points.length === 0) {
      gesture.current = null;
      return;
    }
    const [a, b = a] = points;
    gesture.current = {
      view,
      distance: Math.hypot(b.x - a.x, b.y - a.y),
      midX: (a.x + b.x) / 2,
      midY: (a.y + b.y) / 2,
      moved: gesture.current?.moved ?? false,
    };
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    pointers.current.set(
      event.pointerId,
      localPoint(event.clientX, event.clientY),
    );
    if (pointers.current.size === 1) gesture.current = null;
    startGesture();
    if (gesture.current) gesture.current.moved = false;
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(
      event.pointerId,
      localPoint(event.clientX, event.clientY),
    );
    const start = gesture.current;
    if (!start) return;
    const points = [...pointers.current.values()];
    const [a, b = a] = points;
    const midX = (a.x + b.x) / 2;
    const midY = (a.y + b.y) / 2;
    const dx = midX - start.midX;
    const dy = midY - start.midY;
    if (Math.hypot(dx, dy) > 4 || points.length >= 2) start.moved = true;
    // Se captura el puntero solo al arrastrar: un toque simple sigue llegando
    // a la imagen (por ejemplo, para elegir un color).
    if (
      start.moved &&
      !event.currentTarget.hasPointerCapture(event.pointerId)
    ) {
      event.currentTarget.setPointerCapture(event.pointerId);
    }

    if (points.length >= 2 && start.distance > 0) {
      // Pellizco: zoom alrededor del punto medio y desplazamiento a la vez.
      const distance = Math.hypot(b.x - a.x, b.y - a.y);
      const zoomed = zoomAround(
        start.view,
        start.view.scale * (distance / start.distance),
        start.midX,
        start.midY,
        viewport,
        base,
        PAN_SLACK,
      );
      setView(
        clampView(
          { ...zoomed, panX: zoomed.panX + dx, panY: zoomed.panY + dy },
          viewport,
          base,
          PAN_SLACK,
        ),
      );
    } else if (start.view.scale > 1) {
      setView(
        clampView(
          {
            ...start.view,
            panX: start.view.panX + dx,
            panY: start.view.panY + dy,
          },
          viewport,
          base,
          PAN_SLACK,
        ),
      );
    }
  };

  const handlePointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.delete(event.pointerId);
    const moved = gesture.current?.moved ?? false;
    if (moved) suppressClick.current = true;
    startGesture();
    if (gesture.current) gesture.current.moved = moved;
  };

  const origin = contentOrigin(view, viewport, base);
  const percent = Math.round(view.scale * 100);

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        ref={viewportRef}
        data-zoom-viewport=""
        data-zoom={view.scale.toFixed(2)}
        role="region"
        aria-label={label}
        className={`editor-canvas relative min-h-0 flex-1 touch-none select-none overflow-hidden ${
          view.scale > 1 ? "cursor-grab active:cursor-grabbing" : ""
        }`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onClickCapture={(event) => {
          // Un arrastre para desplazar no cuenta como toque sobre la imagen.
          if (suppressClick.current) {
            suppressClick.current = false;
            event.stopPropagation();
            event.preventDefault();
          }
        }}
      >
        {ready && (
          <div
            data-zoom-content=""
            className="absolute left-0 top-0 origin-top-left will-change-transform"
            style={{
              width: base.width,
              height: base.height,
              transform: `translate(${origin.x}px, ${origin.y}px) scale(${view.scale})`,
            }}
          >
            {children(view.scale)}
          </div>
        )}
        {overlay}
      </div>

      <div className="relative flex h-14 shrink-0 items-center justify-center border-t border-white/[0.06] bg-[#161a19] px-3">
        {info && (
          <span className="absolute left-4 top-1/2 hidden -translate-y-1/2 text-[11px] font-medium tabular-nums text-white/55 lg:block">
            {info}
          </span>
        )}
        <div
          role="toolbar"
          aria-label="Herramientas del lienzo"
          className="glass-bar flex items-center gap-0.5 rounded-2xl p-1"
        >
          {tools}
          {tools && (
            <span className="mx-1 h-5 w-px bg-white/15" aria-hidden="true" />
          )}
          <IconButton
            label="Alejar"
            tooltip="Alejar (rueda hacia abajo)"
            dark
            disabled={view.scale <= MIN_ZOOM}
            onClick={() => zoomTo(view.scale / ZOOM_STEP)}
          >
            <ZoomOutIcon className="h-[18px] w-[18px]" />
          </IconButton>
          <button
            type="button"
            onClick={() => setView(FIT_VIEW)}
            aria-label={`Zoom ${percent} %. Ajustar a la pantalla`}
            title="Ajustar a la pantalla"
            data-testid="zoom-level"
            className="min-w-[3.25rem] rounded-xl px-1.5 py-1.5 text-center text-[11px] font-semibold tabular-nums text-white/80 transition hover:bg-white/10 hover:text-white"
          >
            {percent} %
          </button>
          <IconButton
            label="Acercar"
            tooltip="Acercar (rueda hacia arriba o pellizco)"
            dark
            disabled={view.scale >= MAX_ZOOM}
            onClick={() => zoomTo(view.scale * ZOOM_STEP)}
          >
            <ZoomInIcon className="h-[18px] w-[18px]" />
          </IconButton>
          <IconButton
            label="Ajustar a la pantalla"
            dark
            disabled={view.scale === 1 && view.panX === 0 && view.panY === 0}
            onClick={() => setView(FIT_VIEW)}
          >
            <FitScreenIcon className="h-[18px] w-[18px]" />
          </IconButton>
        </div>
      </div>
    </div>
  );
}
