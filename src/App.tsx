import {ChangeEvent, FormEvent, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  Check,
  Circle,
  FileCode2,
  Hash,
  ImagePlus,
  LayoutGrid,
  Link2,
  Lock,
  LogOut,
  Pencil,
  Plus,
  Save,
  Search,
  Settings,
  Square,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import {AdminSettingsPanel} from './components/AdminSettingsPanel';
import {CollageBuilderModal} from './components/CollageBuilderModal';
import {ExportHtmlModal} from './components/ExportHtmlModal';
import {
  CanvasTool,
  compressDataUrlForDrive,
  NormalizedArrow,
  NormalizedMarker,
  NormalizedShape,
  renderAnnotatedImageToDataUrl,
  StepCanvasStage,
} from './components/StepCanvasStage';
import {
  buildShareablePortalUrl,
  checkLogin,
  deleteGuide,
  getGuides,
  getImageBase64FromDrive,
  isAppsScriptHosted,
  logoutSession,
  saveGuide,
  trashDriveImage,
  uploadImageToDrive,
  UserRole,
} from './services/appsScriptClient';
import {
  getAnnotationSignature,
  getStepImages,
  GuideStep,
  normalizeGuideStep,
  SavedGuide,
  StepImage,
  syncStepPrimaryImage,
} from './utils/appsScriptTemplates';
import {formatDateDDMonthYYYY} from './utils/dateFormat';

const PAGE_WALLPAPER = '/src/assets/images/panoramic_forestscape_wallpaper_1796950091929.jpg';
const SAMPLE_IMAGE = '/assets/aistudio/vortex-bp-hero_423c927b.jpg';
const COMPANY_LOGO =
  '/assets/aistudio/92bb4d05-430d-42b7-8767-6bf4f173414e_removalai_preview_55971c76.png';

const COLOR_SWATCHES: {label: string; value: string}[] = [
  {label: 'Red', value: 'var(--arrow-red)'},
  {label: 'Gold', value: 'var(--accent-gold)'},
  {label: 'Green', value: 'var(--brand-green-hover)'},
  {label: 'White', value: 'var(--text-main)'},
];

const TOOL_OPTIONS: {value: CanvasTool; label: string}[] = [
  {value: 'arrow', label: 'Arrow'},
  {value: 'number', label: 'Number Marker'},
  {value: 'circle', label: 'Circle'},
  {value: 'square', label: 'Square'},
];

type PortalSection = 'public' | 'admin' | 'editor';

function createBlankStep(stepNumber: number): GuideStep {
  return {
    id: `step-${Date.now()}-${stepNumber}`,
    title: `Step ${stepNumber}: Action Title`,
    instructions: '',
    images: [],
    imageSrc: null,
    imageName: '',
    imgWidth: 1600,
    imgHeight: 900,
    arrows: [],
    markers: [],
    shapes: [],
  };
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

function buildAnnotatedFileName(imageName: string, dataUrl?: string): string {
  const clean = (imageName || 'screenshot').trim() || 'screenshot';
  const dotIdx = clean.lastIndexOf('.');
  const base = dotIdx > 0 ? clean.slice(0, dotIdx) : clean;
  const ext = dataUrl && dataUrl.startsWith('data:image/jpeg') ? 'jpg' : 'png';
  return `${base}-annotated.${ext}`;
}

export default function App() {
  const [authUser, setAuthUser] = useState<{username: string; role: UserRole; token: string} | null>(
    null,
  );
  const isAdmin = Boolean(authUser);
  const isSuperAdmin = authUser?.role === 'admin';
  const [activeSection, setActiveSection] = useState<PortalSection>('public');
  const [adminView, setAdminView] = useState<'guides' | 'settings'>('guides');

  // Guides loaded from Google Sheets (or in-memory runtime bridge outside Apps Script)
  const [guides, setGuides] = useState<SavedGuide[]>([]);
  const [guidesLoading, setGuidesLoading] = useState(true);
  const [guidesError, setGuidesError] = useState('');

  // Public Portal state
  const [publicSearch, setPublicSearch] = useState('');
  const [readingGuideId, setReadingGuideId] = useState<string | null>(null);

  // Login Modal state
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);

  // Editor Workspace state
  const [editingGuideId, setEditingGuideId] = useState<string | null>(null);
  const [guideTitle, setGuideTitle] = useState('');
  const [steps, setSteps] = useState<GuideStep[]>([createBlankStep(1)]);
  const [activeEditStepId, setActiveEditStepId] = useState<string | null>(null);
  const [activeDrawTarget, setActiveDrawTarget] = useState<{
    stepId: string;
    imageId: string;
  } | null>(null);
  const [selectedImageByStep, setSelectedImageByStep] = useState<Record<string, string>>({});
  const [stepTools, setStepTools] = useState<Record<string, CanvasTool>>({});
  const [stepColors, setStepColors] = useState<Record<string, string>>({});
  const [uploadingSteps, setUploadingSteps] = useState<Record<string, boolean>>({});
  const [uploadErrors, setUploadErrors] = useState<Record<string, string>>({});
  const [savingGuide, setSavingGuide] = useState(false);
  const [deletingIds, setDeletingIds] = useState<Record<string, boolean>>({});
  const [saveFeedback, setSaveFeedback] = useState<{type: 'ok' | 'err'; text: string} | null>(null);
  const [draggedStepId, setDraggedStepId] = useState<string | null>(null);
  const [dragOverStepId, setDragOverStepId] = useState<string | null>(null);

  // Shared UI state
  const [wallpaperLoaded, setWallpaperLoaded] = useState(true);
  const [logoLoaded, setLogoLoaded] = useState(true);
  const [exportOpen, setExportOpen] = useState(false);
  const [collageStepId, setCollageStepId] = useState<string | null>(null);
  const [copiedLinkKey, setCopiedLinkKey] = useState<string | null>(null);

  const initialGuideParamRef = useRef<string | null>(
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('guide')?.trim() || null
      : null,
  );
  const stepSeqRef = useRef(2);
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const stepTitleInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const rawDataUrlCacheRef = useRef<Record<string, string>>({});
  const previewPanelRef = useRef<HTMLElement | null>(null);
  const previewStepRefs = useRef<Record<string, HTMLElement | null>>({});

  const selectReadingGuide = useCallback((guideId: string | null) => {
    setReadingGuideId(guideId);
    if (typeof window !== 'undefined') {
      const nextUrl = new URL(window.location.href);
      if (guideId) {
        nextUrl.searchParams.set('guide', guideId);
      } else {
        nextUrl.searchParams.delete('guide');
      }
      window.history.replaceState({}, '', nextUrl.toString());
    }
  }, []);

  const refreshGuides = useCallback(async () => {
    setGuidesLoading(true);
    setGuidesError('');
    try {
      const rows = await getGuides();
      setGuides(rows);
      if (initialGuideParamRef.current) {
        const targetId = initialGuideParamRef.current;
        initialGuideParamRef.current = null;
        const matched = rows.find((g) => g.id === targetId);
        if (matched) {
          selectReadingGuide(matched.id);
        }
      }
    } catch (err) {
      setGuidesError(
        err instanceof Error ? err.message : 'Unable to fetch guides from Google Sheets.',
      );
    } finally {
      setGuidesLoading(false);
    }
  }, [selectReadingGuide]);

  const isEditorWorkspaceActive = isAdmin && activeSection === 'editor';

  useEffect(() => {
    void refreshGuides();
  }, [refreshGuides]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (isEditorWorkspaceActive) {
      window.scrollTo({top: 0, behavior: 'auto'});
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
      document.documentElement.classList.add('editor-locked');
    } else {
      document.documentElement.classList.remove('editor-locked');
    }
    return () => {
      document.documentElement.classList.remove('editor-locked');
    };
  }, [isEditorWorkspaceActive]);

  async function handleCopyShareLink(guideId: string | null, key: string) {
    const shareUrl = buildShareablePortalUrl(guideId);
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLinkKey(key);
      setTimeout(() => {
        setCopiedLinkKey((curr) => (curr === key ? null : curr));
      }, 2200);
    } catch {
      // Ignore clipboard write failures when blocked by browser permissions
    }
  }

  // Render company logo inside a crisp circular white + gold-ringed favicon for browser tabs
  useEffect(() => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const size = 64;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const rootStyles = getComputedStyle(document.documentElement);
        const bgWhite = rootStyles.getPropertyValue('--text-main').trim() || '#f8faf9';
        const gold = rootStyles.getPropertyValue('--accent-gold').trim() || '#e2c78d';

        ctx.beginPath();
        ctx.arc(size / 2, size / 2, size / 2 - 2, 0, Math.PI * 2);
        ctx.fillStyle = bgWhite;
        ctx.fill();
        ctx.lineWidth = 4;
        ctx.strokeStyle = gold;
        ctx.stroke();

        ctx.save();
        ctx.beginPath();
        ctx.arc(size / 2, size / 2, size / 2 - 6, 0, Math.PI * 2);
        ctx.clip();
        const pad = 8;
        ctx.drawImage(img, pad, pad, size - pad * 2, size - pad * 2);
        ctx.restore();

        const dataUrl = canvas.toDataURL('image/png');
        let link = document.querySelector<HTMLLinkElement>("link[rel='icon']");
        if (!link) {
          link = document.createElement('link');
          link.rel = 'icon';
          document.head.appendChild(link);
        }
        link.type = 'image/png';
        link.href = dataUrl;
      } catch {
        // Keep static <link rel="icon"> fallback from index.html
      }
    };
    img.src = COMPANY_LOGO;
  }, []);

  const readingGuide = useMemo(
    () => guides.find((g) => g.id === readingGuideId) ?? null,
    [guides, readingGuideId],
  );

  const filteredPublicGuides = useMemo(() => {
    const q = publicSearch.trim().toLowerCase();
    if (!q) return guides;
    return guides.filter(
      (g) =>
        g.title.toLowerCase().includes(q) ||
        g.steps.some(
          (s) =>
            s.title.toLowerCase().includes(q) ||
            s.instructions.toLowerCase().includes(q) ||
            getStepImages(s).some((img) => (img.instructions || '').toLowerCase().includes(q)),
        ),
    );
  }, [guides, publicSearch]);

  function handleOpenLogin() {
    setLoginError('');
    setLoginModalOpen(true);
  }

  async function handleLoginSubmit(e: FormEvent) {
    e.preventDefault();
    setLoginError('');
    setLoginLoading(true);
    try {
      const res = await checkLogin(username.trim(), password);
      if (res.valid && res.token) {
        setAuthUser({
          username: res.username || username.trim(),
          role: res.role === 'editor' ? 'editor' : 'admin',
          token: res.token,
        });
        setLoginModalOpen(false);
        setUsername('');
        setPassword('');
        selectReadingGuide(null);
        setAdminView('guides');
        setActiveSection('admin');
      } else {
        setLoginError(
          isAppsScriptHosted()
            ? 'Invalid username or password in Credentials sheet.'
            : 'Invalid username or password.',
        );
      }
    } catch (err) {
      setLoginError(
        err instanceof Error ? err.message : 'Unable to verify credentials with Google Sheets.',
      );
    } finally {
      setLoginLoading(false);
    }
  }

  function handleLogout() {
    if (authUser?.token) {
      void logoutSession(authUser.token);
    }
    setAuthUser(null);
    setAdminView('guides');
    setActiveDrawTarget(null);
    setSelectedImageByStep({});
    selectReadingGuide(null);
    setActiveSection('public');
  }

  function handleCreateNewGuide() {
    setEditingGuideId(null);
    setGuideTitle('');
    stepSeqRef.current = 1;
    const firstStep = createBlankStep(1);
    setSteps([firstStep]);
    setActiveEditStepId(firstStep.id);
    setActiveDrawTarget(null);
    setSelectedImageByStep({});
    setStepTools({});
    setStepColors({});
    setUploadErrors({});
    setSaveFeedback(null);
    setActiveSection('editor');
  }

  function handleEditGuide(guide: SavedGuide) {
    setEditingGuideId(guide.id);
    setGuideTitle(guide.title);
    const clonedSteps: GuideStep[] =
      guide.steps && guide.steps.length > 0
        ? guide.steps.map((s, idx) => {
            const norm = normalizeGuideStep(s, idx);
            const imgs = getStepImages(norm).map((img) => ({
              ...img,
              arrows: [...img.arrows],
              markers: [...img.markers],
              shapes: [...img.shapes],
            }));
            return syncStepPrimaryImage(norm, imgs);
          })
        : [createBlankStep(1)];
    stepSeqRef.current = clonedSteps.length + 1;
    setSteps(clonedSteps);
    setActiveEditStepId(clonedSteps[0]?.id ?? null);
    setActiveDrawTarget(null);
    setSelectedImageByStep({});
    setStepTools({});
    setStepColors({});
    setUploadErrors({});
    setSaveFeedback(null);
    setActiveSection('editor');
  }

  async function handleDeleteGuide(guideId: string) {
    if (!authUser?.token) return;
    setDeletingIds((prev) => ({...prev, [guideId]: true}));
    try {
      await deleteGuide(guideId, authUser.token);
      if (readingGuideId === guideId) {
        selectReadingGuide(null);
      }
      await refreshGuides();
    } catch (err) {
      setGuidesError(err instanceof Error ? err.message : 'Failed to delete guide.');
    } finally {
      setDeletingIds((prev) => ({...prev, [guideId]: false}));
    }
  }

  async function handlePublishSaveGuide() {
    if (!authUser?.token) return;
    const trimmedTitle = guideTitle.trim();
    if (!trimmedTitle) {
      setSaveFeedback({type: 'err', text: 'Please enter a Guide Name before publishing.'});
      titleInputRef.current?.focus();
      return;
    }

    setSavingGuide(true);
    setSaveFeedback(null);
    try {
      let annotatedUploadsCount = 0;
      let needsCodeGsUpdateForOldImage = false;
      let driveExportWarning = '';
      const packagedSteps: GuideStep[] = [];

      for (let idx = 0; idx < steps.length; idx += 1) {
        const normStep = normalizeGuideStep(steps[idx], idx);
        const imgs = getStepImages(normStep);
        const updatedImages: StepImage[] = [];

        for (const img of imgs) {
          const signature = getAnnotationSignature(img);
          if (signature && img.annotationSignature !== signature) {
            try {
              const annotatedDataUrl = await renderAnnotatedImageToDataUrl({
                imageSrc: img.imageSrc,
                arrows: img.arrows,
                markers: img.markers,
                shapes: img.shapes,
                getCachedDataUrl: (src) => rawDataUrlCacheRef.current[src],
                resolveBaseDataUrl: async (src) =>
                  rawDataUrlCacheRef.current[src] ||
                  (await getImageBase64FromDrive(src, authUser.token)),
              });
              const uploadedAnnotatedUrl = await uploadImageToDrive(
                annotatedDataUrl,
                buildAnnotatedFileName(img.imageName, annotatedDataUrl),
                authUser.token,
              );
              if (img.annotatedImageSrc && img.annotatedImageSrc !== uploadedAnnotatedUrl) {
                await trashDriveImage(img.annotatedImageSrc, authUser.token);
              }
              annotatedUploadsCount += 1;
              updatedImages.push({
                ...img,
                annotatedImageSrc: uploadedAnnotatedUrl,
                annotationSignature: signature,
              });
            } catch (flattenErr) {
              const msg = flattenErr instanceof Error ? flattenErr.message : String(flattenErr);
              if (msg.includes('DRIVE_SOURCE_UNAVAILABLE')) {
                needsCodeGsUpdateForOldImage = true;
              } else if (!driveExportWarning) {
                driveExportWarning = msg;
              }
              updatedImages.push(img);
            }
          } else if (!signature && img.annotatedImageSrc) {
            await trashDriveImage(img.annotatedImageSrc, authUser.token);
            updatedImages.push({
              ...img,
              annotatedImageSrc: undefined,
              annotationSignature: undefined,
            });
          } else {
            updatedImages.push(img);
          }
        }

        packagedSteps.push(syncStepPrimaryImage(normStep, updatedImages));
      }

      setSteps(packagedSteps);

      if (annotatedUploadsCount > 0) {
        await new Promise((resolve) => setTimeout(resolve, 250));
      }

      const res = await saveGuide(editingGuideId, trimmedTitle, packagedSteps, authUser.token);
      if (res?.id) {
        setEditingGuideId(res.id);
      }
      await new Promise((resolve) => setTimeout(resolve, 200));
      await refreshGuides();
      setSaveFeedback({
        type: 'ok',
        text: isAppsScriptHosted()
          ? driveExportWarning
            ? `Saved to Google Sheets (edited Drive image export skipped: ${driveExportWarning})`
            : needsCodeGsUpdateForOldImage
              ? 'Saved to Google Sheets (re-deploy Code.gs to also export edited copies of older Drive images)'
              : annotatedUploadsCount > 0
                ? 'Saved to Google Sheets & edited image(s) saved to Drive'
                : 'Saved to Google Sheets'
          : 'Saved in browser preview only — connect Apps Script URL in Settings before sharing links',
      });
      setTimeout(() => {
        setSaveFeedback((curr) => (curr?.type === 'ok' ? null : curr));
      }, 4800);
    } catch (err) {
      setSaveFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to save guide to Google Sheets.',
      });
    } finally {
      setSavingGuide(false);
    }
  }

  function handleCancelEditing() {
    setActiveDrawTarget(null);
    setSaveFeedback(null);
    setActiveSection('admin');
  }

  function scrollPreviewToStep(stepId: string) {
    requestAnimationFrame(() => {
      const container = previewPanelRef.current;
      const target = previewStepRefs.current[stepId];
      if (!container || !target) return;
      const overflowY = window.getComputedStyle(container).overflowY;
      if (overflowY === 'auto' || overflowY === 'scroll') {
        if (container.scrollHeight > container.clientHeight + 2) {
          const cRect = container.getBoundingClientRect();
          const tRect = target.getBoundingClientRect();
          const nextTop = container.scrollTop + (tRect.top - cRect.top) - 20;
          container.scrollTo({top: Math.max(0, nextTop), behavior: 'smooth'});
        }
        return;
      }
      const tRect = target.getBoundingClientRect();
      const nextWinTop = window.scrollY + tRect.top - 76;
      window.scrollTo({top: Math.max(0, nextWinTop), behavior: 'smooth'});
    });
  }

  function handleSelectEditStep(stepId: string, scrollPreview = true) {
    setActiveEditStepId(stepId);
    if (scrollPreview) {
      scrollPreviewToStep(stepId);
    }
  }

  function handleAddStep() {
    stepSeqRef.current += 1;
    const newStep = createBlankStep(steps.length + 1);
    setSteps((prev) => [...prev, newStep]);
    setActiveEditStepId(newStep.id);
    scrollPreviewToStep(newStep.id);
    requestAnimationFrame(() => {
      stepTitleInputRef.current?.focus({preventScroll: true});
    });
  }

  function handleRemoveStep(stepId: string) {
    if (steps.length <= 1) return;
    const removedIndex = steps.findIndex((s) => s.id === stepId);
    const nextSteps = steps.filter((s) => s.id !== stepId);
    setSteps(nextSteps);
    if (activeEditStepId === stepId) {
      const fallback =
        nextSteps[Math.min(Math.max(removedIndex, 0), nextSteps.length - 1)] ?? nextSteps[0];
      setActiveEditStepId(fallback?.id ?? null);
    }
    if (activeDrawTarget?.stepId === stepId) {
      setActiveDrawTarget(null);
    }
  }

  function handleUpdateStep(stepId: string, patch: Partial<GuideStep>) {
    setSteps((prev) => prev.map((s) => (s.id === stepId ? {...s, ...patch} : s)));
  }

  function handleMoveStep(stepId: string, delta: -1 | 1) {
    let moved = false;
    setSteps((prev) => {
      const idx = prev.findIndex((s) => s.id === stepId);
      const targetIdx = idx + delta;
      if (idx < 0 || targetIdx < 0 || targetIdx >= prev.length) return prev;
      const next = [...prev];
      const temp = next[targetIdx];
      next[targetIdx] = next[idx];
      next[idx] = temp;
      moved = true;
      return next;
    });
    if (moved) {
      setActiveEditStepId(stepId);
      scrollPreviewToStep(stepId);
    }
  }

  function handleSwapSteps(sourceId: string, targetId: string) {
    if (!sourceId || !targetId || sourceId === targetId) return;
    let swapped = false;
    setSteps((prev) => {
      const fromIdx = prev.findIndex((s) => s.id === sourceId);
      const toIdx = prev.findIndex((s) => s.id === targetId);
      if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return prev;
      const next = [...prev];
      const temp = next[fromIdx];
      next[fromIdx] = next[toIdx];
      next[toIdx] = temp;
      swapped = true;
      return next;
    });
    if (swapped) {
      setActiveEditStepId(sourceId);
      scrollPreviewToStep(sourceId);
    }
  }

  async function handleStepImageUpload(stepId: string, e: ChangeEvent<HTMLInputElement>) {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (files.length === 0) return;

    setUploadingSteps((prev) => ({...prev, [stepId]: true}));
    setUploadErrors((prev) => ({...prev, [stepId]: ''}));

    try {
      const addedImages: StepImage[] = [];
      for (let i = 0; i < files.length; i += 1) {
        const file = files[i];
        const rawDataUrl = await readFileAsDataUrl(file);
        const dataUrl = await compressDataUrlForDrive(rawDataUrl);
        const driveOrPreviewUrl = await uploadImageToDrive(
          dataUrl,
          file.name,
          authUser?.token || '',
        );
        rawDataUrlCacheRef.current[driveOrPreviewUrl] = dataUrl;
        addedImages.push({
          id: `img-${stepId}-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
          imageSrc: driveOrPreviewUrl,
          imageName: file.name,
          instructions: '',
          imgWidth: 1600,
          imgHeight: 900,
          arrows: [],
          markers: [],
          shapes: [],
        });
      }

      if (addedImages.length > 0) {
        setSteps((prev) =>
          prev.map((s) => {
            if (s.id !== stepId) return s;
            const nextImages = [...getStepImages(s), ...addedImages];
            return syncStepPrimaryImage(s, nextImages);
          }),
        );
        setSelectedImageByStep((prev) => ({...prev, [stepId]: addedImages[0].id}));
      }
    } catch (err) {
      setUploadErrors((prev) => ({
        ...prev,
        [stepId]: err instanceof Error ? err.message : 'Drive upload failed.',
      }));
    } finally {
      setUploadingSteps((prev) => ({...prev, [stepId]: false}));
    }
  }

  function handleLoadSampleForStep(stepId: string) {
    setUploadErrors((prev) => ({...prev, [stepId]: ''}));
    const sampleImg: StepImage = {
      id: `img-${stepId}-${Date.now()}-sample`,
      imageSrc: SAMPLE_IMAGE,
      imageName: 'metrio-campus-reference.jpg',
      instructions: '',
      imgWidth: 1600,
      imgHeight: 900,
      arrows: [],
      markers: [],
      shapes: [],
    };
    setSteps((prev) =>
      prev.map((s) => {
        if (s.id !== stepId) return s;
        return syncStepPrimaryImage(s, [...getStepImages(s), sampleImg]);
      }),
    );
    setSelectedImageByStep((prev) => ({...prev, [stepId]: sampleImg.id}));
  }

  function handleRemoveStepImage(stepId: string, imageId: string) {
    let nextSelectedId: string | undefined;
    setSteps((prev) =>
      prev.map((s) => {
        if (s.id !== stepId) return s;
        const nextImages = getStepImages(s).filter((img) => img.id !== imageId);
        nextSelectedId = nextImages[0]?.id;
        return syncStepPrimaryImage(s, nextImages);
      }),
    );
    if (activeDrawTarget?.stepId === stepId && activeDrawTarget.imageId === imageId) {
      setActiveDrawTarget(null);
    }
    setSelectedImageByStep((prev) => {
      if (prev[stepId] !== imageId) return prev;
      const copy = {...prev};
      if (nextSelectedId) {
        copy[stepId] = nextSelectedId;
      } else {
        delete copy[stepId];
      }
      return copy;
    });
  }

  async function handleAddCollageToStep(stepId: string, dataUrl: string, fileName: string) {
    setUploadErrors((prev) => ({...prev, [stepId]: ''}));
    const driveOrPreviewUrl = await uploadImageToDrive(
      dataUrl,
      fileName,
      authUser?.token || '',
    );
    rawDataUrlCacheRef.current[driveOrPreviewUrl] = dataUrl;
    const collageImg: StepImage = {
      id: `img-${stepId}-${Date.now()}-collage`,
      imageSrc: driveOrPreviewUrl,
      imageName: fileName,
      instructions: '',
      imgWidth: 1400,
      imgHeight: 788,
      arrows: [],
      markers: [],
      shapes: [],
    };
    setSteps((prev) =>
      prev.map((s) => {
        if (s.id !== stepId) return s;
        return syncStepPrimaryImage(s, [...getStepImages(s), collageImg]);
      }),
    );
    setSelectedImageByStep((prev) => ({...prev, [stepId]: collageImg.id}));
  }

  function handleMoveStepImage(stepId: string, imgIndex: number, delta: -1 | 1) {
    const targetIdx = imgIndex + delta;
    if (targetIdx < 0) return;
    setSteps((prev) =>
      prev.map((s) => {
        if (s.id !== stepId) return s;
        const list = [...getStepImages(s)];
        if (targetIdx >= list.length) return s;
        const swapped = list[targetIdx];
        list[targetIdx] = list[imgIndex];
        list[imgIndex] = swapped;
        return syncStepPrimaryImage(s, list);
      }),
    );
  }

  function getStepTool(stepId: string): CanvasTool {
    return stepTools[stepId] ?? 'arrow';
  }

  function resolveCssVar(varExpr: string): string {
    if (!varExpr.startsWith('var(')) return varExpr;
    const varName = varExpr.slice(4, -1).trim();
    return getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
  }

  function getStepColor(stepId: string): string {
    return stepColors[stepId] ?? (resolveCssVar('var(--arrow-red)') || 'red');
  }

  function handleSetStepColor(stepId: string, colorValue: string) {
    const resolved = resolveCssVar(colorValue) || colorValue;
    setStepColors((prev) => ({...prev, [stepId]: resolved}));
  }

  function updateStepImage(
    stepId: string,
    imageId: string,
    updater: (img: StepImage) => StepImage,
  ) {
    setSteps((prev) =>
      prev.map((s) => {
        if (s.id !== stepId) return s;
        const nextImages = getStepImages(s).map((img) => (img.id === imageId ? updater(img) : img));
        return syncStepPrimaryImage(s, nextImages);
      }),
    );
  }

  function handleAddArrow(stepId: string, imageId: string, arrow: NormalizedArrow) {
    updateStepImage(stepId, imageId, (img) => ({...img, arrows: [...img.arrows, arrow]}));
  }

  function handleAddMarker(stepId: string, imageId: string, marker: NormalizedMarker) {
    updateStepImage(stepId, imageId, (img) => ({...img, markers: [...img.markers, marker]}));
  }

  function handleAddShape(stepId: string, imageId: string, shape: NormalizedShape) {
    updateStepImage(stepId, imageId, (img) => ({...img, shapes: [...img.shapes, shape]}));
  }

  function handleUndoAnnotation(stepId: string, imageId: string) {
    const tool = getStepTool(stepId);
    updateStepImage(stepId, imageId, (img) => {
      const arrows = img.arrows || [];
      const markers = img.markers || [];
      const shapes = img.shapes || [];

      const candidates: {kind: 'arrow' | 'marker' | 'shape'; seq: number}[] = [];
      if (arrows.length > 0) {
        candidates.push({kind: 'arrow', seq: arrows[arrows.length - 1].seq ?? 0});
      }
      if (markers.length > 0) {
        candidates.push({kind: 'marker', seq: markers[markers.length - 1].seq ?? 0});
      }
      if (shapes.length > 0) {
        candidates.push({kind: 'shape', seq: shapes[shapes.length - 1].seq ?? 0});
      }
      if (candidates.length === 0) return img;

      candidates.sort((a, b) => b.seq - a.seq);
      const newest = candidates[0];
      let targetKind = newest.kind;
      if (newest.seq === 0) {
        if (tool === 'number' && markers.length > 0) targetKind = 'marker';
        else if ((tool === 'circle' || tool === 'square') && shapes.length > 0) {
          targetKind = 'shape';
        } else if (arrows.length > 0) targetKind = 'arrow';
      }

      if (targetKind === 'shape') return {...img, shapes: shapes.slice(0, -1)};
      if (targetKind === 'marker') return {...img, markers: markers.slice(0, -1)};
      return {...img, arrows: arrows.slice(0, -1)};
    });
  }

  function handleClearAnnotations(stepId: string, imageId: string) {
    updateStepImage(stepId, imageId, (img) => ({...img, arrows: [], markers: [], shapes: []}));
  }

  function handleImageDims(stepId: string, imageId: string, w: number, h: number) {
    setSteps((prev) =>
      prev.map((s) => {
        if (s.id !== stepId) return s;
        const currentImages = getStepImages(s);
        let changed = false;
        const nextImages = currentImages.map((img) => {
          if (img.id === imageId && (img.imgWidth !== w || img.imgHeight !== h)) {
            changed = true;
            return {...img, imgWidth: w, imgHeight: h};
          }
          return img;
        });
        return changed ? syncStepPrimaryImage(s, nextImages) : s;
      }),
    );
  }

  return (
    <div
      className={`relative w-full flex flex-col ${
        isEditorWorkspaceActive ? 'min-h-screen lg:h-screen lg:overflow-hidden' : 'min-h-screen'
      }`}
    >
      {/* Panoramic Forestscape Page Wallpaper */}
      <div
        aria-hidden="true"
        className="fixed inset-0 z-0 pointer-events-none select-none overflow-hidden"
        style={{backgroundColor: 'var(--bg-base)'}}
      >
        {wallpaperLoaded && (
          <img
            src={PAGE_WALLPAPER}
            alt=""
            referrerPolicy="no-referrer"
            onError={() => setWallpaperLoaded(false)}
            className="w-full h-full object-cover object-center"
          />
        )}
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, color-mix(in srgb, var(--bg-base) 56%, transparent) 0%, color-mix(in srgb, var(--bg-base) 74%, transparent) 55%, color-mix(in srgb, var(--bg-base) 86%, transparent) 100%)',
          }}
        />
      </div>

      {/* Corporate Branding Header */}
      <header
        className="relative z-10 w-full border-b shrink-0"
        style={{
          background: 'var(--glass-bg)',
          backdropFilter: 'blur(var(--blur-amount))',
          WebkitBackdropFilter: 'blur(var(--blur-amount))',
          borderColor: 'var(--glass-border)',
          color: 'var(--text-main)',
        }}
      >
        <div
          className={`mx-auto px-4 sm:px-8 flex items-center justify-between gap-6 ${
            isEditorWorkspaceActive ? 'max-w-[1680px] py-2.5' : 'max-w-[1360px] py-3.5'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              selectReadingGuide(null);
              setActiveSection(isAdmin ? 'admin' : 'public');
            }}
            className="flex items-center gap-3.5 whitespace-nowrap shrink-0 cursor-pointer text-left"
            style={{color: 'var(--text-main)'}}
          >
            <div
              className="w-14 h-14 sm:w-16 sm:h-16 shrink-0 grid place-items-center overflow-hidden p-1.5 rounded-full transition-transform duration-200 hover:scale-105"
              style={{
                background: 'var(--text-main)',
                border: '2px solid var(--accent-gold)',
                boxShadow:
                  '0 0 0 3px var(--glass-border), 0 8px 20px color-mix(in srgb, var(--bg-base) 55%, transparent)',
              }}
            >
              {logoLoaded ? (
                <img
                  src={COMPANY_LOGO}
                  alt="Metrio Group logo"
                  referrerPolicy="no-referrer"
                  onError={() => setLogoLoaded(false)}
                  className="w-full h-full object-contain scale-105"
                />
              ) : (
                <span className="font-bold text-lg" style={{color: 'var(--bg-base)'}}>
                  M
                </span>
              )}
            </div>
            <span
              className="text-xl sm:text-2xl font-bold tracking-tight whitespace-nowrap shrink-0"
              style={{color: 'var(--accent-gold)'}}
            >
              Metrio Group
            </span>
          </button>

          {isAdmin && (
            <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
              <button
                type="button"
                onClick={() => {
                  selectReadingGuide(null);
                  setActiveSection('public');
                }}
                className="whitespace-nowrap shrink-0 cursor-pointer hover:underline underline-offset-4"
                style={{
                  color: activeSection === 'public' ? 'var(--text-main)' : 'var(--text-muted)',
                }}
              >
                Public Portal
              </button>
              <button
                type="button"
                onClick={() => {
                  setAdminView('guides');
                  setActiveSection('admin');
                }}
                className="whitespace-nowrap shrink-0 cursor-pointer hover:underline underline-offset-4"
                style={{
                  color: activeSection === 'admin' ? 'var(--text-main)' : 'var(--text-muted)',
                }}
              >
                Admin Dashboard
              </button>
              <button
                type="button"
                onClick={() => setActiveSection('editor')}
                className="whitespace-nowrap shrink-0 cursor-pointer hover:underline underline-offset-4"
                style={{
                  color: activeSection === 'editor' ? 'var(--text-main)' : 'var(--text-muted)',
                }}
              >
                Editor Workspace
              </button>
            </nav>
          )}

          <div className="flex items-center gap-2.5 shrink-0">
            {isAdmin ? (
              <button
                type="button"
                onClick={handleLogout}
                className="btn-secondary px-3.5 py-2 text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                style={{color: 'var(--text-muted)'}}
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Log Out</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleOpenLogin}
                className="px-3.5 py-2 text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:underline underline-offset-4"
                style={{
                  color: 'var(--text-muted)',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--glass-border)',
                  background: 'transparent',
                }}
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Editor Login</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main
        className={`relative z-10 w-full mx-auto px-4 sm:px-8 flex-1 ${
          isEditorWorkspaceActive
            ? 'max-w-[1680px] pt-4 pb-4 lg:min-h-0 lg:flex lg:flex-col'
            : 'max-w-[1360px] pt-8 pb-20'
        }`}
      >
        {/* SECTION 1: PUBLIC PORTAL (#public-portal) */}
        <div
          id="public-portal"
          style={{display: activeSection === 'public' ? 'block' : 'none'}}
        >
          {readingGuide ? (
            /* Clean Read-Only Guide View (Zero Editing Tools) */
            <div className="max-w-4xl mx-auto">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
                <button
                  type="button"
                  onClick={() => selectReadingGuide(null)}
                  className="btn-secondary px-3.5 py-2 text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Back to Knowledge Base</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    void handleCopyShareLink(readingGuide.id, `reader-${readingGuide.id}`)
                  }
                  className="btn-secondary px-3.5 py-2 text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedLinkKey === `reader-${readingGuide.id}` ? (
                    <>
                      <Check className="w-4 h-4" style={{color: 'var(--accent-gold)'}} />
                      <span>Copied Link</span>
                    </>
                  ) : (
                    <>
                      <Link2 className="w-4 h-4" />
                      <span>Copy Guide Link</span>
                    </>
                  )}
                </button>
              </div>

              <article className="glass-panel p-7 sm:p-10">
                <div
                  className="flex flex-wrap items-center gap-2 text-xs mb-3 tabular-nums"
                  style={{color: 'var(--accent-gold)'}}
                >
                  <span className="label-kicker">Published Guide</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatDateDDMonthYYYY(readingGuide.createdAt)}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {readingGuide.steps.length}{' '}
                    {readingGuide.steps.length === 1 ? 'step' : 'steps'}
                  </span>
                </div>

                <h1
                  className="font-bold tracking-tight headline-balance mb-8"
                  style={{
                    color: 'var(--text-main)',
                    fontSize: 'clamp(1.85rem, 3.5vw, 2.65rem)',
                    lineHeight: 1.15,
                  }}
                >
                  {readingGuide.title}
                </h1>

                <div className="space-y-8">
                  {readingGuide.steps.map((step, idx) => {
                    const stepImages = getStepImages(step);
                    const hasAnyImageInstructions = stepImages.some((img) =>
                      Boolean(img.instructions?.trim()),
                    );
                    return (
                      <section
                        key={step.id}
                        className="pt-7 border-t first:pt-0 first:border-t-0"
                        style={{borderColor: 'var(--glass-border)'}}
                      >
                        <h2 className="label-kicker text-sm mb-3.5">
                          {step.title.trim() || `Step ${idx + 1}`}
                        </h2>

                        {stepImages.length > 0 && (
                          <div className="space-y-5 mb-4">
                            {stepImages.map((img, imgIdx) => (
                              <div key={img.id}>
                                {stepImages.length > 1 && (
                                  <p
                                    className="text-xs mb-1.5 tabular-nums"
                                    style={{color: 'var(--text-muted)'}}
                                  >
                                    Screenshot {imgIdx + 1} of {stepImages.length}
                                  </p>
                                )}
                                <StepCanvasStage
                                  stepId={`reader-${step.id}-${img.id}`}
                                  imageSrc={img.imageSrc}
                                  altText={
                                    img.imageName ||
                                    step.title.trim() ||
                                    `Step ${idx + 1} illustration ${imgIdx + 1}`
                                  }
                                  arrows={img.arrows}
                                  markers={img.markers}
                                  shapes={img.shapes}
                                  drawMode={false}
                                />
                                {img.instructions?.trim() && (
                                  <p
                                    className="text-sm sm:text-base leading-relaxed whitespace-pre-wrap break-words mt-2.5"
                                    style={{color: 'var(--text-muted)'}}
                                  >
                                    {img.instructions}
                                  </p>
                                )}
                              </div>
                            ))}
                          </div>
                        )}

                        {(step.instructions.trim() || !hasAnyImageInstructions) && (
                          <p
                            className="text-sm sm:text-base leading-relaxed whitespace-pre-wrap break-words"
                            style={{color: 'var(--text-muted)'}}
                          >
                            {step.instructions.trim() ||
                              'Follow the visual annotations shown above.'}
                          </p>
                        )}
                      </section>
                    );
                  })}
                </div>
              </article>
            </div>
          ) : (
            /* Public Knowledge Base Grid */
            <div>
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-5 mb-8">
                <div>
                  <p className="label-kicker mb-1.5">Metrio Group Knowledge Base</p>
                  <h1
                    className="font-bold tracking-tight headline-balance"
                    style={{
                      color: 'var(--text-main)',
                      fontSize: 'clamp(1.85rem, 3.5vw, 2.6rem)',
                      lineHeight: 1.12,
                    }}
                  >
                    IT Support Guides
                  </h1>
                  <p
                    className="text-sm sm:text-base mt-1.5 max-w-2xl"
                    style={{color: 'var(--text-muted)'}}
                  >
                    Step-by-step workstation, network, and internal software documentation for
                    Metrio Group teams.
                  </p>
                </div>

                {guides.length > 0 && (
                  <div className="relative">
                    <Search
                      className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      style={{color: 'var(--text-muted)'}}
                    />
                    <input
                      type="search"
                      value={publicSearch}
                      onChange={(e) => setPublicSearch(e.target.value)}
                      placeholder="Search published guides..."
                      aria-label="Search published guides"
                      className="input-field pl-10 pr-4 py-2.5 text-sm w-full sm:w-72"
                    />
                  </div>
                )}
              </div>

              {guidesLoading ? (
                <div className="glass-panel p-12 text-center">
                  <p className="text-sm" style={{color: 'var(--text-muted)'}}>
                    Loading guides from Google Sheets...
                  </p>
                </div>
              ) : guidesError ? (
                <div className="glass-panel p-10 text-center">
                  <p className="text-sm font-medium mb-3" style={{color: 'var(--arrow-red)'}}>
                    {guidesError}
                  </p>
                  <button
                    type="button"
                    onClick={() => void refreshGuides()}
                    className="btn-primary px-4 py-2 text-xs font-semibold cursor-pointer"
                  >
                    Retry
                  </button>
                </div>
              ) : guides.length === 0 ? (
                <div className="glass-panel p-12 text-center">
                  <p className="label-kicker mb-2">Knowledge Base</p>
                  <h2 className="text-xl font-bold mb-2" style={{color: 'var(--text-main)'}}>
                    No guides published yet.
                  </h2>
                  <p className="text-sm max-w-md mx-auto" style={{color: 'var(--text-muted)'}}>
                    IT administrators can sign in via Editor Login in the header to publish
                    step-by-step guides.
                  </p>
                </div>
              ) : filteredPublicGuides.length === 0 ? (
                <div className="glass-panel p-10 text-center">
                  <p className="text-base font-semibold mb-2" style={{color: 'var(--text-main)'}}>
                    No guides matched "{publicSearch}"
                  </p>
                  <button
                    type="button"
                    onClick={() => setPublicSearch('')}
                    className="btn-primary px-4 py-2 text-xs font-semibold cursor-pointer mt-2"
                  >
                    Clear Search
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {filteredPublicGuides.map((guide) => {
                    const dateLabel = formatDateDDMonthYYYY(guide.createdAt);
                    return (
                      <article
                        key={guide.id}
                        className="glass-card p-6 flex flex-col justify-between gap-5"
                      >
                        <div>
                          <div
                            className="flex items-center gap-2 text-xs mb-2.5 tabular-nums"
                            style={{color: 'var(--text-muted)'}}
                          >
                            <span>{dateLabel}</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {guide.steps.length} {guide.steps.length === 1 ? 'step' : 'steps'}
                            </span>
                          </div>

                          <h2
                            className="text-lg font-bold leading-snug mb-2"
                            style={{color: 'var(--text-main)'}}
                          >
                            {guide.title}
                          </h2>

                          <p
                            className="text-xs sm:text-sm line-clamp-2"
                            style={{color: 'var(--text-muted)'}}
                          >
                            {guide.steps[0]?.instructions ||
                              guide.steps[0]?.title ||
                              'View illustrated instructions'}
                          </p>
                        </div>

                        <div
                          className="pt-4 border-t flex items-center justify-between gap-2"
                          style={{borderColor: 'var(--glass-border)'}}
                        >
                          <button
                            type="button"
                            onClick={() => selectReadingGuide(guide.id)}
                            className="btn-primary px-4 py-2 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                          >
                            <BookOpen className="w-3.5 h-3.5" />
                            <span>Read Guide</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => void handleCopyShareLink(guide.id, `public-${guide.id}`)}
                            className="btn-secondary px-3 py-2 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                            aria-label={`Copy share link for ${guide.title}`}
                          >
                            {copiedLinkKey === `public-${guide.id}` ? (
                              <>
                                <Check className="w-3.5 h-3.5" style={{color: 'var(--accent-gold)'}} />
                                <span>Copied</span>
                              </>
                            ) : (
                              <>
                                <Link2 className="w-3.5 h-3.5" />
                                <span>Copy Link</span>
                              </>
                            )}
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* SECTION 2: ADMIN DASHBOARD (#admin-dashboard) */}
        <div
          id="admin-dashboard"
          style={{display: isAdmin && activeSection === 'admin' ? 'block' : 'none'}}
        >
          {adminView === 'settings' && authUser ? (
            <AdminSettingsPanel
              username={authUser.username}
              role={authUser.role}
              token={authUser.token}
              onBackToGuides={() => setAdminView('guides')}
              onGuidesSynced={refreshGuides}
              onSessionUpgraded={(session) => setAuthUser(session)}
            />
          ) : (
            <>
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-5 mb-7">
                <div>
                  <p className="label-kicker mb-1.5">
                    {isSuperAdmin ? 'Admin Portal' : 'Editor Portal'}
                  </p>
                  <h1
                    className="text-2xl sm:text-3xl font-bold tracking-tight"
                    style={{color: 'var(--text-main)'}}
                  >
                    Manage Published Guides
                  </h1>
                  <p className="text-sm mt-1" style={{color: 'var(--text-muted)'}}>
                    Signed in as <strong style={{color: 'var(--text-main)'}}>{authUser?.username}</strong>
                    <span aria-hidden="true"> · </span>
                    <span>{isSuperAdmin ? 'Admin Permission' : 'Editor Permission'}</span>
                    <span aria-hidden="true"> · </span>
                    <span>Syncs directly with Google Sheets &amp; Drive</span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleCopyShareLink(null, 'portal')}
                    className="btn-secondary px-4 py-2.5 text-sm font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copiedLinkKey === 'portal' ? (
                      <>
                        <Check className="w-4 h-4" style={{color: 'var(--accent-gold)'}} />
                        <span>Copied Link</span>
                      </>
                    ) : (
                      <>
                        <Link2 className="w-4 h-4" />
                        <span>Copy Public Link</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setAdminView('settings')}
                    className="btn-secondary px-4 py-2.5 text-sm font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Settings className="w-4 h-4" />
                    <span>Settings</span>
                  </button>

                  {isSuperAdmin && (
                    <button
                      type="button"
                      onClick={() => setExportOpen(true)}
                      className="btn-secondary px-4 py-2.5 text-sm font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <FileCode2 className="w-4 h-4" />
                      <span>Apps Script Code</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleCreateNewGuide}
                    className="btn-primary px-4 py-2.5 text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Create New Guide</span>
                  </button>
                </div>
              </div>

              {!isAppsScriptHosted() && (
                <div className="callout-box p-4 sm:p-5 mb-6 flex flex-wrap items-center justify-between gap-4">
                  <div className="text-xs sm:text-sm" style={{color: 'var(--text-muted)'}}>
                    <strong style={{color: 'var(--text-main)'}}>
                      Google Sheet link not attached to this browser URL yet.
                    </strong>{' '}
                    External visitors opening the plain page URL will only see default guides until
                    you connect your Apps Script <code className="font-mono-code">/exec</code> URL
                    in Settings (and share the generated link or set{' '}
                    <code className="font-mono-code">VITE_APPS_SCRIPT_URL</code> in Vercel).
                  </div>
                  {isSuperAdmin && (
                    <button
                      type="button"
                      onClick={() => setAdminView('settings')}
                      className="btn-secondary px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Connect in Settings
                    </button>
                  )}
                </div>
              )}

              {guides.length === 0 ? (
                <div className="glass-panel p-10 text-center">
                  <p className="label-kicker mb-2">No Guides Yet</p>
                  <h2 className="text-xl font-bold mb-2" style={{color: 'var(--text-main)'}}>
                    No guides published yet.
                  </h2>
                  <p className="text-sm mb-6 max-w-md mx-auto" style={{color: 'var(--text-muted)'}}>
                    Create a multi-step IT guide with annotated screenshots to save it to Google
                    Sheets.
                  </p>
                  <button
                    type="button"
                    onClick={handleCreateNewGuide}
                    className="btn-primary px-4 py-2 text-sm font-semibold cursor-pointer"
                  >
                    + Create New Guide
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {guides.map((guide) => {
                    const createdLabel = formatDateDDMonthYYYY(guide.createdAt);
                    const isDeleting = Boolean(deletingIds[guide.id]);
                    return (
                      <article
                        key={guide.id}
                        className="glass-card p-6 flex flex-col justify-between gap-5"
                      >
                        <div>
                          <div
                            className="flex items-center gap-2 text-xs mb-2.5 tabular-nums"
                            style={{color: 'var(--text-muted)'}}
                          >
                            <span>{createdLabel}</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {guide.steps.length} {guide.steps.length === 1 ? 'step' : 'steps'}
                            </span>
                          </div>

                          <h2
                            className="text-lg font-bold leading-snug mb-2"
                            style={{color: 'var(--text-main)'}}
                          >
                            {guide.title}
                          </h2>

                          <p
                            className="text-xs sm:text-sm line-clamp-2"
                            style={{color: 'var(--text-muted)'}}
                          >
                            {guide.steps[0]?.instructions ||
                              guide.steps[0]?.title ||
                              'Multi-step guide'}
                          </p>
                        </div>

                        <div
                          className="flex flex-wrap items-center justify-between gap-2 pt-4 border-t"
                          style={{borderColor: 'var(--glass-border)'}}
                        >
                          <button
                            type="button"
                            onClick={() => handleEditGuide(guide)}
                            className="btn-primary px-3.5 py-2 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                void handleCopyShareLink(guide.id, `admin-${guide.id}`)
                              }
                              className="btn-secondary px-3 py-2 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                              aria-label={`Copy share link for ${guide.title}`}
                            >
                              {copiedLinkKey === `admin-${guide.id}` ? (
                                <>
                                  <Check
                                    className="w-3.5 h-3.5"
                                    style={{color: 'var(--accent-gold)'}}
                                  />
                                  <span>Copied</span>
                                </>
                              ) : (
                                <>
                                  <Link2 className="w-3.5 h-3.5" />
                                  <span>Copy Link</span>
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() => void handleDeleteGuide(guide.id)}
                              className="btn-secondary px-3 py-2 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
                              aria-label={`Delete ${guide.title}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>{isDeleting ? 'Deleting...' : 'Delete'}</span>
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>

        {/* SECTION 3: EDITOR WORKSPACE (#editor-workspace) */}
        <div
          id="editor-workspace"
          className={isEditorWorkspaceActive ? 'flex flex-col lg:flex-1 lg:min-h-0' : 'hidden'}
        >
          <div
            className="sticky top-2 z-30 flex flex-wrap items-center justify-between gap-4 mb-3.5 py-2.5 px-4 shrink-0"
            style={{
              background: 'var(--glass-bg)',
              backdropFilter: 'blur(var(--blur-amount))',
              WebkitBackdropFilter: 'blur(var(--blur-amount))',
              border: '1px solid var(--glass-border)',
              borderRadius: 'var(--radius-md)',
            }}
          >
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setActiveSection('admin')}
                className="btn-secondary px-3.5 py-2 text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back to Dashboard</span>
              </button>
              <button
                type="button"
                onClick={handleCancelEditing}
                className="btn-secondary px-3.5 py-2 text-xs sm:text-sm font-medium whitespace-nowrap cursor-pointer"
              >
                Cancel
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {saveFeedback && (
                <span
                  className="text-xs sm:text-sm font-medium inline-flex items-center gap-1.5"
                  style={{
                    color:
                      saveFeedback.type === 'ok' ? 'var(--accent-gold)' : 'var(--arrow-red)',
                  }}
                >
                  {saveFeedback.type === 'ok' && <Check className="w-3.5 h-3.5" />}
                  <span>{saveFeedback.text}</span>
                </span>
              )}

              <button
                type="button"
                disabled={savingGuide}
                onClick={() => void handlePublishSaveGuide()}
                className="btn-primary px-4 py-2 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                <span>{savingGuide ? 'Saving...' : 'Publish / Save Guide'}</span>
              </button>
            </div>
          </div>

          {(() => {
            const matchedIdx = activeEditStepId
              ? steps.findIndex((s) => s.id === activeEditStepId)
              : -1;
            const activeStepIndex = matchedIdx >= 0 ? matchedIdx : 0;
            const activeStep = steps[activeStepIndex] ?? steps[0];
            const stepImages = activeStep ? getStepImages(activeStep) : [];
            const activeImg = activeStep
              ? stepImages.find((img) => img.id === selectedImageByStep[activeStep.id]) ??
                stepImages[0] ??
                null
              : null;
            const isDrawingThisStep = Boolean(
              activeStep &&
                activeImg &&
                activeDrawTarget?.stepId === activeStep.id &&
                activeDrawTarget.imageId === activeImg.id,
            );
            const currentTool = activeStep ? getStepTool(activeStep.id) : 'arrow';
            const currentColor = activeStep ? getStepColor(activeStep.id) : '#f87171';
            const isUploading = activeStep ? Boolean(uploadingSteps[activeStep.id]) : false;
            const uploadErr = activeStep ? uploadErrors[activeStep.id] : '';
            const activeAnnotations = activeImg
              ? activeImg.arrows.length + activeImg.markers.length + activeImg.shapes.length
              : 0;
            const activeImgIndex = activeImg
              ? stepImages.findIndex((img) => img.id === activeImg.id)
              : -1;

            return (
              <div className="grid grid-cols-1 lg:grid-cols-[minmax(440px,45%)_1fr] gap-6 items-start lg:items-stretch lg:flex-1 lg:min-h-0">
                {/* Left: Locked Step Manager / Edit Guide */}
                <section className="glass-panel p-4 sm:p-5 lg:h-full lg:min-h-0 lg:flex lg:flex-col lg:overflow-hidden">
                  <div className="flex items-center justify-between gap-3 mb-2 shrink-0">
                    <div className="flex items-baseline gap-2.5 min-w-0">
                      <h1
                        className="text-base sm:text-lg font-bold truncate"
                        style={{color: 'var(--text-main)'}}
                      >
                        {editingGuideId ? 'Edit Guide' : 'Create New Guide'}
                      </h1>
                      <span className="label-kicker text-[11px] shrink-0">Step Manager</span>
                    </div>

                    <button
                      type="button"
                      onClick={handleAddStep}
                      className="btn-primary px-3 py-1.5 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add New Step</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-2.5 mb-2 shrink-0">
                    <label
                      htmlFor="overall-guide-title"
                      className="text-xs font-semibold whitespace-nowrap shrink-0"
                      style={{color: 'var(--text-muted)'}}
                    >
                      Guide Name
                    </label>
                    <input
                      ref={titleInputRef}
                      id="overall-guide-title"
                      type="text"
                      value={guideTitle}
                      onChange={(e) => setGuideTitle(e.target.value)}
                      placeholder="e.g., How to Connect to Corporate VPN"
                      className="input-field flex-1 min-w-0 px-3 py-1.5 text-xs sm:text-sm"
                    />
                  </div>

                  {/* Step Switcher Tabs */}
                  <div
                    className="flex items-center gap-2 mb-2.5 pb-2 border-b shrink-0"
                    style={{borderColor: 'var(--glass-border)'}}
                  >
                    <span className="label-kicker text-[11px] tabular-nums shrink-0">
                      Step {activeStepIndex + 1}/{steps.length}
                    </span>
                    <div
                      className="flex items-center gap-1.5 overflow-x-auto flex-1 min-w-0"
                      role="tablist"
                      aria-label="Guide steps"
                    >
                      {steps.map((s, sIdx) => {
                        const isCurrent = activeStep?.id === s.id;
                        const isDragTarget =
                          dragOverStepId === s.id && draggedStepId !== null && draggedStepId !== s.id;
                        return (
                          <button
                            key={s.id}
                            type="button"
                            role="tab"
                            aria-selected={isCurrent}
                            draggable={steps.length > 1}
                            onDragStart={(e) => {
                              setDraggedStepId(s.id);
                              e.dataTransfer.effectAllowed = 'move';
                              e.dataTransfer.setData('text/plain', s.id);
                            }}
                            onDragOver={(e) => {
                              if (!draggedStepId || draggedStepId === s.id) return;
                              e.preventDefault();
                              e.dataTransfer.dropEffect = 'move';
                              if (dragOverStepId !== s.id) setDragOverStepId(s.id);
                            }}
                            onDragLeave={() => {
                              if (dragOverStepId === s.id) setDragOverStepId(null);
                            }}
                            onDrop={(e) => {
                              e.preventDefault();
                              const srcId = draggedStepId || e.dataTransfer.getData('text/plain');
                              handleSwapSteps(srcId, s.id);
                              setDraggedStepId(null);
                              setDragOverStepId(null);
                            }}
                            onDragEnd={() => {
                              setDraggedStepId(null);
                              setDragOverStepId(null);
                            }}
                            title={
                              steps.length > 1
                                ? 'Click to edit · Drag onto another step to swap'
                                : 'Step 1'
                            }
                            onClick={() => handleSelectEditStep(s.id, true)}
                            className={`px-2.5 py-1 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer tabular-nums transition-colors ${
                              isCurrent ? 'btn-primary' : 'btn-secondary'
                            }`}
                            style={{
                              borderColor: isDragTarget
                                ? 'var(--accent-gold)'
                                : isCurrent
                                  ? 'var(--accent-gold)'
                                  : undefined,
                              color: isCurrent || isDragTarget ? 'var(--text-main)' : 'var(--text-muted)',
                              opacity: draggedStepId === s.id ? 0.55 : 1,
                              outline: isDragTarget ? '1px dashed var(--accent-gold)' : undefined,
                              outlineOffset: isDragTarget ? '2px' : undefined,
                            }}
                          >
                            Step {sIdx + 1}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Active Step Editor Form (Scrolls internally only if single step exceeds viewport) */}
                  {activeStep && (
                    <div className="lg:flex-1 lg:min-h-0 lg:overflow-y-auto lg:pr-1">
                      <div className="callout-box p-4 sm:p-5 space-y-3.5 min-h-full">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="label-kicker tabular-nums">
                            Step {activeStepIndex + 1}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {steps.length > 1 && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleMoveStep(activeStep.id, -1)}
                                  disabled={activeStepIndex <= 0}
                                  aria-label={`Move Step ${activeStepIndex + 1} earlier`}
                                  title="Move step earlier"
                                  className="btn-secondary p-1.5 text-xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                                >
                                  <ArrowUp className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleMoveStep(activeStep.id, 1)}
                                  disabled={activeStepIndex >= steps.length - 1}
                                  aria-label={`Move Step ${activeStepIndex + 1} later`}
                                  title="Move step later"
                                  className="btn-secondary p-1.5 text-xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                                >
                                  <ArrowDown className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => handleRemoveStep(activeStep.id)}
                              disabled={steps.length <= 1}
                              className="btn-secondary px-2.5 py-1 text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Remove Step</span>
                            </button>
                          </div>
                        </div>

                        <div>
                          <label
                            htmlFor={`step-title-${activeStep.id}`}
                            className="block text-xs font-semibold mb-1.5"
                            style={{color: 'var(--text-main)'}}
                          >
                            Step Title
                          </label>
                          <input
                            ref={stepTitleInputRef}
                            id={`step-title-${activeStep.id}`}
                            type="text"
                            value={activeStep.title}
                            onChange={(e) =>
                              handleUpdateStep(activeStep.id, {title: e.target.value})
                            }
                            placeholder={`Step ${activeStepIndex + 1}: Action title...`}
                            className="input-field w-full px-3.5 py-2.5 text-sm sm:text-base"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor={`step-instructions-${activeStep.id}`}
                            className="block text-xs font-semibold mb-1.5"
                            style={{color: 'var(--text-main)'}}
                          >
                            Step Instructions
                          </label>
                          <textarea
                            id={`step-instructions-${activeStep.id}`}
                            value={activeStep.instructions}
                            onChange={(e) =>
                              handleUpdateStep(activeStep.id, {instructions: e.target.value})
                            }
                            rows={4}
                            placeholder="Describe the overall step (optional if adding instructions per screenshot below)..."
                            className="input-field w-full min-h-[96px] px-3.5 py-2 text-sm leading-relaxed resize-y"
                          />
                        </div>

                        <div>
                          <div className="flex items-center justify-between gap-2 mb-1.5">
                            <label
                              htmlFor={`step-upload-${activeStep.id}`}
                              className="block text-xs font-semibold tabular-nums"
                              style={{color: 'var(--text-main)'}}
                            >
                              Screenshots{stepImages.length > 0 ? ` · ${stepImages.length}` : ''}
                            </label>
                            <button
                              type="button"
                              onClick={() => handleLoadSampleForStep(activeStep.id)}
                              className="text-xs cursor-pointer hover:underline"
                              style={{color: 'var(--accent-gold)'}}
                            >
                              {stepImages.length > 0 ? '+ Add Sample' : 'Load Sample'}
                            </button>
                          </div>

                          <input
                            ref={(el) => {
                              fileInputRefs.current[activeStep.id] = el;
                            }}
                            id={`step-upload-${activeStep.id}`}
                            type="file"
                            accept="image/*"
                            multiple
                            onChange={(e) => void handleStepImageUpload(activeStep.id, e)}
                            className="sr-only"
                          />

                          <div className="flex flex-wrap items-center gap-2 mb-2.5">
                            <button
                              type="button"
                              disabled={isUploading}
                              onClick={() => fileInputRefs.current[activeStep.id]?.click()}
                              className="btn-secondary px-3 py-2 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
                            >
                              <ImagePlus className="w-3.5 h-3.5" />
                              <span>
                                {isUploading
                                  ? 'Uploading to Drive...'
                                  : stepImages.length > 0
                                    ? 'Add Screenshot(s)'
                                    : 'Upload Screenshot(s)'}
                              </span>
                            </button>

                            <button
                              type="button"
                              disabled={isUploading}
                              onClick={() => setCollageStepId(activeStep.id)}
                              className="btn-secondary px-3 py-2 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
                            >
                              <LayoutGrid className="w-3.5 h-3.5" />
                              <span>Make Collage</span>
                            </button>

                            {activeImg && (
                              <button
                                type="button"
                                onClick={() =>
                                  setActiveDrawTarget((prev) =>
                                    prev?.stepId === activeStep.id &&
                                    prev.imageId === activeImg.id
                                      ? null
                                      : {stepId: activeStep.id, imageId: activeImg.id},
                                  )
                                }
                                className="btn-primary px-3 py-2 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                                style={
                                  isDrawingThisStep
                                    ? {borderColor: 'var(--accent-gold)'}
                                    : undefined
                                }
                              >
                                <ArrowUpRight className="w-3.5 h-3.5" />
                                <span>
                                  {isDrawingThisStep
                                    ? stepImages.length > 1
                                      ? `Drawing Image ${activeImgIndex + 1}: ON`
                                      : 'Draw Mode: ON'
                                    : stepImages.length > 1
                                      ? `Draw on Image ${activeImgIndex + 1}`
                                      : 'Draw Arrow Mode'}
                                </span>
                              </button>
                            )}
                          </div>

                          {uploadErr && (
                            <p className="text-xs mb-2" style={{color: 'var(--arrow-red)'}}>
                              {uploadErr}
                            </p>
                          )}

                          {stepImages.length > 0 && (
                            <div
                              className="mb-3 border-t divide-y"
                              style={{borderColor: 'var(--glass-border)'}}
                            >
                              {stepImages.map((img, imgIdx) => {
                                const isSelected = activeImg?.id === img.id;
                                const isDrawingImg =
                                  activeDrawTarget?.stepId === activeStep.id &&
                                  activeDrawTarget.imageId === img.id;
                                const markCount =
                                  img.arrows.length + img.markers.length + img.shapes.length;

                                return (
                                  <div
                                    key={img.id}
                                    className="py-2 flex items-center justify-between gap-2"
                                    style={{borderColor: 'var(--glass-border)'}}
                                  >
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setSelectedImageByStep((prev) => ({
                                          ...prev,
                                          [activeStep.id]: img.id,
                                        }))
                                      }
                                      className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                                    >
                                      <img
                                        src={img.annotatedImageSrc || img.imageSrc}
                                        alt={img.imageName || `Image ${imgIdx + 1}`}
                                        referrerPolicy="no-referrer"
                                        className="w-11 h-8 object-cover shrink-0"
                                        style={{
                                          borderRadius: '4px',
                                          border: isSelected
                                            ? '1.5px solid var(--accent-gold)'
                                            : '1px solid var(--glass-border)',
                                        }}
                                      />
                                      <div className="min-w-0">
                                        <p
                                          className="text-xs font-semibold truncate tabular-nums"
                                          style={{
                                            color: isSelected
                                              ? 'var(--accent-gold)'
                                              : 'var(--text-main)',
                                          }}
                                        >
                                          Image {imgIdx + 1}
                                          {markCount > 0 ? ` · ${markCount} marks` : ''}
                                          {markCount > 0 &&
                                          img.annotatedImageSrc &&
                                          img.annotationSignature === getAnnotationSignature(img)
                                            ? ' · Saved to Drive'
                                            : ''}
                                        </p>
                                        <p
                                          className="text-xs truncate"
                                          style={{color: 'var(--text-muted)'}}
                                        >
                                          {img.instructions?.trim()
                                            ? img.instructions.trim()
                                            : img.imageName || 'screenshot.png'}
                                        </p>
                                      </div>
                                    </button>

                                    <div className="flex items-center gap-1 shrink-0">
                                      {imgIdx > 0 && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleMoveStepImage(activeStep.id, imgIdx, -1)
                                          }
                                          aria-label={`Move Image ${imgIdx + 1} up`}
                                          title="Move up"
                                          className="btn-secondary p-1.5 text-xs cursor-pointer"
                                        >
                                          <ArrowUp className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                      {imgIdx < stepImages.length - 1 && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleMoveStepImage(activeStep.id, imgIdx, 1)
                                          }
                                          aria-label={`Move Image ${imgIdx + 1} down`}
                                          title="Move down"
                                          className="btn-secondary p-1.5 text-xs cursor-pointer"
                                        >
                                          <ArrowDown className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setSelectedImageByStep((prev) => ({
                                            ...prev,
                                            [activeStep.id]: img.id,
                                          }));
                                          setActiveDrawTarget((prev) =>
                                            prev?.stepId === activeStep.id &&
                                            prev.imageId === img.id
                                              ? null
                                              : {stepId: activeStep.id, imageId: img.id},
                                          );
                                        }}
                                        className={`px-2.5 py-1 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                                          isDrawingImg ? 'btn-primary' : 'btn-secondary'
                                        }`}
                                        style={
                                          isDrawingImg
                                            ? {borderColor: 'var(--accent-gold)'}
                                            : undefined
                                        }
                                      >
                                        {isDrawingImg ? 'Drawing' : 'Annotate'}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleRemoveStepImage(activeStep.id, img.id)
                                        }
                                        aria-label={`Remove Image ${imgIdx + 1}`}
                                        title="Remove image"
                                        className="btn-secondary p-1.5 text-xs cursor-pointer"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          {activeImg && (
                            <>
                              {stepImages.length > 1 && (
                                <p
                                  className="text-xs mb-2 tabular-nums"
                                  style={{color: 'var(--text-muted)'}}
                                >
                                  Editing{' '}
                                  <strong style={{color: 'var(--text-main)'}}>
                                    Image {activeImgIndex + 1}
                                  </strong>{' '}
                                  of {stepImages.length}
                                </p>
                              )}

                              <div className="mb-3">
                                <label
                                  htmlFor={`img-instructions-${activeImg.id}`}
                                  className="block text-xs font-semibold mb-1.5"
                                  style={{color: 'var(--text-main)'}}
                                >
                                  {stepImages.length > 1
                                    ? `Image ${activeImgIndex + 1} Step Instructions`
                                    : 'Screenshot Step Instructions'}
                                </label>
                                <textarea
                                  id={`img-instructions-${activeImg.id}`}
                                  value={activeImg.instructions ?? ''}
                                  onChange={(e) =>
                                    updateStepImage(activeStep.id, activeImg.id, (img) => ({
                                      ...img,
                                      instructions: e.target.value,
                                    }))
                                  }
                                  rows={3}
                                  placeholder={
                                    stepImages.length > 1
                                      ? `Add instructions specifically for Image ${activeImgIndex + 1}...`
                                      : 'Add instructions for this screenshot...'
                                  }
                                  className="input-field w-full min-h-[82px] px-3 py-2 text-sm leading-relaxed resize-y"
                                />
                              </div>

                              {/* Forescape Tool Radio Selector + Color Picker + Undo/Clear */}
                              <div
                                role="radiogroup"
                                aria-label={`Annotation tool for Step ${activeStepIndex + 1}`}
                                className="flex flex-wrap items-center gap-1.5 mb-2.5"
                              >
                                {TOOL_OPTIONS.map((opt) => {
                                  const isChecked = currentTool === opt.value;
                                  return (
                                    <label
                                      key={opt.value}
                                      className="relative inline-flex cursor-pointer"
                                    >
                                      <input
                                        type="radio"
                                        name={`annotation-tool-${activeStep.id}`}
                                        value={opt.value}
                                        checked={isChecked}
                                        onChange={() => {
                                          setStepTools((prev) => ({
                                            ...prev,
                                            [activeStep.id]: opt.value,
                                          }));
                                          setActiveDrawTarget({
                                            stepId: activeStep.id,
                                            imageId: activeImg.id,
                                          });
                                        }}
                                        className="sr-only"
                                      />
                                      <span
                                        className={`px-2.5 py-1.5 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap transition-colors ${
                                          isChecked ? 'btn-primary' : 'btn-secondary'
                                        }`}
                                        style={
                                          isChecked
                                            ? {borderColor: 'var(--accent-gold)'}
                                            : {color: 'var(--text-muted)'}
                                        }
                                      >
                                        {opt.value === 'arrow' && (
                                          <ArrowUpRight className="w-3 h-3" />
                                        )}
                                        {opt.value === 'number' && <Hash className="w-3 h-3" />}
                                        {opt.value === 'circle' && <Circle className="w-3 h-3" />}
                                        {opt.value === 'square' && <Square className="w-3 h-3" />}
                                        <span>{opt.label}</span>
                                      </span>
                                    </label>
                                  );
                                })}
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                {/* Preset Swatches + Native Color Picker */}
                                <div className="flex items-center gap-1.5 px-2 py-1 input-field">
                                  {COLOR_SWATCHES.map((sw) => (
                                    <button
                                      key={sw.label}
                                      type="button"
                                      onClick={() => handleSetStepColor(activeStep.id, sw.value)}
                                      title={`Use ${sw.label}`}
                                      aria-label={`Select ${sw.label} color`}
                                      className="w-4 h-4 rounded-full cursor-pointer border"
                                      style={{
                                        backgroundColor: sw.value,
                                        borderColor: 'var(--glass-border)',
                                      }}
                                    />
                                  ))}
                                  <input
                                    type="color"
                                    value={currentColor}
                                    onChange={(e) =>
                                      handleSetStepColor(activeStep.id, e.target.value)
                                    }
                                    aria-label="Custom annotation color"
                                    title="Pick custom annotation color"
                                    className="w-5 h-5 cursor-pointer bg-transparent border-0 p-0"
                                  />
                                </div>

                                <button
                                  type="button"
                                  onClick={() =>
                                    handleUndoAnnotation(activeStep.id, activeImg.id)
                                  }
                                  disabled={activeAnnotations === 0}
                                  className="btn-secondary px-2.5 py-1.5 text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                                >
                                  <Undo2 className="w-3 h-3" />
                                  <span>Undo</span>
                                </button>

                                {activeAnnotations > 0 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleClearAnnotations(activeStep.id, activeImg.id)
                                    }
                                    className="btn-secondary px-2.5 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer"
                                  >
                                    Clear ({activeAnnotations})
                                  </button>
                                )}
                              </div>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </section>

                {/* Right: Independently Scrollable Full Guide Preview */}
                <section
                  ref={previewPanelRef}
                  className="glass-panel p-6 sm:p-9 lg:h-full lg:min-h-0 lg:overflow-y-auto"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
                    <p className="label-kicker">GUIDE PREVIEW</p>
                    <span className="text-xs tabular-nums" style={{color: 'var(--text-muted)'}}>
                      {steps.length} {steps.length === 1 ? 'step' : 'steps'}
                    </span>
                  </div>

                  <h2
                    className="font-bold tracking-tight headline-balance mb-7"
                    style={{
                      color: 'var(--text-main)',
                      fontSize: 'clamp(1.6rem, 2.8vw, 2.25rem)',
                      lineHeight: 1.15,
                    }}
                  >
                    {guideTitle.trim() || 'Untitled Guide'}
                  </h2>

                  <div className="space-y-8">
                    {steps.map((step, idx) => {
                      const stepImagesForPreview = getStepImages(step);
                      const previewTool = getStepTool(step.id);
                      const previewColor = getStepColor(step.id);
                      const isDrawingInStep = activeDrawTarget?.stepId === step.id;
                      const isEditingThisStep = activeStep?.id === step.id;

                      return (
                        <article
                          key={step.id}
                          ref={(el) => {
                            previewStepRefs.current[step.id] = el;
                          }}
                          className="pt-7 border-t first:pt-0 first:border-t-0 scroll-mt-2"
                          style={{
                            borderColor: isEditingThisStep
                              ? 'var(--accent-gold)'
                              : 'var(--glass-border)',
                          }}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
                            <h3 className="label-kicker text-sm">
                              {step.title.trim() || `Step ${idx + 1}`}
                            </h3>
                            <div className="flex items-center gap-2">
                              {isDrawingInStep && stepImagesForPreview.length > 0 && (
                                <span
                                  className="text-xs font-medium"
                                  style={{color: 'var(--accent-gold)'}}
                                >
                                  {previewTool === 'number'
                                    ? 'Click image to place numbered marker'
                                    : `Drag across image to draw ${previewTool}`}
                                </span>
                              )}
                              {steps.length > 1 && (
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => handleMoveStep(step.id, -1)}
                                    disabled={idx <= 0}
                                    aria-label={`Move Step ${idx + 1} up`}
                                    title="Move step up"
                                    className="btn-secondary p-1 text-xs cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                                  >
                                    <ArrowUp className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleMoveStep(step.id, 1)}
                                    disabled={idx >= steps.length - 1}
                                    aria-label={`Move Step ${idx + 1} down`}
                                    title="Move step down"
                                    className="btn-secondary p-1 text-xs cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                                  >
                                    <ArrowDown className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}
                              <button
                                type="button"
                                onClick={() => handleSelectEditStep(step.id, false)}
                                className="text-xs font-semibold cursor-pointer hover:underline whitespace-nowrap shrink-0 ml-1"
                                style={{
                                  color: isEditingThisStep
                                    ? 'var(--accent-gold)'
                                    : 'var(--text-muted)',
                                }}
                              >
                                {isEditingThisStep ? 'Editing' : 'Edit Step'}
                              </button>
                            </div>
                          </div>

                          <div className="mb-4">
                            {stepImagesForPreview.length > 0 ? (
                              <div className="space-y-4">
                                {stepImagesForPreview.map((img, imgIdx) => {
                                  const isDrawActive =
                                    activeDrawTarget?.stepId === step.id &&
                                    activeDrawTarget.imageId === img.id;

                                  return (
                                    <div key={img.id}>
                                      {stepImagesForPreview.length > 1 && (
                                        <div className="flex items-center justify-between gap-2 mb-1.5">
                                          <span
                                            className="text-xs tabular-nums"
                                            style={{color: 'var(--text-muted)'}}
                                          >
                                            Image {imgIdx + 1} of {stepImagesForPreview.length}
                                            {img.imageName ? ` · ${img.imageName}` : ''}
                                          </span>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setActiveEditStepId(step.id);
                                              setSelectedImageByStep((prev) => ({
                                                ...prev,
                                                [step.id]: img.id,
                                              }));
                                              setActiveDrawTarget((prev) =>
                                                prev?.stepId === step.id &&
                                                prev.imageId === img.id
                                                  ? null
                                                  : {stepId: step.id, imageId: img.id},
                                              );
                                            }}
                                            className="text-xs font-semibold cursor-pointer hover:underline"
                                            style={{
                                              color: isDrawActive
                                                ? 'var(--accent-gold)'
                                                : 'var(--text-muted)',
                                            }}
                                          >
                                            {isDrawActive
                                              ? 'Drawing Mode: ON'
                                              : 'Annotate This Image'}
                                          </button>
                                        </div>
                                      )}
                                      <StepCanvasStage
                                        stepId={img.id}
                                        imageSrc={img.imageSrc}
                                        altText={
                                          img.imageName ||
                                          step.title.trim() ||
                                          `Step ${idx + 1} screenshot ${imgIdx + 1}`
                                        }
                                        arrows={img.arrows}
                                        markers={img.markers}
                                        shapes={img.shapes}
                                        drawMode={isDrawActive}
                                        activeTool={previewTool}
                                        annotationColor={previewColor}
                                        onAddArrow={(targetImageId, arrow) =>
                                          handleAddArrow(step.id, targetImageId, arrow)
                                        }
                                        onAddMarker={(targetImageId, marker) =>
                                          handleAddMarker(step.id, targetImageId, marker)
                                        }
                                        onAddShape={(targetImageId, shape) =>
                                          handleAddShape(step.id, targetImageId, shape)
                                        }
                                        onImageLoadDims={(targetImageId, w, h) =>
                                          handleImageDims(step.id, targetImageId, w, h)
                                        }
                                      />
                                      {img.instructions?.trim() && (
                                        <p
                                          className="text-sm sm:text-base leading-relaxed whitespace-pre-wrap break-words mt-2.5"
                                          style={{color: 'var(--text-muted)'}}
                                        >
                                          {img.instructions}
                                        </p>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            ) : (
                              <div className="callout-box p-7 text-center">
                                <p
                                  className="text-xs sm:text-sm mb-3"
                                  style={{color: 'var(--text-muted)'}}
                                >
                                  No screenshot uploaded for Step {idx + 1} yet.
                                </p>
                                <div className="flex flex-wrap items-center justify-center gap-2.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setActiveEditStepId(step.id);
                                      fileInputRefs.current[step.id]?.click();
                                    }}
                                    className="btn-primary px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
                                  >
                                    Upload Screenshot(s)
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setActiveEditStepId(step.id);
                                      setCollageStepId(step.id);
                                    }}
                                    className="btn-secondary px-3.5 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                                  >
                                    <LayoutGrid className="w-3.5 h-3.5" />
                                    <span>Make Collage</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setActiveEditStepId(step.id);
                                      handleLoadSampleForStep(step.id);
                                    }}
                                    className="btn-secondary px-3.5 py-1.5 text-xs font-medium cursor-pointer"
                                  >
                                    Load Sample
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>

                          {(step.instructions.trim() ||
                            !stepImagesForPreview.some((img) =>
                              Boolean(img.instructions?.trim()),
                            )) && (
                            <p
                              className="text-sm sm:text-base leading-relaxed whitespace-pre-wrap break-words"
                              style={{color: 'var(--text-muted)'}}
                            >
                              {step.instructions.trim() ||
                                'Step instructions will appear here as you type.'}
                            </p>
                          )}
                        </article>
                      );
                    })}
                  </div>
                </section>
              </div>
            );
          })()}
        </div>
      </main>

      {/* LOGIN MODAL OVERLAY */}
      {loginModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{
            background: 'color-mix(in srgb, var(--bg-base) 84%, transparent)',
            backdropFilter: 'blur(var(--blur-amount))',
          }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="login-modal-title"
        >
          <form onSubmit={(e) => void handleLoginSubmit(e)} className="glass-panel w-full max-w-md p-7 sm:p-8">
            <div className="flex items-start justify-between gap-4 mb-6">
              <div>
                <p className="label-kicker mb-1">Metrio Group</p>
                <h2
                  id="login-modal-title"
                  className="text-2xl font-bold"
                  style={{color: 'var(--text-main)'}}
                >
                  Editor Login
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setLoginModalOpen(false)}
                className="btn-secondary p-2 shrink-0 cursor-pointer"
                aria-label="Close login modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label
                  htmlFor="modal-login-username"
                  className="block text-sm font-semibold mb-1.5"
                  style={{color: 'var(--text-main)'}}
                >
                  Username
                </label>
                <input
                  id="modal-login-username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Username"
                  autoComplete="username"
                  autoFocus
                  required
                  className="input-field w-full px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label
                  htmlFor="modal-login-password"
                  className="block text-sm font-semibold mb-1.5"
                  style={{color: 'var(--text-main)'}}
                >
                  Password
                </label>
                <input
                  id="modal-login-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete="current-password"
                  required
                  className="input-field w-full px-3.5 py-2.5 text-sm"
                />
              </div>

              {loginError && (
                <p className="text-xs font-medium" style={{color: 'var(--arrow-red)'}}>
                  {loginError}
                </p>
              )}

              <button
                type="submit"
                disabled={loginLoading}
                className="btn-primary w-full py-2.5 px-4 text-sm font-semibold cursor-pointer mt-2 disabled:opacity-50"
              >
                {loginLoading ? 'Checking Credentials...' : 'Sign In'}
              </button>
            </div>
          </form>
        </div>
      )}

      <CollageBuilderModal
        open={Boolean(collageStepId)}
        stepTitle={steps.find((s) => s.id === collageStepId)?.title || 'Current Step'}
        existingStepImages={(() => {
          const targetStep = steps.find((s) => s.id === collageStepId);
          return targetStep ? getStepImages(targetStep) : [];
        })()}
        getCachedDataUrl={(src) => rawDataUrlCacheRef.current[src]}
        resolveBaseDataUrl={async (src) =>
          rawDataUrlCacheRef.current[src] ||
          (await getImageBase64FromDrive(src, authUser?.token || ''))
        }
        onClose={() => setCollageStepId(null)}
        onConfirmCollage={async (dataUrl, fileName) => {
          if (!collageStepId) return;
          await handleAddCollageToStep(collageStepId, dataUrl, fileName);
        }}
      />

      <ExportHtmlModal open={exportOpen} onClose={() => setExportOpen(false)} />
    </div>
  );
}
