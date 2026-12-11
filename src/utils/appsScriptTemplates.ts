import codeGsSource from '../../apps-script/Code.gs?raw';
import indexHtmlSource from '../../apps-script/Index.html?raw';
import {NormalizedArrow, NormalizedMarker, NormalizedShape} from '../components/StepCanvasStage';

export interface GuideStep {
  id: string;
  title: string;
  instructions: string;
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

export function getCodeGsSource(): string {
  return codeGsSource;
}

export function getIndexHtmlSource(): string {
  return indexHtmlSource;
}
