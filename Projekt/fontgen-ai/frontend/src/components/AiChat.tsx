import { useEffect, useRef } from 'react';
import { AlertIcon, SendIcon, UndoIcon } from './Icons';

export interface ChatEntry {
  id: number;
  role: 'user' | 'assistant';
  text: string;
  /** what the assistant changed */
  changes?: string[];
  undone?: boolean;
}

interface AiChatProps {
  entries: ChatEntry[];
  draft: string;
  onDraft: (value: string) => void;
  onSend: () => void;
  busy: boolean;
  hasKey: boolean;
  providerLabel: string;
  error: string | null;
  /** id of the entry whose change can be undone (the latest one) */
  undoId: number | null;
  onUndo: (id: number) => void;
}

const EXAMPLES = ['Friendly rounded font for a bakery', 'Make the lowercase letters taller', 'Make the G squarer'];

export function AiChat({ entries, draft, onDraft, onSend, busy, hasKey, providerLabel, error, undoId, onUndo }: AiChatProps) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: 'nearest' });
  }, [entries.length, busy]);

  const submit = () => {
    if (draft.trim() && !busy) onSend();
  };

  return (
    <div className="space-y-3">
      <div role="log" aria-live="polite" aria-label="Conversation with the AI" className="max-h-80 overflow-y-auto space-y-2.5 pr-1">
        {entries.length === 0 && (
          <div className="space-y-2.5">
            <p className="text-sm text-neutral-600">
              Try a starting prompt, or ask for tweaks to any style or letter:
            </p>
            <div className="flex flex-wrap gap-2">
              {EXAMPLES.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => onDraft(ex)}
                  className="px-3.5 py-2 min-h-[44px] text-xs font-medium rounded-pill bg-surface border border-neutral-200 hover:border-primary-200 hover:bg-primary-50 hover:text-primary-700 text-neutral-700 t-press"
                >
                  {ex}
                </button>
              ))}
            </div>
          </div>
        )}

        {entries.map((e) => (
          <div key={e.id} className={`flex t-panel-reveal ${e.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div
              className={`max-w-[88%] rounded-lg px-3.5 py-2.5 text-sm whitespace-pre-wrap break-words ${
                e.role === 'user'
                  ? 'bg-neutral-900 text-neutral-50 rounded-br-sm'
                  : 'bg-surface-subtle border border-neutral-200 text-neutral-800 rounded-bl-sm'
              }`}
            >
              {e.text}
              {e.role === 'assistant' && e.changes && e.changes.length > 0 && (
                <div className="mt-2 pt-2 border-t border-neutral-200 text-xs text-neutral-600">
                  <div>
                    <span className="font-medium text-neutral-800">{e.undone ? 'Undone: ' : 'Changed: '}</span>
                    {e.changes.join(' · ')}
                  </div>
                  {!e.undone && undoId === e.id && (
                    <button
                      type="button"
                      onClick={() => onUndo(e.id)}
                      className="mt-2 inline-flex items-center gap-1.5 min-h-[48px] px-3 rounded-md bg-surface hover:bg-neutral-50 border border-neutral-300 text-xs font-medium text-neutral-800 t-press"
                    >
                      <UndoIcon className="w-3.5 h-3.5 shrink-0" />
                      <span>Undo change</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        ))}

        {busy && (
          <div className="flex justify-start t-panel-reveal">
            <div className="rounded-lg rounded-bl-sm bg-surface-subtle border border-neutral-200 px-3.5 py-2.5 text-sm text-neutral-600 flex items-center gap-2.5">
              <span className="spinner shrink-0" aria-hidden="true" />
              <span>{providerLabel} is thinking…</span>
            </div>
          </div>
        )}
        <div ref={end} />
      </div>

      {error && (
        <div className="flex items-start gap-2 text-sm text-red-700 bg-red-50 border border-red-200 rounded-md p-3 t-shake" role="alert">
          <AlertIcon className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="flex items-end gap-2"
      >
        <textarea
          value={draft}
          onChange={(e) => onDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
          rows={2}
          maxLength={600}
          disabled={busy}
          aria-label="Message to the AI"
          placeholder={entries.length ? 'Ask for a change…' : 'Describe the font you want…'}
          className="flex-1 min-w-0 px-3 py-2.5 bg-surface text-neutral-900 placeholder:text-neutral-500 border border-neutral-300 rounded-md resize-none focus:border-primary-600 outline-none transition-colors"
        />
        <button
          type="submit"
          disabled={!draft.trim() || busy}
          className="shrink-0 inline-flex items-center justify-center gap-1.5 min-h-[48px] px-4 bg-primary-600 hover:bg-primary-700 disabled:bg-neutral-200 disabled:text-neutral-500 disabled:cursor-not-allowed text-white text-sm font-medium rounded-md t-press"
        >
          <SendIcon className="w-4 h-4 shrink-0" />
          <span>Send</span>
        </button>
      </form>
      {!hasKey && <p className="text-xs text-neutral-500">You will be asked for your own API key. It stays in your browser.</p>}
    </div>
  );
}
