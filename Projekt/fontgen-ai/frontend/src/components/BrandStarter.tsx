import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { MOODS, StarterPlan, planBrand } from '../lib/brandStarter';
import { CloseIcon } from './Icons';

export interface BrandStarterProps {
  initialName?: string;
  onCreate: (plan: StarterPlan) => void;
  onClose: () => void;
}

/** Name + up to two moods -> a complete first brand. One screen, one decision, one button. */
export function BrandStarter({ initialName = '', onCreate, onClose }: BrandStarterProps) {
  const titleId = useId();
  const nameRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(initialName);
  const [moods, setMoods] = useState<string[]>([]);
  const plan = useMemo(() => planBrand(name, moods), [name, moods]);

  useEffect(() => {
    nameRef.current?.focus();
    nameRef.current?.select();
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const toggle = (id: string) => setMoods((prev) => (prev.includes(id) ? prev.filter((m) => m !== id) : prev.length >= 2 ? [prev[1], id] : [...prev, id]));
  const c = plan.kit.colors;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-neutral-900/50 backdrop-blur-[2px] sm:p-4 t-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) onCreate(plan);
        }}
        className="bg-surface border border-neutral-200 sm:rounded-lg rounded-t-xl shadow-elevation-3 w-full max-w-lg max-h-[92svh] overflow-y-auto p-5 sm:p-6 space-y-5 t-modal"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id={titleId} className="text-lg font-bold text-neutral-900 tracking-tight">
              Start a brand in 30 seconds
            </h2>
            <p className="text-sm text-neutral-600 mt-1">Give it a name and a mood. You get a font, colours, a logo mark and a brand kit to refine.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="t-press shrink-0 inline-flex items-center justify-center min-w-[48px] min-h-[48px] rounded-md text-neutral-600 hover:bg-neutral-100">
            <CloseIcon className="w-5 h-5" />
          </button>
        </div>

        <label className="block text-sm font-medium text-neutral-800">
          Brand name
          <input
            ref={nameRef}
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={40}
            placeholder="e.g. Atelier Nord"
            className="mt-1.5 w-full min-h-[48px] px-3 rounded-md border border-neutral-300 text-base text-neutral-900 bg-surface focus:border-neutral-900"
          />
        </label>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-neutral-800">
            Mood <span className="font-normal text-neutral-500">(pick up to two)</span>
          </legend>
          <div className="flex flex-wrap gap-2">
            {MOODS.map((m) => {
              const on = moods.includes(m.id);
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => toggle(m.id)}
                  aria-pressed={on}
                  title={m.hint}
                  className={`t-press min-h-[48px] px-4 rounded-pill border text-sm font-medium transition-colors ${on ? 'border-neutral-900 bg-neutral-900 text-neutral-50' : 'border-neutral-300 bg-surface text-neutral-800 hover:bg-neutral-50'}`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>
        </fieldset>

        <div className="rounded-md border border-neutral-200 bg-surface-subtle p-3 space-y-2" aria-live="polite">
          <div className="flex items-center gap-1.5" aria-hidden="true">
            {[c.ink, c.primary, c.accent, c.surface].map((col) => (
              <span key={col} className="w-7 h-7 rounded-md border border-neutral-300" style={{ background: col }} />
            ))}
          </div>
          <p className="text-xs text-neutral-700">
            <strong className="font-semibold">{plan.name}</strong> gets the <strong className="font-semibold">{plan.preset.label}</strong> typeface, the <strong className="font-semibold">{plan.paletteLabel}</strong> palette and the{' '}
            <strong className="font-semibold">{plan.templateLabel}</strong> mark. Everything stays editable.
          </p>
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
          <button type="button" onClick={onClose} className="t-press min-h-[48px] px-4 rounded-md border border-neutral-300 bg-surface text-sm font-medium text-neutral-800 hover:bg-neutral-50">
            Not now
          </button>
          <button type="submit" disabled={!name.trim()} className="t-press min-h-[48px] px-5 rounded-md bg-neutral-900 text-neutral-50 text-sm font-semibold hover:bg-neutral-800 disabled:opacity-45 disabled:pointer-events-none">
            Create my brand
          </button>
        </div>
      </form>
    </div>
  );
}
