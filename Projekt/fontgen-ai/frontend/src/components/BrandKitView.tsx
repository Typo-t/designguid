import { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { Disclosure } from './Disclosure';
import {
  AlertIcon,
  ArchiveIcon,
  ArrowRightIcon,
  BrandKitIcon,
  CheckIcon,
  CopyIcon,
  LogoStudioIcon,
  PaletteIcon,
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

function StepCard({
  n,
  title,
  hint,
  action,
  children,
}: {
  n: number;
  title: string;
  hint?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      className="bg-surface rounded-lg border border-neutral-200 shadow-elevation-1 p-5 space-y-4"
      aria-label={title}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <span
            className="shrink-0 w-7 h-7 rounded-full bg-neutral-900 text-neutral-50 text-xs font-bold flex items-center justify-center tracking-tight"
            aria-hidden="true"
          >
            {n}
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-neutral-900 leading-tight tracking-tight">
              {title}
            </h2>
            {hint && (
              <p className="text-xs text-neutral-500 mt-0.5 leading-snug">{hint}</p>
            )}
          </div>
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      {children}
    </section>
  );
}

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
  const [isDirty, setIsDirty] = useState<boolean>(() => !initialKit && initialRestoredRef.current);

  const [fontReady, setFontReady] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState(false);
  const [copiedTokens, setCopiedTokens] = useState(false);
  const [zipBusy, setZipBusy] = useState(false);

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
      setSavedKitId(initialKit.id);
      setIsDirty(false);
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

  const colorFields: { key: keyof BrandColors; label: string }[] = [
    { key: 'primary', label: 'Primary' },
    { key: 'accent', label: 'Accent' },
    { key: 'surface', label: 'Light Surface' },
    { key: 'ink', label: 'Dark Ink' },
  ];

  return (
    <div className="t-panel-reveal space-y-5 min-w-0">
      {/* Studio Header Banner */}
      <div className="bg-surface rounded-lg border border-neutral-200 shadow-elevation-1 p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <span
            className="w-10 h-10 rounded-md bg-neutral-900 text-neutral-50 flex items-center justify-center shrink-0 shadow-elevation-1"
            aria-hidden="true"
          >
            <BrandKitIcon className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-neutral-900 leading-tight tracking-tight">
              Brand Kit Studio
            </h1>
            <p className="text-sm text-neutral-600 mt-0.5">
              Combine your Logo Mark, custom Typeface, and accessible Brand Palette into a complete exportable identity system.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-500">
          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              onClick={undo}
              disabled={history.past.length === 0}
              title="Undo (Ctrl+Z)"
              aria-label="Undo"
              className="t-press inline-flex items-center justify-center min-w-[48px] min-h-[48px] rounded-md border border-neutral-200 bg-surface text-neutral-700 hover:bg-neutral-100 disabled:opacity-40 disabled:pointer-events-none"
            >
              <UndoIcon className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={redo}
              disabled={history.future.length === 0}
              title="Redo (Ctrl+Y)"
              aria-label="Redo"
              className="t-press inline-flex items-center justify-center min-w-[48px] min-h-[48px] rounded-md border border-neutral-200 bg-surface text-neutral-700 hover:bg-neutral-100 disabled:opacity-40 disabled:pointer-events-none"
            >
              <RedoIcon className="w-4 h-4" />
            </button>
          </div>
          <span
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-pill border border-neutral-200 bg-surface-subtle text-neutral-700 font-medium"
            aria-live="polite"
          >
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                isDirty ? 'bg-amber-500' : 'bg-emerald-600'
              }`}
              aria-hidden="true"
            />
            <span>{isDirty ? 'Draft cached' : 'Saved'}</span>
          </span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-pill bg-neutral-100 border border-neutral-200 text-neutral-700 font-medium">
            <PaletteIcon className="w-3.5 h-3.5" />
            <span>WCAG AA live check</span>
          </span>
        </div>
      </div>

      {/* Golden Ratio Split */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_1.45fr] gap-6 items-start">
        {/* LEFT COLUMN — 3 Clear Steps */}
        <div className="space-y-5 min-w-0">
          {/* Step 1: Logo */}
          <StepCard
            n={1}
            title="Logo Mark"
            hint="Use your active Logo Studio mark, a saved logo, or a geometric starter"
            action={
              onOpenLogoStudio && (
                <button
                  type="button"
                  onClick={() => onOpenLogoStudio(effectiveLogoDoc)}
                  className="t-press inline-flex items-center gap-1.5 px-3 min-h-[44px] rounded-md bg-neutral-900 hover:bg-neutral-800 text-xs font-semibold text-neutral-50 shadow-elevation-1 transition-colors"
                >
                  <LogoStudioIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>Edit in Logo Studio</span>
                  <ArrowRightIcon className="w-3.5 h-3.5 shrink-0" />
                </button>
              )
            }
          >
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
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
          </StepCard>

          {/* Step 2: Typography */}
          <StepCard
            n={2}
            title="Typography"
            hint="Rendered live in your browser from parametric font data"
            action={
              onOpenFontStudio && (
                <button
                  type="button"
                  onClick={() => onOpenFontStudio(effectiveFontName, effectiveFontParams)}
                  className="t-press inline-flex items-center gap-1.5 px-3 min-h-[44px] rounded-md bg-neutral-900 hover:bg-neutral-800 text-xs font-semibold text-neutral-50 shadow-elevation-1 transition-colors"
                >
                  <TypeStudioIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>Edit in Font Studio</span>
                  <ArrowRightIcon className="w-3.5 h-3.5 shrink-0" />
                </button>
              )
            }
          >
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
          </StepCard>

          {/* Step 3: Brand Identity & Colors */}
          <StepCard
            n={3}
            title="Brand Identity & Colors"
            hint="Name, tagline, palette tokens, and real-time WCAG AA contrast"
          >
            <div className="space-y-4">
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
                    className="w-full min-h-[48px] px-3.5 rounded-md border border-neutral-300 bg-surface text-sm font-medium text-neutral-900 placeholder:text-neutral-400"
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
                    className="w-full min-h-[48px] px-3.5 rounded-md border border-neutral-300 bg-surface text-sm text-neutral-900 placeholder:text-neutral-400"
                  />
                </div>
              </div>

              {/* Palette Presets */}
              <div className="space-y-2">
                <span className="block text-xs font-medium text-neutral-700">
                  Quick Palette Presets
                </span>
                <div className="flex flex-wrap gap-2">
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
                        className={`t-press inline-flex items-center gap-2 px-3 min-h-[48px] rounded-md border text-xs font-medium transition-colors ${
                          isActive
                            ? 'border-neutral-900 bg-neutral-900 text-neutral-50 shadow-elevation-1'
                            : 'border-neutral-200 bg-surface-subtle hover:bg-neutral-100 text-neutral-800'
                        }`}
                      >
                        <span className="inline-flex items-center -space-x-1" aria-hidden="true">
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-white/80"
                            style={{ backgroundColor: preset.colors.primary }}
                          />
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-white/80"
                            style={{ backgroundColor: preset.colors.accent }}
                          />
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-neutral-300"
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
              <div className="grid grid-cols-2 gap-3">
                {colorFields.map(({ key, label }) => (
                  <div
                    key={key}
                    className="rounded-md border border-neutral-200 bg-surface-subtle p-2.5 space-y-1.5"
                  >
                    <label
                      htmlFor={`brandkit-color-${key}`}
                      className="block text-xs font-medium text-neutral-700"
                    >
                      {label}
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        id={`brandkit-color-${key}`}
                        type="color"
                        value={normalizeHexInput(colors[key], '#18181b')}
                        onChange={(e) => updateColor(key, e.target.value)}
                        aria-label={`${label} color picker`}
                        className="w-10 h-10 rounded-md border border-neutral-300 bg-surface p-0.5 cursor-pointer shrink-0"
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
                        className="w-full min-h-[40px] px-2 rounded-md border border-neutral-300 bg-surface font-mono text-xs text-neutral-900 uppercase"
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

              {/* Actions */}
              <div className="pt-1 space-y-2.5">
                <button
                  type="button"
                  onClick={handleSaveKit}
                  className="t-press w-full min-h-[48px] px-4 rounded-md bg-primary-600 hover:bg-primary-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-elevation-1 transition-colors"
                >
                  {savedFeedback ? (
                    <>
                      <CheckIcon className="w-4 h-4 t-success-check shrink-0" />
                      <span className="t-success-check">Saved to Library!</span>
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
                  className="t-press w-full min-h-[48px] px-4 rounded-md border border-neutral-300 bg-surface hover:bg-neutral-50 text-neutral-900 text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                >
                  {zipBusy ? (
                    <>
                      <span className="spinner" aria-hidden="true" />
                      <span>Packaging Brand Kit…</span>
                    </>
                  ) : (
                    <>
                      <ArchiveIcon className="w-4 h-4 shrink-0" />
                      <span>Download Brand Kit (.zip)</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </StepCard>
        </div>

        {/* RIGHT COLUMN — Live Brand System Showcase */}
        <div className="space-y-5 min-w-0">
          {/* 1. Lockup Matrix */}
          <section
            className="bg-surface rounded-lg border border-neutral-200 shadow-elevation-1 p-5 space-y-4"
            aria-label="Lockup Matrix"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-neutral-900 tracking-tight">
                  Lockup Matrix
                </h2>
                <p className="text-xs text-neutral-500">
                  Horizontal &amp; stacked signatures across Light, Dark, and Brand surfaces
                </p>
              </div>
              <span className="text-xs font-mono text-neutral-500">
                {effectiveFontName}
              </span>
            </div>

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
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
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
          </section>

          {/* 2. Distinctive Brand Assets (Byron Sharp) */}
          <section
            className="bg-surface rounded-lg border border-neutral-200 shadow-elevation-1 p-5 space-y-4"
            aria-label="Distinctive Brand Assets"
          >
            <div>
              <h2 className="text-base font-bold text-neutral-900 tracking-tight">
                Distinctive Brand Assets
              </h2>
              <p className="text-xs text-neutral-500">
                App squircles (28%), social avatars, and pure monochrome stress tests
              </p>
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
          </section>

          {/* 3. Real-World Touchpoints */}
          <section
            className="bg-surface rounded-lg border border-neutral-200 shadow-elevation-1 p-5 space-y-4"
            aria-label="Real-World Touchpoints"
          >
            <div>
              <h2 className="text-base font-bold text-neutral-900 tracking-tight">
                Real-World Touchpoints
              </h2>
              <p className="text-xs text-neutral-500">
                Website navigation bar and social media launch card
              </p>
            </div>

            {/* Website Header Bar Mockup */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-medium uppercase tracking-wider text-neutral-500">
                Website Header
              </span>
              <div
                className="rounded-md border border-neutral-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                style={{ backgroundColor: colors.surface, color: colors.ink }}
              >
                <div className="flex items-center gap-2.5 min-w-0">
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
            <div className="space-y-1.5">
              <span className="text-[11px] font-medium uppercase tracking-wider text-neutral-500">
                Social Media Card
              </span>
              <div
                className="rounded-lg border border-neutral-800/20 p-6 sm:p-8 flex flex-col justify-between min-h-[220px] gap-6 relative overflow-hidden"
                style={{ backgroundColor: colors.ink, color: colors.surface }}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="w-9 h-9 flex items-center justify-center p-1.5"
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
                      className="text-sm font-semibold tracking-tight"
                      style={{ fontFamily: previewFontStack }}
                    >
                      {displayBrandName}
                    </span>
                  </div>
                  <span
                    className="inline-flex items-center px-2.5 py-1 rounded-pill text-[11px] font-semibold"
                    style={{
                      backgroundColor: colors.accent,
                      color: '#ffffff',
                      fontFamily: previewFontStack,
                    }}
                  >
                    New Release
                  </span>
                </div>

                <div className="space-y-2 max-w-lg">
                  <p
                    className="text-2xl sm:text-3xl font-bold leading-tight tracking-tight"
                    style={{ fontFamily: previewFontStack }}
                  >
                    {displayTagline || `${displayBrandName} — Built to stand out.`}
                  </p>
                  <div className="flex items-center gap-2 pt-1">
                    <span
                      className="h-1.5 w-10 rounded-pill"
                      style={{ backgroundColor: colors.primary }}
                    />
                    <span
                      className="h-1.5 w-5 rounded-pill"
                      style={{ backgroundColor: colors.accent }}
                    />
                    <span className="text-xs opacity-70 ml-1 font-mono">
                      {effectiveFontName}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* 4. Quick Copy CSS Tokens */}
          <Disclosure
            title="CSS Design Tokens (tokens.css)"
            hint="Ready-to-use CSS custom properties aligned with the 8pt grid & color scale"
          >
            <div className="space-y-3 pt-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-neutral-600">
                  Includes semantic colors, HSL primary ramp, typography, spacing &amp; motion tokens.
                </span>
                <button
                  type="button"
                  onClick={handleCopyTokens}
                  className="t-press shrink-0 inline-flex items-center gap-1.5 px-3.5 min-h-[48px] rounded-md bg-neutral-900 hover:bg-neutral-800 text-neutral-50 text-xs font-medium transition-colors"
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
              <pre className="max-h-64 overflow-auto rounded-md border border-neutral-200 bg-surface p-3 text-xs font-mono text-neutral-800 leading-relaxed">
                {tokensCss}
              </pre>
            </div>
          </Disclosure>
        </div>
      </div>
    </div>
  );
}
