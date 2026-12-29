import { useEffect, useState } from 'react';
import { isValidApiKey, detectProvider, API_PROVIDERS, ApiProvider } from '../services/api';
import { DEFAULT_MODELS } from '../lib/llm';
import { Disclosure } from './Disclosure';
import { AlertIcon, CloseIcon, EyeIcon, EyeOffIcon } from './Icons';

export interface ApiKeySubmit {
  apiKey: string;
  provider: ApiProvider;
  model: string;
  remember: boolean;
}

interface ApiKeyInputProps {
  onSubmit: (value: ApiKeySubmit) => void;
  onClose: () => void;
}

export function ApiKeyInput({ onSubmit, onClose }: ApiKeyInputProps) {
  const [apiKey, setApiKey] = useState('');
  const [provider, setProvider] = useState<ApiProvider>('gemini');
  const [model, setModel] = useState('');
  const [remember, setRemember] = useState(true);
  const [showKey, setShowKey] = useState(false);
  const [error, setError] = useState('');
  const [errorShake, setErrorShake] = useState(0);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidApiKey(apiKey, provider)) {
      setError(`That does not look like a valid ${API_PROVIDERS[provider].label} key (${API_PROVIDERS[provider].placeholder}).`);
      setErrorShake((n) => n + 1);
      return;
    }
    onSubmit({ apiKey: apiKey.trim(), provider, model: model.trim(), remember });
  };

  return (
    <div
      className="t-backdrop fixed inset-0 bg-neutral-900/50 backdrop-blur-sm flex items-start sm:items-center justify-center p-3 sm:p-4 z-50 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Connect your AI key"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="t-modal bg-surface border border-neutral-200 rounded-lg shadow-elevation-3 max-w-md w-full my-auto">
        <div className="px-6 pt-5 pb-4 border-b border-neutral-200 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-xl font-bold text-neutral-900 leading-tight">Connect your AI</h2>
            <p className="text-sm text-neutral-600 mt-1">
              Paste your API key to ask the Knowledge Map and design fonts with AI. It stays in this browser and goes directly to your provider.
            </p>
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

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <label className="block">
            <span className="block text-sm font-medium text-neutral-800 mb-1.5">API key</span>
            <div className="relative flex items-center">
              <input
                type={showKey ? 'text' : 'password'}
                value={apiKey}
                autoComplete="off"
                autoFocus
                onChange={(e) => {
                  setApiKey(e.target.value);
                  setError('');
                  const detected = detectProvider(e.target.value);
                  if (detected) setProvider(detected);
                }}
                placeholder="Paste your key here"
                className="w-full min-h-[48px] pl-3.5 pr-24 border border-neutral-300 rounded-md bg-surface text-neutral-900 placeholder:text-neutral-500 text-sm"
              />
              <button
                type="button"
                onClick={() => setShowKey((prev) => !prev)}
                aria-label={showKey ? 'Hide API key' : 'Show API key'}
                aria-pressed={showKey}
                className="t-press absolute right-0 top-0 bottom-0 min-h-[48px] px-3 inline-flex items-center gap-1.5 text-neutral-600 hover:text-neutral-900 text-xs font-medium rounded-r-md transition-colors"
              >
                <span key={showKey ? 'hide' : 'show'} className="t-icon-swap inline-flex items-center gap-1.5">
                  {showKey ? <EyeOffIcon className="w-4 h-4 shrink-0" /> : <EyeIcon className="w-4 h-4 shrink-0" />}
                  <span>{showKey ? 'Hide' : 'Show'}</span>
                </span>
              </button>
            </div>
            <span className="block text-xs text-neutral-500 mt-1.5">
              Detected provider: <span className="font-medium text-neutral-800">{API_PROVIDERS[provider].label}</span>
            </span>
          </label>

          <label className="flex items-center gap-3 min-h-[48px] text-sm text-neutral-700 cursor-pointer">
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
              className="w-5 h-5 accent-primary-600 shrink-0"
            />
            <span>Remember the key on this device</span>
          </label>

          <Disclosure title="Other provider or model" titleClassName="text-neutral-700">
            <div className="space-y-3">
              <select
                value={provider}
                onChange={(e) => setProvider(e.target.value as ApiProvider)}
                aria-label="Provider"
                className="w-full min-h-[48px] px-3 border border-neutral-300 rounded-md bg-surface text-neutral-900 text-sm"
              >
                {(Object.keys(API_PROVIDERS) as ApiProvider[]).map((p) => (
                  <option key={p} value={p}>{API_PROVIDERS[p].label}</option>
                ))}
              </select>
              <input
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder={DEFAULT_MODELS[provider]}
                aria-label="Model"
                autoComplete="off"
                className="w-full min-h-[48px] px-3 border border-neutral-300 rounded-md bg-surface text-neutral-900 placeholder:text-neutral-500 text-sm"
              />
            </div>
          </Disclosure>

          <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-md p-3 leading-relaxed">
            Use a key with a spending limit. Browser extensions or shared profiles could read a saved key.
          </p>

          {error && (
            <div
              key={errorShake}
              className="t-shake flex items-start gap-2.5 text-sm text-red-800 bg-red-50 border border-red-200 rounded-md p-3"
              role="alert"
            >
              <AlertIcon className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            className="t-press w-full min-h-[48px] px-4 rounded-md text-sm font-medium bg-primary-600 hover:bg-primary-700 text-white transition-colors"
          >
            Save and continue
          </button>
        </form>
      </div>
    </div>
  );
}
