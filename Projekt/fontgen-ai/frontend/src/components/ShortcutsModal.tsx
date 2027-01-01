import { useEffect, useId, useRef } from 'react';
import { CloseIcon } from './Icons';

export interface ShortcutsModalProps {
  onClose: () => void;
}

interface ShortcutItem {
  keys: string[][];
  label: string;
}

interface ShortcutGroup {
  title: string;
  items: ShortcutItem[];
}

const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    title: 'Navigation & Global',
    items: [
      { keys: [['1', '–', '5']], label: 'Switch tabs' },
      { keys: [['?']], label: 'Toggle shortcuts' },
      { keys: [['Esc']], label: 'Close dialog / drawer / camera' },
      { keys: [['Ctrl/Cmd', 'S']], label: 'Quick save in active studio' },
      { keys: [['Ctrl/Cmd', 'Z'], ['Ctrl/Cmd', 'Shift', 'Z']], label: 'Undo / Redo' },
    ],
  },
  {
    title: 'Knowledge Map',
    items: [
      { keys: [['/']], label: 'Focus search' },
      { keys: [['Ctrl/Cmd', 'K']], label: 'Ask AI' },
    ],
  },
  {
    title: 'Logo Studio',
    items: [
      { keys: [['V']], label: 'Select' },
      { keys: [['C']], label: 'Circle' },
      { keys: [['R']], label: 'Squircle' },
      { keys: [['P']], label: 'Polygon' },
      { keys: [['L']], label: 'Grid Path' },
      { keys: [['G']], label: 'Guide circle (construction)' },
      { keys: [['H']], label: 'Guide line (construction)' },
      { keys: [['F']], label: 'Fill pen (fills regions between guides)' },
      { keys: [['Shift']], label: '1:1 lock' },
      { keys: [['Shift', 'Click']], label: 'Multi-select layers' },
      { keys: [['Alt']], label: 'Free drag (no snap)' },
      { keys: [['Delete']], label: 'Remove selected layer' },
      { keys: [['Ctrl/Cmd', 'A']], label: 'Select all layers' },
      { keys: [['Ctrl/Cmd', 'G'], ['Ctrl/Cmd', 'Shift', 'G']], label: 'Group / Ungroup' },
      { keys: [['Ctrl/Cmd', 'C'], ['Ctrl/Cmd', 'X'], ['Ctrl/Cmd', 'V']], label: 'Copy / Cut / Paste layer' },
      { keys: [['Ctrl/Cmd', 'D']], label: 'Duplicate layer' },
      { keys: [['Ctrl/Cmd', 'V']], label: 'Paste trace image' },
    ],
  },
  {
    title: 'Glyph Editor',
    items: [
      { keys: [['Arrow keys']], label: 'Nudge node' },
      { keys: [['Shift']], label: '45° lock' },
      { keys: [['Alt']], label: 'Break smooth handle' },
      { keys: [['Double-click']], label: 'Align axis' },
    ],
  },
];

function KeyChord({ chord }: { chord: string[] }) {
  return (
    <span className="inline-flex items-center gap-1">
      {chord.map((token, idx) => {
        if (token === '–') {
          return (
            <span key={idx} className="text-xs text-neutral-500 px-0.5">
              –
            </span>
          );
        }
        return (
          <span key={idx} className="inline-flex items-center gap-1">
            {idx > 0 && chord[idx - 1] !== '–' && (
              <span className="text-[11px] text-neutral-400">+</span>
            )}
            <kbd className="bg-neutral-100 border border-neutral-300 rounded px-1.5 py-0.5 font-mono text-xs text-neutral-800 leading-none">
              {token}
            </kbd>
          </span>
        );
      })}
    </span>
  );
}

export function ShortcutsModal({ onClose }: ShortcutsModalProps) {
  const titleId = useId();
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeBtnRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-900/50 backdrop-blur-[2px] p-4 t-backdrop"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="bg-surface border border-neutral-200 rounded-lg shadow-elevation-3 max-w-xl w-full max-h-[85svh] flex flex-col overflow-hidden t-modal"
      >
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-neutral-200 bg-neutral-50/70">
          <div>
            <h2 id={titleId} className="font-display text-lg font-bold text-neutral-900 leading-tight">
              Keyboard Shortcuts
            </h2>
            <p className="text-xs text-neutral-600 mt-0.5">
              Press <kbd className="bg-neutral-100 border border-neutral-300 rounded px-1.5 py-0.5 font-mono text-xs text-neutral-800">?</kbd> anytime to toggle this reference
            </p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close shortcuts"
            className="shrink-0 min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-md text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100 transition-colors t-press"
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-6">
          {SHORTCUT_GROUPS.map(group => (
            <section key={group.title} className="space-y-2.5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-500 border-b border-neutral-200 pb-1.5">
                {group.title}
              </h3>
              <dl className="space-y-2">
                {group.items.map(item => (
                  <div
                    key={item.label}
                    className="flex items-center justify-between gap-3 text-sm"
                  >
                    <dt className="text-neutral-700">{item.label}</dt>
                    <dd className="shrink-0 flex flex-wrap items-center justify-end gap-1.5">
                      {item.keys.map((chord, idx) => (
                        <span key={idx} className="inline-flex items-center gap-1.5">
                          {idx > 0 && <span className="text-xs text-neutral-400">/</span>}
                          <KeyChord chord={chord} />
                        </span>
                      ))}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>

        <div className="px-6 py-3 border-t border-neutral-200 bg-neutral-50/70 flex items-center justify-end">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-4 py-1.5 rounded-md text-sm font-medium bg-surface hover:bg-neutral-50 text-neutral-800 border border-neutral-300 transition-colors t-press"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
