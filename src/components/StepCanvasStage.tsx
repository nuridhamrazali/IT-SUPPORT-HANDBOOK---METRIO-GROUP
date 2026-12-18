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

function resolveCanvasColor(color: string | undefined, fallback: string): string {
  const raw = (color || '').trim();
  if (!raw) return fallback;
  if (raw.startsWith('var(') && raw.endsWith(')') && typeof document !== 'undefined') {
    const varName = raw.slice(4, -1).trim();
    const resolved = getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
    return resolved || fallback;
  }
  return raw;
}

export function drawShape(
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
  const color = resolveCanvasColor(shape.color, defaultColor);
  const strokeWidth = Math.max(3, Math.round(Math.min(w, h) * 0.005));

  if (shape.type === 'square') {
    const left = Math.min(x1, x2);
    const top = Math.min(y1, y2);
    const rectW = Math.abs(x2 - x1);
    const rectH = Math.abs(y2 - y1);
    if (rectW < 2 && rectH < 2) return;

    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = strokeWidth;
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
  ctx.lineWidth = strokeWidth;
  ctx.beginPath();
  ctx.arc(x1, y1, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

export function drawArrow(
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

  const color = resolveCanvasColor(arrow.color, defaultColor);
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

export function drawMarker(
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
  const fillColor = resolveCanvasColor(marker.color, defaultColor);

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

function loadImageElement(src: string, useCors: boolean): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (useCors && !src.startsWith('data:') && !src.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }
    img.referrerPolicy = 'no-referrer';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image for annotation export.'));
    img.src = src;
  });
}

function encodeCanvasCompact(canvas: HTMLCanvasElement, maxDataUrlLen = 550_000): string {
  const pngUrl = canvas.toDataURL('image/png');
  if (pngUrl.length <= Math.min(maxDataUrlLen, 420_000)) {
    return pngUrl;
  }

  // Paint onto an opaque background before JPEG encoding so transparent edges never turn black
  const opaque = document.createElement('canvas');
  opaque.width = canvas.width;
  opaque.height = canvas.height;
  const octx = opaque.getContext('2d');
  if (octx) {
    octx.fillStyle = '#0f1f17';
    octx.fillRect(0, 0, opaque.width, opaque.height);
    octx.drawImage(canvas, 0, 0);
  }
  const sourceCanvas = octx ? opaque : canvas;

  for (const quality of [0.84, 0.74, 0.64]) {
    const jpgUrl = sourceCanvas.toDataURL('image/jpeg', quality);
    if (jpgUrl.length <= maxDataUrlLen) {
      return jpgUrl;
    }
  }

  // Final size-reduction pass for extremely detailed screenshots
  const downCanvas = document.createElement('canvas');
  const scale = Math.min(1, 1100 / Math.max(sourceCanvas.width, sourceCanvas.height));
  downCanvas.width = Math.max(1, Math.round(sourceCanvas.width * scale));
  downCanvas.height = Math.max(1, Math.round(sourceCanvas.height * scale));
  const dctx = downCanvas.getContext('2d');
  if (dctx) {
    dctx.drawImage(sourceCanvas, 0, 0, downCanvas.width, downCanvas.height);
    return downCanvas.toDataURL('image/jpeg', 0.72);
  }
  return sourceCanvas.toDataURL('image/jpeg', 0.64);
}

export async function compressDataUrlForDrive(dataUrl: string): Promise<string> {
  if (!dataUrl.startsWith('data:image/') || dataUrl.length <= 550_000) {
    return dataUrl;
  }
  const imgEl = await loadImageElement(dataUrl, false);
  const natW = imgEl.naturalWidth || 1600;
  const natH = imgEl.naturalHeight || 900;
  const maxDim = 1400;
  const scale = Math.min(1, maxDim / Math.max(natW, natH));
  const outW = Math.max(1, Math.round(natW * scale));
  const outH = Math.max(1, Math.round(natH * scale));
  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;
  ctx.drawImage(imgEl, 0, 0, outW, outH);
  return encodeCanvasCompact(canvas);
}

export async function renderAnnotatedImageToDataUrl(params: {
  imageSrc: string;
  arrows: NormalizedArrow[];
  markers: NormalizedMarker[];
  shapes: NormalizedShape[];
  getCachedDataUrl?: (src: string) => string | undefined;
  resolveBaseDataUrl?: (src: string) => Promise<string | null>;
}): Promise<string> {
  const {imageSrc, arrows, markers, shapes, getCachedDataUrl, resolveBaseDataUrl} = params;

  const drawAndExport = (imgEl: HTMLImageElement): string => {
    const natW = imgEl.naturalWidth || 1600;
    const natH = imgEl.naturalHeight || 900;
    const maxDim = 1400;
    const scale = Math.min(1, maxDim / Math.max(natW, natH));
    const outW = Math.max(1, Math.round(natW * scale));
    const outH = Math.max(1, Math.round(natH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not initialize canvas for image export.');
    }

    ctx.drawImage(imgEl, 0, 0, outW, outH);

    const styles = getComputedStyle(document.documentElement);
    const defaultArrowColor = styles.getPropertyValue('--arrow-red').trim() || '#f87171';
    const textMain = styles.getPropertyValue('--text-main').trim() || '#f8faf9';

    for (const shape of shapes) {
      drawShape(ctx, outW, outH, shape, defaultArrowColor);
    }
    for (const arrow of arrows) {
      drawArrow(ctx, outW, outH, arrow, defaultArrowColor);
    }
    for (const marker of markers) {
      drawMarker(ctx, outW, outH, marker, defaultArrowColor, textMain);
    }

    return encodeCanvasCompact(canvas);
  };

  // Fast-path: use in-memory data URL if available (instant, zero CORS issues)
  const cachedSrc = getCachedDataUrl?.(imageSrc);
  if (cachedSrc) {
    const safeImg = await loadImageElement(cachedSrc, false);
    return drawAndExport(safeImg);
  }

  let loadedImg: HTMLImageElement | null = null;
  if (imageSrc.startsWith('data:') || imageSrc.startsWith('blob:')) {
    loadedImg = await loadImageElement(imageSrc, false);
  } else {
    try {
      loadedImg = await loadImageElement(imageSrc, true);
    } catch {
      loadedImg = null;
    }
  }

  if (loadedImg) {
    try {
      return drawAndExport(loadedImg);
    } catch {
      // Fall through to server-side base64 fetch if canvas was tainted by CORS
    }
  }

  if (resolveBaseDataUrl) {
    const fallbackDataUrl = await resolveBaseDataUrl(imageSrc);
    if (fallbackDataUrl) {
      const safeImg = await loadImageElement(fallbackDataUrl, false);
      return drawAndExport(safeImg);
    }
  }

  throw new Error(
    'DRIVE_SOURCE_UNAVAILABLE: Unable to read the original image from Google Drive. Re-deploy Code.gs to enable re-flattening older Drive images.',
  );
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
