import { useEffect, useState } from 'react';
import { FontParams } from '../lib/engine/params';
import { LICENSE, MAX_URL_LENGTH, Submission, cleanText, submissionJson, submissionUrl } from '../lib/library';
import { AlertIcon, CheckIcon, CloseIcon, CopyIcon, ShareIcon } from './Icons';

const ALIAS_KEY = 'fontgen_alias';

interface SaveDialogProps {
  params: FontParams;
  familyName: string;
  onClose: () => void;
}

export function SaveDialog({ params, familyName, onClose }: SaveDialogProps) {
  const [name, setName] = useState(familyName);
  const [author, setAuthor] = useState(() => {
    try {
      return localStorage.getItem(ALIAS_KEY) ?? '';
    } catch {
      return '';
    }
  });
  const [description, setDescription] = useState('');
  const [consent, setConsent] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [shakeCount, setShakeCount] = useState(0);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const cleanName = cleanText(name, 40);
  const consentOk = cleanName.length >= 2 && consent;

  const submission: Submission = {
    name: cleanName,
    author: cleanText(author, 40),
    description: cleanText(description, 200),
    license: LICENSE,
    consent: true,
    params
  };

  const url = submissionUrl(submission);
  const tooLong = url.length > MAX_URL_LENGTH;
  const data = tooLong ? submissionJson(submission) : '';
  const valid = consentOk;

  const copyData = () => {
    navigator.clipboard?.writeText(data).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }).catch(() => undefined);
  };

  return (
    <div
      className="t-backdrop fixed inset-0 bg-neutral-900/50 backdrop-blur-sm flex items-start sm:items-center justify-center p-3 sm:p-4 z-50 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Save to public library"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="t-modal bg-surface border border-neutral-200 rounded-lg shadow-elevation-3 max-w-md w-full my-auto">
        <div className="px-6 pt-5 pb-4 border-b border-neutral-200 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-xl font-bold text-neutral-900 leading-tight">Save to public library</h2>
            <p className="text-sm text-neutral-600 mt-1">Name your font and share it free for everyone under CC0.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="t-press min-w-[48px] min-h-[48px] -mr-2 -mt-2 shrink-0 inline-flex items-center justify-center rounded-md text-neutral-600 hover:text-neutral-900 hover:bg-neutral-100 transition-colors"
          >
            <CloseIcon className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <label className="block">
            <span className="block text-sm font-medium text-neutral-800 mb-1.5">Font name</span>
            <input
              value={name}
              maxLength={40}
              onChange={(e) => {
                setName(e.target.value);
                setValidationError(null);
              }}
              placeholder="e.g. Soft Candy"
              className="w-full min-h-[48px] px-3.5 border border-neutral-300 rounded-md bg-surface text-neutral-900 placeholder:text-neutral-500 text-sm"
            />
          </label>

          <label className="block">
            <span className="block text-sm font-medium text-neutral-800 mb-1.5">Your alias</span>
            <input
              value={author}
              maxLength={40}
              onChange={(e) => setAuthor(e.target.value)}
              placeholder="Anonymous"
              className="w-full min-h-[48px] px-3.5 border border-neutral-300 rounded-md bg-surface text-neutral-900 placeholder:text-neutral-500 text-sm"
            />
            <span className="block text-xs text-neutral-500 mt-1">Shown as “by …” in the library and saved for next time.</span>
          </label>

          <label className="block">
            <span className="block text-sm font-medium text-neutral-800 mb-1.5">
              Short description <span className="font-normal text-neutral-500">(optional)</span>
            </span>
            <textarea
              value={description}
              maxLength={200}
              rows={2}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full min-h-[48px] px-3.5 py-2.5 border border-neutral-300 rounded-md bg-surface text-neutral-900 placeholder:text-neutral-500 text-sm"
            />
          </label>

          <div className="bg-surface-subtle border border-neutral-200 rounded-md p-3 text-xs text-neutral-600 space-y-1">
            <p className="font-semibold text-neutral-800">Published via GitHub Issue</p>
            <p>Requires a GitHub login. Includes only your font name, alias, description, and design parameters.</p>
          </div>

          <label className="flex items-start gap-3 min-h-[48px] py-1 cursor-pointer">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => {
                setConsent(e.target.checked);
                setValidationError(null);
              }}
              className="mt-0.5 w-5 h-5 accent-primary-600 shrink-0"
            />
            <span className="text-sm text-neutral-700 flex-1 leading-snug">
              I release this font under{' '}
              <a
                className="underline font-medium text-neutral-900 hover:text-primary-700"
                href="https://creativecommons.org/publicdomain/zero/1.0/"
                target="_blank"
                rel="noopener noreferrer"
              >
                CC0 1.0
              </a>{' '}
              (public domain, free for commercial use).
            </span>
          </label>

          {tooLong && (
            <div className="text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-md p-3 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs leading-relaxed">
                  Too many hand-edited letters for a link. Copy the font data below and paste it (Ctrl/Cmd + V) on GitHub.
                </p>
                <button
                  type="button"
                  onClick={copyData}
                  className="t-press shrink-0 inline-flex items-center gap-1.5 px-3 min-h-[48px] rounded-md text-xs font-medium bg-surface hover:bg-neutral-50 text-neutral-800 border border-amber-300 transition-colors"
                >
                  {copied ? (
                    <>
                      <CheckIcon className="w-4 h-4 text-emerald-700 t-success-check" />
                      <span className="text-emerald-800">Copied</span>
                    </>
                  ) : (
                    <>
                      <CopyIcon className="w-4 h-4" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
              <textarea
                readOnly
                value={data}
                rows={3}
                onFocus={(e) => e.currentTarget.select()}
                aria-label="Font data to paste"
                className="w-full px-2.5 py-2 border border-amber-300 rounded-md font-mono text-[11px] bg-surface text-neutral-900"
              />
            </div>
          )}

          {validationError && (
            <div
              key={shakeCount}
              className="t-shake flex items-start gap-2.5 text-sm text-red-800 bg-red-50 border border-red-200 rounded-md p-3"
              role="alert"
            >
              <AlertIcon className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
              <span>{validationError}</span>
            </div>
          )}

          <a
            href={valid ? (tooLong ? submissionUrl(submission, false) : url) : '#'}
            target={valid ? '_blank' : undefined}
            rel={valid ? 'noopener noreferrer' : undefined}
            aria-disabled={!valid}
            onClick={(e) => {
              if (!valid) {
                e.preventDefault();
                setValidationError(
                  cleanName.length < 2
                    ? 'Enter a font name (at least 2 characters).'
                    : 'Confirm the CC0 1.0 public domain release to continue.'
                );
                setShakeCount((n) => n + 1);
                return;
              }
              if (tooLong) copyData();
              try {
                localStorage.setItem(ALIAS_KEY, cleanText(author, 40));
              } catch {
                /* storage unavailable */
              }
              if (!tooLong) setTimeout(onClose, 300);
            }}
            className={`t-press w-full min-h-[48px] px-4 rounded-md text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors ${
              valid
                ? 'bg-primary-600 hover:bg-primary-700 text-white'
                : 'bg-neutral-200 text-neutral-500 cursor-not-allowed'
            }`}
          >
            {tooLong ? (
              copied ? (
                <>
                  <CheckIcon className="w-4 h-4 t-success-check" />
                  <span>Copied — continue on GitHub</span>
                </>
              ) : (
                <>
                  <CopyIcon className="w-4 h-4" />
                  <span>Copy data and continue on GitHub</span>
                </>
              )
            ) : (
              <>
                <ShareIcon className="w-4 h-4" />
                <span>Continue on GitHub</span>
              </>
            )}
          </a>
        </div>
      </div>
    </div>
  );
}
