import { useEffect, useMemo, useState } from 'react';
import {
  SavedBrandKit,
  SavedLogo,
  buildBrandKitZip,
  deleteSavedBrandKit,
  deleteSavedLogo,
  loadSavedBrandKits,
  loadSavedLogos,
} from '../lib/brandStore';
import { buildFamilyZip, fileSlug } from '../lib/family';
import { LibraryEntry, fetchLibrary, zipDownloadUrl } from '../lib/library';
import { VIEWBOX_SIZE, compileLogo, exportCleanSvg } from '../lib/logoEngine';
import { textPath } from '../lib/preview';
import { downloadFont } from '../services/api';
import {
  AlertIcon,
  ArchiveIcon,
  BrandKitIcon,
  CloseIcon,
  DownloadIcon,
  LibraryIcon,
  LogoStudioIcon,
  RefreshIcon,
  SearchIcon,
  TrashIcon,
  TypeStudioIcon,
} from './Icons';

interface LibraryViewProps {
  onOpen: (entry: LibraryEntry) => void;
  onOpenLogo?: (saved: SavedLogo) => void;
  onUseLogoInBrandKit?: (saved: SavedLogo) => void;
  onOpenBrandKit?: (kit: SavedBrandKit) => void;
  refreshTick?: number;
}

type LibraryTab = 'fonts' | 'logos' | 'kits';

const PAGE = 24;

function formatSavedDate(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function SkeletonCard() {
  return (
    <div
      className="bg-surface rounded-lg border border-neutral-200 shadow-elevation-1 p-4 flex flex-col gap-3 min-w-0"
      aria-hidden="true"
    >
      <div className="skeleton h-16 w-full" />
      <div className="space-y-2">
        <div className="skeleton h-5 w-2/3" />
        <div className="skeleton h-3.5 w-1/2" />
        <div className="skeleton h-3.5 w-5/6" />
      </div>
      <div className="flex gap-2 mt-auto pt-1">
        <div className="skeleton h-12 flex-1" />
        <div className="skeleton h-12 flex-1" />
      </div>
    </div>
  );
}

function Card({ entry, onOpen }: { entry: LibraryEntry; onOpen: (e: LibraryEntry) => void }) {
  const preview = useMemo(() => {
    try {
      return textPath(entry.params, 'Hamburgefonstiv', 46);
    } catch {
      return null;
    }
  }, [entry]);

  const downloadFamily = () => downloadFont(buildFamilyZip(entry.params, entry.name), `${fileSlug(entry.name)}-family.zip`);

  return (
    <article className="t-hover-lift bg-surface rounded-lg border border-neutral-200 shadow-elevation-1 p-4 flex flex-col gap-3 min-w-0">
      <div className="overflow-hidden bg-surface-subtle border border-neutral-200/70 rounded-md px-3 py-2.5" aria-label={`Preview of ${entry.name}`}>
        {preview && (
          <svg viewBox={`0 0 ${preview.width} ${preview.height}`} className="w-full h-auto max-h-16" role="img" aria-label="Hamburgefonstiv">
            <path d={preview.d} fill="currentColor" className="text-neutral-900" />
          </svg>
        )}
      </div>
      <div className="min-w-0">
        <h3 className="font-bold text-neutral-900 leading-snug truncate">{entry.name}</h3>
        <p className="text-xs text-neutral-500 mt-0.5">
          by <span className="font-medium text-neutral-700">{entry.author}</span> · CC0
        </p>
        {entry.downloads !== undefined && (
          <p className="text-xs text-neutral-500 mt-0.5" title="Counted by GitHub, updated a few times a day">
            {entry.downloads.toLocaleString('en')} download{entry.downloads === 1 ? '' : 's'}
          </p>
        )}
        {entry.description && <p className="text-sm text-neutral-600 mt-1.5 line-clamp-2">{entry.description}</p>}
      </div>
      <div className="flex flex-wrap gap-2 mt-auto pt-1">
        <button
          type="button"
          onClick={() => onOpen(entry)}
          className="t-press flex-1 min-w-[120px] px-3 min-h-[48px] rounded-md text-sm font-medium bg-primary-600 hover:bg-primary-700 text-white whitespace-nowrap transition-colors"
        >
          Open in studio
        </button>
        {entry.zip ? (
          <a
            href={zipDownloadUrl(entry.zip)}
            rel="noopener"
            className="t-press flex-1 min-w-[120px] px-3 min-h-[48px] rounded-md text-sm font-medium bg-surface hover:bg-neutral-50 text-neutral-800 border border-neutral-300 whitespace-nowrap transition-colors inline-flex items-center justify-center gap-1.5"
            title="Regular, Bold, Italic and Bold Italic as a ZIP"
          >
            <DownloadIcon className="w-4 h-4 shrink-0" />
            <span>Download</span>
          </a>
        ) : (
          <button
            type="button"
            onClick={downloadFamily}
            className="t-press flex-1 min-w-[120px] px-3 min-h-[48px] rounded-md text-sm font-medium bg-surface hover:bg-neutral-50 text-neutral-800 border border-neutral-300 whitespace-nowrap transition-colors inline-flex items-center justify-center gap-1.5"
            title="Regular, Bold, Italic and Bold Italic as a ZIP"
          >
            <DownloadIcon className="w-4 h-4 shrink-0" />
            <span>Download</span>
          </button>
        )}
      </div>
    </article>
  );
}

function LogoCard({
  saved,
  onOpenLogo,
  onUseInBrandKit,
  onDelete,
}: {
  saved: SavedLogo;
  onOpenLogo?: (saved: SavedLogo) => void;
  onUseInBrandKit?: (saved: SavedLogo) => void;
  onDelete: (id: string) => void;
}) {
  const compiled = useMemo(() => compileLogo(saved.doc), [saved.doc]);
  const layerCount = saved.doc.shapes.length;
  const dateLabel = formatSavedDate(saved.createdAt);

  const handleDownloadSvg = () => {
    const svg = exportCleanSvg(saved.doc, compiled, 'brand');
    const blob = new Blob([svg], { type: 'image/svg+xml' });
    downloadFont(blob, `${fileSlug(saved.name).toLowerCase()}.svg`);
  };

  return (
    <article className="t-hover-lift bg-surface rounded-lg border border-neutral-200 shadow-elevation-1 p-4 flex flex-col gap-3 min-w-0">
      <div
        className="h-32 rounded-md border border-neutral-200/80 flex items-center justify-center p-4"
        style={{ backgroundColor: saved.doc.bgColor || '#f8f6f2' }}
        aria-label={`Preview of ${saved.name}`}
      >
        <svg
          viewBox={`0 0 ${VIEWBOX_SIZE} ${VIEWBOX_SIZE}`}
          className="w-24 h-24"
          role="img"
          aria-label={saved.name}
        >
          {compiled.pathD && (
            <path d={compiled.pathD} fill={saved.doc.fgColor || '#18181b'} fillRule="evenodd" />
          )}
        </svg>
      </div>

      <div className="min-w-0">
        <h3 className="font-bold text-neutral-900 leading-snug truncate">{saved.name}</h3>
        <p className="text-xs text-neutral-500 mt-0.5">
          {layerCount} {layerCount === 1 ? 'layer' : 'layers'}
          {dateLabel ? ` · ${dateLabel}` : ''}
        </p>
      </div>

      <div className="space-y-2 mt-auto pt-1">
        <div className="flex flex-wrap gap-2">
          {onOpenLogo && (
            <button
              type="button"
              onClick={() => onOpenLogo(saved)}
              className="t-press flex-1 min-w-[132px] px-3 py-2 min-h-[48px] rounded-md text-xs sm:text-sm font-medium leading-tight text-center bg-primary-600 hover:bg-primary-700 text-white transition-colors"
            >
              Open in Logo Studio
            </button>
          )}
          {onUseInBrandKit && (
            <button
              type="button"
              onClick={() => onUseInBrandKit(saved)}
              className="t-press flex-1 min-w-[132px] px-3 py-2 min-h-[48px] rounded-md text-xs sm:text-sm font-medium leading-tight text-center bg-surface hover:bg-neutral-50 text-neutral-800 border border-neutral-300 transition-colors"
            >
              Use in Brand Kit
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleDownloadSvg}
            className="t-press flex-1 min-w-[140px] px-3 min-h-[48px] rounded-md text-xs font-medium bg-surface-subtle hover:bg-neutral-100 text-neutral-800 border border-neutral-200 whitespace-nowrap transition-colors inline-flex items-center justify-center gap-1.5"
          >
            <DownloadIcon className="w-4 h-4 shrink-0" />
            <span>Download .svg</span>
          </button>
          <button
            type="button"
            onClick={() => onDelete(saved.id)}
            aria-label={`Delete ${saved.name}`}
            title="Delete saved logo"
            className="t-press shrink-0 min-w-[48px] min-h-[48px] px-3 rounded-md text-xs font-medium bg-surface-subtle hover:bg-red-50 text-neutral-600 hover:text-red-700 border border-neutral-200 hover:border-red-200 transition-colors inline-flex items-center justify-center"
          >
            <TrashIcon className="w-4 h-4" />
          </button>
        </div>
      </div>
    </article>
  );
}

function BrandKitCard({
  kit,
  onOpenBrandKit,
  onDelete,
}: {
  kit: SavedBrandKit;
  onOpenBrandKit?: (kit: SavedBrandKit) => void;
  onDelete: (id: string) => void;
}) {
  const [exporting, setExporting] = useState(false);
  const compiled = useMemo(() => compileLogo(kit.logoDoc), [kit.logoDoc]);
  const dateLabel = formatSavedDate(kit.createdAt);

  const handleExportZip = async () => {
    setExporting(true);
    await new Promise((r) => window.setTimeout(r, 30));
    try {
      const blob = await buildBrandKitZip({
        name: kit.name,
        tagline: kit.tagline,
        logoDoc: kit.logoDoc,
        fontName: kit.fontName,
        fontParams: kit.fontParams,
        colors: kit.colors,
      });
      downloadFont(blob, `${fileSlug(kit.name).toLowerCase()}-brand-kit.zip`);
    } finally {
      setExporting(false);
    }
  };

  return (
    <article className="t-hover-lift bg-surface rounded-lg border border-neutral-200 shadow-elevation-1 overflow-hidden flex flex-col min-w-0">
      {/* Color Palette Strip */}
      <div className="grid grid-cols-4 h-3 w-full" aria-hidden="true">
        <div style={{ backgroundColor: kit.colors.primary }} />
        <div style={{ backgroundColor: kit.colors.accent }} />
        <div style={{ backgroundColor: kit.colors.surface }} />
        <div style={{ backgroundColor: kit.colors.ink }} />
      </div>

      <div className="p-4 flex flex-col gap-3 flex-1">
        {/* Logo + Brand Preview */}
        <div
          className="rounded-md border border-neutral-200/80 px-4 py-4 flex items-center gap-3.5"
          style={{ backgroundColor: kit.colors.surface, color: kit.colors.ink }}
        >
          <svg
            viewBox={`0 0 ${VIEWBOX_SIZE} ${VIEWBOX_SIZE}`}
            className="w-12 h-12 shrink-0"
            role="img"
            aria-label={`${kit.name} mark`}
          >
            {compiled.pathD && (
              <path d={compiled.pathD} fill={kit.colors.primary} fillRule="evenodd" />
            )}
          </svg>
          <div className="min-w-0">
            <div className="font-bold text-base leading-tight truncate">{kit.name}</div>
            {kit.tagline && (
              <div className="text-xs opacity-75 truncate mt-0.5">{kit.tagline}</div>
            )}
          </div>
        </div>

        <div className="min-w-0">
          <p className="text-xs text-neutral-600">
            Font: <span className="font-medium text-neutral-900">{kit.fontName}</span>
            {dateLabel ? ` · ${dateLabel}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap gap-2 mt-auto pt-1">
          {onOpenBrandKit && (
            <button
              type="button"
              onClick={() => onOpenBrandKit(kit)}
              className="t-press flex-1 min-w-[132px] px-3 py-2 min-h-[48px] rounded-md text-xs sm:text-sm font-medium leading-tight text-center bg-primary-600 hover:bg-primary-700 text-white transition-colors"
            >
              Open in Brand Kit
            </button>
          )}
          <button
            type="button"
            onClick={handleExportZip}
            disabled={exporting}
            className="t-press shrink-0 px-3 min-h-[48px] rounded-md text-xs font-medium bg-surface hover:bg-neutral-50 text-neutral-800 border border-neutral-300 whitespace-nowrap transition-colors inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
            title="Download complete Brand Kit ZIP"
          >
            {exporting ? (
              <span className="spinner" aria-hidden="true" />
            ) : (
              <ArchiveIcon className="w-4 h-4 shrink-0" />
            )}
            <span>ZIP</span>
          </button>
          <button
            type="button"
            onClick={() => onDelete(kit.id)}
            aria-label={`Delete ${kit.name}`}
            title="Delete brand kit"
            className="t-press shrink-0 min-w-[48px] min-h-[48px] px-3 rounded-md text-xs font-medium bg-surface-subtle hover:bg-red-50 text-neutral-600 hover:text-red-700 border border-neutral-200 hover:border-red-200 transition-colors inline-flex items-center justify-center"
          >
            <TrashIcon className="w-4 h-4" />
          </button>
        </div>
      </div>
    </article>
  );
}

export function LibraryView({
  onOpen,
  onOpenLogo,
  onUseLogoInBrandKit,
  onOpenBrandKit,
  refreshTick = 0,
}: LibraryViewProps) {
  const [tab, setTab] = useState<LibraryTab>('fonts');
  const [entries, setEntries] = useState<LibraryEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState(PAGE);
  const [sort, setSort] = useState<'new' | 'popular'>('new');
  const [reloadTick, setReloadTick] = useState(0);

  const [savedLogos, setSavedLogos] = useState<SavedLogo[]>(() => loadSavedLogos());
  const [savedKits, setSavedKits] = useState<SavedBrandKit[]>(() => loadSavedBrandKits());

  useEffect(() => {
    setSavedLogos(loadSavedLogos());
    setSavedKits(loadSavedBrandKits());
  }, [refreshTick]);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    setEntries(null);
    fetchLibrary()
      .then((data) => {
        if (!cancelled) setEntries(data);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Library could not be loaded');
      });
    return () => {
      cancelled = true;
    };
  }, [reloadTick]);

  const retry = () => setReloadTick((n) => n + 1);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = (entries ?? []).filter((e) => !q || e.name.toLowerCase().includes(q) || e.author.toLowerCase().includes(q));
    if (sort === 'popular') list.sort((a, b) => (b.downloads ?? 0) - (a.downloads ?? 0) || b.createdAt.localeCompare(a.createdAt));
    return list;
  }, [entries, query, sort]);

  const loading = !entries && !error;

  const handleDeleteLogo = (id: string) => {
    setSavedLogos(deleteSavedLogo(id));
  };

  const handleDeleteKit = (id: string) => {
    setSavedKits(deleteSavedBrandKit(id));
  };

  return (
    <section className="space-y-5 min-w-0" aria-label="Asset Library">
      {/* Unified 3-Tab Segmented Switcher */}
      <div className="bg-surface rounded-lg border border-neutral-200 shadow-elevation-1 p-3 flex flex-wrap items-center justify-between gap-3 min-w-0">
        <div
          className="grid grid-cols-3 sm:inline-flex items-center p-1 rounded-md bg-neutral-100 border border-neutral-200 gap-1 w-full sm:w-auto min-w-0"
          role="tablist"
          aria-label="Library sections"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'fonts'}
            onClick={() => setTab('fonts')}
            className={`t-press min-w-0 flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 px-1.5 sm:px-4 py-1.5 sm:py-0 min-h-[48px] rounded-md text-[11px] sm:text-sm font-medium leading-tight transition-colors ${
              tab === 'fonts'
                ? 'bg-neutral-900 text-neutral-50 shadow-elevation-1'
                : 'text-neutral-600 hover:text-neutral-900 hover:bg-neutral-200/70'
            }`}
          >
            <TypeStudioIcon className="w-4 h-4 shrink-0" />
            <span className="truncate max-w-full">Fonts</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tab === 'logos'}
            onClick={() => setTab('logos')}
            className={`t-press min-w-0 flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 px-1.5 sm:px-4 py-1.5 sm:py-0 min-h-[48px] rounded-md text-[11px] sm:text-sm font-medium leading-tight transition-colors ${
              tab === 'logos'
                ? 'bg-neutral-900 text-neutral-50 shadow-elevation-1'
                : 'text-neutral-600 hover:text-neutral-900 hover:bg-neutral-200/70'
            }`}
          >
            <LogoStudioIcon className="w-4 h-4 shrink-0" />
            <span className="truncate max-w-full">Logos ({savedLogos.length})</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tab === 'kits'}
            onClick={() => setTab('kits')}
            className={`t-press min-w-0 flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 px-1.5 sm:px-4 py-1.5 sm:py-0 min-h-[48px] rounded-md text-[11px] sm:text-sm font-medium leading-tight transition-colors ${
              tab === 'kits'
                ? 'bg-neutral-900 text-neutral-50 shadow-elevation-1'
                : 'text-neutral-600 hover:text-neutral-900 hover:bg-neutral-200/70'
            }`}
          >
            <BrandKitIcon className="w-4 h-4 shrink-0" />
            <span className="truncate max-w-full">Brand Kits ({savedKits.length})</span>
          </button>
        </div>

        <p className="text-xs text-neutral-500 px-1">
          {tab === 'fonts'
            ? 'Community CC0 typefaces'
            : tab === 'logos'
              ? 'Saved locally in your browser'
              : 'Complete identity systems saved locally'}
        </p>
      </div>

      {/* TAB 1: FONTS */}
      {tab === 'fonts' && (
        <div className="space-y-5 t-panel-reveal min-w-0" role="tabpanel" aria-label="Fonts">
          <div className="bg-surface rounded-lg border border-neutral-200 shadow-elevation-1 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 min-w-0">
            <div className="min-w-0">
              <h2 className="text-lg font-bold text-neutral-900 leading-tight tracking-tight">Public library</h2>
              <p className="text-sm text-neutral-600 mt-0.5">Community fonts, free to use under CC0. Save yours from the studio.</p>
            </div>

            <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto min-w-0">
              <div
                className="grid grid-cols-2 sm:inline-flex items-center p-1 rounded-md bg-neutral-100 border border-neutral-200 gap-1 w-full sm:w-auto min-w-0"
                role="group"
                aria-label="Sort fonts"
              >
                {([['new', 'Newest'], ['popular', 'Most downloaded']] as const).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setSort(k)}
                    aria-pressed={sort === k}
                    className={`t-press px-2.5 sm:px-3.5 min-h-[44px] sm:min-h-[48px] rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                      sort === k
                        ? 'bg-neutral-900 hover:bg-neutral-800 text-neutral-50 shadow-elevation-1'
                        : 'text-neutral-600 hover:text-neutral-900 hover:bg-neutral-200/70'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:flex-1 lg:flex-initial lg:w-64 min-w-0">
                <SearchIcon className="w-4 h-4 text-neutral-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setShown(PAGE);
                  }}
                  placeholder="Search name or author"
                  aria-label="Search fonts"
                  className="w-full min-h-[48px] pl-10 pr-12 border border-neutral-300 rounded-md bg-surface text-neutral-900 placeholder:text-neutral-500 text-sm"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      setShown(PAGE);
                    }}
                    aria-label="Clear search"
                    className="t-press absolute right-0 top-0 bottom-0 min-w-[48px] min-h-[48px] inline-flex items-center justify-center text-neutral-500 hover:text-neutral-900 rounded-r-md transition-colors"
                  >
                    <CloseIcon className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {loading && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4" role="status" aria-label="Loading public library">
              {Array.from({ length: 6 }, (_, i) => (
                <SkeletonCard key={i} />
              ))}
            </div>
          )}

          {error && (
            <div
              className="t-panel-reveal bg-surface rounded-lg border border-red-200 shadow-elevation-1 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              role="alert"
            >
              <div className="flex items-start gap-3 min-w-0">
                <AlertIcon className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="text-sm font-bold text-neutral-900">Could not load the library</p>
                  <p className="text-sm text-neutral-600 mt-0.5">{error}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={retry}
                className="t-press shrink-0 inline-flex items-center justify-center gap-2 px-4 min-h-[48px] rounded-md text-sm font-medium bg-surface hover:bg-neutral-50 text-neutral-800 border border-neutral-300 transition-colors"
              >
                <RefreshIcon className="w-4 h-4 shrink-0" />
                <span>Retry</span>
              </button>
            </div>
          )}

          {entries && entries.length === 0 && (
            <div className="t-panel-reveal bg-surface rounded-lg border border-neutral-200 shadow-elevation-1 p-8 text-center space-y-3">
              <div className="w-11 h-11 rounded-md bg-neutral-100 border border-neutral-200 text-neutral-600 inline-flex items-center justify-center mx-auto">
                <LibraryIcon className="w-5 h-5" />
              </div>
              <div className="space-y-1 max-w-md mx-auto">
                <p className="text-base font-bold text-neutral-900">The library is empty</p>
                <p className="text-sm text-neutral-600">
                  Switch to Studio to craft a typeface, then share it to the public library under CC0.
                </p>
              </div>
              <button
                type="button"
                onClick={retry}
                className="t-press inline-flex items-center justify-center gap-2 px-4 min-h-[48px] rounded-md text-sm font-medium bg-surface hover:bg-neutral-50 text-neutral-800 border border-neutral-300 transition-colors"
              >
                <RefreshIcon className="w-4 h-4 shrink-0" />
                <span>Refresh library</span>
              </button>
            </div>
          )}

          {entries && entries.length > 0 && filtered.length === 0 && (
            <div className="t-panel-reveal bg-surface rounded-lg border border-neutral-200 shadow-elevation-1 p-8 text-center space-y-3">
              <div className="w-11 h-11 rounded-md bg-neutral-100 border border-neutral-200 text-neutral-600 inline-flex items-center justify-center mx-auto">
                <SearchIcon className="w-5 h-5" />
              </div>
              <div className="space-y-1 max-w-md mx-auto">
                <p className="text-base font-bold text-neutral-900 break-words">No fonts match “{query.trim()}”</p>
                <p className="text-sm text-neutral-600">Try a different font name or author alias.</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setShown(PAGE);
                }}
                className="t-press inline-flex items-center justify-center gap-2 px-4 min-h-[48px] rounded-md text-sm font-medium bg-surface hover:bg-neutral-50 text-neutral-800 border border-neutral-300 transition-colors"
              >
                <CloseIcon className="w-4 h-4 shrink-0" />
                <span>Clear search</span>
              </button>
            </div>
          )}

          {filtered.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filtered.slice(0, shown).map((e) => (
                <Card key={e.id} entry={e} onOpen={onOpen} />
              ))}
            </div>
          )}

          {filtered.length > shown && (
            <div className="pt-2 text-center">
              <button
                type="button"
                onClick={() => setShown(shown + PAGE)}
                className="t-press inline-flex items-center justify-center px-5 min-h-[48px] rounded-md text-sm font-medium bg-surface hover:bg-neutral-50 text-neutral-800 border border-neutral-300 shadow-elevation-1 transition-colors"
              >
                Show more ({filtered.length - shown} remaining)
              </button>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: LOGOS */}
      {tab === 'logos' && (
        <div className="space-y-5 t-panel-reveal" role="tabpanel" aria-label="Saved Logos">
          {savedLogos.length === 0 ? (
            <div className="bg-surface rounded-lg border border-neutral-200 shadow-elevation-1 p-8 text-center space-y-3">
              <div className="w-11 h-11 rounded-md bg-neutral-100 border border-neutral-200 text-neutral-600 inline-flex items-center justify-center mx-auto">
                <LogoStudioIcon className="w-5 h-5" />
              </div>
              <div className="space-y-1 max-w-md mx-auto">
                <p className="text-base font-bold text-neutral-900">No saved logos yet</p>
                <p className="text-sm text-neutral-600">
                  No saved logos yet — create one in Logo Studio and click Save to Library.
                </p>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {savedLogos.map((saved) => (
                <LogoCard
                  key={saved.id}
                  saved={saved}
                  onOpenLogo={onOpenLogo}
                  onUseInBrandKit={onUseLogoInBrandKit}
                  onDelete={handleDeleteLogo}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: BRAND KITS */}
      {tab === 'kits' && (
        <div className="space-y-5 t-panel-reveal" role="tabpanel" aria-label="Saved Brand Kits">
          {savedKits.length === 0 ? (
            <div className="bg-surface rounded-lg border border-neutral-200 shadow-elevation-1 p-8 text-center space-y-3">
              <div className="w-11 h-11 rounded-md bg-neutral-100 border border-neutral-200 text-neutral-600 inline-flex items-center justify-center mx-auto">
                <BrandKitIcon className="w-5 h-5" />
              </div>
              <div className="space-y-1 max-w-md mx-auto">
                <p className="text-base font-bold text-neutral-900">No saved brand kits yet</p>
                <p className="text-sm text-neutral-600">
                  Combine a logo, font, and color palette in Brand Kit and click Save Brand Kit.
                </p>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {savedKits.map((kit) => (
                <BrandKitCard
                  key={kit.id}
                  kit={kit}
                  onOpenBrandKit={onOpenBrandKit}
                  onDelete={handleDeleteKit}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
