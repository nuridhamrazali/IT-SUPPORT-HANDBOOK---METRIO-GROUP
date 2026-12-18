import codeGsSource from '../../apps-script/Code.gs?raw';
import indexHtmlSource from '../../apps-script/Index.html?raw';
import {NormalizedArrow, NormalizedMarker, NormalizedShape} from '../components/StepCanvasStage';

export interface StepImage {
  id: string;
  imageSrc: string;
  annotatedImageSrc?: string;
  annotationSignature?: string;
  imageName: string;
  instructions?: string;
  imgWidth: number;
  imgHeight: number;
  arrows: NormalizedArrow[];
  markers: NormalizedMarker[];
  shapes: NormalizedShape[];
}

export interface GuideStep {
  id: string;
  title: string;
  instructions: string;
  images?: StepImage[];
  imageSrc: string | null;
  imageName: string;
  imgWidth: number;
  imgHeight: number;
  arrows: NormalizedArrow[];
  markers: NormalizedMarker[];
  shapes?: NormalizedShape[];
}

export interface SavedGuide {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  steps: GuideStep[];
}

export function getAnnotationSignature(img: {
  arrows?: NormalizedArrow[];
  markers?: NormalizedMarker[];
  shapes?: NormalizedShape[];
}): string {
  const arrows = Array.isArray(img.arrows) ? img.arrows : [];
  const markers = Array.isArray(img.markers) ? img.markers : [];
  const shapes = Array.isArray(img.shapes) ? img.shapes : [];
  if (arrows.length === 0 && markers.length === 0 && shapes.length === 0) {
    return '';
  }
  const raw = JSON.stringify({arrows, markers, shapes});
  let hash = 2166136261;
  for (let i = 0; i < raw.length; i += 1) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `v1-${(hash >>> 0).toString(36)}-${arrows.length}-${markers.length}-${shapes.length}`;
}

export function getStepImages(step: GuideStep): StepImage[] {
  if (Array.isArray(step.images)) {
    return step.images
      .filter((img) => Boolean(img && img.imageSrc))
      .map((img, idx) => ({
        id: img.id || `${step.id}-img-${idx}-${Date.now()}`,
        imageSrc: img.imageSrc,
        annotatedImageSrc: img.annotatedImageSrc || undefined,
        annotationSignature: img.annotationSignature || undefined,
        imageName: img.imageName || `screenshot-${idx + 1}.png`,
        instructions: typeof img.instructions === 'string' ? img.instructions : '',
        imgWidth: img.imgWidth || 1600,
        imgHeight: img.imgHeight || 900,
        arrows: Array.isArray(img.arrows) ? img.arrows : [],
        markers: Array.isArray(img.markers) ? img.markers : [],
        shapes: Array.isArray(img.shapes) ? img.shapes : [],
      }));
  }

  if (step.imageSrc) {
    return [
      {
        id: `${step.id}-img-0`,
        imageSrc: step.imageSrc,
        imageName: step.imageName || 'screenshot.png',
        imgWidth: step.imgWidth || 1600,
        imgHeight: step.imgHeight || 900,
        arrows: Array.isArray(step.arrows) ? step.arrows : [],
        markers: Array.isArray(step.markers) ? step.markers : [],
        shapes: Array.isArray(step.shapes) ? step.shapes : [],
      },
    ];
  }

  return [];
}

export function syncStepPrimaryImage(step: GuideStep, nextImages: StepImage[]): GuideStep {
  const primary = nextImages[0];
  return {
    ...step,
    images: nextImages,
    imageSrc: primary ? primary.imageSrc : null,
    imageName: primary ? primary.imageName : '',
    imgWidth: primary ? primary.imgWidth : 1600,
    imgHeight: primary ? primary.imgHeight : 900,
    arrows: primary ? primary.arrows : [],
    markers: primary ? primary.markers : [],
    shapes: primary ? primary.shapes : [],
  };
}

export function normalizeGuideStep(raw: GuideStep, idx = 0): GuideStep {
  const stepId = raw.id || `step-${Date.now()}-${idx + 1}`;
  const base: GuideStep = {
    id: stepId,
    title: raw.title ?? '',
    instructions: raw.instructions ?? '',
    images: raw.images,
    imageSrc: raw.imageSrc ?? null,
    imageName: raw.imageName ?? '',
    imgWidth: raw.imgWidth || 1600,
    imgHeight: raw.imgHeight || 900,
    arrows: Array.isArray(raw.arrows) ? raw.arrows : [],
    markers: Array.isArray(raw.markers) ? raw.markers : [],
    shapes: Array.isArray(raw.shapes) ? raw.shapes : [],
  };
  return syncStepPrimaryImage(base, getStepImages(base));
}

export function getCodeGsSource(): string {
  return codeGsSource;
}

export function getIndexHtmlSource(): string {
  return indexHtmlSource;
}

