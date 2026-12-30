import { useEffect, useRef, useState } from 'react';
import { ArchiveIcon, CheckIcon, DownloadIcon, ShareIcon } from './Icons';

interface ActionsBarProps {
  styleLabel: string;
  disabled?: boolean;
  busy?: boolean;
  onDownload: () => void;
  onFamily: () => void;
  onSave: () => void;
}

/** One element: pinned to the bottom edge on phones and tablets, inline in the preview card on desktop. */
export function ActionsBar({ styleLabel, disabled, busy, onDownload, onFamily, onSave }: ActionsBarProps) {
  const [downloaded, setDownloaded] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleDownload = () => {
    onDownload();
    setDownloaded(true);
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      setDownloaded(false);
      timerRef.current = null;
    }, 1800);
  };

  const off = disabled || busy;
  const secondary =
    'shrink-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[48px] rounded-md text-xs sm:text-sm font-medium whitespace-nowrap bg-surface hover:bg-neutral-50 text-neutral-800 border border-neutral-300 disabled:bg-neutral-200 disabled:text-neutral-500 disabled:border-neutral-200 disabled:cursor-not-allowed t-press';

  return (
    <div className="fixed bottom-0 inset-x-0 z-30 bg-surface/95 backdrop-blur border-t border-neutral-200 px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] lg:static lg:z-auto lg:bg-transparent lg:backdrop-blur-none lg:border-0 lg:p-0">
      <div className="flex gap-2 max-w-7xl mx-auto">
        <button
          type="button"
          onClick={handleDownload}
          disabled={off}
          className="flex-1 min-w-0 inline-flex items-center justify-center gap-2 px-3 sm:px-4 py-2 min-h-[48px] rounded-md text-sm font-bold bg-primary-600 hover:bg-primary-700 text-white disabled:bg-neutral-200 disabled:text-neutral-500 disabled:cursor-not-allowed t-press"
        >
          {downloaded ? (
            <>
              <CheckIcon className="w-4 h-4 shrink-0 t-success-check" />
              <span>Downloaded!</span>
            </>
          ) : (
            <>
              <DownloadIcon className="w-4 h-4 shrink-0" />
              <span>
                Download<span className="hidden sm:inline"> {styleLabel}</span>
              </span>
            </>
          )}
        </button>
        <button
          type="button"
          onClick={onFamily}
          disabled={off}
          className={secondary}
          title="Regular, Bold, Italic and Bold Italic as a ZIP"
        >
          <ArchiveIcon className="w-4 h-4 shrink-0 hidden sm:block" />
          <span>{busy ? 'Building…' : <><span className="sm:hidden">4 styles</span><span className="hidden sm:inline">All 4 styles</span></>}</span>
        </button>
        <button
          type="button"
          onClick={onSave}
          disabled={disabled}
          className={secondary}
          title="Add this font to the public library"
        >
          <ShareIcon className="w-4 h-4 shrink-0 hidden sm:block" />
          <span>
            <span className="sm:hidden">Save</span>
            <span className="hidden sm:inline">Save to library</span>
          </span>
        </button>
      </div>
    </div>
  );
}
