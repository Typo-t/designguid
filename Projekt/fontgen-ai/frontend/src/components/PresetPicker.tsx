import { useMemo } from 'react';
import { DEFAULT_PARAMS, FontParams, PRESETS, Preset, sanitizeParams } from '../lib/engine/params';
import { textPath } from '../lib/preview';
import { CheckIcon } from './Icons';

interface PresetPickerProps {
  current: FontParams;
  onPick: (preset: Preset) => void;
}

const resolve = (p: Preset) => sanitizeParams({ ...DEFAULT_PARAMS, ...p.params });

export function PresetPicker({ current, onPick }: PresetPickerProps) {
  const cards = useMemo(
    () => PRESETS.map((preset) => {
      try {
        return { preset, shape: textPath(resolve(preset), 'Aa', 46) };
      } catch {
        return { preset, shape: null };
      }
    }),
    []
  );
  const currentKey = JSON.stringify(current);

  return (
    <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-3 xl:grid-cols-5 gap-2">
      {cards.map(({ preset, shape }) => {
        const active = JSON.stringify(resolve(preset)) === currentKey;
        return (
          <button
            key={preset.id}
            type="button"
            onClick={() => onPick(preset)}
            aria-pressed={active}
            className={`relative flex flex-col items-center justify-between gap-1.5 rounded-md border px-2 pt-3 pb-2 min-h-[84px] t-press t-hover-lift ${
              active
                ? 'border-primary-600 bg-primary-50/70 ring-1 ring-primary-600'
                : 'border-neutral-200 bg-surface hover:border-neutral-300 hover:bg-surface-subtle'
            }`}
          >
            {active && (
              <span
                className="absolute top-1.5 right-1.5 inline-flex items-center justify-center w-4 h-4 rounded-pill bg-primary-600 text-white"
                aria-hidden="true"
              >
                <CheckIcon className="w-3 h-3" />
              </span>
            )}
            {shape && (
              <svg viewBox={`0 0 ${shape.width} ${shape.height}`} className="h-10 w-auto max-w-full" role="img" aria-hidden="true">
                <path d={shape.d} fill="currentColor" className="text-neutral-900" />
              </svg>
            )}
            <span className={`text-xs leading-tight text-center font-medium ${active ? 'text-primary-700' : 'text-neutral-600'}`}>
              {preset.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
