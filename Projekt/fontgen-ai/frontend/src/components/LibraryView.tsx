import { useEffect, useMemo, useState } from 'react';
import { LibraryEntry, fetchLibrary, zipDownloadUrl } from '../lib/library';
import { textPath } from '../lib/preview';
import { downloadFont } from '../services/api';
import { buildFamilyZip, fileSlug } from '../lib/family';
import { AlertIcon, CloseIcon, DownloadIcon, LibraryIcon, RefreshIcon, SearchIcon } from './Icons';

interface LibraryViewProps {
  onOpen: (entry: LibraryEntry) => void;
}

const PAGE = 24;

function SkeletonCard() {
  return (
    <div
      className="bg-surface rounded-lg border border-neutral-200 shadow-elevation-1 p-4 flex flex-col gap-3"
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
    <article className="t-hover-lift bg-surface rounded-lg border border-neutral-200 shadow-elevation-1 p-4 flex flex-col gap-3">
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
      <div className="flex gap-2 mt-auto pt-1">
        <button
          type="button"
          onClick={() => onOpen(entry)}
          className="t-press flex-1 px-3 min-h-[48px] rounded-md text-sm font-medium bg-primary-600 hover:bg-primary-700 text-white transition-colors"
        >
          Open in studio
        </button>
        {entry.zip ? (
          <a
            href={zipDownloadUrl(entry.zip)}
            rel="noopener"
            className="t-press flex-1 px-3 min-h-[48px] rounded-md text-sm font-medium bg-surface hover:bg-neutral-50 text-neutral-800 border border-neutral-300 transition-colors inline-flex items-center justify-center gap-1.5"
            title="Regular, Bold, Italic and Bold Italic as a ZIP"
          >
            <DownloadIcon className="w-4 h-4 shrink-0" />
            <span>Download</span>
          </a>
        ) : (
          <button
            type="button"
            onClick={downloadFamily}
            className="t-press flex-1 px-3 min-h-[48px] rounded-md text-sm font-medium bg-surface hover:bg-neutral-50 text-neutral-800 border border-neutral-300 transition-colors inline-flex items-center justify-center gap-1.5"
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

export function LibraryView({ onOpen }: LibraryViewProps) {
  const [entries, setEntries] = useState<LibraryEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState(PAGE);
  const [sort, setSort] = useState<'new' | 'popular'>('new');
  const [reloadTick, setReloadTick] = useState(0);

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

  return (
    <section className="space-y-5 min-w-0" aria-label="Public font library">
      <div className="bg-surface rounded-lg border border-neutral-200 shadow-elevation-1 p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-neutral-900 leading-tight tracking-tight">Public library</h2>
          <p className="text-sm text-neutral-600 mt-0.5">Community fonts, free to use under CC0. Save yours from the studio.</p>
        </div>

        <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto">
          <div
            className="inline-flex items-center p-1 rounded-md bg-neutral-100 border border-neutral-200 gap-1"
            role="group"
            aria-label="Sort fonts"
          >
            {([['new', 'Newest'], ['popular', 'Most downloaded']] as const).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setSort(k)}
                aria-pressed={sort === k}
                className={`t-press px-3.5 min-h-[48px] rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                  sort === k
                    ? 'bg-neutral-900 hover:bg-neutral-800 text-neutral-50 shadow-elevation-1'
                    : 'text-neutral-600 hover:text-neutral-900 hover:bg-neutral-200/70'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="relative flex-1 sm:flex-initial sm:w-64">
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
            <p className="text-base font-bold text-neutral-900">No fonts match “{query.trim()}”</p>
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
    </section>
  );
}
