import {getIndexHtmlSource, GuideStep, SavedGuide} from '../utils/appsScriptTemplates';

interface GoogleScriptRunBuilder {
  withSuccessHandler: <T>(callback: (result: T) => void) => GoogleScriptRunBuilder;
  withFailureHandler: (callback: (error: Error) => void) => GoogleScriptRunBuilder;
  checkLogin: (username: string, password: string) => void;
  getGuides: () => void;
  saveGuide: (guideId: string | null, title: string, jsonData: string) => void;
  deleteGuide: (guideId: string) => void;
  uploadImageToDrive: (base64Data: string, fileName: string) => void;
}

declare global {
  interface Window {
    google?: {
      script?: {
        run?: GoogleScriptRunBuilder;
      };
    };
  }
}

export interface SheetGuideRow {
  id: string;
  title: string;
  jsonData: string;
  date: string;
}

function hasAppsScriptRuntime(): boolean {
  return typeof window !== 'undefined' && Boolean(window.google?.script?.run);
}

// In-memory preview store used ONLY when running outside Google Apps Script HtmlService
// (zero localStorage or external database usage).
let memoryGuides: SheetGuideRow[] = [
  {
    id: 'guide-starter-network',
    title: 'How to Troubleshoot Network Connectivity',
    jsonData: JSON.stringify([
      {
        id: 'step-seed-1',
        title: 'Step 1: Verify Physical Link & Adapter',
        instructions:
          'Confirm the Ethernet patch cable or corporate Wi-Fi profile is active before testing external destinations.',
        imageSrc: null,
        imageName: '',
        imgWidth: 1600,
        imgHeight: 900,
        arrows: [],
        markers: [],
      },
      {
        id: 'step-seed-2',
        title: 'Step 2: Flush Local DNS Cache',
        instructions:
          'Open a terminal window, run ipconfig /flushdns, and reload the Metrio internal portal.',
        imageSrc: null,
        imageName: '',
        imgWidth: 1600,
        imgHeight: 900,
        arrows: [],
        markers: [],
      },
    ]),
    date: new Date().toISOString(),
  },
];

export function isAppsScriptHosted(): boolean {
  return hasAppsScriptRuntime();
}

export function checkLogin(username: string, password: string): Promise<boolean> {
  if (hasAppsScriptRuntime()) {
    return new Promise((resolve, reject) => {
      window.google!.script!.run!
        .withSuccessHandler<boolean>((valid) => resolve(Boolean(valid)))
        .withFailureHandler((err) => reject(err))
        .checkLogin(username, password);
    });
  }

  return Promise.resolve(username.trim() === 'admin' && password === 'admin123');
}

export function getGuides(): Promise<SavedGuide[]> {
  const parseRows = (rows: SheetGuideRow[]): SavedGuide[] =>
    (rows || []).map((row) => {
      let parsedSteps: GuideStep[] = [];
      try {
        const rawSteps = JSON.parse(row.jsonData || '[]');
        if (Array.isArray(rawSteps)) {
          parsedSteps = rawSteps;
        }
      } catch {
        parsedSteps = [];
      }
      return {
        id: row.id,
        title: row.title || 'Untitled Guide',
        createdAt: row.date || new Date().toISOString(),
        updatedAt: row.date || new Date().toISOString(),
        steps: parsedSteps,
      };
    });

  if (hasAppsScriptRuntime()) {
    return new Promise((resolve, reject) => {
      window.google!.script!.run!
        .withSuccessHandler<SheetGuideRow[]>((rows) => resolve(parseRows(rows)))
        .withFailureHandler((err) => reject(err))
        .getGuides();
    });
  }

  return Promise.resolve(parseRows(memoryGuides));
}

export function saveGuide(
  guideId: string | null,
  title: string,
  steps: GuideStep[],
): Promise<{success: boolean; id: string; date: string}> {
  const cleanJson = JSON.stringify(steps);

  if (hasAppsScriptRuntime()) {
    return new Promise((resolve, reject) => {
      window.google!.script!.run!
        .withSuccessHandler<{success: boolean; id: string; date: string}>((res) => resolve(res))
        .withFailureHandler((err) => reject(err))
        .saveGuide(guideId, title, cleanJson);
    });
  }

  const finalId = guideId || `guide-${Date.now()}`;
  const nowIso = new Date().toISOString();
  const existingIdx = memoryGuides.findIndex((g) => g.id === finalId);
  const row: SheetGuideRow = {
    id: finalId,
    title: title.trim() || 'Untitled Guide',
    jsonData: cleanJson,
    date: nowIso,
  };

  if (existingIdx >= 0) {
    memoryGuides = memoryGuides.map((g, i) => (i === existingIdx ? row : g));
  } else {
    memoryGuides = [row, ...memoryGuides];
  }

  return Promise.resolve({success: true, id: finalId, date: nowIso});
}

export function deleteGuide(guideId: string): Promise<{success: boolean; id: string}> {
  if (hasAppsScriptRuntime()) {
    return new Promise((resolve, reject) => {
      window.google!.script!.run!
        .withSuccessHandler<{success: boolean; id: string}>((res) => resolve(res))
        .withFailureHandler((err) => reject(err))
        .deleteGuide(guideId);
    });
  }

  memoryGuides = memoryGuides.filter((g) => g.id !== guideId);
  return Promise.resolve({success: true, id: guideId});
}

export function uploadImageToDrive(base64Data: string, fileName: string): Promise<string> {
  if (hasAppsScriptRuntime()) {
    return new Promise((resolve, reject) => {
      window.google!.script!.run!
        .withSuccessHandler<string>((driveUrl) => resolve(driveUrl))
        .withFailureHandler((err) => reject(err))
        .uploadImageToDrive(base64Data, fileName);
    });
  }

  return Promise.resolve(base64Data);
}

// Keep reference used if inspected
export {getIndexHtmlSource};
