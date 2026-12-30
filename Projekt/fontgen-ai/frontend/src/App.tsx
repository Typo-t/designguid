import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ApiKeyInput, ApiKeySubmit } from './components/ApiKeyInput';
import { PreviewCard } from './components/PreviewCard';
import { ActionsBar } from './components/ActionsBar';
import { PresetPicker } from './components/PresetPicker';
import { AiChat, ChatEntry } from './components/AiChat';
import { TuneControls } from './components/TuneControls';
import { GlyphEditor } from './components/GlyphEditor';
import { Disclosure } from './components/Disclosure';
import { SaveDialog } from './components/SaveDialog';
import { LibraryView } from './components/LibraryView';
import { KnowledgeMapView } from './components/KnowledgeMapView';
import { LogoStudioView } from './components/LogoStudioView';
import { BrandKitView } from './components/BrandKitView';
import { CameraControl } from './components/CameraControl';
import { PasswordGate } from './components/PasswordGate';
import { ConfirmDialog, ConfirmDialogProps } from './components/ConfirmDialog';
import { ShortcutsModal } from './components/ShortcutsModal';
import {
  AlertIcon,
  ArrowLeftIcon,
  BrandKitIcon,
  CameraIcon,
  CameraOffIcon,
  LibraryIcon,
  LockIcon,
  LogoStudioIcon,
  MindmapIcon,
  RedoIcon,
  TypeStudioIcon,
  UndoIcon,
} from './components/Icons';
import { ApiProvider, API_PROVIDERS, GlyphInfo, QAStatus, downloadFont } from './services/api';
import { DEFAULT_MODELS } from './lib/llm';
import { DEFAULT_PARAMS, FontParams, Preset } from './lib/engine/params';
import { renderFont } from './lib/generate';
import { chatTurn } from './lib/chat';
import { STYLE_LABEL, StyleKey } from './lib/engine/variants';
import { buildFamilyZip, fileSlug, styleFileName } from './lib/family';
import { LibraryEntry } from './lib/library';
import { LOGO_TEMPLATES, LogoDoc } from './lib/logoEngine';
import { SavedBrandKit, saveLogoToLibrary } from './lib/brandStore';
import {
  isEditableTarget,
  loadFontDraft,
  loadLogoDraft,
  saveFontDraft,
  saveLogoDraft,
} from './lib/draftCache';

const KEY_STORE = 'fontgen_api_key';
const TYPE_STORE = 'fontgen_api_type';
const MODEL_STORE = 'fontgen_api_model';

type View = 'knowledge' | 'studio' | 'logo' | 'brand' | 'library';

function getViewFromHash(): View {
  if (typeof window === 'undefined') return 'knowledge';
  const hash = window.location.hash.replace(/^#/, '').toLowerCase();
  if (hash === 'studio') return 'studio';
  if (hash === 'logo') return 'logo';
  if (hash === 'brand') return 'brand';
  if (hash === 'library') return 'library';
  return 'knowledge';
}

interface RenderState {
  fontUrl: string;
  paramsUrl: string;
  glyphs: GlyphInfo[];
  qaStatus: QAStatus;
}

function Step({ n, title, hint, children }: { n: number; title: string; hint?: string; children: ReactNode }) {
  return (
    <section
      className="bg-surface rounded-lg border border-neutral-200 shadow-elevation-1 p-5 space-y-4"
      aria-label={title}
    >
      <div className="flex items-start gap-3">
        <span
          className="shrink-0 w-7 h-7 rounded-full bg-neutral-900 text-neutral-50 text-xs font-bold flex items-center justify-center tracking-tight"
          aria-hidden="true"
        >
          {n}
        </span>
        <div className="min-w-0">
          <h2 className="text-base font-bold text-neutral-900 leading-tight tracking-tight">{title}</h2>
          {hint && <p className="text-xs text-neutral-500 mt-0.5 leading-snug">{hint}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}

export function App() {
  return <PasswordGate>{(onLock) => <WorkspaceApp onLock={onLock} />}</PasswordGate>;
}

function WorkspaceApp({ onLock }: { onLock: () => void }) {
  const initialFontDraft = useRef<ReturnType<typeof loadFontDraft> | undefined>(undefined);
  if (initialFontDraft.current === undefined) {
    initialFontDraft.current = loadFontDraft();
  }
  const initialLogoDraft = useRef<ReturnType<typeof loadLogoDraft> | undefined>(undefined);
  if (initialLogoDraft.current === undefined) {
    initialLogoDraft.current = loadLogoDraft();
  }

  const [view, setView] = useState<View>(getViewFromHash);
  const [saving, setSaving] = useState(false);

  const [logoDoc, setLogoDoc] = useState<LogoDoc>(
    () =>
      initialLogoDraft.current?.doc ??
      (JSON.parse(JSON.stringify(LOGO_TEMPLATES[0].doc)) as LogoDoc)
  );
  const [logoSavedId, setLogoSavedId] = useState<string | null>(
    () => initialLogoDraft.current?.savedId ?? null
  );
  const [logoDocKey, setLogoDocKey] = useState(0);
  const [logoDirty, setLogoDirty] = useState(false);
  const [activeBrandKit, setActiveBrandKit] = useState<SavedBrandKit | null>(null);
  const [brandKitKey, setBrandKitKey] = useState(0);
  const [brandDirty, setBrandDirty] = useState(false);
  const [libraryRefreshTick, setLibraryRefreshTick] = useState(0);
  const [cameraActive, setCameraActive] = useState(false);
  const [returnToBrandKit, setReturnToBrandKit] = useState<'logo' | 'studio' | null>(null);
  const [confirmReq, setConfirmReq] = useState<Omit<ConfirmDialogProps, 'onCancel'> | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  const switchView = useCallback((next: View) => {
    setView(next);
    if (typeof window !== 'undefined' && window.location.hash !== `#${next}`) {
      window.history.replaceState(null, '', `#${next}`);
    }
  }, []);

  useEffect(() => {
    const onHashChange = () => setView(getViewFromHash());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);
  const [keyDialog, setKeyDialog] = useState(false);
  const [pendingText, setPendingText] = useState<string | null>(null);

  const [apiKey, setApiKey] = useState<string | null>(null);
  const [apiType, setApiType] = useState<ApiProvider>('gemini');
  const [model, setModel] = useState('');
  const [draft, setDraft] = useState('');
  const [chat, setChat] = useState<ChatEntry[]>([]);
  const [chatUndo, setChatUndo] = useState<Record<number, { params: FontParams; name: string }>>({});
  const nextId = useRef(1);

  const [params, setParams] = useState<FontParams>(
    () => initialFontDraft.current?.params ?? DEFAULT_PARAMS
  );
  const [familyName, setFamilyName] = useState<string>(
    () => initialFontDraft.current?.familyName ?? 'Sans'
  );
  const [style, setStyle] = useState<StyleKey>(
    () => initialFontDraft.current?.style ?? 'regular'
  );
  const [fontPast, setFontPast] = useState<{ params: FontParams; familyName: string }[]>([]);
  const [fontFuture, setFontFuture] = useState<{ params: FontParams; familyName: string }[]>([]);
  const [fontDirty, setFontDirty] = useState(false);
  const [rendered, setRendered] = useState<RenderState | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [zipBusy, setZipBusy] = useState(false);
  const urls = useRef<string[]>([]);

  const updateFont = useCallback(
    (nextParams: FontParams, nextName?: string) => {
      setFontPast((prev) => [...prev.slice(-49), { params, familyName }]);
      setFontFuture([]);
      setParams(nextParams);
      if (nextName !== undefined) setFamilyName(nextName);
      setFontDirty(true);
    },
    [params, familyName]
  );

  const undoFont = useCallback(() => {
    if (fontPast.length === 0) return;
    const prevSnap = fontPast[fontPast.length - 1];
    setFontPast(fontPast.slice(0, -1));
    setFontFuture([{ params, familyName }, ...fontFuture.slice(0, 49)]);
    setParams(prevSnap.params);
    setFamilyName(prevSnap.familyName);
    setFontDirty(true);
  }, [fontPast, fontFuture, params, familyName]);

  const redoFont = useCallback(() => {
    if (fontFuture.length === 0) return;
    const [nextSnap, ...rest] = fontFuture;
    setFontFuture(rest);
    setFontPast([...fontPast.slice(-49), { params, familyName }]);
    setParams(nextSnap.params);
    setFamilyName(nextSnap.familyName);
    setFontDirty(true);
  }, [fontPast, fontFuture, params, familyName]);

  // Debounce-save Font draft to localStorage
  useEffect(() => {
    const timer = window.setTimeout(() => {
      saveFontDraft({ familyName, params, style });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [familyName, params, style]);

  // Debounce-save Logo draft to localStorage
  useEffect(() => {
    const timer = window.setTimeout(() => {
      saveLogoDraft({ doc: logoDoc, savedId: logoSavedId });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [logoDoc, logoSavedId]);

  // Global keyboard shortcuts (1-5 tabs, ? help, Studio Undo/Redo/Save)
  useEffect(() => {
    const TAB_KEYS: Record<string, View> = {
      '1': 'knowledge',
      '2': 'studio',
      '3': 'logo',
      '4': 'brand',
      '5': 'library',
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (confirmReq || keyDialog || saving) return;

      const editable = isEditableTarget(e.target);

      if (e.key === '?' && !editable && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
        return;
      }

      if (shortcutsOpen) return;

      if (!editable && !e.ctrlKey && !e.metaKey && !e.altKey && TAB_KEYS[e.key]) {
        e.preventDefault();
        switchView(TAB_KEYS[e.key]);
        return;
      }

      if (view === 'studio' && !editable && (e.ctrlKey || e.metaKey) && !e.altKey) {
        const lower = e.key.toLowerCase();
        if (lower === 's') {
          e.preventDefault();
          setSaving(true);
          return;
        }
        const insideGlyphEditor =
          e.target instanceof Element && Boolean(e.target.closest('[data-glyph-editor]'));
        if (!e.defaultPrevented && !insideGlyphEditor) {
          if (lower === 'z' && !e.shiftKey) {
            e.preventDefault();
            undoFont();
          } else if ((lower === 'z' && e.shiftKey) || lower === 'y') {
            e.preventDefault();
            redoFont();
          }
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmReq, keyDialog, saving, shortcutsOpen, view, switchView, undoFont, redoFont]);

  // Restore a saved key (localStorage if remembered, else sessionStorage)
  useEffect(() => {
    try {
      const store = localStorage.getItem(KEY_STORE) ? localStorage : sessionStorage;
      const stored = store.getItem(KEY_STORE);
      if (stored) {
        setApiKey(stored);
        setApiType((store.getItem(TYPE_STORE) as ApiProvider) || 'gemini');
        setModel(store.getItem(MODEL_STORE) || '');
      }
    } catch {
      /* storage unavailable (private mode) */
    }
  }, []);

  // Rebuild the font locally whenever the settings change (fast, free, no network)
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        const r = renderFont(params, familyName, style);
        const fontUrl = URL.createObjectURL(new Blob([r.buffer], { type: 'font/otf' }));
        const paramsUrl = URL.createObjectURL(new Blob([JSON.stringify({ familyName, params }, null, 2)], { type: 'application/json' }));
        const old = urls.current;
        urls.current = [fontUrl, paramsUrl];
        setRendered({
          fontUrl,
          paramsUrl,
          glyphs: r.glyphs,
          qaStatus: {
            passed: r.checks.every((c) => c.passed),
            checks: r.checks,
            issues: r.checks.filter((c) => !c.passed).map((c) => `${c.name}${c.message ? ': ' + c.message : ''}`)
          }
        });
        setRenderError(null);
        setTimeout(() => old.forEach((u) => URL.revokeObjectURL(u)), 2000);
      } catch (e) {
        setRenderError(e instanceof Error ? e.message : 'Could not build the font');
      }
    }, 80);
    return () => clearTimeout(timer);
  }, [params, familyName, style]);

  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const chatMutation = useMutation({
    mutationFn: async (v: { message: string; history: ChatEntry[]; params: FontParams; name: string }) => {
      if (!apiKey) throw new Error('No API key');
      return chatTurn({
        message: v.message,
        history: v.history.map(({ role, text }) => ({ role, text })),
        params: v.params,
        familyName: v.name,
        apiKey,
        provider: apiType,
        model
      });
    },
    onSuccess: (r, v) => {
      const id = nextId.current++;
      if (r.changes.length) {
        updateFont(r.params, r.familyName);
        setChatUndo((u) => ({ ...u, [id]: { params: v.params, name: v.name } }));
      }
      setChat((c) => [...c, { id, role: 'assistant', text: r.reply, changes: r.changes }]);
    }
  });

  const sendChat = (text: string) => {
    const message = text.trim();
    if (!message || chatMutation.isPending) return;
    if (!apiKey) {
      setPendingText(message);
      setKeyDialog(true);
      return;
    }
    chatMutation.reset();
    setChat((c) => [...c, { id: nextId.current++, role: 'user', text: message }]);
    setDraft('');
    chatMutation.mutate({ message, history: chat, params, name: familyName });
  };

  // Send the message that was waiting for the key
  useEffect(() => {
    if (pendingText && apiKey) {
      const t = pendingText;
      setPendingText(null);
      sendChat(t);
    }
  }, [pendingText, apiKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const lastApplied = [...chat].reverse().find((e) => e.role === 'assistant' && e.changes?.length && chatUndo[e.id]);
  const undoChat = (id: number) => {
    const snap = chatUndo[id];
    if (!snap) return;
    updateFont(snap.params, snap.name);
    setChat((c) => c.map((e) => (e.id === id ? { ...e, undone: true } : e)));
    setChatUndo((u) => {
      const n = { ...u };
      delete n[id];
      return n;
    });
  };

  const clearStoredKey = () => {
    try {
      for (const store of [localStorage, sessionStorage]) {
        store.removeItem(KEY_STORE);
        store.removeItem(TYPE_STORE);
        store.removeItem(MODEL_STORE);
      }
    } catch {
      /* ignore */
    }
  };

  const handleKeySubmit = ({ apiKey: key, provider, model: m, remember }: ApiKeySubmit) => {
    clearStoredKey();
    try {
      const store = remember ? localStorage : sessionStorage;
      store.setItem(KEY_STORE, key);
      store.setItem(TYPE_STORE, provider);
      store.setItem(MODEL_STORE, m);
    } catch {
      /* keep in memory only */
    }
    setApiKey(key);
    setApiType(provider);
    setModel(m);
    setKeyDialog(false);
  };

  const forgetKey = () => {
    clearStoredKey();
    setApiKey(null);
    chatMutation.reset();
  };

  const applyPreset = (preset: Preset) => {
    setFontPast((prev) => [...prev.slice(-49), { params, familyName }]);
    setFontFuture([]);
    setParams({ ...DEFAULT_PARAMS, ...preset.params });
    setFamilyName(preset.label);
    setFontDirty(false);
  };

  const pickPreset = (preset: Preset) => {
    if (!fontDirty) {
      applyPreset(preset);
      return;
    }
    setConfirmReq({
      title: 'Replace current font?',
      description: 'Your current font edits are cached locally, but switching will overwrite the workspace.',
      saveLabel: 'Download .otf & switch',
      onSaveAndContinue: () => {
        setConfirmReq(null);
        void downloadCurrent().finally(() => applyPreset(preset));
      },
      discardLabel: 'Discard & switch',
      onDiscard: () => {
        setConfirmReq(null);
        applyPreset(preset);
      },
    });
  };

  const applyLibraryFont = (entry: LibraryEntry) => {
    setFontPast([]);
    setFontFuture([]);
    setParams(entry.params);
    setFamilyName(entry.name);
    setStyle('regular');
    setFontDirty(false);
    switchView('studio');
  };

  const openFromLibrary = (entry: LibraryEntry) => {
    if (!fontDirty) {
      applyLibraryFont(entry);
      return;
    }
    setConfirmReq({
      title: 'Replace current font?',
      description: 'Your current font edits are cached locally, but switching will overwrite the workspace.',
      saveLabel: 'Download .otf & switch',
      onSaveAndContinue: () => {
        setConfirmReq(null);
        void downloadCurrent().finally(() => applyLibraryFont(entry));
      },
      discardLabel: 'Discard & switch',
      onDiscard: () => {
        setConfirmReq(null);
        applyLibraryFont(entry);
      },
    });
  };

  const downloadFamily = async () => {
    setZipBusy(true);
    await new Promise((r) => setTimeout(r, 30));
    try {
      downloadFont(buildFamilyZip(params, familyName), `${fileSlug(familyName)}-family.zip`);
    } finally {
      setZipBusy(false);
    }
  };

  const downloadCurrent = async () => {
    if (!rendered) return;
    const blob = await (await fetch(rendered.fontUrl)).blob();
    downloadFont(blob, styleFileName(familyName, style));
  };

  const aiError = chatMutation.error instanceof Error ? `${chatMutation.error.message}. Check your key, model name and spending limit.` : null;

  const navTabClass = (v: View) =>
    `t-press flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 px-1 sm:px-4 min-h-[48px] rounded-md text-xs sm:text-sm font-medium transition-colors ${
      view === v
        ? 'bg-neutral-900 text-neutral-50 shadow-elevation-1'
        : 'text-neutral-600 hover:text-neutral-900 hover:bg-neutral-200/70'
    }`;

  return (
    <div className="min-h-[100svh] bg-canvas text-ink flex flex-col">
      {keyDialog && (
        <ApiKeyInput
          onSubmit={handleKeySubmit}
          onClose={() => {
            setKeyDialog(false);
            setPendingText(null);
          }}
        />
      )}
      {saving && <SaveDialog params={params} familyName={familyName} onClose={() => setSaving(false)} />}
      {confirmReq && <ConfirmDialog {...confirmReq} onCancel={() => setConfirmReq(null)} />}
      {shortcutsOpen && <ShortcutsModal onClose={() => setShortcutsOpen(false)} />}

      <header className="sticky top-0 z-30 bg-surface/95 backdrop-blur-sm border-b border-neutral-200">
        <div className="max-w-[var(--content-max)] mx-auto px-[var(--gutter-inline)] py-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <button
            type="button"
            onClick={() => switchView('knowledge')}
            className="t-press order-1 flex items-center gap-3 min-h-[48px] rounded-md text-left pr-2 hover:opacity-90"
            title="Return to Knowledge Map"
          >
            <span
              className="w-9 h-9 rounded-md bg-neutral-900 text-neutral-50 flex items-center justify-center shadow-elevation-1 shrink-0"
              aria-hidden="true"
            >
              <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
                <path d="M6 5h12" />
                <path d="M6 5v14" />
                <path d="M6 12h8" />
                <path d="M18 5v2" />
                <path d="M4 19h4" />
              </svg>
            </span>
            <span className="leading-none block">
              <span className="block text-lg font-bold text-neutral-900 tracking-tight">Design Hub</span>
              <span className="text-xs text-neutral-500 mt-0.5 hidden sm:block">Knowledge &amp; FontGen Studio</span>
            </span>
          </button>

          <nav
            className="order-3 w-full grid grid-cols-5 p-1 rounded-md bg-neutral-100 border border-neutral-200 gap-1 lg:order-2 lg:w-auto lg:inline-flex lg:items-center"
            aria-label="Primary"
          >
            <button
              type="button"
              onClick={() => switchView('knowledge')}
              aria-current={view === 'knowledge' ? 'page' : undefined}
              className={navTabClass('knowledge')}
            >
              <MindmapIcon className="w-4 h-4 shrink-0" />
              <span className="whitespace-nowrap">Knowledge</span>
            </button>
            <button
              type="button"
              onClick={() => switchView('studio')}
              aria-current={view === 'studio' ? 'page' : undefined}
              className={navTabClass('studio')}
            >
              <TypeStudioIcon className="w-4 h-4 shrink-0" />
              <span className="whitespace-nowrap">Fonts</span>
            </button>
            <button
              type="button"
              onClick={() => switchView('logo')}
              aria-current={view === 'logo' ? 'page' : undefined}
              className={navTabClass('logo')}
            >
              <LogoStudioIcon className="w-4 h-4 shrink-0" />
              <span className="whitespace-nowrap">Logo</span>
            </button>
            <button
              type="button"
              onClick={() => switchView('brand')}
              aria-current={view === 'brand' ? 'page' : undefined}
              className={navTabClass('brand')}
            >
              <BrandKitIcon className="w-4 h-4 shrink-0" />
              <span className="whitespace-nowrap">Brand Kit</span>
            </button>
            <button
              type="button"
              onClick={() => switchView('library')}
              aria-current={view === 'library' ? 'page' : undefined}
              className={navTabClass('library')}
            >
              <LibraryIcon className="w-4 h-4 shrink-0" />
              <span className="whitespace-nowrap">Library</span>
            </button>
          </nav>

          <div className="order-2 lg:order-3 flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setCameraActive((prev) => !prev)}
              aria-pressed={cameraActive}
              aria-label={cameraActive ? 'Stop camera gesture control' : 'Start camera gesture control'}
              title="Toggle 100% local camera gesture control"
              className={`t-press inline-flex items-center justify-center min-w-[44px] min-h-[44px] sm:min-w-[48px] sm:min-h-[48px] rounded-md border transition-colors ${
                cameraActive
                  ? 'bg-primary-600 hover:bg-primary-700 border-primary-600 text-white shadow-elevation-1'
                  : 'border-neutral-200 bg-surface hover:bg-neutral-100 hover:border-neutral-300 text-neutral-600 hover:text-neutral-900'
              }`}
            >
              {cameraActive ? <CameraOffIcon className="w-4 h-4" /> : <CameraIcon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={apiKey ? forgetKey : () => setKeyDialog(true)}
              className={`t-press inline-flex items-center gap-2 px-3 sm:px-3.5 min-h-[44px] sm:min-h-[48px] rounded-md border text-xs font-medium transition-colors ${
                apiKey
                  ? 'border-neutral-200 bg-surface-subtle text-neutral-700 hover:border-neutral-300 hover:bg-neutral-100'
                  : 'border-neutral-300 bg-surface text-neutral-900 hover:border-neutral-400 hover:bg-neutral-50'
              }`}
              title={apiKey ? 'Remove the saved key from this browser' : 'Connect your own AI key'}
              aria-label={apiKey ? undefined : 'Connect AI'}
            >
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${apiKey ? 'bg-emerald-600' : 'bg-amber-500'}`}
                aria-hidden="true"
              />
              <span className="sm:hidden">{apiKey ? 'AI on' : 'AI'}</span>
              <span className="hidden sm:inline">{apiKey ? `${API_PROVIDERS[apiType].label} · Disconnect` : 'Connect AI'}</span>
            </button>
            <button
              type="button"
              onClick={() => setShortcutsOpen((prev) => !prev)}
              aria-pressed={shortcutsOpen}
              title="Keyboard shortcuts (?)"
              aria-label="Keyboard shortcuts"
              className={`t-press inline-flex items-center justify-center min-w-[44px] min-h-[44px] sm:min-w-[48px] sm:min-h-[48px] rounded-md border text-sm font-mono font-semibold transition-colors ${
                shortcutsOpen
                  ? 'bg-neutral-900 border-neutral-900 text-neutral-50 shadow-elevation-1'
                  : 'border-neutral-200 bg-surface hover:bg-neutral-100 hover:border-neutral-300 text-neutral-600 hover:text-neutral-900'
              }`}
            >
              ?
            </button>
            <button
              type="button"
              onClick={onLock}
              title="Lock workspace"
              aria-label="Lock workspace"
              className="t-press inline-flex items-center justify-center min-w-[44px] min-h-[44px] sm:min-w-[48px] sm:min-h-[48px] rounded-md border border-neutral-200 bg-surface hover:bg-neutral-100 hover:border-neutral-300 text-neutral-600 hover:text-neutral-900 transition-colors"
            >
              <LockIcon className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {view === 'knowledge' && (
        <main className="flex-1 max-w-[var(--content-max)] w-full mx-auto px-[var(--gutter-inline)] py-6">
          <KnowledgeMapView
            onOpenStudio={() => switchView('studio')}
            ai={apiKey ? { apiKey, provider: apiType, model: model || DEFAULT_MODELS[apiType] } : null}
            onConnect={() => setKeyDialog(true)}
          />
        </main>
      )}

      {view === 'logo' && (
        <main className="flex-1 max-w-[var(--content-max)] w-full mx-auto px-[var(--gutter-inline)] py-6">
          <LogoStudioView
            brandName={familyName}
            previewFontFamily={rendered ? 'FontGenPreview' : undefined}
            initialDoc={logoDoc}
            initialSavedId={logoSavedId}
            docKey={logoDocKey}
            onDocChange={(d, dirty) => {
              setLogoDoc(d);
              setLogoDirty(dirty);
            }}
            onLogoSaved={(saved) => {
              setLogoSavedId(saved.id);
              setLogoDirty(false);
              setLibraryRefreshTick((n) => n + 1);
            }}
            onOpenBrandKit={(d) => {
              setLogoDoc(d);
              setActiveBrandKit(null);
              setBrandKitKey((k) => k + 1);
              setReturnToBrandKit(null);
              switchView('brand');
            }}
            returnToBrandKit={returnToBrandKit === 'logo'}
            onBackToBrandKit={() => {
              setReturnToBrandKit(null);
              switchView('brand');
            }}
            onRequestConfirm={(req) =>
              setConfirmReq({
                ...req,
                onSaveAndContinue: req.onSaveAndContinue
                  ? () => {
                      setConfirmReq(null);
                      req.onSaveAndContinue?.();
                    }
                  : undefined,
                onDiscard: () => {
                  setConfirmReq(null);
                  req.onDiscard();
                },
              })
            }
          />
        </main>
      )}

      {view === 'brand' && (
        <main className="flex-1 max-w-[var(--content-max)] w-full mx-auto px-[var(--gutter-inline)] py-6">
          <BrandKitView
            activeLogoDoc={logoDoc}
            activeFontName={familyName}
            activeFontParams={params}
            initialKit={activeBrandKit}
            kitKey={brandKitKey}
            onKitSaved={() => {
              setBrandDirty(false);
              setLibraryRefreshTick((n) => n + 1);
            }}
            onDirtyChange={setBrandDirty}
            onOpenLogoStudio={(d) => {
              setLogoDoc(d);
              setLogoDocKey((k) => k + 1);
              setReturnToBrandKit('logo');
              switchView('logo');
            }}
            onOpenFontStudio={(n, p) => {
              setFamilyName(n);
              setParams(p);
              setReturnToBrandKit('studio');
              switchView('studio');
            }}
          />
        </main>
      )}

      {view === 'library' && (
        <main className="flex-1 max-w-[var(--content-max)] w-full mx-auto px-[var(--gutter-inline)] py-6">
          <LibraryView
            onOpen={openFromLibrary}
            onOpenLogo={(saved) => {
              const applyLogo = () => {
                setLogoDoc(saved.doc);
                setLogoSavedId(saved.id);
                setLogoDocKey((k) => k + 1);
                setLogoDirty(false);
                switchView('logo');
              };
              if (!logoDirty) {
                applyLogo();
                return;
              }
              setConfirmReq({
                title: 'Replace current logo?',
                description:
                  'You have unsaved changes in Logo Studio. Save your current logo to the library or discard before switching.',
                saveLabel: 'Save current logo & switch',
                onSaveAndContinue: () => {
                  saveLogoToLibrary(logoDoc, logoSavedId ?? undefined);
                  setLibraryRefreshTick((n) => n + 1);
                  setConfirmReq(null);
                  applyLogo();
                },
                discardLabel: 'Discard & switch',
                onDiscard: () => {
                  setConfirmReq(null);
                  applyLogo();
                },
              });
            }}
            onUseLogoInBrandKit={(saved) => {
              setLogoDoc(saved.doc);
              setActiveBrandKit(null);
              setBrandKitKey((k) => k + 1);
              switchView('brand');
            }}
            onOpenBrandKit={(kit) => {
              const applyKit = () => {
                setActiveBrandKit(kit);
                setBrandKitKey((k) => k + 1);
                setBrandDirty(false);
                switchView('brand');
              };
              if (!brandDirty) {
                applyKit();
                return;
              }
              setConfirmReq({
                title: 'Switch Brand Kit?',
                description:
                  'You have unsaved changes in Brand Kit. Switching will replace your current workspace with the selected kit.',
                discardLabel: 'Switch Brand Kit',
                onDiscard: () => {
                  setConfirmReq(null);
                  applyKit();
                },
              });
            }}
            refreshTick={libraryRefreshTick}
          />
        </main>
      )}

      {view === 'studio' && (
        <main className="flex-1 max-w-[var(--content-max)] w-full mx-auto px-[var(--gutter-inline)] py-6 pb-28 lg:pb-8 grid grid-cols-1 lg:grid-cols-[1.618fr_1fr] gap-6 items-start">
          <div className="lg:col-span-2 space-y-3 min-w-0">
            {returnToBrandKit === 'studio' && (
              <div className="bg-primary-50 border border-primary-200 rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
                <span className="text-sm font-medium text-primary-900">
                  Editing font for Brand Kit — changes sync automatically
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setReturnToBrandKit(null);
                    switchView('brand');
                  }}
                  className="t-press inline-flex items-center gap-2 px-3.5 min-h-[44px] rounded-md bg-primary-600 hover:bg-primary-700 text-white text-xs font-semibold shadow-elevation-1 transition-colors"
                >
                  <ArrowLeftIcon className="w-4 h-4 shrink-0" />
                  <span>Back to Brand Kit</span>
                </button>
              </div>
            )}

            <div className="bg-surface border border-neutral-200 rounded-lg px-3.5 py-2 shadow-elevation-1 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={undoFont}
                  disabled={fontPast.length === 0}
                  title="Undo font change (Ctrl/Cmd+Z)"
                  aria-label="Undo font change"
                  className="t-press inline-flex items-center gap-1.5 px-3 min-h-[44px] rounded-md border border-neutral-200 bg-surface hover:bg-neutral-100 text-xs font-medium text-neutral-800 disabled:opacity-45 disabled:pointer-events-none transition-colors"
                >
                  <UndoIcon className="w-4 h-4 shrink-0" />
                  <span>Undo</span>
                </button>
                <button
                  type="button"
                  onClick={redoFont}
                  disabled={fontFuture.length === 0}
                  title="Redo font change (Ctrl/Cmd+Shift+Z)"
                  aria-label="Redo font change"
                  className="t-press inline-flex items-center gap-1.5 px-3 min-h-[44px] rounded-md border border-neutral-200 bg-surface hover:bg-neutral-100 text-xs font-medium text-neutral-800 disabled:opacity-45 disabled:pointer-events-none transition-colors"
                >
                  <RedoIcon className="w-4 h-4 shrink-0" />
                  <span>Redo</span>
                </button>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-pill border text-xs font-medium ${
                  fontDirty
                    ? 'bg-primary-50 border-primary-200 text-primary-800'
                    : 'bg-neutral-100 border-neutral-200 text-neutral-600'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${fontDirty ? 'bg-primary-600' : 'bg-emerald-600'}`}
                  aria-hidden="true"
                />
                {fontDirty ? 'Draft cached' : 'Ready'}
              </span>
            </div>
          </div>

          <div className="min-w-0 lg:sticky lg:top-20">
            <PreviewCard
              name={familyName}
              onNameChange={(nextName) => updateFont(params, nextName)}
              style={style}
              onStyleChange={setStyle}
              fontUrl={rendered?.fontUrl}
              glyphs={rendered?.glyphs ?? []}
              qa={rendered?.qaStatus}
              paramsUrl={rendered?.paramsUrl}
              paramsName={`${fileSlug(familyName)}.params.json`}
            >
              {renderError && (
                <div
                  className="t-shake flex items-start gap-2.5 text-sm text-red-800 bg-red-50 border border-red-200 rounded-md p-3"
                  role="alert"
                >
                  <AlertIcon className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
                  <span>Font build failed: {renderError}</span>
                </div>
              )}
              <ActionsBar
                styleLabel={STYLE_LABEL[style]}
                disabled={!rendered}
                busy={zipBusy}
                onDownload={downloadCurrent}
                onFamily={downloadFamily}
                onSave={() => setSaving(true)}
              />
            </PreviewCard>
          </div>

          <div className="space-y-5 min-w-0">
            <Step n={1} title="Pick a starting point" hint="Choose a foundry baseline to customize">
              <PresetPicker current={params} onPick={pickPreset} />
            </Step>

            <Step n={2} title="Refine with AI" hint="Describe a mood or request edits to single letters">
              <AiChat
                entries={chat}
                draft={draft}
                onDraft={setDraft}
                onSend={() => sendChat(draft)}
                busy={chatMutation.isPending}
                hasKey={!!apiKey}
                providerLabel={API_PROVIDERS[apiType].label}
                error={aiError}
                undoId={lastApplied ? lastApplied.id : null}
                onUndo={undoChat}
              />
            </Step>

            <Step n={3} title="Fine-tune & edit glyphs" hint="Adjust global metrics or sculpt individual letterforms">
              <TuneControls params={params} onChange={(next) => updateFont(next)} />
              <Disclosure
                title="Edit letter shapes (advanced)"
                hint="Inspect contours and reshape individual glyphs"
                lazy
              >
                <div data-glyph-editor="true">
                  <GlyphEditor
                    params={params}
                    onChange={(next) => updateFont(next)}
                    ai={apiKey ? { apiKey, provider: apiType, model } : null}
                    onConnect={() => setKeyDialog(true)}
                  />
                </div>
              </Disclosure>
            </Step>
          </div>
        </main>
      )}

      <footer className="bg-surface-subtle border-t border-neutral-200 mt-auto hidden lg:block">
        <div className="max-w-[var(--content-max)] mx-auto px-[var(--gutter-inline)] py-3.5 flex items-center justify-between text-xs text-neutral-500">
          <span>Runs 100% locally in your browser.</span>
          <span>No data leaves your device unless you publish a typeface to the library.</span>
        </div>
      </footer>

      <CameraControl active={cameraActive} onClose={() => setCameraActive(false)} />
    </div>
  );
}
