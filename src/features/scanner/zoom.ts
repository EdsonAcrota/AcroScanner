/**
 * Zoom y desplazamiento del lienzo de trabajo. El contenido se dibuja a un
 * tamaño base que cabe en la ventana (zoom 1) y se amplía con `scale`; `panX`
 * y `panY` mueven el contenido respecto a su posición centrada.
 */
export interface ZoomView {
  scale: number;
  panX: number;
  panY: number;
}

export interface Size {
  width: number;
  height: number;
}

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 8;
/** Factor de cada pulsación de los botones +/−. */
export const ZOOM_STEP = 1.5;

export const FIT_VIEW: ZoomView = { scale: 1, panX: 0, panY: 0 };

/** Tamaño base del contenido para que quepa entero en la ventana con `padding`. */
export function fitSize(viewport: Size, aspect: number, padding: number): Size {
  const availableWidth = Math.max(1, viewport.width - padding * 2);
  const availableHeight = Math.max(1, viewport.height - padding * 2);
  const width = Math.min(availableWidth, availableHeight * aspect);
  return { width, height: width / aspect };
}

export function clampScale(scale: number): number {
  if (!Number.isFinite(scale)) return MIN_ZOOM;
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, scale));
}

/**
 * Limita el desplazamiento: si el contenido ampliado cabe en la ventana queda
 * centrado; si no, sus bordes no pueden despegarse de los de la ventana más
 * allá de `slack` píxeles.
 */
export function clampView(
  view: ZoomView,
  viewport: Size,
  base: Size,
  slack = 0,
): ZoomView {
  const scale = clampScale(view.scale);
  const limit = (content: number, window: number) =>
    Math.max(0, (content - window) / 2 + slack);
  const maxX = limit(base.width * scale, viewport.width);
  const maxY = limit(base.height * scale, viewport.height);
  // `|| 0` evita el «-0», que no cambia nada pero confunde al comparar.
  const clamp = (value: number, max: number) =>
    Math.min(max, Math.max(-max, value)) || 0;
  return {
    scale,
    panX: clamp(view.panX, maxX),
    panY: clamp(view.panY, maxY),
  };
}

/** Esquina superior izquierda del contenido dentro de la ventana. */
export function contentOrigin(
  view: ZoomView,
  viewport: Size,
  base: Size,
): { x: number; y: number } {
  return {
    x: (viewport.width - base.width * view.scale) / 2 + view.panX,
    y: (viewport.height - base.height * view.scale) / 2 + view.panY,
  };
}

/**
 * Cambia el zoom manteniendo fijo el punto `(x, y)` de la ventana (el cursor o
 * el centro del pellizco): lo que estaba bajo el dedo sigue bajo el dedo.
 */
export function zoomAround(
  view: ZoomView,
  nextScale: number,
  x: number,
  y: number,
  viewport: Size,
  base: Size,
  slack = 0,
): ZoomView {
  const scale = clampScale(nextScale);
  const origin = contentOrigin(view, viewport, base);
  const contentX = (x - origin.x) / view.scale;
  const contentY = (y - origin.y) / view.scale;
  const nextOriginX = x - contentX * scale;
  const nextOriginY = y - contentY * scale;
  return clampView(
    {
      scale,
      panX: nextOriginX - (viewport.width - base.width * scale) / 2,
      panY: nextOriginY - (viewport.height - base.height * scale) / 2,
    },
    viewport,
    base,
    slack,
  );
}

/** Factor de zoom para un giro de la rueda (`deltaY` en píxeles). */
export function wheelFactor(deltaY: number, pinch: boolean): number {
  const speed = pinch ? 0.01 : 0.0022;
  const limited = Math.max(-120, Math.min(120, deltaY));
  return Math.exp(-limited * speed);
}
