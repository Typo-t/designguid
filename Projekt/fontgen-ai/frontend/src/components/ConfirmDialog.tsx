import { useEffect, useId, useRef } from 'react';
import { AlertIcon, CloseIcon, SaveIcon } from './Icons';

export interface ConfirmDialogProps {
  title: string;
  description: string;
  saveLabel?: string;
  onSaveAndContinue?: () => void;
  discardLabel?: string;
  onDiscard: () => void;
  cancelLabel?: string;
  onCancel: () => void;
}

export function ConfirmDialog({
  title,
  description,
  saveLabel = 'Save & continue',
  onSaveAndContinue,
  discardLabel = 'Discard changes',
  onDiscard,
  cancelLabel = 'Cancel',
  onCancel,
}: ConfirmDialogProps) {
  const titleId = useId();
  const descId = useId();
  const initialFocusRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    initialFocusRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onCancel]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-900/50 backdrop-blur-[2px] p-4 t-backdrop"
      onClick={e => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        className="bg-surface border border-neutral-200 rounded-lg shadow-elevation-3 max-w-md w-full p-6 t-modal"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="shrink-0 mt-0.5 w-9 h-9 rounded-md bg-primary-50 border border-primary-200 text-primary-700 flex items-center justify-center">
              <AlertIcon className="w-5 h-5" />
            </div>
            <div>
              <h2 id={titleId} className="font-display text-lg font-bold text-neutral-900 leading-tight">
                {title}
              </h2>
              <p id={descId} className="text-sm text-neutral-600 leading-relaxed mt-1.5">
                {description}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onCancel}
            aria-label="Close dialog"
            className="shrink-0 -mt-1 -mr-1 p-2 rounded-md text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100 transition-colors t-press"
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-6 flex flex-col gap-2.5">
          {onSaveAndContinue && (
            <button
              ref={initialFocusRef}
              type="button"
              onClick={onSaveAndContinue}
              className="w-full min-h-[48px] px-4 py-2.5 rounded-md text-sm font-semibold bg-primary-600 hover:bg-primary-700 text-white transition-colors inline-flex items-center justify-center gap-2 t-press"
            >
              <SaveIcon className="w-4 h-4" />
              <span>{saveLabel}</span>
            </button>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              ref={onSaveAndContinue ? undefined : initialFocusRef}
              type="button"
              onClick={onCancel}
              className="w-full min-h-[48px] px-4 py-2.5 rounded-md text-sm font-medium bg-surface hover:bg-neutral-50 text-neutral-800 border border-neutral-300 transition-colors inline-flex items-center justify-center t-press"
            >
              {cancelLabel}
            </button>

            <button
              type="button"
              onClick={onDiscard}
              className="w-full min-h-[48px] px-4 py-2.5 rounded-md text-sm font-medium bg-red-50 hover:bg-red-100 text-red-800 border border-red-200 transition-colors inline-flex items-center justify-center t-press"
            >
              {discardLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
