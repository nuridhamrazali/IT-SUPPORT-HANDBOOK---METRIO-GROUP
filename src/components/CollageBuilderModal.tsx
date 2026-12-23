import {
  ChangeEvent,
  PointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  WheelEvent,
} from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ImagePlus,
  LayoutGrid,
  Maximize2,
  Minimize2,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import {StepImage} from '../utils/appsScriptTemplates';
import {compressDataUrlForDrive} from './StepCanvasStage';

export type CollageLayoutId =
  | 'side-by-side'
  | 'stacked'
  | 'portrait-left-landscape-right'
  | 'landscape-left-portrait-right'
  | 'one-plus-two'
  | 'two-plus-one'
  | 'two-portrait-top'
  | 'landscape-top-two-portrait'
  | 'three-columns'
  | 'grid-2x2';

export type CollageAspectId = '16:9' | '4:3' | '1:1' | '3:4';

interface CollageSlotItem {
  id: string;
  previewSrc: string;
  safeSrc?: string;
  name: string;
  natWidth: number;
  natHeight: number;
  fit: 'cover' | 'contain';
  zoom: number;
  offsetX: number; // -1..1
  offsetY: number; // -1..1
}

interface SlotRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface CollageBuilderModalProps {
  open: boolean;
  stepTitle: string;
  existingStepImages: StepImage[];
  getCachedDataUrl: (src: string) => string | undefined;
  resolveBaseDataUrl: (src: string) => Promise<string | null>;
  onClose: () => void;
  onConfirmCollage: (dataUrl: string, fileName: string) => Promise<void>;
}

const LAYOUT_PRESETS: {
  id: CollageLayoutId;
  label: string;
  slots: number;
  defaultAspect?: CollageAspectId;
  slotHints?: string[];
}[] = [
  {id: 'side-by-side', label: '2 Side-by-Side', slots: 2},
  {id: 'stacked', label: '2 Stacked', slots: 2},
  {
    id: 'portrait-left-landscape-right',
    label: '1 Portrait + 1 Land.',
    slots: 2,
    defaultAspect: '16:9',
    slotHints: ['Portrait', 'Landscape'],
  },
  {
    id: 'landscape-left-portrait-right',
    label: '1 Land. + 1 Portrait',
    slots: 2,
    defaultAspect: '16:9',
    slotHints: ['Landscape', 'Portrait'],
  },
  {
    id: 'two-portrait-top',
    label: '2 Portrait + 1 Land.',
    slots: 3,
    defaultAspect: '3:4',
    slotHints: ['Portrait', 'Portrait', 'Landscape'],
  },
  {
    id: 'landscape-top-two-portrait',
    label: '1 Land. + 2 Portrait',
    slots: 3,
    defaultAspect: '3:4',
    slotHints: ['Landscape', 'Portrait', 'Portrait'],
  },
  {id: 'one-plus-two', label: '1 Left + 2 Right', slots: 3},
  {id: 'two-plus-one', label: '2 Left + 1 Right', slots: 3},
  {id: 'three-columns', label: '3 Columns', slots: 3},
  {id: 'grid-2x2', label: '4 Grid (2×2)', slots: 4},
];

const ASPECT_PRESETS: {id: CollageAspectId; label: string; ratio: number; outW: number; outH: number}[] = [
  {id: '16:9', label: '16:9 Wide', ratio: 16 / 9, outW: 1400, outH: 788},
  {id: '4:3', label: '4:3 Standard', ratio: 4 / 3, outW: 1400, outH: 1050},
  {id: '1:1', label: '1:1 Square', ratio: 1, outW: 1200, outH: 1200},
  {id: '3:4', label: '3:4 Portrait', ratio: 3 / 4, outW: 1050, outH: 1400},
];

const GAP_OPTIONS = [
  {label: 'None', value: 0},
  {label: 'Tight', value: 8},
  {label: 'Wide', value: 16},
];

const BG_OPTIONS = [
  {label: 'Forest Dark', value: '#0d1e16'},
  {label: 'Slate', value: '#1e293b'},
  {label: 'White', value: '#f8fafc'},
];

function computeSlotRects(
  layout: CollageLayoutId,
  width: number,
  height: number,
  gap: number,
): SlotRect[] {
  const pad = gap;
  const innerW = Math.max(10, width - pad * 2);
  const innerH = Math.max(10, height - pad * 2);

  if (layout === 'side-by-side') {
    const w = (innerW - gap) / 2;
    return [
      {x: pad, y: pad, w, h: innerH},
      {x: pad + w + gap, y: pad, w, h: innerH},
    ];
  }

  if (layout === 'stacked') {
    const h = (innerH - gap) / 2;
    return [
      {x: pad, y: pad, w: innerW, h},
      {x: pad, y: pad + h + gap, w: innerW, h},
    ];
  }

  if (layout === 'portrait-left-landscape-right') {
    const portraitW = (innerW - gap) * 0.31;
    const landscapeW = innerW - gap - portraitW;
    return [
      {x: pad, y: pad, w: portraitW, h: innerH},
      {x: pad + portraitW + gap, y: pad, w: landscapeW, h: innerH},
    ];
  }

  if (layout === 'landscape-left-portrait-right') {
    const landscapeW = (innerW - gap) * 0.69;
    const portraitW = innerW - gap - landscapeW;
    return [
      {x: pad, y: pad, w: landscapeW, h: innerH},
      {x: pad + landscapeW + gap, y: pad, w: portraitW, h: innerH},
    ];
  }

  if (layout === 'one-plus-two') {
    const leftW = (innerW - gap) * 0.54;
    const rightW = innerW - gap - leftW;
    const rightH = (innerH - gap) / 2;
    return [
      {x: pad, y: pad, w: leftW, h: innerH},
      {x: pad + leftW + gap, y: pad, w: rightW, h: rightH},
      {x: pad + leftW + gap, y: pad + rightH + gap, w: rightW, h: rightH},
    ];
  }

  if (layout === 'two-plus-one') {
    const rightW = (innerW - gap) * 0.54;
    const leftW = innerW - gap - rightW;
    const leftH = (innerH - gap) / 2;
    return [
      {x: pad, y: pad, w: leftW, h: leftH},
      {x: pad, y: pad + leftH + gap, w: leftW, h: leftH},
      {x: pad + leftW + gap, y: pad, w: rightW, h: innerH},
    ];
  }

  if (layout === 'two-portrait-top') {
    const topH = (innerH - gap) * 0.6;
    const bottomH = innerH - gap - topH;
    const colW = (innerW - gap) / 2;
    return [
      {x: pad, y: pad, w: colW, h: topH},
      {x: pad + colW + gap, y: pad, w: colW, h: topH},
      {x: pad, y: pad + topH + gap, w: innerW, h: bottomH},
    ];
  }

  if (layout === 'landscape-top-two-portrait') {
    const topH = (innerH - gap) * 0.4;
    const bottomH = innerH - gap - topH;
    const colW = (innerW - gap) / 2;
    return [
      {x: pad, y: pad, w: innerW, h: topH},
      {x: pad, y: pad + topH + gap, w: colW, h: bottomH},
      {x: pad + colW + gap, y: pad + topH + gap, w: colW, h: bottomH},
    ];
  }

  if (layout === 'three-columns') {
    const w = (innerW - gap * 2) / 3;
    return [
      {x: pad, y: pad, w, h: innerH},
      {x: pad + w + gap, y: pad, w, h: innerH},
      {x: pad + (w + gap) * 2, y: pad, w, h: innerH},
    ];
  }

  // grid-2x2
  const w = (innerW - gap) / 2;
  const h = (innerH - gap) / 2;
  return [
    {x: pad, y: pad, w, h},
    {x: pad + w + gap, y: pad, w, h},
    {x: pad, y: pad + h + gap, w, h},
    {x: pad + w + gap, y: pad + h + gap, w, h},
  ];
}

function computeImageDrawBox(
  slotW: number,
  slotH: number,
  natW: number,
  natH: number,
  fit: 'cover' | 'contain',
  zoom: number,
  offsetX: number,
  offsetY: number,
) {
  const safeNatW = Math.max(1, natW);
  const safeNatH = Math.max(1, natH);
  const baseScale =
    fit === 'contain'
      ? Math.min(slotW / safeNatW, slotH / safeNatH)
      : Math.max(slotW / safeNatW, slotH / safeNatH);
  const drawW = safeNatW * baseScale * zoom;
  const drawH = safeNatH * baseScale * zoom;
  const maxShiftX = Math.abs(drawW - slotW) / 2;
  const maxShiftY = Math.abs(drawH - slotH) / 2;
  const drawX = (slotW - drawW) / 2 + offsetX * maxShiftX;
  const drawY = (slotH - drawH) / 2 + offsetY * maxShiftY;
  return {drawX, drawY, drawW, drawH, maxShiftX, maxShiftY};
}

function clampUnit(val: number): number {
  return Math.max(-1, Math.min(1, val));
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (ev) => {
      if (typeof ev.target?.result === 'string') {
        resolve(ev.target.result);
      } else {
        reject(new Error(`Could not read ${file.name}.`));
      }
    };
    reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
    reader.readAsDataURL(file);
  });
}

function loadImgElement(src: string, useCors = false): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (useCors && !src.startsWith('data:') && !src.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }
    img.referrerPolicy = 'no-referrer';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image.'));
    img.src = src;
  });
}

export function CollageBuilderModal({
  open,
  stepTitle,
  existingStepImages,
  getCachedDataUrl,
  resolveBaseDataUrl,
  onClose,
  onConfirmCollage,
}: CollageBuilderModalProps) {
  const [layout, setLayout] = useState<CollageLayoutId>('side-by-side');
  const [aspect, setAspect] = useState<CollageAspectId>('16:9');
  const [gap, setGap] = useState<number>(8);
  const [bgColor, setBgColor] = useState<string>('#0d1e16');
  const [items, setItems] = useState<CollageSlotItem[]>([]);
  const [selectedIndex, setSelectedIndex] = useState<number>(0);
  const [stageSize, setStageSize] = useState<{w: number; h: number}>({w: 640, h: 360});
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    slotIndex: number;
    startX: number;
    startY: number;
    startOffsetX: number;
    startOffsetY: number;
    maxShiftX: number;
    maxShiftY: number;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrorMsg('');
    setBusy(false);
  }, [open]);

  const activeLayoutMeta = useMemo(
    () => LAYOUT_PRESETS.find((l) => l.id === layout) ?? LAYOUT_PRESETS[0],
    [layout],
  );
  const activeAspectMeta = useMemo(
    () => ASPECT_PRESETS.find((a) => a.id === aspect) ?? ASPECT_PRESETS[0],
    [aspect],
  );

  useEffect(() => {
    const el = stageRef.current;
    if (!el || !open) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 10 && rect.height > 10) {
        setStageSize({w: rect.width, h: rect.height});
      }
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [open, aspect]);

  const previewRects = useMemo(
    () => computeSlotRects(layout, stageSize.w, stageSize.h, gap * (stageSize.w / activeAspectMeta.outW)),
    [layout, stageSize.w, stageSize.h, gap, activeAspectMeta.outW],
  );

  const selectedItem = items[selectedIndex] ?? null;

  const autoSelectLayoutForCount = useCallback((count: number) => {
    if (count === 2) setLayout('side-by-side');
    else if (count === 3) setLayout('one-plus-two');
    else if (count >= 4) setLayout('grid-2x2');
  }, []);

  async function handleFilesAdded(e: ChangeEvent<HTMLInputElement>) {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (files.length === 0) return;

    setErrorMsg('');
    try {
      const added: CollageSlotItem[] = [];
      const remainingSlots = Math.max(0, 4 - items.length);
      const chosenFiles = files.slice(0, Math.max(remainingSlots, 1));
      if (remainingSlots === 0) {
        setErrorMsg('Collages support up to 4 images. Remove a photo first to add another.');
        return;
      }

      for (let i = 0; i < chosenFiles.length; i += 1) {
        const file = chosenFiles[i];
        const rawUrl = await readFileAsDataUrl(file);
        const compressedUrl = await compressDataUrlForDrive(rawUrl);
        const imgEl = await loadImgElement(compressedUrl, false);
        added.push({
          id: `col-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
          previewSrc: compressedUrl,
          safeSrc: compressedUrl,
          name: file.name,
          natWidth: imgEl.naturalWidth || 1600,
          natHeight: imgEl.naturalHeight || 900,
          fit: 'cover',
          zoom: 1,
          offsetX: 0,
          offsetY: 0,
        });
      }

      const nextList = [...items, ...added].slice(0, 4);
      const wasEmptyOrSmall = items.length < 2;
      setItems(nextList);
      setSelectedIndex(items.length < nextList.length ? items.length : 0);
      if (wasEmptyOrSmall && nextList.length >= 2) {
        autoSelectLayoutForCount(nextList.length);
      } else if (nextList.length > activeLayoutMeta.slots) {
        autoSelectLayoutForCount(nextList.length);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load selected image.');
    }
  }

  async function handleAddExistingStepImage(stepImg: StepImage) {
    if (items.length >= 4) {
      setErrorMsg('Collages support up to 4 images. Remove a photo first to add another.');
      return;
    }
    setErrorMsg('');
    try {
      const cached = getCachedDataUrl(stepImg.imageSrc);
      const safeSrc =
        cached ||
        (stepImg.imageSrc.startsWith('data:') ? stepImg.imageSrc : undefined);
      const previewSrc = safeSrc || stepImg.annotatedImageSrc || stepImg.imageSrc;

      let natWidth = stepImg.imgWidth || 1600;
      let natHeight = stepImg.imgHeight || 900;
      try {
        const probe = await loadImgElement(previewSrc, false);
        natWidth = probe.naturalWidth || natWidth;
        natHeight = probe.naturalHeight || natHeight;
      } catch {
        // Keep stored metadata dimensions
      }

      const nextItem: CollageSlotItem = {
        id: `col-step-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        previewSrc,
        safeSrc,
        name: stepImg.imageName || 'screenshot.png',
        natWidth,
        natHeight,
        fit: 'cover',
        zoom: 1,
        offsetX: 0,
        offsetY: 0,
      };
      const nextList = [...items, nextItem];
      const wasSmall = items.length < 2;
      setItems(nextList);
      setSelectedIndex(nextList.length - 1);
      if (wasSmall && nextList.length >= 2) {
        autoSelectLayoutForCount(nextList.length);
      } else if (nextList.length > activeLayoutMeta.slots) {
        autoSelectLayoutForCount(nextList.length);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to add step image.');
    }
  }

  function updateItemAt(idx: number, updater: (item: CollageSlotItem) => CollageSlotItem) {
    setItems((prev) => prev.map((it, i) => (i === idx ? updater(it) : it)));
  }

  function moveItem(fromIdx: number, dir: -1 | 1) {
    const toIdx = fromIdx + dir;
    if (toIdx < 0 || toIdx >= items.length) return;
    setItems((prev) => {
      const next = [...prev];
      const temp = next[fromIdx];
      next[fromIdx] = next[toIdx];
      next[toIdx] = temp;
      return next;
    });
    setSelectedIndex(toIdx);
  }

  function removeItemAt(idx: number) {
    setItems((prev) => prev.filter((_, i) => i !== idx));
    setSelectedIndex((curr) => {
      if (curr === idx) return Math.max(0, idx - 1);
      if (curr > idx) return curr - 1;
      return curr;
    });
  }

  function handleSlotPointerDown(
    slotIndex: number,
    slotRect: SlotRect,
    e: PointerEvent<HTMLDivElement>,
  ) {
    const item = items[slotIndex];
    if (!item) return;
    e.preventDefault();
    setSelectedIndex(slotIndex);

    const box = computeImageDrawBox(
      slotRect.w,
      slotRect.h,
      item.natWidth,
      item.natHeight,
      item.fit,
      item.zoom,
      item.offsetX,
      item.offsetY,
    );

    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      slotIndex,
      startX: e.clientX,
      startY: e.clientY,
      startOffsetX: item.offsetX,
      startOffsetY: item.offsetY,
      maxShiftX: box.maxShiftX,
      maxShiftY: box.maxShiftY,
    };
  }

  function handleSlotPointerMove(e: PointerEvent<HTMLDivElement>) {
    const drag = dragStateRef.current;
    if (!drag) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    const nextOffsetX =
      drag.maxShiftX > 1 ? clampUnit(drag.startOffsetX + dx / drag.maxShiftX) : drag.startOffsetX;
    const nextOffsetY =
      drag.maxShiftY > 1 ? clampUnit(drag.startOffsetY + dy / drag.maxShiftY) : drag.startOffsetY;

    updateItemAt(drag.slotIndex, (it) => ({
      ...it,
      offsetX: Number(nextOffsetX.toFixed(3)),
      offsetY: Number(nextOffsetY.toFixed(3)),
    }));
  }

  function handleSlotPointerUp(e: PointerEvent<HTMLDivElement>) {
    if (!dragStateRef.current) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragStateRef.current = null;
  }

  function handleSlotWheel(slotIndex: number, e: WheelEvent<HTMLDivElement>) {
    if (!items[slotIndex]) return;
    e.preventDefault();
    setSelectedIndex(slotIndex);
    const delta = e.deltaY < 0 ? 0.1 : -0.1;
    updateItemAt(slotIndex, (it) => ({
      ...it,
      zoom: Number(Math.max(1, Math.min(3, it.zoom + delta)).toFixed(2)),
    }));
  }

  async function resolveSafeImageForCanvas(item: CollageSlotItem): Promise<HTMLImageElement> {
    if (item.safeSrc) {
      return loadImgElement(item.safeSrc, false);
    }
    try {
      const corsImg = await loadImgElement(item.previewSrc, true);
      // Probe canvas taint
      const probeCanvas = document.createElement('canvas');
      probeCanvas.width = 2;
      probeCanvas.height = 2;
      const pctx = probeCanvas.getContext('2d');
      if (pctx) {
        pctx.drawImage(corsImg, 0, 0, 2, 2);
        probeCanvas.toDataURL('image/png');
      }
      return corsImg;
    } catch {
      const fallback = await resolveBaseDataUrl(item.previewSrc);
      if (fallback) {
        return loadImgElement(fallback, false);
      }
      throw new Error(
        `Could not read "${item.name}" from Google Drive for collage export. Upload the file directly or re-deploy Code.gs.`,
      );
    }
  }

  async function handleGenerateAndSaveCollage() {
    if (items.length < 2) {
      setErrorMsg('Add at least 2 photos to create a collage.');
      return;
    }

    setBusy(true);
    setErrorMsg('');
    try {
      const {outW, outH} = activeAspectMeta;
      const rects = computeSlotRects(layout, outW, outH, gap);
      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Could not initialize collage canvas.');
      }

      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, outW, outH);

      const usedSlots = Math.min(rects.length, items.length);
      for (let i = 0; i < usedSlots; i += 1) {
        const rect = rects[i];
        const item = items[i];
        const imgEl = await resolveSafeImageForCanvas(item);
        const natW = imgEl.naturalWidth || item.natWidth || 1600;
        const natH = imgEl.naturalHeight || item.natHeight || 900;
        const box = computeImageDrawBox(
          rect.w,
          rect.h,
          natW,
          natH,
          item.fit,
          item.zoom,
          item.offsetX,
          item.offsetY,
        );

        ctx.save();
        ctx.beginPath();
        const radius = gap > 0 ? 8 : 0;
        if (radius > 0 && typeof ctx.roundRect === 'function') {
          ctx.roundRect(rect.x, rect.y, rect.w, rect.h, radius);
        } else {
          ctx.rect(rect.x, rect.y, rect.w, rect.h);
        }
        ctx.clip();

        if (item.fit === 'contain') {
          ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
          ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
        }

        ctx.drawImage(imgEl, rect.x + box.drawX, rect.y + box.drawY, box.drawW, box.drawH);
        ctx.restore();
      }

      const rawDataUrl = canvas.toDataURL('image/png');
      const compactDataUrl = await compressDataUrlForDrive(rawDataUrl);
      const ext = compactDataUrl.startsWith('data:image/jpeg') ? 'jpg' : 'png';
      const fileName = `collage-${usedSlots}up-${Date.now()}.${ext}`;
      await onConfirmCollage(compactDataUrl, fileName);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to build collage.');
    } finally {
      setBusy(false);
    }
  }

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5"
      style={{
        background: 'color-mix(in srgb, var(--bg-base) 86%, transparent)',
        backdropFilter: 'blur(var(--blur-amount))',
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="collage-modal-title"
    >
      <div className="glass-panel w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden p-5 sm:p-6">
        {/* Header */}
        <div
          className="flex flex-wrap items-start justify-between gap-4 pb-4 mb-4 border-b shrink-0"
          style={{borderColor: 'var(--glass-border)'}}
        >
          <div>
            <p className="label-kicker mb-1">Collage Studio</p>
            <h2
              id="collage-modal-title"
              className="text-xl sm:text-2xl font-bold"
              style={{color: 'var(--text-main)'}}
            >
              Create Screenshot Collage
            </h2>
            <p className="text-xs sm:text-sm mt-0.5" style={{color: 'var(--text-muted)'}}>
              {stepTitle || 'Current Step'} · Drag any photo inside its frame to adjust position, or reorder slots.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="btn-secondary p-2 shrink-0 cursor-pointer disabled:opacity-50"
            aria-label="Close collage builder"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Main Studio Split */}
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-6 flex-1 min-h-0 overflow-y-auto pr-1">
          {/* Left: Interactive Live Collage Canvas */}
          <div className="flex flex-col gap-3 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={(e) => void handleFilesAdded(e)}
                  className="sr-only"
                />
                <button
                  type="button"
                  disabled={busy || items.length >= 4}
                  onClick={() => fileInputRef.current?.click()}
                  className="btn-primary px-3.5 py-2 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span>{items.length === 0 ? 'Upload Photos (2–4)' : 'Add Photo(s)'}</span>
                </button>

                <span className="text-xs tabular-nums" style={{color: 'var(--text-muted)'}}>
                  {items.length} / {activeLayoutMeta.slots} slots filled
                </span>
              </div>

              <span className="text-xs" style={{color: 'var(--text-muted)'}}>
                Drag image to pan · Scroll to zoom
              </span>
            </div>

            {existingStepImages.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 py-1">
                <span className="text-xs font-semibold shrink-0" style={{color: 'var(--text-muted)'}}>
                  Reuse from step:
                </span>
                {existingStepImages.map((stImg, sIdx) => (
                  <button
                    key={stImg.id}
                    type="button"
                    disabled={busy || items.length >= 4}
                    onClick={() => void handleAddExistingStepImage(stImg)}
                    className="btn-secondary px-2.5 py-1 text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <img
                      src={stImg.annotatedImageSrc || stImg.imageSrc}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="w-5 h-3.5 object-cover rounded-sm"
                    />
                    <span>+ Image {sIdx + 1}</span>
                  </button>
                ))}
              </div>
            )}

            {/* Collage Preview Frame */}
            <div className="flex-1 flex items-center justify-center callout-box p-3 sm:p-4 min-h-[280px]">
              <div
                ref={stageRef}
                className="relative w-full max-w-[740px] overflow-hidden select-none"
                style={{
                  aspectRatio: `${activeAspectMeta.outW} / ${activeAspectMeta.outH}`,
                  maxWidth:
                    activeAspectMeta.ratio < 1
                      ? '400px'
                      : activeAspectMeta.ratio === 1
                        ? '520px'
                        : '740px',
                  backgroundColor: bgColor,
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--glass-border)',
                }}
              >
                {previewRects.map((rect, slotIdx) => {
                  const item = items[slotIdx];
                  const isSelected = selectedIndex === slotIdx && Boolean(item);
                  const box = item
                    ? computeImageDrawBox(
                        rect.w,
                        rect.h,
                        item.natWidth,
                        item.natHeight,
                        item.fit,
                        item.zoom,
                        item.offsetX,
                        item.offsetY,
                      )
                    : null;

                  return (
                    <div
                      key={slotIdx}
                      onPointerDown={(e) => handleSlotPointerDown(slotIdx, rect, e)}
                      onPointerMove={handleSlotPointerMove}
                      onPointerUp={handleSlotPointerUp}
                      onPointerCancel={handleSlotPointerUp}
                      onWheel={(e) => handleSlotWheel(slotIdx, e)}
                      className="absolute overflow-hidden transition-colors"
                      style={{
                        left: `${rect.x}px`,
                        top: `${rect.y}px`,
                        width: `${rect.w}px`,
                        height: `${rect.h}px`,
                        borderRadius: gap > 0 ? '6px' : '0px',
                        border: isSelected
                          ? '2px solid var(--accent-gold)'
                          : '1px dashed rgba(255,255,255,0.18)',
                        backgroundColor:
                          item?.fit === 'contain' ? 'rgba(0,0,0,0.28)' : 'rgba(255,255,255,0.03)',
                        cursor: item ? 'grab' : 'pointer',
                        touchAction: item ? 'none' : 'auto',
                      }}
                      onClick={() => {
                        if (!item && !busy && items.length < 4) {
                          fileInputRef.current?.click();
                        }
                      }}
                    >
                      {item && box ? (
                        <>
                          <img
                            src={item.previewSrc}
                            alt={item.name}
                            draggable={false}
                            referrerPolicy="no-referrer"
                            className="absolute max-w-none select-none pointer-events-none"
                            style={{
                              left: `${box.drawX}px`,
                              top: `${box.drawY}px`,
                              width: `${box.drawW}px`,
                              height: `${box.drawH}px`,
                            }}
                          />
                          <div
                            className="absolute top-1.5 left-1.5 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums pointer-events-none"
                            style={{
                              background: 'rgba(13, 30, 22, 0.78)',
                              color: isSelected ? 'var(--accent-gold)' : 'var(--text-main)',
                              borderRadius: '4px',
                            }}
                          >
                            {slotIdx + 1}
                          </div>
                        </>
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center p-2 text-center">
                          <LayoutGrid
                            className="w-4 h-4 mb-1 opacity-60"
                            style={{color: 'var(--text-muted)'}}
                          />
                          <span className="text-xs font-medium" style={{color: 'var(--text-muted)'}}>
                            Slot {slotIdx + 1}
                          </span>
                          {activeLayoutMeta.slotHints?.[slotIdx] && (
                            <span
                              className="text-[11px] opacity-80 mt-0.5"
                              style={{color: 'var(--accent-gold)'}}
                            >
                              {activeLayoutMeta.slotHints[slotIdx]}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {items.length > activeLayoutMeta.slots && (
              <p className="text-xs" style={{color: 'var(--accent-gold)'}}>
                Showing the first {activeLayoutMeta.slots} of {items.length} photos. Switch to a{' '}
                {items.length}-slot layout on the right to include all photos.
              </p>
            )}
          </div>

          {/* Right: Layout + Selected Photo Position Controls */}
          <div className="flex flex-col gap-4">
            {/* Layout Presets */}
            <div className="callout-box p-4 space-y-3">
              <p className="label-kicker">Layout &amp; Frame</p>
              <div className="grid grid-cols-2 gap-1.5">
                {LAYOUT_PRESETS.map((preset) => {
                  const active = layout === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setLayout(preset.id);
                        if (preset.defaultAspect) {
                          setAspect(preset.defaultAspect);
                        }
                      }}
                      className={`px-2.5 py-2 text-xs font-semibold text-left whitespace-nowrap cursor-pointer ${
                        active ? 'btn-primary' : 'btn-secondary'
                      }`}
                      style={active ? {borderColor: 'var(--accent-gold)'} : undefined}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              <div>
                <p className="text-xs font-semibold mb-1.5" style={{color: 'var(--text-main)'}}>
                  Aspect Ratio
                </p>
                <div className="grid grid-cols-4 gap-1.5">
                  {ASPECT_PRESETS.map((a) => {
                    const active = aspect === a.id;
                    return (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => setAspect(a.id)}
                        className={`px-2 py-1.5 text-xs font-semibold tabular-nums cursor-pointer ${
                          active ? 'btn-primary' : 'btn-secondary'
                        }`}
                        style={active ? {borderColor: 'var(--accent-gold)'} : undefined}
                      >
                        {a.id}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="text-xs font-semibold mb-1.5" style={{color: 'var(--text-main)'}}>
                    Spacing
                  </p>
                  <div className="flex items-center gap-1">
                    {GAP_OPTIONS.map((g) => (
                      <button
                        key={g.value}
                        type="button"
                        onClick={() => setGap(g.value)}
                        className={`flex-1 py-1 text-xs font-medium cursor-pointer ${
                          gap === g.value ? 'btn-primary' : 'btn-secondary'
                        }`}
                        style={gap === g.value ? {borderColor: 'var(--accent-gold)'} : undefined}
                      >
                        {g.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="text-xs font-semibold mb-1.5" style={{color: 'var(--text-main)'}}>
                    Backdrop
                  </p>
                  <div className="flex items-center gap-1.5 py-1">
                    {BG_OPTIONS.map((bg) => (
                      <button
                        key={bg.value}
                        type="button"
                        title={bg.label}
                        aria-label={`Set background ${bg.label}`}
                        onClick={() => setBgColor(bg.value)}
                        className="w-6 h-6 rounded-md cursor-pointer"
                        style={{
                          backgroundColor: bg.value,
                          border:
                            bgColor === bg.value
                              ? '2px solid var(--accent-gold)'
                              : '1px solid var(--glass-border)',
                        }}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Selected Photo Position & Order Inspector */}
            <div className="callout-box p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="label-kicker">Adjust Image Position</p>
                {selectedItem && (
                  <span className="text-xs font-semibold tabular-nums" style={{color: 'var(--accent-gold)'}}>
                    Slot {selectedIndex + 1}
                  </span>
                )}
              </div>

              {items.length > 0 && (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  {items.map((it, idx) => {
                    const isActive = idx === selectedIndex;
                    return (
                      <button
                        key={it.id}
                        type="button"
                        onClick={() => setSelectedIndex(idx)}
                        className="relative shrink-0 cursor-pointer overflow-hidden"
                        style={{
                          width: '54px',
                          height: '40px',
                          borderRadius: '6px',
                          border: isActive
                            ? '2px solid var(--accent-gold)'
                            : '1px solid var(--glass-border)',
                        }}
                        title={`Select Slot ${idx + 1}: ${it.name}`}
                      >
                        <img
                          src={it.previewSrc}
                          alt={it.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                        <span
                          className="absolute bottom-0.5 right-0.5 px-1 text-[10px] font-bold tabular-nums"
                          style={{background: 'rgba(0,0,0,0.72)', color: '#fff', borderRadius: '3px'}}
                        >
                          {idx + 1}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {selectedItem ? (
                <div className="space-y-3 pt-1">
                  {/* Reorder / Slot Actions */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={selectedIndex === 0}
                      onClick={() => moveItem(selectedIndex, -1)}
                      className="btn-secondary px-2.5 py-1.5 text-xs font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>Swap Left</span>
                    </button>
                    <button
                      type="button"
                      disabled={selectedIndex >= items.length - 1}
                      onClick={() => moveItem(selectedIndex, 1)}
                      className="btn-secondary px-2.5 py-1.5 text-xs font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                    >
                      <span>Swap Right</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeItemAt(selectedIndex)}
                      aria-label={`Remove Slot ${selectedIndex + 1}`}
                      className="btn-secondary p-1.5 text-xs cursor-pointer ml-auto"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Fit Mode */}
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        updateItemAt(selectedIndex, (it) => ({
                          ...it,
                          fit: 'cover',
                          offsetX: 0,
                          offsetY: 0,
                        }))
                      }
                      className={`flex-1 py-1.5 px-2 text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer ${
                        selectedItem.fit === 'cover' ? 'btn-primary' : 'btn-secondary'
                      }`}
                      style={
                        selectedItem.fit === 'cover' ? {borderColor: 'var(--accent-gold)'} : undefined
                      }
                    >
                      <Maximize2 className="w-3 h-3" />
                      <span>Fill Frame</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateItemAt(selectedIndex, (it) => ({
                          ...it,
                          fit: 'contain',
                          zoom: 1,
                          offsetX: 0,
                          offsetY: 0,
                        }))
                      }
                      className={`flex-1 py-1.5 px-2 text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer ${
                        selectedItem.fit === 'contain' ? 'btn-primary' : 'btn-secondary'
                      }`}
                      style={
                        selectedItem.fit === 'contain'
                          ? {borderColor: 'var(--accent-gold)'}
                          : undefined
                      }
                    >
                      <Minimize2 className="w-3 h-3" />
                      <span>Fit Whole</span>
                    </button>
                  </div>

                  {/* Sliders for Zoom, Horizontal, Vertical */}
                  <div className="space-y-2.5 text-xs">
                    <div>
                      <div className="flex justify-between mb-1 tabular-nums">
                        <span style={{color: 'var(--text-muted)'}}>Zoom</span>
                        <span style={{color: 'var(--text-main)'}}>
                          {Math.round(selectedItem.zoom * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={3}
                        step={0.05}
                        value={selectedItem.zoom}
                        onChange={(e) =>
                          updateItemAt(selectedIndex, (it) => ({
                            ...it,
                            zoom: Number(e.target.value),
                          }))
                        }
                        className="w-full accent-[var(--brand-green)] cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between mb-1 tabular-nums">
                        <span style={{color: 'var(--text-muted)'}}>Horizontal Position (X)</span>
                        <span style={{color: 'var(--text-main)'}}>
                          {Math.round(selectedItem.offsetX * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-1}
                        max={1}
                        step={0.02}
                        value={selectedItem.offsetX}
                        onChange={(e) =>
                          updateItemAt(selectedIndex, (it) => ({
                            ...it,
                            offsetX: Number(e.target.value),
                          }))
                        }
                        className="w-full accent-[var(--brand-green)] cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between mb-1 tabular-nums">
                        <span style={{color: 'var(--text-muted)'}}>Vertical Position (Y)</span>
                        <span style={{color: 'var(--text-main)'}}>
                          {Math.round(selectedItem.offsetY * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-1}
                        max={1}
                        step={0.02}
                        value={selectedItem.offsetY}
                        onChange={(e) =>
                          updateItemAt(selectedIndex, (it) => ({
                            ...it,
                            offsetY: Number(e.target.value),
                          }))
                        }
                        className="w-full accent-[var(--brand-green)] cursor-pointer"
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      updateItemAt(selectedIndex, (it) => ({
                        ...it,
                        zoom: 1,
                        offsetX: 0,
                        offsetY: 0,
                      }))
                    }
                    className="btn-secondary w-full py-1.5 text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Center &amp; Reset Position</span>
                  </button>
                </div>
              ) : (
                <p className="text-xs leading-relaxed" style={{color: 'var(--text-muted)'}}>
                  Upload 2 to 4 photos (or pick existing screenshots from this step), then drag each photo inside its slot or use sliders to adjust position.
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div
          className="flex flex-wrap items-center justify-between gap-3 pt-4 mt-4 border-t shrink-0"
          style={{borderColor: 'var(--glass-border)'}}
        >
          <p className="text-xs" style={{color: errorMsg ? 'var(--arrow-red)' : 'var(--text-muted)'}}>
            {errorMsg || 'Collage is saved as a single screenshot on Drive and supports arrows & markers.'}
          </p>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="btn-secondary px-4 py-2 text-xs sm:text-sm font-medium cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy || items.length < 2}
              onClick={() => void handleGenerateAndSaveCollage()}
              className="btn-primary px-4 py-2 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <LayoutGrid className="w-4 h-4" />
              <span>{busy ? 'Uploading Collage...' : 'Add Collage to Step'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
