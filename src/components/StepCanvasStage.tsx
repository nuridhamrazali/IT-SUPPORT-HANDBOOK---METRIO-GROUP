import {PointerEvent, useCallback, useEffect, useRef, useState} from 'react';

export interface NormalizedArrow {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color?: string;
  seq?: number;
}

export interface NormalizedMarker {
  id: string;
  x: number;
  y: number;
  label: number;
  color?: string;
  seq?: number;
}

export type ShapeType = 'circle' | 'square';

export interface NormalizedShape {
  id: string;
  type: ShapeType;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color?: string;
  seq?: number;
}

export type CanvasTool = 'arrow' | 'number' | 'circle' | 'square';

interface StepCanvasStageProps {
  stepId: string;
  imageSrc: string;
  altText: string;
  arrows: NormalizedArrow[];
  markers?: NormalizedMarker[];
  shapes?: NormalizedShape[];
  drawMode: boolean;
  activeTool?: CanvasTool;
  annotationColor?: string;
  onAddArrow?: (stepId: string, arrow: NormalizedArrow) => void;
  onAddMarker?: (stepId: string, marker: NormalizedMarker) => void;
  onAddShape?: (stepId: string, shape: NormalizedShape) => void;
  onImageLoadDims?: (stepId: string, w: number, h: number) => void;
}

function drawShape(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  shape: NormalizedShape,
  defaultColor: string,
) {
  const x1 = shape.x1 * w;
  const y1 = shape.y1 * h;
  const x2 = shape.x2 * w;
  const y2 = shape.y2 * h;
  const color = shape.color || defaultColor;

  if (shape.type === 'square') {
    const left = Math.min(x1, x2);
    const top = Math.min(y1, y2);
    const rectW = Math.abs(x2 - x1);
    const rectH = Math.abs(y2 - y1);
    if (rectW < 2 && rectH < 2) return;

    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.strokeRect(left, top, rectW, rectH);
    ctx.restore();
    return;
  }

  // Circle: center at drag start, radius from drag distance (transparent inside)
  const radius = Math.hypot(x2 - x1, y2 - y1);
  if (radius < 2) return;

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(x1, y1, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawArrow(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  arrow: NormalizedArrow,
  defaultColor: string,
) {
  const x1 = arrow.x1 * w;
  const y1 = arrow.y1 * h;
  const x2 = arrow.x2 * w;
  const y2 = arrow.y2 * h;

  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 2) return;

  const color = arrow.color || defaultColor;
  const strokeWidth = Math.max(3, Math.round(Math.min(w, h) * 0.008));
  const headLen = Math.min(len * 0.45, strokeWidth * 3.8);
  const angle = Math.atan2(dy, dx);

  const shaftEndX = x2 - Math.cos(angle) * (headLen * 0.65);
  const shaftEndY = y2 - Math.sin(angle) * (headLen * 0.65);

  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = strokeWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(shaftEndX, shaftEndY);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(
    x2 - headLen * Math.cos(angle - Math.PI / 6),
    y2 - headLen * Math.sin(angle - Math.PI / 6),
  );
  ctx.lineTo(
    x2 - headLen * Math.cos(angle + Math.PI / 6),
    y2 - headLen * Math.sin(angle + Math.PI / 6),
  );
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawMarker(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  marker: NormalizedMarker,
  defaultColor: string,
  textColor: string,
) {
  const cx = marker.x * w;
  const cy = marker.y * h;
  const radius = Math.max(12, Math.round(Math.min(w, h) * 0.028));
  const fillColor = marker.color || defaultColor;

  ctx.save();
  ctx.fillStyle = fillColor;
  ctx.strokeStyle = textColor;
  ctx.lineWidth = Math.max(2, Math.round(radius * 0.14));

  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = textColor;
  ctx.font = `700 ${Math.round(radius * 1.1)}px "Plus Jakarta Sans", "Segoe UI", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(marker.label), cx, cy + 0.5);
  ctx.restore();
}

export function StepCanvasStage({
  stepId,
  imageSrc,
  altText,
  arrows,
  markers = [],
  shapes = [],
  drawMode,
  activeTool = 'arrow',
  annotationColor,
  onAddArrow,
  onAddMarker,
  onAddShape,
  onImageLoadDims,
}: StepCanvasStageProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [draftArrow, setDraftArrow] = useState<NormalizedArrow | null>(null);
  const [draftShape, setDraftShape] = useState<NormalizedShape | null>(null);

  const resolveActiveColor = useCallback(() => {
    if (annotationColor) return annotationColor;
    return getComputedStyle(document.documentElement).getPropertyValue('--arrow-red').trim() || 'red';
  }, [annotationColor]);

  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const rect = container.getBoundingClientRect();
    const cssW = Math.max(1, Math.round(rect.width));
    const cssH = Math.max(1, Math.round(rect.height));
    const dpr = window.devicePixelRatio || 1;

    if (canvas.width !== cssW * dpr || canvas.height !== cssH * dpr) {
      canvas.width = cssW * dpr;
      canvas.height = cssH * dpr;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    const styles = getComputedStyle(document.documentElement);
    const defaultArrowColor = styles.getPropertyValue('--arrow-red').trim() || 'red';
    const textMain = styles.getPropertyValue('--text-main').trim() || 'white';

    for (const shape of shapes) {
      drawShape(ctx, cssW, cssH, shape, defaultArrowColor);
    }
    if (draftShape) {
      drawShape(ctx, cssW, cssH, draftShape, defaultArrowColor);
    }
    for (const arrow of arrows) {
      drawArrow(ctx, cssW, cssH, arrow, defaultArrowColor);
    }
    if (draftArrow) {
      drawArrow(ctx, cssW, cssH, draftArrow, defaultArrowColor);
    }
    for (const marker of markers) {
      drawMarker(ctx, cssW, cssH, marker, defaultArrowColor, textMain);
    }
  }, [arrows, markers, shapes, draftArrow, draftShape]);

  useEffect(() => {
    redraw();
  }, [redraw]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const observer = new ResizeObserver(() => redraw());
    observer.observe(container);
    return () => observer.disconnect();
  }, [redraw]);

  function toNormalizedCoords(clientX: number, clientY: number) {
    const container = containerRef.current;
    if (!container) return {x: 0, y: 0};
    const rect = container.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    const y = Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height)));
    return {x, y};
  }

  function handlePointerDown(e: PointerEvent<HTMLCanvasElement>) {
    if (!drawMode) return;
    e.preventDefault();
    const pt = toNormalizedCoords(e.clientX, e.clientY);
    const color = resolveActiveColor();

    if (activeTool === 'number') {
      onAddMarker?.(stepId, {
        id: `marker-${stepId}-${Date.now()}-${markers.length}`,
        x: pt.x,
        y: pt.y,
        label: markers.length + 1,
        color,
        seq: Date.now(),
      });
      return;
    }

    e.currentTarget.setPointerCapture(e.pointerId);

    if (activeTool === 'circle' || activeTool === 'square') {
      setDraftShape({
        id: `draft-shape-${stepId}-${Date.now()}`,
        type: activeTool,
        x1: pt.x,
        y1: pt.y,
        x2: pt.x,
        y2: pt.y,
        color,
      });
      return;
    }

    setDraftArrow({
      id: `draft-${stepId}-${Date.now()}`,
      x1: pt.x,
      y1: pt.y,
      x2: pt.x,
      y2: pt.y,
      color,
    });
  }

  function handlePointerMove(e: PointerEvent<HTMLCanvasElement>) {
    if (!draftArrow && !draftShape) return;
    const pt = toNormalizedCoords(e.clientX, e.clientY);
    if (draftShape) {
      setDraftShape((prev) => (prev ? {...prev, x2: pt.x, y2: pt.y} : null));
    }
    if (draftArrow) {
      setDraftArrow((prev) => (prev ? {...prev, x2: pt.x, y2: pt.y} : null));
    }
  }

  function finishDraft(e: PointerEvent<HTMLCanvasElement>) {
    if (!draftArrow && !draftShape) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const pt = toNormalizedCoords(e.clientX, e.clientY);

    if (draftShape) {
      const dist = Math.hypot(pt.x - draftShape.x1, pt.y - draftShape.y1);
      if (dist >= 0.015) {
        onAddShape?.(stepId, {
          id: `shape-${stepId}-${Date.now()}-${shapes.length}`,
          type: draftShape.type,
          x1: draftShape.x1,
          y1: draftShape.y1,
          x2: pt.x,
          y2: pt.y,
          color: draftShape.color,
          seq: Date.now(),
        });
      }
      setDraftShape(null);
    }

    if (draftArrow) {
      const dist = Math.hypot(pt.x - draftArrow.x1, pt.y - draftArrow.y1);
      if (dist >= 0.015) {
        onAddArrow?.(stepId, {
          id: `arrow-${stepId}-${Date.now()}-${arrows.length}`,
          x1: draftArrow.x1,
          y1: draftArrow.y1,
          x2: pt.x,
          y2: pt.y,
          color: draftArrow.color,
          seq: Date.now(),
        });
      }
      setDraftArrow(null);
    }
  }

  return (
    <div
      ref={containerRef}
      className="relative w-full overflow-hidden select-none"
      style={{
        borderRadius: 'var(--radius-md)',
        border: drawMode ? '1px solid var(--accent-gold)' : '1px solid var(--glass-border)',
        background: 'var(--input-bg)',
      }}
    >
      <img
        src={imageSrc}
        alt={altText}
        draggable={false}
        referrerPolicy="no-referrer"
        onLoad={(e) => {
          onImageLoadDims?.(
            stepId,
            e.currentTarget.naturalWidth || 1600,
            e.currentTarget.naturalHeight || 900,
          );
          redraw();
        }}
        className="block w-full h-auto select-none pointer-events-none"
      />
      <canvas
        ref={canvasRef}
        id={`step-canvas-${stepId}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDraft}
        onPointerCancel={finishDraft}
        className="absolute inset-0 w-full h-full"
        style={{
          cursor: drawMode ? 'crosshair' : 'default',
          pointerEvents: drawMode ? 'auto' : 'none',
          touchAction: drawMode ? 'none' : 'auto',
        }}
      />
    </div>
  );
}
