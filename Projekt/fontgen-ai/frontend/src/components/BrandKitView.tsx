import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BRAND_PALETTE_PRESETS,
  BrandColors,
  DEFAULT_BRAND_COLORS,
  SavedBrandKit,
  SavedLogo,
  buildBrandKitZip,
  buildBrandTokensCss,
  contrastRatio,
  loadSavedLogos,
  saveBrandKit,
} from '../lib/brandStore';
import { FontParams } from '../lib/engine/params';
import { renderFont } from '../lib/generate';
import { LibraryEntry, fetchLibrary, fileSlug } from '../lib/library';
import {
  LOGO_TEMPLATES,
  LogoDoc,
  VIEWBOX_SIZE,
  compileLogo,
} from '../lib/logoEngine';
import { downloadFont } from '../services/api';
import { ContrastColorPicker } from './ContrastColorPicker';
import { EffectsStudio } from './EffectsStudio';
import {
  AlertIcon,
  ArchiveIcon,
  ArrowRightIcon,
  BrandKitIcon,
  CheckIcon,
  CopyIcon,
  LogoStudioIcon,
  RedoIcon,
  SaveIcon,
  TypeStudioIcon,
  UndoIcon,
} from './Icons';

export interface BrandKitViewProps {
  activeLogoDoc: LogoDoc;
  activeFontName: string;
  activeFontParams: FontParams;
  initialKit?: SavedBrandKit | null;
  kitKey?: number;
  onKitSaved?: (kit: SavedBrandKit) => void;
  onDirtyChange?: (dirty: boolean) => void;
  onOpenLogoStudio?: (doc: LogoDoc) => void;
  onOpenFontStudio?: (name: string, params: FontParams) => void;
}

const BRAND_DRAFT_KEY = 'brandhub_draft_brand_v1';
const MAX_HISTORY = 50;

interface BrandKitSnapshot {
  brandName: string;
  tagline: string;
  colors: BrandColors;
  logoSource: string;
  logoDoc: LogoDoc;
  selectedLogoId: string | null;
  fontSource: string;
  fontName: string;
  fontParams: FontParams;
}

interface BrandKitHistory {
  past: BrandKitSnapshot[];
  present: BrandKitSnapshot;
  future: BrandKitSnapshot[];
}

function cloneSnapshot(snap: BrandKitSnapshot): BrandKitSnapshot {
  return JSON.parse(JSON.stringify(snap)) as BrandKitSnapshot;
}

function readBrandDraft(): BrandKitSnapshot | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(BRAND_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BrandKitSnapshot> | null;
    if (
      !parsed ||
      typeof parsed.brandName !== 'string' ||
      typeof parsed.tagline !== 'string' ||
      !parsed.colors ||
      typeof parsed.colors.primary !== 'string' ||
      typeof parsed.colors.accent !== 'string' ||
      typeof parsed.colors.surface !== 'string' ||
      typeof parsed.colors.ink !== 'string' ||
      typeof parsed.logoSource !== 'string' ||
      !parsed.logoDoc ||
      !Array.isArray(parsed.logoDoc.shapes) ||
      typeof parsed.fontSource !== 'string' ||
      typeof parsed.fontName !== 'string' ||
      !parsed.fontParams
    ) {
      return null;
    }
    return {
      brandName: parsed.brandName,
      tagline: parsed.tagline,
      colors: parsed.colors,
      logoSource: parsed.logoSource,
      logoDoc: parsed.logoDoc,
      selectedLogoId: typeof parsed.selectedLogoId === 'string' ? parsed.selectedLogoId : null,
      fontSource: parsed.fontSource,
      fontName: parsed.fontName,
      fontParams: parsed.fontParams,
    };
  } catch {
    return null;
  }
}

function writeBrandDraft(snap: BrandKitSnapshot): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(BRAND_DRAFT_KEY, JSON.stringify(snap));
  } catch {
    // Ignore quota or private-mode errors safely.
  }
}

const STARTER_TEMPLATES = LOGO_TEMPLATES.filter(
  (tpl) => tpl.id !== 'blank' && tpl.doc.shapes.length > 0
);

type BuilderTab = 'logo' | 'font' | 'brand';
type ShowcaseTab = 'lockups' | 'mockups';

function LogoMarkSvg({
  pathD,
  fill,
  className = 'w-10 h-10',
  label,
}: {
  pathD: string;
  fill: string;
  className?: string;
  label: string;
}) {
  return (
    <svg
      viewBox={`0 0 ${VIEWBOX_SIZE} ${VIEWBOX_SIZE}`}
      className={className}
      role="img"
      aria-label={label}
    >
      {pathD ? (
        <path d={pathD} fill={fill} fillRule="evenodd" />
      ) : (
        <rect
          x="180"
          y="180"
          width="640"
          height="640"
          rx="160"
          fill="none"
          stroke={fill}
          strokeWidth="48"
          strokeDasharray="64 48"
        />
      )}
    </svg>
  );
}

function LogoTile({
  label,
  sublabel,
  doc,
  selected,
  onSelect,
}: {
  label: string;
  sublabel?: string;
  doc: LogoDoc;
  selected: boolean;
  onSelect: () => void;
}) {
  const compiled = useMemo(() => compileLogo(doc), [doc]);

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={`t-press group flex flex-col items-center justify-center gap-1.5 p-2.5 min-h-[88px] rounded-md border text-center transition-colors ${
        selected
          ? 'border-neutral-900 bg-neutral-900 text-neutral-50 shadow-elevation-1'
          : 'border-neutral-200 bg-surface-subtle hover:bg-neutral-100 hover:border-neutral-300 text-neutral-800'
      }`}
    >
      <span
        className={`w-10 h-10 rounded-md flex items-center justify-center p-1.5 border ${
          selected
            ? 'bg-neutral-800 border-neutral-700'
            : 'bg-surface border-neutral-200'
        }`}
      >
        <LogoMarkSvg
          pathD={compiled.pathD}
          fill={selected ? '#f8f6f2' : doc.fgColor || '#18181b'}
          className="w-full h-full"
          label={label}
        />
      </span>
      <span className="text-xs font-medium leading-tight line-clamp-1 w-full">
        {label}
      </span>
      {sublabel && (
        <span
          className={`text-[10px] leading-none ${
            selected ? 'text-neutral-300' : 'text-neutral-500'
          }`}
        >
          {sublabel}
        </span>
      )}
    </button>
  );
}

function ContrastBadge({
  label,
  fg,
  bg,
}: {
  label: string;
  fg: string;
  bg: string;
}) {
  const ratio = contrastRatio(fg, bg);
  const passesAA = ratio >= 4.5;
  const passesAAA = ratio >= 7;

  return (
    <div
      className={`flex items-center justify-between gap-2 px-3 py-2 rounded-md border text-xs ${
        passesAA
          ? 'border-emerald-200 bg-emerald-50/80 text-emerald-900'
          : 'border-amber-300 bg-amber-50 text-amber-900'
      }`}
    >
      <span className="flex items-center gap-1.5 font-medium min-w-0 truncate">
        {passesAA ? (
          <CheckIcon className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
        ) : (
          <AlertIcon className="w-3.5 h-3.5 text-amber-700 shrink-0" />
        )}
        <span className="truncate">{label}</span>
      </span>
      <span className="font-mono font-semibold shrink-0">
        {ratio.toFixed(1)}:1 {passesAAA ? 'AAA' : passesAA ? 'AA' : 'Low'}
      </span>
    </div>
  );
}

function normalizeHexInput(raw: string, fallback: string): string {
  const cleaned = raw.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(cleaned)) return cleaned;
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) return `#${cleaned}`;
  if (/^#[0-9a-fA-F]{3}$/.test(cleaned)) {
    return `#${cleaned[1]}${cleaned[1]}${cleaned[2]}${cleaned[2]}${cleaned[3]}${cleaned[3]}`;
  }
  return fallback;
}

export function BrandKitView({
  activeLogoDoc,
  activeFontName,
  activeFontParams,
  initialKit = null,
  kitKey = 0,
  onKitSaved,
  onDirtyChange,
  onOpenLogoStudio,
  onOpenFontStudio,
}: BrandKitViewProps) {
  const [savedLogos, setSavedLogos] = useState<SavedLogo[]>(() => loadSavedLogos());
  const [libraryFonts, setLibraryFonts] = useState<LibraryEntry[]>([]);

  const buildStudioSnapshot = (): BrandKitSnapshot => ({
    brandName:
      activeLogoDoc.name && activeLogoDoc.name !== 'Untitled Mark'
        ? activeLogoDoc.name
        : activeFontName || 'Atelier Nord',
    tagline: 'Design System & Visual Identity',
    colors: { ...DEFAULT_BRAND_COLORS },
    logoSource: 'studio',
    logoDoc: activeLogoDoc,
    selectedLogoId: null,
    fontSource: 'studio',
    fontName: activeFontName,
    fontParams: activeFontParams,
  });

  const buildKitSnapshot = (kit: SavedBrandKit): BrandKitSnapshot => ({
    brandName: kit.name,
    tagline: kit.tagline,
    colors: { ...kit.colors },
    logoSource: 'kit',
    logoDoc: kit.logoDoc,
    selectedLogoId: kit.logoId,
    fontSource: 'kit',
    fontName: kit.fontName,
    fontParams: kit.fontParams,
  });

  const initialRestoredRef = useRef<boolean>(false);

  const [history, setHistory] = useState<BrandKitHistory>(() => {
    if (initialKit) {
      return { past: [], present: cloneSnapshot(buildKitSnapshot(initialKit)), future: [] };
    }
    const cached = readBrandDraft();
    if (cached) {
      initialRestoredRef.current = true;
      return { past: [], present: cloneSnapshot(cached), future: [] };
    }
    return { past: [], present: cloneSnapshot(buildStudioSnapshot()), future: [] };
  });

  const snap = history.present;
  const {
    brandName,
    tagline,
    colors,
    logoSource,
    logoDoc: customLogoDoc,
    selectedLogoId,
    fontSource,
    fontName: customFontName,
    fontParams: customFontParams,
  } = snap;

  const [savedKitId, setSavedKitId] = useState<string | null>(() => initialKit?.id ?? null);
  // a kit without an id has never been saved (for example one made by the Brand Starter)
  const [isDirty, setIsDirty] = useState<boolean>(() => (initialKit ? !initialKit.id : initialRestoredRef.current));

  const [fontReady, setFontReady] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState(false);
  const [copiedTokens, setCopiedTokens] = useState(false);
  const [zipBusy, setZipBusy] = useState(false);
  const [builderTab, setBuilderTab] = useState<BuilderTab>('logo');
  // the page has two tools: the kit builder and the gradient & texture studio
  const [studioMode, setStudioMode] = useState<'kit' | 'effects'>('kit');
  const [showcaseTab, setShowcaseTab] = useState<ShowcaseTab>('lockups');

  const activeFaceRef = useRef<FontFace | null>(null);
  const activeUrlRef = useRef<string | null>(null);
  const lastCoalesceRef = useRef<{ key: string; at: number } | null>(null);
  const lastKitKeyRef = useRef<{ kitId: string | null; key: number }>({
    kitId: initialKit?.id ?? null,
    key: kitKey,
  });
  const hasEditedRef = useRef<boolean>(false);
  const onDirtyChangeRef = useRef(onDirtyChange);
  onDirtyChangeRef.current = onDirtyChange;

  const updateSnapshot = useCallback(
    (updater: (prev: BrandKitSnapshot) => BrandKitSnapshot, coalesceKey?: string) => {
      const now = Date.now();
      const last = lastCoalesceRef.current;
      const canCoalesce =
        Boolean(coalesceKey) &&
        last !== null &&
        last.key === coalesceKey &&
        now - last.at < 700;

      setHistory((h) => {
        const next = updater(h.present);
        if (canCoalesce) {
          return { ...h, present: next };
        }
        return {
          past: [...h.past.slice(-(MAX_HISTORY - 1)), cloneSnapshot(h.present)],
          present: next,
          future: [],
        };
      });
      lastCoalesceRef.current = coalesceKey ? { key: coalesceKey, at: now } : null;
      hasEditedRef.current = true;
      setIsDirty(true);
    },
    []
  );

  const undo = useCallback(() => {
    lastCoalesceRef.current = null;
    setHistory((h) => {
      if (h.past.length === 0) return h;
      const previous = h.past[h.past.length - 1];
      hasEditedRef.current = true;
      setIsDirty(true);
      return {
        past: h.past.slice(0, -1),
        present: previous,
        future: [h.present, ...h.future.slice(0, MAX_HISTORY - 1)],
      };
    });
  }, []);

  const redo = useCallback(() => {
    lastCoalesceRef.current = null;
    setHistory((h) => {
      if (h.future.length === 0) return h;
      const next = h.future[0];
      hasEditedRef.current = true;
      setIsDirty(true);
      return {
        past: [...h.past.slice(-(MAX_HISTORY - 1)), h.present],
        present: next,
        future: h.future.slice(1),
      };
    });
  }, []);

  // Notify parent when dirty state changes
  useEffect(() => {
    onDirtyChangeRef.current?.(isDirty);
  }, [isDirty]);

  // Debounce-save Brand Kit draft to localStorage whenever edited
  useEffect(() => {
    if (!hasEditedRef.current) return;
    const timer = window.setTimeout(() => {
      writeBrandDraft(snap);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [snap]);

  // Sync when initialKit or kitKey explicitly changes after mount
  useEffect(() => {
    const nextKitId = initialKit?.id ?? null;
    if (
      lastKitKeyRef.current.kitId === nextKitId &&
      lastKitKeyRef.current.key === kitKey
    ) {
      return;
    }
    lastKitKeyRef.current = { kitId: nextKitId, key: kitKey };
    lastCoalesceRef.current = null;
    hasEditedRef.current = false;
    setSavedLogos(loadSavedLogos());
    if (initialKit) {
      setHistory({
        past: [],
        present: cloneSnapshot(buildKitSnapshot(initialKit)),
        future: [],
      });
      setSavedKitId(initialKit.id || null);
      setIsDirty(!initialKit.id);
    } else {
      setHistory({
        past: [],
        present: cloneSnapshot(buildStudioSnapshot()),
        future: [],
      });
      setSavedKitId(null);
      setIsDirty(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialKit, kitKey]);

  // Fetch public font library for Step 2 picker (gracefully optional)
  useEffect(() => {
    let cancelled = false;
    fetchLibrary()
      .then((list) => {
        if (!cancelled) setLibraryFonts(list);
      })
      .catch(() => {
        // Offline or library unavailable — studio font still works seamlessly.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const effectiveLogoDoc = logoSource === 'studio' ? activeLogoDoc : customLogoDoc;
  const effectiveFontName = fontSource === 'studio' ? activeFontName : customFontName;
  const effectiveFontParams = fontSource === 'studio' ? activeFontParams : customFontParams;

  const compiledLogo = useMemo(() => compileLogo(effectiveLogoDoc), [effectiveLogoDoc]);

  // Render live BrandKitPreview FontFace with clean Blob URL disposal
  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      try {
        const rendered = renderFont(effectiveFontParams, effectiveFontName, 'regular');
        const blobUrl = URL.createObjectURL(
          new Blob([rendered.buffer], { type: 'font/otf' })
        );
        const face = new FontFace('BrandKitPreview', `url(${blobUrl})`);
        face
          .load()
          .then((loaded) => {
            if (cancelled) {
              URL.revokeObjectURL(blobUrl);
              return;
            }
            const prevFace = activeFaceRef.current;
            const prevUrl = activeUrlRef.current;
            document.fonts.add(loaded);
            activeFaceRef.current = loaded;
            activeUrlRef.current = blobUrl;
            setFontReady(true);

            if (prevFace) {
              try {
                document.fonts.delete(prevFace);
              } catch {
                // ignore
              }
            }
            if (prevUrl) {
              window.setTimeout(() => URL.revokeObjectURL(prevUrl), 1500);
            }
          })
          .catch(() => {
            URL.revokeObjectURL(blobUrl);
          });
      } catch {
        // Keep previous font face if render fails
      }
    }, 80);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [effectiveFontParams, effectiveFontName]);

  // Cleanup font face & Blob URL on unmount
  useEffect(() => {
    return () => {
      if (activeFaceRef.current) {
        try {
          document.fonts.delete(activeFaceRef.current);
        } catch {
          // ignore
        }
        activeFaceRef.current = null;
      }
      if (activeUrlRef.current) {
        URL.revokeObjectURL(activeUrlRef.current);
        activeUrlRef.current = null;
      }
    };
  }, []);

  const previewFontStack = fontReady
    ? `'BrandKitPreview', system-ui, -apple-system, sans-serif`
    : `system-ui, -apple-system, sans-serif`;

  const displayBrandName = brandName.trim() || 'Untitled Brand';
  const displayTagline = tagline.trim();

  const tokensCss = useMemo(
    () =>
      buildBrandTokensCss({
        name: displayBrandName,
        fontName: effectiveFontName,
        colors,
      }),
    [displayBrandName, effectiveFontName, colors]
  );

  const updateColor = (key: keyof BrandColors, value: string) => {
    updateSnapshot(
      (prev) => ({
        ...prev,
        colors: { ...prev.colors, [key]: value },
      }),
      `color:${key}`
    );
  };

  const handleSaveKit = useCallback(() => {
    const saved = saveBrandKit(
      {
        name: displayBrandName,
        tagline: displayTagline,
        logoId: selectedLogoId,
        logoDoc: effectiveLogoDoc,
        fontName: effectiveFontName,
        fontParams: effectiveFontParams,
        colors,
      },
      savedKitId ?? undefined
    );
    setSavedKitId(saved.id);
    setIsDirty(false);
    writeBrandDraft(snap);
    onKitSaved?.(saved);
    setSavedFeedback(true);
    window.setTimeout(() => setSavedFeedback(false), 2400);
  }, [
    colors,
    displayBrandName,
    displayTagline,
    effectiveFontName,
    effectiveFontParams,
    effectiveLogoDoc,
    onKitSaved,
    savedKitId,
    selectedLogoId,
    snap,
  ]);

  // Global keyboard shortcuts: Undo / Redo / Quick Save
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      const key = e.key.toLowerCase();

      if (key === 's') {
        e.preventDefault();
        handleSaveKit();
        return;
      }

      const target = e.target as HTMLElement | null;
      const isEditing =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isEditing) return;

      if (key === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (key === 'y') {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSaveKit, redo, undo]);

  const handleDownloadZip = async () => {
    setZipBusy(true);
    await new Promise((r) => window.setTimeout(r, 30));
    try {
      const blob = await buildBrandKitZip({
        name: displayBrandName,
        tagline: displayTagline,
        logoDoc: effectiveLogoDoc,
        fontName: effectiveFontName,
        fontParams: effectiveFontParams,
        colors,
      });
      downloadFont(blob, `${fileSlug(displayBrandName).toLowerCase()}-brand-kit.zip`);
    } finally {
      setZipBusy(false);
    }
  };

  const handleCopyTokens = async () => {
    try {
      await navigator.clipboard.writeText(tokensCss);
      setCopiedTokens(true);
      window.setTimeout(() => setCopiedTokens(false), 2200);
    } catch {
      // Clipboard API unavailable
    }
  };

  const colorFields: {
    key: keyof BrandColors;
    label: string;
    againstColor: string;
    againstLabel: string;
  }[] = [
    { key: 'primary', label: 'Primary', againstColor: '#ffffff', againstLabel: 'White text' },
    { key: 'accent', label: 'Accent', againstColor: '#ffffff', againstLabel: 'White text' },
    { key: 'surface', label: 'Light Surface', againstColor: colors.ink, againstLabel: 'Dark Ink' },
    { key: 'ink', label: 'Dark Ink', againstColor: colors.surface, againstLabel: 'Light Surface' },
  ];

  return (
    <div className={`t-panel-reveal min-w-0 ${studioMode === 'effects' ? '' : 'overflow-x-hidden'}`}>
      <div className="mb-4 grid grid-cols-2 gap-1 p-1 rounded-md bg-neutral-100 border border-neutral-200 max-w-md" role="tablist" aria-label="Brand Kit tools">
        {(
          [
            { id: 'kit', label: 'Brand kit' },
            { id: 'effects', label: 'Gradients & textures' },
          ] as const
        ).map((m) => (
          <button
            key={m.id}
            type="button"
            role="tab"
            aria-selected={studioMode === m.id}
            onClick={() => setStudioMode(m.id)}
            className={`t-press min-h-[48px] px-3 rounded-md text-xs font-semibold transition-colors ${
              studioMode === m.id ? 'bg-neutral-900 text-neutral-50 shadow-elevation-1' : 'text-neutral-600 hover:text-neutral-900 hover:bg-neutral-200/70'
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>
      {studioMode === 'effects' && (
        <EffectsStudio
          colors={colors}
          brandName={brandName}
          logo={compiledLogo.pathD && compiledLogo.bounds ? { d: compiledLogo.pathD, ...compiledLogo.bounds } : null}
        />
      )}
      <div className={`grid grid-cols-1 lg:grid-cols-[390px_1fr] xl:grid-cols-[430px_1fr] gap-6 lg:gap-8 items-start min-w-0 ${studioMode === 'effects' ? 'hidden' : ''}`}>
        {/* LEFT COLUMN — ONE Tabbed Builder Card */}
        <section
          className="bg-surface border border-neutral-200 rounded-lg shadow-elevation-1 overflow-hidden flex flex-col min-w-0"
          aria-label="Brand Kit Builder"
        >
          {/* Clean Card Header: Title + Undo/Redo + Quiet Status Dot */}
          <div className="px-4 py-3 border-b border-neutral-200 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className="w-8 h-8 rounded-md bg-neutral-900 text-neutral-50 flex items-center justify-center shrink-0"
                aria-hidden="true"
              >
                <BrandKitIcon className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <h1 className="text-sm font-bold text-neutral-900 leading-tight tracking-tight truncate">
                  Brand Kit
                </h1>
                <span
                  className="inline-flex items-center gap-1.5 text-[11px] text-neutral-500 font-medium"
                  aria-live="polite"
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                      isDirty ? 'bg-amber-500' : 'bg-emerald-600'
                    }`}
                    aria-hidden="true"
                  />
                  <span>{isDirty ? 'Draft cached' : 'Saved'}</span>
                </span>
              </div>
            </div>

            <div className="inline-flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={undo}
                disabled={history.past.length === 0}
                title="Undo (Ctrl+Z)"
                aria-label="Undo"
                className="t-press inline-flex items-center justify-center w-10 h-10 rounded-md border border-neutral-200 bg-surface text-neutral-700 hover:bg-neutral-100 disabled:opacity-40 disabled:pointer-events-none transition-colors"
              >
                <UndoIcon className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={redo}
                disabled={history.future.length === 0}
                title="Redo (Ctrl+Y)"
                aria-label="Redo"
                className="t-press inline-flex items-center justify-center w-10 h-10 rounded-md border border-neutral-200 bg-surface text-neutral-700 hover:bg-neutral-100 disabled:opacity-40 disabled:pointer-events-none transition-colors"
              >
                <RedoIcon className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* 3 Segmented Tabs */}
          <div className="p-2 border-b border-neutral-200 bg-surface-subtle min-w-0 overflow-x-hidden">
            <div
              className="grid grid-cols-3 gap-1 p-1 rounded-md bg-neutral-100 border border-neutral-200 min-w-0"
              role="tablist"
              aria-label="Brand Kit Sections"
            >
              {(
                [
                  { id: 'logo', label: '1. Logo' },
                  { id: 'font', label: '2. Font' },
                  { id: 'brand', label: '3. Brand' },
                ] as { id: BuilderTab; label: string }[]
              ).map((tab) => {
                const active = builderTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setBuilderTab(tab.id)}
                    className={`t-press min-w-0 min-h-[48px] px-2 rounded-md text-xs font-semibold truncate transition-colors ${
                      active
                        ? 'bg-neutral-900 text-neutral-50 shadow-elevation-1'
                        : 'text-neutral-600 hover:text-neutral-900 hover:bg-neutral-200/70'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Active Tab Body */}
          <div className="p-4 flex-1 space-y-4 min-w-0 overflow-x-hidden">
            {builderTab === 'logo' && (
              <div className="space-y-4 min-w-0" role="tabpanel" aria-label="Logo Mark">
                <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                  <p className="text-xs text-neutral-500 leading-snug">
                    Active studio mark, saved logos, or geometric starters
                  </p>
                  {onOpenLogoStudio && (
                    <button
                      type="button"
                      onClick={() => onOpenLogoStudio(effectiveLogoDoc)}
                      className="t-press shrink-0 inline-flex items-center gap-1.5 px-2.5 min-h-[40px] rounded-md border border-neutral-200 bg-surface hover:bg-neutral-100 text-xs font-semibold text-neutral-800 transition-colors"
                    >
                      <LogoStudioIcon className="w-3.5 h-3.5 shrink-0" />
                      <span>Edit in Logo Studio</span>
                      <ArrowRightIcon className="w-3 h-3 shrink-0" />
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-2.5">
                  <LogoTile
                    label={activeLogoDoc.name || 'Logo Studio'}
                    sublabel="Logo Studio"
                    doc={activeLogoDoc}
                    selected={logoSource === 'studio'}
                    onSelect={() => {
                      updateSnapshot((prev) => ({
                        ...prev,
                        logoSource: 'studio',
                        selectedLogoId: null,
                      }));
                    }}
                  />

                  {savedLogos.map((saved) => (
                    <LogoTile
                      key={saved.id}
                      label={saved.name}
                      sublabel="Saved"
                      doc={saved.doc}
                      selected={logoSource === `saved:${saved.id}`}
                      onSelect={() => {
                        updateSnapshot((prev) => ({
                          ...prev,
                          logoSource: `saved:${saved.id}`,
                          logoDoc: saved.doc,
                          selectedLogoId: saved.id,
                        }));
                      }}
                    />
                  ))}

                  {STARTER_TEMPLATES.map((tpl) => (
                    <LogoTile
                      key={tpl.id}
                      label={tpl.label}
                      sublabel="Starter"
                      doc={tpl.doc}
                      selected={logoSource === `tpl:${tpl.id}`}
                      onSelect={() => {
                        updateSnapshot((prev) => ({
                          ...prev,
                          logoSource: `tpl:${tpl.id}`,
                          logoDoc: tpl.doc,
                          selectedLogoId: null,
                        }));
                      }}
                    />
                  ))}
                </div>
              </div>
            )}

            {builderTab === 'font' && (
              <div className="space-y-4 min-w-0" role="tabpanel" aria-label="Typography">
                <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                  <p className="text-xs text-neutral-500 leading-snug">
                    Live parametric typeface rendered in browser
                  </p>
                  {onOpenFontStudio && (
                    <button
                      type="button"
                      onClick={() => onOpenFontStudio(effectiveFontName, effectiveFontParams)}
                      className="t-press shrink-0 inline-flex items-center gap-1.5 px-2.5 min-h-[40px] rounded-md border border-neutral-200 bg-surface hover:bg-neutral-100 text-xs font-semibold text-neutral-800 transition-colors"
                    >
                      <TypeStudioIcon className="w-3.5 h-3.5 shrink-0" />
                      <span>Edit in Font Studio</span>
                      <ArrowRightIcon className="w-3 h-3 shrink-0" />
                    </button>
                  )}
                </div>

                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={() =>
                      updateSnapshot((prev) => ({ ...prev, fontSource: 'studio' }))
                    }
                    aria-pressed={fontSource === 'studio'}
                    className={`t-press w-full flex items-center justify-between gap-3 px-3.5 min-h-[48px] rounded-md border text-left transition-colors ${
                      fontSource === 'studio'
                        ? 'border-neutral-900 bg-neutral-900 text-neutral-50 shadow-elevation-1'
                        : 'border-neutral-200 bg-surface-subtle hover:bg-neutral-100 text-neutral-800'
                    }`}
                  >
                    <span className="min-w-0">
                      <span className="block text-sm font-medium truncate">
                        Current Font Studio ({activeFontName})
                      </span>
                      <span
                        className={`block text-xs ${
                          fontSource === 'studio' ? 'text-neutral-300' : 'text-neutral-500'
                        }`}
                      >
                        Weight {activeFontParams.weight} · Serif {activeFontParams.serif}
                      </span>
                    </span>
                    {fontSource === 'studio' && (
                      <CheckIcon className="w-4 h-4 shrink-0 text-neutral-50" />
                    )}
                  </button>

                  {libraryFonts.length > 0 && (
                    <div className="space-y-1.5">
                      <label
                        htmlFor="brandkit-library-font"
                        className="block text-xs font-medium text-neutral-600"
                      >
                        Or pick from Font Library ({libraryFonts.length})
                      </label>
                      <select
                        id="brandkit-library-font"
                        value={fontSource.startsWith('lib:') ? fontSource : ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (!val) {
                            updateSnapshot((prev) => ({ ...prev, fontSource: 'studio' }));
                            return;
                          }
                          const entry = libraryFonts.find((f) => `lib:${f.id}` === val);
                          if (entry) {
                            updateSnapshot((prev) => ({
                              ...prev,
                              fontSource: val,
                              fontName: entry.name,
                              fontParams: entry.params,
                            }));
                          }
                        }}
                        className="w-full min-h-[48px] px-3 rounded-md border border-neutral-300 bg-surface text-sm text-neutral-900"
                      >
                        <option value="">Choose a community font…</option>
                        {libraryFonts.map((entry) => (
                          <option key={entry.id} value={`lib:${entry.id}`}>
                            {entry.name} — by {entry.author}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {fontSource === 'kit' && (
                    <p className="text-xs text-neutral-600 bg-surface-subtle border border-neutral-200 rounded-md px-3 py-2">
                      Using saved kit typeface: <strong className="text-neutral-900">{customFontName}</strong>
                    </p>
                  )}
                </div>
              </div>
            )}

            {builderTab === 'brand' && (
              <div className="space-y-4" role="tabpanel" aria-label="Brand Identity and Colors">
                {/* Brand Name & Tagline */}
                <div className="space-y-3">
                  <div>
                    <label
                      htmlFor="brandkit-name"
                      className="block text-xs font-medium text-neutral-700 mb-1"
                    >
                      Brand Name
                    </label>
                    <input
                      id="brandkit-name"
                      type="text"
                      value={brandName}
                      onChange={(e) => {
                        const val = e.target.value;
                        updateSnapshot((prev) => ({ ...prev, brandName: val }), 'brandName');
                      }}
                      placeholder="e.g. Atelier Nord"
                      maxLength={48}
                      className="w-full min-h-[44px] px-3 rounded-md border border-neutral-300 bg-surface text-sm font-medium text-neutral-900 placeholder:text-neutral-400"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="brandkit-tagline"
                      className="block text-xs font-medium text-neutral-700 mb-1"
                    >
                      Tagline / Claim
                    </label>
                    <input
                      id="brandkit-tagline"
                      type="text"
                      value={tagline}
                      onChange={(e) => {
                        const val = e.target.value;
                        updateSnapshot((prev) => ({ ...prev, tagline: val }), 'tagline');
                      }}
                      placeholder="e.g. Form follows function"
                      maxLength={80}
                      className="w-full min-h-[44px] px-3 rounded-md border border-neutral-300 bg-surface text-sm text-neutral-900 placeholder:text-neutral-400"
                    />
                  </div>
                </div>

                {/* Palette Presets */}
                <div className="space-y-2">
                  <span className="block text-xs font-medium text-neutral-700">
                    Palette Presets
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {BRAND_PALETTE_PRESETS.map((preset) => {
                      const isActive =
                        colors.primary.toLowerCase() === preset.colors.primary.toLowerCase() &&
                        colors.surface.toLowerCase() === preset.colors.surface.toLowerCase() &&
                        colors.ink.toLowerCase() === preset.colors.ink.toLowerCase();
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() =>
                            updateSnapshot((prev) => ({
                              ...prev,
                              colors: { ...preset.colors },
                            }))
                          }
                          aria-pressed={isActive}
                          className={`t-press inline-flex items-center gap-1.5 px-2.5 min-h-[40px] rounded-md border text-xs font-medium transition-colors ${
                            isActive
                              ? 'border-neutral-900 bg-neutral-900 text-neutral-50 shadow-elevation-1'
                              : 'border-neutral-200 bg-surface-subtle hover:bg-neutral-100 text-neutral-800'
                          }`}
                        >
                          <span className="inline-flex items-center -space-x-1" aria-hidden="true">
                            <span
                              className="w-3 h-3 rounded-full border border-white/80"
                              style={{ backgroundColor: preset.colors.primary }}
                            />
                            <span
                              className="w-3 h-3 rounded-full border border-white/80"
                              style={{ backgroundColor: preset.colors.accent }}
                            />
                            <span
                              className="w-3 h-3 rounded-full border border-neutral-300"
                              style={{ backgroundColor: preset.colors.surface }}
                            />
                          </span>
                          <span>{preset.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 4 Color Pickers */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 min-w-0">
                  {colorFields.map(({ key, label, againstColor, againstLabel }) => (
                    <div
                      key={key}
                      className="rounded-md border border-neutral-200 bg-surface-subtle p-2.5 sm:p-2 space-y-1.5 min-w-0"
                    >
                      <label
                        htmlFor={`brandkit-color-${key}`}
                        className="block text-[11px] font-medium text-neutral-700"
                      >
                        {label}
                      </label>
                      <div className="flex items-center gap-2 sm:gap-1.5 min-w-0">
                        <ContrastColorPicker
                          id={`brandkit-color-${key}`}
                          label={label}
                          value={normalizeHexInput(colors[key], '#18181b')}
                          againstColor={againstColor}
                          againstLabel={againstLabel}
                          onChange={(hex) => updateColor(key, hex)}
                        />
                        <input
                          type="text"
                          value={colors[key]}
                          onChange={(e) => updateColor(key, e.target.value)}
                          onBlur={(e) =>
                            updateColor(key, normalizeHexInput(e.target.value, colors[key]))
                          }
                          aria-label={`${label} hex value`}
                          maxLength={7}
                          className="w-full min-w-0 min-h-[44px] sm:min-h-[36px] px-2.5 sm:px-2 rounded-md border border-neutral-300 bg-surface font-mono text-xs text-neutral-900 uppercase"
                        />
                      </div>
                    </div>
                  ))}
                </div>

                {/* Live WCAG AA Contrast Checks */}
                <div className="space-y-2" aria-live="polite">
                  <ContrastBadge label="Ink on Surface" fg={colors.ink} bg={colors.surface} />
                  <ContrastBadge label="White on Primary" fg="#ffffff" bg={colors.primary} />
                </div>
              </div>
            )}
          </div>

          {/* Pinned Bottom Action Footer */}
          <div className="p-3.5 border-t border-neutral-200 bg-surface-subtle flex flex-wrap items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={handleSaveKit}
              className="t-press flex-1 min-h-[48px] px-3.5 rounded-md bg-primary-600 hover:bg-primary-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-elevation-1 transition-colors"
            >
              {savedFeedback ? (
                <>
                  <CheckIcon className="w-4 h-4 t-success-check shrink-0" />
                  <span className="t-success-check">Saved!</span>
                </>
              ) : (
                <>
                  <SaveIcon className="w-4 h-4 shrink-0" />
                  <span>Save Brand Kit</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleDownloadZip}
              disabled={zipBusy}
              className="t-press shrink-0 min-h-[48px] px-3.5 rounded-md border border-neutral-300 bg-surface hover:bg-neutral-100 text-neutral-900 text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
            >
              {zipBusy ? (
                <>
                  <span className="spinner !w-4 !h-4" aria-hidden="true" />
                  <span>ZIP…</span>
                </>
              ) : (
                <>
                  <ArchiveIcon className="w-4 h-4 shrink-0" />
                  <span>Export ZIP</span>
                </>
              )}
            </button>
          </div>
        </section>

        {/* RIGHT COLUMN — ONE Focused Showcase Card with 2 Clean Tabs */}
        <section
          className="bg-surface border border-neutral-200 rounded-lg shadow-elevation-1 overflow-hidden flex flex-col min-w-0"
          aria-label="Brand System Showcase"
        >
          {/* Showcase Tab Bar */}
          <div className="px-4 py-3 border-b border-neutral-200 bg-surface-subtle flex flex-wrap items-center justify-between gap-3 min-w-0 overflow-x-hidden">
            <div
              className="inline-flex flex-wrap items-center p-1 rounded-md bg-neutral-100 border border-neutral-200 gap-1 min-w-0 max-w-full"
              role="tablist"
              aria-label="Showcase views"
            >
              <button
                type="button"
                role="tab"
                aria-selected={showcaseTab === 'lockups'}
                onClick={() => setShowcaseTab('lockups')}
                className={`t-press min-w-0 px-3 sm:px-3.5 min-h-[44px] rounded-md text-xs font-semibold transition-colors ${
                  showcaseTab === 'lockups'
                    ? 'bg-neutral-900 text-neutral-50 shadow-elevation-1'
                    : 'text-neutral-600 hover:text-neutral-900 hover:bg-neutral-200/70'
                }`}
              >
                Lockups &amp; Marks
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={showcaseTab === 'mockups'}
                onClick={() => setShowcaseTab('mockups')}
                className={`t-press min-w-0 px-3 sm:px-3.5 min-h-[44px] rounded-md text-xs font-semibold transition-colors ${
                  showcaseTab === 'mockups'
                    ? 'bg-neutral-900 text-neutral-50 shadow-elevation-1'
                    : 'text-neutral-600 hover:text-neutral-900 hover:bg-neutral-200/70'
                }`}
              >
                Mockups &amp; CSS
              </button>
            </div>

            <span className="text-xs font-mono text-neutral-500 truncate min-w-0 max-w-full">
              {effectiveFontName}
            </span>
          </div>

          {/* Showcase Body */}
          <div className="p-4 sm:p-6 space-y-6 min-w-0 overflow-x-hidden">
            {showcaseTab === 'lockups' ? (
              <div className="space-y-6" role="tabpanel" aria-label="Lockups and Marks">
                {/* Horizontal Lockups: Light / Dark / Primary */}
                <div className="space-y-3">
                  {/* Light Surface */}
                  <div
                    className="rounded-md border border-neutral-200 px-6 py-5 flex items-center gap-4 overflow-hidden"
                    style={{ backgroundColor: colors.surface, color: colors.ink }}
                  >
                    <LogoMarkSvg
                      pathD={compiledLogo.pathD}
                      fill={colors.primary}
                      className="w-12 h-12 shrink-0"
                      label={`${displayBrandName} light lockup`}
                    />
                    <div className="min-w-0">
                      <div
                        className="text-2xl sm:text-3xl font-bold leading-tight tracking-tight truncate"
                        style={{ fontFamily: previewFontStack }}
                      >
                        {displayBrandName}
                      </div>
                      {displayTagline && (
                        <div
                          className="text-xs sm:text-sm opacity-75 truncate mt-0.5"
                          style={{ fontFamily: previewFontStack }}
                        >
                          {displayTagline}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Dark Ink Surface */}
                  <div
                    className="rounded-md border border-neutral-800/20 px-6 py-5 flex items-center gap-4 overflow-hidden"
                    style={{ backgroundColor: colors.ink, color: colors.surface }}
                  >
                    <LogoMarkSvg
                      pathD={compiledLogo.pathD}
                      fill={colors.surface}
                      className="w-12 h-12 shrink-0"
                      label={`${displayBrandName} dark lockup`}
                    />
                    <div className="min-w-0">
                      <div
                        className="text-2xl sm:text-3xl font-bold leading-tight tracking-tight truncate"
                        style={{ fontFamily: previewFontStack }}
                      >
                        {displayBrandName}
                      </div>
                      {displayTagline && (
                        <div
                          className="text-xs sm:text-sm opacity-75 truncate mt-0.5"
                          style={{ fontFamily: previewFontStack }}
                        >
                          {displayTagline}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Brand Primary Surface */}
                  <div
                    className="rounded-md border border-black/10 px-6 py-5 flex items-center gap-4 overflow-hidden"
                    style={{ backgroundColor: colors.primary, color: '#ffffff' }}
                  >
                    <LogoMarkSvg
                      pathD={compiledLogo.pathD}
                      fill="#ffffff"
                      className="w-12 h-12 shrink-0"
                      label={`${displayBrandName} brand surface lockup`}
                    />
                    <div className="min-w-0">
                      <div
                        className="text-2xl sm:text-3xl font-bold leading-tight tracking-tight truncate"
                        style={{ fontFamily: previewFontStack }}
                      >
                        {displayBrandName}
                      </div>
                      {displayTagline && (
                        <div
                          className="text-xs sm:text-sm opacity-85 truncate mt-0.5"
                          style={{ fontFamily: previewFontStack }}
                        >
                          {displayTagline}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Stacked Lockups: Light & Dark */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div
                    className="rounded-md border border-neutral-200 p-6 flex flex-col items-center justify-center text-center gap-2.5"
                    style={{ backgroundColor: colors.surface, color: colors.ink }}
                  >
                    <LogoMarkSvg
                      pathD={compiledLogo.pathD}
                      fill={colors.primary}
                      className="w-14 h-14"
                      label={`${displayBrandName} stacked light`}
                    />
                    <div className="min-w-0 max-w-full">
                      <div
                        className="text-xl font-bold leading-tight tracking-tight truncate"
                        style={{ fontFamily: previewFontStack }}
                      >
                        {displayBrandName}
                      </div>
                      {displayTagline && (
                        <div
                          className="text-xs opacity-70 truncate mt-0.5"
                          style={{ fontFamily: previewFontStack }}
                        >
                          {displayTagline}
                        </div>
                      )}
                    </div>
                  </div>

                  <div
                    className="rounded-md border border-neutral-800/20 p-6 flex flex-col items-center justify-center text-center gap-2.5"
                    style={{ backgroundColor: colors.ink, color: colors.surface }}
                  >
                    <LogoMarkSvg
                      pathD={compiledLogo.pathD}
                      fill={colors.surface}
                      className="w-14 h-14"
                      label={`${displayBrandName} stacked dark`}
                    />
                    <div className="min-w-0 max-w-full">
                      <div
                        className="text-xl font-bold leading-tight tracking-tight truncate"
                        style={{ fontFamily: previewFontStack }}
                      >
                        {displayBrandName}
                      </div>
                      {displayTagline && (
                        <div
                          className="text-xs opacity-70 truncate mt-0.5"
                          style={{ fontFamily: previewFontStack }}
                        >
                          {displayTagline}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* App Squircles (28%), Social Avatars & Monochrome B/W */}
                <div className="pt-4 border-t border-neutral-200 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
                      Marks, 28% Squircles &amp; Monochrome
                    </h2>
                  </div>

                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-3">
                    {/* Squircle Primary */}
                    <div className="flex flex-col items-center gap-1.5">
                      <div
                        className="w-16 h-16 flex items-center justify-center p-3 shadow-elevation-1"
                        style={{
                          borderRadius: '28%',
                          backgroundColor: colors.primary,
                        }}
                      >
                        <LogoMarkSvg
                          pathD={compiledLogo.pathD}
                          fill="#ffffff"
                          className="w-full h-full"
                          label="App icon primary"
                        />
                      </div>
                      <span className="text-[11px] text-neutral-500 text-center">App Brand</span>
                    </div>

                    {/* Squircle Dark */}
                    <div className="flex flex-col items-center gap-1.5">
                      <div
                        className="w-16 h-16 flex items-center justify-center p-3 shadow-elevation-1"
                        style={{
                          borderRadius: '28%',
                          backgroundColor: colors.ink,
                        }}
                      >
                        <LogoMarkSvg
                          pathD={compiledLogo.pathD}
                          fill={colors.surface}
                          className="w-full h-full"
                          label="App icon dark"
                        />
                      </div>
                      <span className="text-[11px] text-neutral-500 text-center">App Dark</span>
                    </div>

                    {/* Circle Social Avatar Primary */}
                    <div className="flex flex-col items-center gap-1.5">
                      <div
                        className="w-16 h-16 rounded-full flex items-center justify-center p-3 shadow-elevation-1"
                        style={{ backgroundColor: colors.primary }}
                      >
                        <LogoMarkSvg
                          pathD={compiledLogo.pathD}
                          fill="#ffffff"
                          className="w-full h-full"
                          label="Social avatar primary"
                        />
                      </div>
                      <span className="text-[11px] text-neutral-500 text-center">Avatar</span>
                    </div>

                    {/* Circle Social Avatar Accent */}
                    <div className="flex flex-col items-center gap-1.5">
                      <div
                        className="w-16 h-16 rounded-full flex items-center justify-center p-3 shadow-elevation-1"
                        style={{ backgroundColor: colors.accent }}
                      >
                        <LogoMarkSvg
                          pathD={compiledLogo.pathD}
                          fill="#ffffff"
                          className="w-full h-full"
                          label="Social avatar accent"
                        />
                      </div>
                      <span className="text-[11px] text-neutral-500 text-center">Accent</span>
                    </div>

                    {/* Monochrome Black on White */}
                    <div className="flex flex-col items-center gap-1.5">
                      <div className="w-16 h-16 rounded-md border border-neutral-200 bg-white flex items-center justify-center p-3">
                        <LogoMarkSvg
                          pathD={compiledLogo.pathD}
                          fill="#000000"
                          className="w-full h-full"
                          label="Monochrome black"
                        />
                      </div>
                      <span className="text-[11px] text-neutral-500 text-center">Mono B/W</span>
                    </div>

                    {/* Monochrome White on Black */}
                    <div className="flex flex-col items-center gap-1.5">
                      <div className="w-16 h-16 rounded-md bg-black flex items-center justify-center p-3">
                        <LogoMarkSvg
                          pathD={compiledLogo.pathD}
                          fill="#ffffff"
                          className="w-full h-full"
                          label="Monochrome white"
                        />
                      </div>
                      <span className="text-[11px] text-neutral-500 text-center">Mono W/B</span>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-6 min-w-0 overflow-x-hidden" role="tabpanel" aria-label="Mockups and CSS Tokens">
                {/* Website Header Bar Mockup */}
                <div className="space-y-2 min-w-0 overflow-x-hidden">
                  <span className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
                    Website Header
                  </span>
                  <div
                    className="rounded-md border border-neutral-200 px-3.5 sm:px-4 py-3 flex flex-wrap items-center justify-between gap-3 min-w-0 overflow-x-hidden"
                    style={{ backgroundColor: colors.surface, color: colors.ink }}
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <LogoMarkSvg
                        pathD={compiledLogo.pathD}
                        fill={colors.primary}
                        className="w-7 h-7 shrink-0"
                        label="Header logo"
                      />
                      <span
                        className="font-bold text-base tracking-tight truncate"
                        style={{ fontFamily: previewFontStack }}
                      >
                        {displayBrandName}
                      </span>
                    </div>

                    <div
                      className="hidden sm:flex items-center gap-5 text-xs font-medium opacity-75"
                      style={{ fontFamily: previewFontStack }}
                    >
                      <span>Product</span>
                      <span>Studio</span>
                      <span>Journal</span>
                    </div>

                    <span
                      className="inline-flex items-center justify-center px-3.5 py-1.5 rounded-md text-xs font-semibold shrink-0"
                      style={{
                        backgroundColor: colors.primary,
                        color: '#ffffff',
                        fontFamily: previewFontStack,
                      }}
                    >
                      Get Started
                    </span>
                  </div>
                </div>

                {/* Social Media Card Mockup */}
                <div className="space-y-2 min-w-0 overflow-x-hidden">
                  <span className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
                    Social Media Card
                  </span>
                  <div
                    className="rounded-lg border border-neutral-800/20 p-5 sm:p-8 flex flex-col justify-between min-h-[220px] gap-6 relative overflow-hidden min-w-0"
                    style={{ backgroundColor: colors.ink, color: colors.surface }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3 min-w-0">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-9 h-9 flex items-center justify-center p-1.5 shrink-0"
                          style={{
                            borderRadius: '28%',
                            backgroundColor: colors.primary,
                          }}
                        >
                          <LogoMarkSvg
                            pathD={compiledLogo.pathD}
                            fill="#ffffff"
                            className="w-full h-full"
                            label="Social card mark"
                          />
                        </span>
                        <span
                          className="text-sm font-semibold tracking-tight truncate"
                          style={{ fontFamily: previewFontStack }}
                        >
                          {displayBrandName}
                        </span>
                      </div>
                      <span
                        className="inline-flex items-center px-2.5 py-1 rounded-pill text-[11px] font-semibold shrink-0"
                        style={{
                          backgroundColor: colors.accent,
                          color: '#ffffff',
                          fontFamily: previewFontStack,
                        }}
                      >
                        New Release
                      </span>
                    </div>

                    <div className="space-y-2 max-w-lg min-w-0">
                      <p
                        className="text-2xl sm:text-3xl font-bold leading-tight tracking-tight break-words"
                        style={{ fontFamily: previewFontStack }}
                      >
                        {displayTagline || `${displayBrandName} — Built to stand out.`}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 pt-1 min-w-0">
                        <span
                          className="h-1.5 w-10 rounded-pill shrink-0"
                          style={{ backgroundColor: colors.primary }}
                        />
                        <span
                          className="h-1.5 w-5 rounded-pill shrink-0"
                          style={{ backgroundColor: colors.accent }}
                        />
                        <span className="text-xs opacity-70 ml-1 font-mono truncate min-w-0">
                          {effectiveFontName}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* tokens.css with 1-Click Copy */}
                <div className="pt-4 border-t border-neutral-200 space-y-3 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-3 min-w-0">
                    <div className="min-w-0">
                      <h2 className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
                        CSS Design Tokens (tokens.css)
                      </h2>
                      <p className="text-xs text-neutral-500 mt-0.5">
                        Semantic colors, HSL primary ramp, typography, spacing &amp; motion tokens
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyTokens}
                      className="t-press shrink-0 inline-flex items-center gap-1.5 px-3.5 min-h-[44px] rounded-md bg-neutral-900 hover:bg-neutral-800 text-neutral-50 text-xs font-medium transition-colors"
                    >
                      {copiedTokens ? (
                        <>
                          <CheckIcon className="w-4 h-4 t-success-check shrink-0" />
                          <span className="t-success-check">Copied!</span>
                        </>
                      ) : (
                        <>
                          <CopyIcon className="w-4 h-4 shrink-0" />
                          <span>Copy tokens.css</span>
                        </>
                      )}
                    </button>
                  </div>
                  <pre className="max-h-72 overflow-auto rounded-md border border-neutral-200 bg-surface-subtle p-3.5 text-xs font-mono text-neutral-800 leading-relaxed">
                    {tokensCss}
                  </pre>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
