import { ReactNode, useEffect, useState } from 'react';
import { GlyphInfo, QAStatus } from '../services/api';
import { STYLE_KEYS, STYLE_LABEL, StyleKey } from '../lib/engine/variants';
import { Disclosure } from './Disclosure';
import { AlertIcon, CheckIcon, EditIcon } from './Icons';

export const PREVIEW_FAMILY = 'FontGenPreview';

interface PreviewCardProps {
  name: string;
  onNameChange: (name: string) => void;
  style: StyleKey;
  onStyleChange: (style: StyleKey) => void;
  fontUrl?: string;
  glyphs: GlyphInfo[];
  qa?: QAStatus;
  paramsUrl?: string;
  paramsName: string;
  children?: ReactNode;
}

export function PreviewCard({ name, onNameChange, style, onStyleChange, fontUrl, glyphs, qa, paramsUrl, paramsName, children }: PreviewCardProps) {
  const [fontReady, setFontReady] = useState(false);
  const [renderError, setRenderError] = useState(false);
  const [sample, setSample] = useState('Hamburgefonstiv 0123');

  // Register the font built in this browser so the preview shows the real outlines
  useEffect(() => {
    if (!fontUrl) return;
    let cancelled = false;
    let face: FontFace | null = null;
    setRenderError(false);
    (async () => {
      try {
        const buffer = await (await fetch(fontUrl)).arrayBuffer();
        face = new FontFace(PREVIEW_FAMILY, buffer);
        await face.load();
        if (cancelled) return;
        document.fonts.add(face);
        setFontReady(true);
      } catch {
        if (!cancelled) setRenderError(true);
      }
    })();
    return () => {
      cancelled = true;
      if (face) document.fonts.delete(face);
    };
  }, [fontUrl]);

  const fontStyle = fontReady ? { fontFamily: `"${PREVIEW_FAMILY}"` } : undefined;
  const showSkeleton = !fontReady && !renderError;

  return (
    <div className="bg-surface rounded-lg border border-neutral-200 shadow-elevation-1">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-4">
        <div className="group flex items-center gap-2 min-w-0 flex-1">
          <EditIcon className="w-4 h-4 text-neutral-500 group-focus-within:text-primary-600 shrink-0 pointer-events-none transition-colors" />
          <input
            value={name}
            maxLength={30}
            onChange={(e) => onNameChange(e.target.value)}
            aria-label="Font name"
            title="Click to rename"
            className="min-w-0 flex-1 min-h-[44px] py-1 text-lg font-bold text-neutral-900 bg-transparent border-b border-dashed border-neutral-300 hover:border-neutral-500 focus:border-primary-600 focus:border-solid outline-none transition-colors"
          />
        </div>
        <div
          className="grid grid-cols-4 gap-1 p-1 rounded-md bg-neutral-100 border border-neutral-200 w-full sm:w-auto"
          role="group"
          aria-label="Style"
        >
          {STYLE_KEYS.map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => onStyleChange(k)}
              aria-pressed={style === k}
              className={`px-2 sm:px-3 py-2 min-h-[48px] rounded-sm text-xs font-medium whitespace-nowrap t-press ${
                style === k
                  ? 'bg-neutral-900 hover:bg-neutral-800 text-neutral-50 shadow-elevation-1'
                  : 'text-neutral-700 hover:bg-surface/80 hover:text-neutral-900'
              }`}
            >
              {STYLE_LABEL[k]}
            </button>
          ))}
        </div>
      </div>

      <div className="px-4 py-3">
        <label htmlFor="specimen-preview-input" className="block text-xs font-medium text-neutral-500 mb-1.5">
          Live specimen · click to type
        </label>
        {showSkeleton ? (
          <div className="skeleton h-28 w-full" aria-busy="true" aria-label="Loading font preview" />
        ) : (
          <textarea
            id="specimen-preview-input"
            value={sample}
            onChange={(e) => setSample(e.target.value)}
            rows={2}
            spellCheck={false}
            aria-label="Type here to preview your font"
            placeholder="Type to preview…"
            style={{ ...fontStyle, fontSize: 'clamp(30px, 6vw, 60px)', lineHeight: 1.2 }}
            className="w-full resize-none bg-surface-subtle/60 hover:bg-surface-subtle focus:bg-surface text-neutral-900 placeholder:text-neutral-400 outline-none rounded-md border border-transparent hover:border-neutral-200 focus:border-primary-600 px-3 py-2 transition-colors"
          />
        )}
      </div>

      <div className="px-4 pb-4 space-y-3">
        {children}

        <Disclosure title={`All characters (${glyphs.length}): tap to add to the preview`}>
          <div className="grid grid-cols-6 sm:grid-cols-8 gap-1.5 max-h-56 overflow-y-auto bg-surface-subtle border border-neutral-200 rounded-md p-2">
            {glyphs.map((g) => (
              <button
                key={g.unicode}
                type="button"
                onClick={() => setSample((s) => s + g.char)}
                aria-label={`Add ${g.char}`}
                style={{ ...fontStyle, fontSize: '26px', lineHeight: '48px' }}
                className="h-12 min-h-[48px] rounded-md bg-surface border border-neutral-200 hover:border-primary-200 hover:bg-primary-50 text-neutral-900 text-center t-press"
              >
                {g.char}
              </button>
            ))}
          </div>
        </Disclosure>

        {qa && (
          <Disclosure
            title={qa.passed ? 'Font checks passed' : `${qa.issues.length} note${qa.issues.length === 1 ? '' : 's'} on the font checks`}
            titleClassName={qa.passed ? 'text-emerald-700' : 'text-amber-700'}
          >
            <ul className="text-xs text-neutral-600 space-y-1.5">
              {qa.checks.map((c) => (
                <li key={c.name} className="flex items-start gap-2">
                  {c.passed ? (
                    <CheckIcon className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  ) : (
                    <AlertIcon className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  )}
                  <span>
                    <span className="font-medium text-neutral-800">{c.name}</span>
                    {c.message && <span className="text-neutral-500"> · {c.message}</span>}
                  </span>
                </li>
              ))}
            </ul>
            {paramsUrl && (
              <a
                href={paramsUrl}
                download={paramsName}
                className="inline-flex items-center min-h-[48px] mt-1 text-xs font-medium underline text-neutral-600 hover:text-neutral-900"
              >
                Save the design settings as a file (JSON)
              </a>
            )}
          </Disclosure>
        )}
      </div>
    </div>
  );
}
