import { useCallback, useEffect, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ApiKeyInput, ApiKeySubmit } from './components/ApiKeyInput';
import { PreviewCard } from './components/PreviewCard';
import { ActionsBar } from './components/ActionsBar';
import { PresetPicker } from './components/PresetPicker';
import { AiChat, ChatEntry } from './components/AiChat';
import { TuneControls } from './components/TuneControls';
import { GlyphEditor } from './components/GlyphEditor';
import { SaveDialog } from './components/SaveDialog';
import { LibraryView } from './components/LibraryView';
import { KnowledgeMapView } from './components/KnowledgeMapView';
import { BrandStarter } from './components/BrandStarter';
import type { StarterPlan } from './lib/brandStarter';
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
type StudioTab = 'presets' | 'tune' | 'ai' | 'glyphs';

function getViewFromHash(): View {
  if (typeof window === 'undefined') return 'knowledge';
  const hash = window.location.hash.replace(/^#/, '').toLowerCase();
  if (hash === 'studio') return 'studio';
  if (hash === 'logo') return 'logo';
  if (hash === 'brand') return 'brand';
  if (hash === 'library') return 'library';
  return 'knowledge';
}

/** The knowledge-base guide that belongs to each tool. */
const GUIDE_FOR: Partial<Record<View, { path: string; label: string }>> = {
  studio: { path: 'GUIDES/03_EXECUTION/typography.md', label: 'Typography' },
  logo: { path: 'GUIDES/03_EXECUTION/logo.md', label: 'Logo' },
  brand: { path: 'GUIDES/03_EXECUTION/colors.md', label: 'Colours & tokens' },
};

interface RenderState {
  fontUrl: string;
  paramsUrl: string;
  glyphs: GlyphInfo[];
  qaStatus: QAStatus;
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
  const [starterOpen, setStarterOpen] = useState(false);
  // a guide a tool asked to open (path of the markdown file); the nonce makes repeated requests work
  const [guideRequest, setGuideRequest] = useState<{ path: string; nonce: number } | null>(null);
  const [guideFrom, setGuideFrom] = useState<{ view: View; label: string } | null>(null);
  const [startBannerHidden, setStartBannerHidden] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('brandhub_start_banner_v1') === '1';
    } catch {
      return false;
    }
  });
  const [toolsMenuOpen, setToolsMenuOpen] = useState(false);
  const [studioTab, setStudioTab] = useState<StudioTab>('presets');
  const toolsMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!toolsMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (toolsMenuRef.current && !toolsMenuRef.current.contains(e.target as Node)) {
        setToolsMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setToolsMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [toolsMenuOpen]);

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

  /** Every tool has a matching guide in the knowledge base: "Guide" opens it right there. */
  const openGuide = (path: string) => {
    const label = view === 'studio' ? 'Fonts' : view === 'logo' ? 'Logo' : view === 'brand' ? 'Brand Kit' : view === 'library' ? 'Library' : 'Knowledge';
    setGuideFrom(view === 'knowledge' ? null : { view, label });
    setGuideRequest((prev) => ({ path, nonce: (prev?.nonce ?? 0) + 1 }));
    switchView('knowledge');
  };

  const hideStartBanner = () => {
    setStartBannerHidden(true);
    try {
      window.localStorage.setItem('brandhub_start_banner_v1', '1');
    } catch {
      /* ignore */
    }
  };

  const applyStarter = (plan: StarterPlan) => {
    setFontPast((prev) => [...prev.slice(-49), { params, familyName }]);
    setFontFuture([]);
    setParams(plan.kit.fontParams);
    setFamilyName(plan.name);
    setFontDirty(false);
    setLogoDoc(plan.logoDoc);
    setLogoSavedId(null);
    setLogoDirty(false);
    setLogoDocKey((k) => k + 1);
    setActiveBrandKit(plan.kit);
    setBrandKitKey((k) => k + 1);
    setBrandDirty(true);
    setStarterOpen(false);
    hideStartBanner();
    switchView('brand');
  };

  const startBrand = (plan: StarterPlan) => {
    if (!fontDirty && !logoDirty && !brandDirty) {
      applyStarter(plan);
      return;
    }
    setStarterOpen(false);
    setConfirmReq({
      title: 'Replace your current work?',
      description: 'The Brand Starter builds a new font, logo and brand kit. Your current drafts are cached locally but the workspace will be overwritten.',
      discardLabel: 'Replace with the new brand',
      onDiscard: () => {
        setConfirmReq(null);
        applyStarter(plan);
      },
    });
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
    `t-press inline-flex items-center justify-center gap-2 px-4 min-h-[48px] rounded-md text-sm font-medium transition-colors min-w-0 ${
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
      {starterOpen && <BrandStarter initialName={familyName === 'Sans' ? '' : familyName} onCreate={startBrand} onClose={() => setStarterOpen(false)} />}

      <header className="sticky top-0 z-30 bg-surface/95 backdrop-blur-sm border-b border-neutral-200">
        <div className={`${view === 'logo' ? '' : 'max-w-[1800px] mx-auto'} px-4 sm:px-6 ${view === 'logo' ? 'lg:px-3' : 'lg:px-8'} min-h-[56px] py-1 lg:py-2 flex items-center justify-between gap-3`}>
          <button
            type="button"
            onClick={() => switchView('knowledge')}
            className="t-press flex items-center gap-3 min-h-[48px] rounded-md text-left pr-2 hover:opacity-90 shrink-0"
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
              <span className="block text-base sm:text-lg font-bold text-neutral-900 tracking-tight">Design Hub</span>
              <span className="text-xs text-neutral-500 mt-0.5 hidden sm:block">Knowledge &amp; FontGen Studio</span>
            </span>
          </button>

          <nav
            className="hidden lg:inline-flex lg:items-center p-1 rounded-md bg-neutral-100 border border-neutral-200 gap-1"
            aria-label="Primary"
          >
            <button
              type="button"
              onClick={() => switchView('knowledge')}
              aria-current={view === 'knowledge' ? 'page' : undefined}
              title="Knowledge Map (1)"
              className={navTabClass('knowledge')}
            >
              <MindmapIcon className="w-4 h-4 shrink-0" />
              <span className="whitespace-nowrap">Knowledge</span>
              <kbd className={`hidden xl:inline-block text-[10px] font-mono px-1 py-0.5 rounded leading-none ${view === 'knowledge' ? 'bg-neutral-800 text-neutral-300' : 'bg-surface text-neutral-500 border border-neutral-200'}`}>1</kbd>
            </button>
            <button
              type="button"
              onClick={() => switchView('studio')}
              aria-current={view === 'studio' ? 'page' : undefined}
              title="Font Studio (2)"
              className={navTabClass('studio')}
            >
              <TypeStudioIcon className="w-4 h-4 shrink-0" />
              <span className="whitespace-nowrap">Fonts</span>
              <kbd className={`hidden xl:inline-block text-[10px] font-mono px-1 py-0.5 rounded leading-none ${view === 'studio' ? 'bg-neutral-800 text-neutral-300' : 'bg-surface text-neutral-500 border border-neutral-200'}`}>2</kbd>
            </button>
            <button
              type="button"
              onClick={() => switchView('logo')}
              aria-current={view === 'logo' ? 'page' : undefined}
              title="Logo Studio (3)"
              className={navTabClass('logo')}
            >
              <LogoStudioIcon className="w-4 h-4 shrink-0" />
              <span className="whitespace-nowrap">Logo</span>
              <kbd className={`hidden xl:inline-block text-[10px] font-mono px-1 py-0.5 rounded leading-none ${view === 'logo' ? 'bg-neutral-800 text-neutral-300' : 'bg-surface text-neutral-500 border border-neutral-200'}`}>3</kbd>
            </button>
            <button
              type="button"
              onClick={() => switchView('brand')}
              aria-current={view === 'brand' ? 'page' : undefined}
              title="Brand Kit (4)"
              className={navTabClass('brand')}
            >
              <BrandKitIcon className="w-4 h-4 shrink-0" />
              <span className="whitespace-nowrap">Brand Kit</span>
              <kbd className={`hidden xl:inline-block text-[10px] font-mono px-1 py-0.5 rounded leading-none ${view === 'brand' ? 'bg-neutral-800 text-neutral-300' : 'bg-surface text-neutral-500 border border-neutral-200'}`}>4</kbd>
            </button>
            <button
              type="button"
              onClick={() => switchView('library')}
              aria-current={view === 'library' ? 'page' : undefined}
              title="Library (5)"
              className={navTabClass('library')}
            >
              <LibraryIcon className="w-4 h-4 shrink-0" />
              <span className="whitespace-nowrap">Library</span>
              <kbd className={`hidden xl:inline-block text-[10px] font-mono px-1 py-0.5 rounded leading-none ${view === 'library' ? 'bg-neutral-800 text-neutral-300' : 'bg-surface text-neutral-500 border border-neutral-200'}`}>5</kbd>
            </button>
          </nav>

          <div className="flex items-center gap-2 min-w-0 shrink-0">
            {GUIDE_FOR[view] && (
              <button
                type="button"
                onClick={() => openGuide(GUIDE_FOR[view]!.path)}
                title={`Read the guide: ${GUIDE_FOR[view]!.label}`}
                aria-label={`Read the guide: ${GUIDE_FOR[view]!.label}`}
                className="t-press inline-flex items-center gap-2 px-3 min-h-[48px] rounded-md border border-neutral-200 bg-surface hover:bg-neutral-50 text-sm font-medium text-neutral-800"
              >
                <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5z" />
                  <path d="M4 5.5v16M9 8h7" />
                </svg>
                <span className="hidden sm:inline">Guide</span>
              </button>
            )}
            {cameraActive && (
              <button
                type="button"
                onClick={() => setCameraActive(false)}
                aria-label="Stop camera gesture control"
                title="Stop camera gesture control"
                className="t-press inline-flex items-center gap-1.5 px-3 min-h-[48px] rounded-pill bg-red-600 hover:bg-red-700 text-white text-xs font-semibold shadow-elevation-1 transition-colors shrink-0"
              >
                <CameraOffIcon className="w-3.5 h-3.5 shrink-0" />
                <span>Stop Cam</span>
              </button>
            )}

            <div className="relative" ref={toolsMenuRef}>
              <button
                type="button"
                onClick={() => setToolsMenuOpen((prev) => !prev)}
                aria-expanded={toolsMenuOpen}
                aria-haspopup="menu"
                aria-label="Workspace tools menu"
                title="Workspace tools, AI connection & shortcuts"
                className={`t-press relative inline-flex items-center justify-center gap-2 px-3 min-w-[48px] min-h-[48px] rounded-md border text-xs font-medium transition-colors ${
                  toolsMenuOpen
                    ? 'bg-neutral-900 border-neutral-900 text-neutral-50 shadow-elevation-1'
                    : 'border-neutral-200 bg-surface hover:bg-neutral-100 hover:border-neutral-300 text-neutral-700 hover:text-neutral-900'
                }`}
              >
                <svg
                  viewBox="0 0 24 24"
                  className="w-4 h-4 shrink-0"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.75}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M4 7h16" />
                  <path d="M4 12h16" />
                  <path d="M4 17h16" />
                </svg>
                <span className="hidden sm:inline">Tools</span>
                {(cameraActive || apiKey) && (
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      cameraActive ? 'bg-primary-600 animate-pulse' : 'bg-emerald-600'
                    }`}
                    aria-hidden="true"
                  />
                )}
              </button>

              {toolsMenuOpen && (
                <div
                  role="menu"
                  aria-label="Workspace tools"
                  className="t-dropdown absolute right-0 mt-2 w-64 max-w-[calc(100vw-1.5rem)] max-h-[calc(100svh-5rem)] overflow-y-auto overscroll-contain bg-surface border border-neutral-200 rounded-lg shadow-elevation-3 p-2 z-40 space-y-1"
                >
                  {apiKey ? (
                    <div className="px-2.5 py-2 rounded-md bg-surface-subtle border border-neutral-200/80 space-y-2">
                      <div className="flex items-start gap-2 min-w-0">
                        <span className="w-2 h-2 rounded-full bg-emerald-600 shrink-0 mt-1.5" aria-hidden="true" />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-neutral-900 truncate">
                            {API_PROVIDERS[apiType].label} connected
                          </div>
                          <div className="text-[11px] text-neutral-500 truncate">
                            {model || DEFAULT_MODELS[apiType]}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          forgetKey();
                          setToolsMenuOpen(false);
                        }}
                        className="t-press w-full min-h-[48px] px-2.5 rounded-md border border-neutral-200 bg-surface hover:bg-neutral-100 text-xs font-medium text-neutral-700 hover:text-neutral-900 transition-colors"
                      >
                        Disconnect AI key
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setKeyDialog(true);
                        setToolsMenuOpen(false);
                      }}
                      className="t-press w-full flex items-center gap-2.5 px-2.5 min-h-[48px] rounded-md text-left hover:bg-neutral-100 transition-colors"
                    >
                      <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" aria-hidden="true" />
                      <span className="min-w-0 flex-1">
                        <span className="block text-xs font-semibold text-neutral-900">Connect AI key</span>
                        <span className="block text-[11px] text-neutral-500">Bring your own provider key</span>
                      </span>
                    </button>
                  )}

                  <div className="my-1 border-t border-neutral-200" role="separator" />

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setStarterOpen(true);
                      setToolsMenuOpen(false);
                    }}
                    className="t-press w-full flex items-center gap-2.5 px-2.5 min-h-[48px] rounded-md text-left hover:bg-neutral-100 transition-colors"
                  >
                    <span className="min-w-0">
                      <span className="block text-xs font-semibold text-neutral-900">Start a brand</span>
                      <span className="block text-[11px] text-neutral-500">Name + mood: font, colours, logo, kit</span>
                    </span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setCameraActive((prev) => !prev);
                      setToolsMenuOpen(false);
                    }}
                    className="t-press w-full flex items-center justify-between gap-2 px-2.5 min-h-[48px] rounded-md text-left hover:bg-neutral-100 transition-colors"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      {cameraActive ? (
                        <CameraOffIcon className="w-4 h-4 shrink-0 text-primary-600" />
                      ) : (
                        <CameraIcon className="w-4 h-4 shrink-0 text-neutral-600" />
                      )}
                      <span className="min-w-0">
                        <span className="block text-xs font-medium text-neutral-900">Camera Gesture Mode</span>
                        <span className="block text-[11px] text-neutral-500">100% local</span>
                      </span>
                    </span>
                    <span
                      className={`shrink-0 px-2 py-0.5 rounded-pill text-[11px] font-semibold ${
                        cameraActive
                          ? 'bg-primary-50 text-primary-700 border border-primary-200'
                          : 'bg-neutral-100 text-neutral-600'
                      }`}
                    >
                      {cameraActive ? 'On' : 'Off'}
                    </span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShortcutsOpen(true);
                      setToolsMenuOpen(false);
                    }}
                    className="t-press w-full flex items-center justify-between gap-2 px-2.5 min-h-[48px] rounded-md text-left hover:bg-neutral-100 transition-colors"
                  >
                    <span className="text-xs font-medium text-neutral-900">Keyboard Shortcuts</span>
                    <kbd className="px-1.5 py-0.5 rounded border border-neutral-200 bg-surface-subtle text-[11px] font-mono font-semibold text-neutral-600">
                      ?
                    </kbd>
                  </button>

                  <div className="my-1 border-t border-neutral-200" role="separator" />

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setToolsMenuOpen(false);
                      onLock();
                    }}
                    className="t-press w-full flex items-center gap-2.5 px-2.5 min-h-[48px] rounded-md text-left text-neutral-700 hover:bg-neutral-100 hover:text-neutral-900 transition-colors"
                  >
                    <LockIcon className="w-4 h-4 shrink-0" />
                    <span className="text-xs font-medium">Lock Workspace</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {view === 'knowledge' && (
        <main className="flex-1 max-w-[1800px] w-full mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-5 pb-24 lg:pb-8">
          {!startBannerHidden && (
            <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-neutral-200 bg-surface px-4 py-3 shadow-elevation-1" role="region" aria-label="Quick start">
              <div className="min-w-0 flex-1 basis-[260px]">
                <p className="text-sm font-semibold text-neutral-900">New here? Start a brand in 30 seconds.</p>
                <p className="text-xs text-neutral-600">A name and a mood give you a font, colours, a logo mark and a brand kit. The guides below explain the thinking behind each step.</p>
              </div>
              <button type="button" onClick={() => setStarterOpen(true)} className="t-press min-h-[48px] px-4 rounded-md bg-neutral-900 text-neutral-50 text-sm font-semibold hover:bg-neutral-800">
                Start a brand
              </button>
              <button type="button" onClick={hideStartBanner} className="t-press min-h-[48px] px-3 rounded-md text-sm font-medium text-neutral-600 hover:bg-neutral-100">
                Hide
              </button>
            </div>
          )}
          <KnowledgeMapView
            openPath={guideRequest}
            backToTool={guideFrom ? { label: guideFrom.label, go: () => switchView(guideFrom.view) } : null}
            onOpenStudio={() => switchView('studio')}
            ai={apiKey ? { apiKey, provider: apiType, model: model || DEFAULT_MODELS[apiType] } : null}
            onConnect={() => setKeyDialog(true)}
          />
        </main>
      )}

      {view === 'logo' && (
        <main className="flex-1 w-full px-2 sm:px-3 pt-2 sm:pt-3 pb-24 lg:pb-3">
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
        <main className="flex-1 max-w-[1800px] w-full mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-6 pb-24 lg:pb-8">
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
        <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-24 lg:pb-8">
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
        <main className="flex-1 max-w-[1800px] w-full mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-24 lg:pb-8 grid grid-cols-1 lg:grid-cols-[1.55fr_1fr] gap-6 lg:gap-8 items-start">
          {returnToBrandKit === 'studio' && (
            <div className="lg:col-span-2 min-w-0 bg-primary-50 border border-primary-200 rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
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

          <div className="min-w-0 space-y-3 lg:sticky lg:top-20">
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
                  <kbd className="hidden sm:inline-block text-[10px] font-mono px-1 py-0.5 rounded bg-neutral-100 border border-neutral-200 text-neutral-500 leading-none">⌘Z</kbd>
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
                  <kbd className="hidden sm:inline-block text-[10px] font-mono px-1 py-0.5 rounded bg-neutral-100 border border-neutral-200 text-neutral-500 leading-none">⇧⌘Z</kbd>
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
              <button type="button" onClick={() => switchView('logo')} className="t-press mt-3 w-full sm:w-auto inline-flex items-center justify-center gap-1.5 min-h-[48px] px-4 rounded-md text-sm font-semibold text-primary-700 hover:bg-primary-50">
                Next: design the logo →
              </button>
            </PreviewCard>
          </div>

          <section
            className="min-w-0 bg-surface rounded-lg border border-neutral-200 shadow-elevation-1 overflow-hidden"
            aria-label="Font studio workbench"
          >
            <div
              role="tablist"
              aria-label="Font workbench panels"
              className="grid grid-cols-4 gap-1 p-1.5 bg-surface-subtle border-b border-neutral-200"
            >
              {(
                [
                  { id: 'presets', label: 'Presets' },
                  { id: 'tune', label: 'Tune' },
                  { id: 'ai', label: 'AI' },
                  { id: 'glyphs', label: 'Glyphs' },
                ] as const
              ).map((tab) => {
                const active = studioTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setStudioTab(tab.id)}
                    className={`t-press min-h-[48px] min-w-0 px-1.5 sm:px-3 rounded-md text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-1 sm:gap-1.5 transition-colors ${
                      active
                        ? 'bg-neutral-900 text-neutral-50 shadow-elevation-1'
                        : 'text-neutral-600 hover:text-neutral-900 hover:bg-neutral-200/70'
                    }`}
                  >
                    <span>{tab.label}</span>
                    {tab.id === 'ai' && apiKey && (
                      <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                          active ? 'bg-emerald-400' : 'bg-emerald-600'
                        }`}
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="p-4 sm:p-5" role="tabpanel">
              {studioTab === 'presets' && <PresetPicker current={params} onPick={pickPreset} />}

              {studioTab === 'tune' && (
                <TuneControls params={params} onChange={(next) => updateFont(next)} />
              )}

              {studioTab === 'ai' && (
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
              )}

              {studioTab === 'glyphs' && (
                <div data-glyph-editor="true">
                  <GlyphEditor
                    params={params}
                    onChange={(next) => updateFont(next)}
                    ai={apiKey ? { apiKey, provider: apiType, model } : null}
                    onConnect={() => setKeyDialog(true)}
                  />
                </div>
              )}
            </div>
          </section>
        </main>
      )}

      {view !== 'logo' && (
      <footer className="bg-surface-subtle border-t border-neutral-200 mt-auto hidden lg:block">
        <div className="max-w-[var(--content-max)] mx-auto px-[var(--gutter-inline)] py-3.5 flex items-center justify-between text-xs text-neutral-500">
          <span>Runs 100% locally in your browser.</span>
          <span>No data leaves your device unless you publish a typeface to the library.</span>
        </div>
      </footer>
      )}

      <nav
        aria-label="Primary mobile"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-surface/95 backdrop-blur-md border-t border-neutral-200 shadow-elevation-3"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <div className="grid grid-cols-5">
          {(
            [
              { id: 'knowledge', label: 'Map', Icon: MindmapIcon },
              { id: 'studio', label: 'Fonts', Icon: TypeStudioIcon },
              { id: 'logo', label: 'Logo', Icon: LogoStudioIcon },
              { id: 'brand', label: 'Brand', Icon: BrandKitIcon },
              { id: 'library', label: 'Library', Icon: LibraryIcon },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = view === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => switchView(id)}
                aria-current={active ? 'page' : undefined}
                className={`t-press relative min-h-[56px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                  active ? 'text-primary-600 font-semibold' : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                {active && (
                  <span
                    className="absolute top-0 left-1/2 -translate-x-1/2 w-6 h-0.5 rounded-full bg-primary-600"
                    aria-hidden="true"
                  />
                )}
                <Icon className="w-5 h-5 shrink-0" />
                <span className="leading-none">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <CameraControl active={cameraActive} onClose={() => setCameraActive(false)} />
    </div>
  );
}
