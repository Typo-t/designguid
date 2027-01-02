import { Fragment, PointerEvent as ReactPointerEvent, ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  KnowledgeAccent,
  KnowledgeCategory,
  KnowledgeDoc,
  buildCategoryContext,
  fetchFullKnowledgeContext,
  fetchKnowledgeIndex,
  formatTokenCount,
} from '../lib/knowledge';
import { Disclosure } from './Disclosure';
import {
  AlertIcon,
  CheckIcon,
  ChevronRightIcon,
  CloseIcon,
  CopyIcon,
  FileTextIcon,
  FolderIcon,
  ListTreeIcon,
  MaximizeIcon,
  MindmapIcon,
  RefreshIcon,
  SearchIcon,
  SendIcon,
  SparkIcon,
  TypeStudioIcon,
  ZoomInIcon,
  ZoomOutIcon,
} from './Icons';
import {
  KnowledgeAiAccess,
  KnowledgeAiMatch,
  KnowledgeAiResult,
  askKnowledgeAi,
} from '../lib/knowledgeAi';
import { isEditableTarget } from '../lib/draftCache';

export interface KnowledgeMapViewProps {
  /** open the guide with this path (e.g. 'GUIDES/03_EXECUTION/logo.md'); the nonce re-triggers the same path */
  openPath?: { path: string; nonce: number } | null;
  /** shown in the guide reader when the guide was opened from a tool: one click back to where the user came from */
  backToTool?: { label: string; go: () => void } | null;
  onOpenStudio: () => void;
  ai: KnowledgeAiAccess | null;
  onConnect: () => void;
}

const AI_EXAMPLE_CHIPS = [
  'Friction in Formularen',
  'Concentric Radius',
  'Byron Sharp DBAs',
  'transitions.dev Modal',
];

type DisplayMode = 'mindmap' | 'directory';

interface AccentTheme {
  bar: string;
  dot: string;
  badge: string;
  stroke: string;
}

const ACCENT_THEMES: Record<KnowledgeAccent, AccentTheme> = {
  vermilion: {
    bar: 'bg-primary-600',
    dot: 'bg-primary-600',
    badge: 'bg-primary-50 text-primary-800 border-primary-200',
    stroke: '#a13114',
  },
  amber: {
    bar: 'bg-amber-600',
    dot: 'bg-amber-600',
    badge: 'bg-amber-50 text-amber-900 border-amber-200',
    stroke: '#d97706',
  },
  teal: {
    bar: 'bg-teal-700',
    dot: 'bg-teal-700',
    badge: 'bg-teal-50 text-teal-900 border-teal-200',
    stroke: '#0f766e',
  },
  indigo: {
    bar: 'bg-indigo-700',
    dot: 'bg-indigo-700',
    badge: 'bg-indigo-50 text-indigo-900 border-indigo-200',
    stroke: '#4338ca',
  },
  emerald: {
    bar: 'bg-emerald-700',
    dot: 'bg-emerald-700',
    badge: 'bg-emerald-50 text-emerald-900 border-emerald-200',
    stroke: '#047857',
  },
  slate: {
    bar: 'bg-slate-700',
    dot: 'bg-slate-700',
    badge: 'bg-slate-100 text-slate-900 border-slate-300',
    stroke: '#334155',
  },
  rose: {
    bar: 'bg-rose-700',
    dot: 'bg-rose-700',
    badge: 'bg-rose-50 text-rose-900 border-rose-200',
    stroke: '#be123c',
  },
  violet: {
    bar: 'bg-violet-700',
    dot: 'bg-violet-700',
    badge: 'bg-violet-50 text-violet-900 border-violet-200',
    stroke: '#6d28d9',
  },
  stone: {
    bar: 'bg-stone-700',
    dot: 'bg-stone-700',
    badge: 'bg-stone-100 text-stone-900 border-stone-300',
    stroke: '#44403c',
  },
};

const ROOT_W = 248;
const ROOT_H = 116;
const CAT_W = 286;
const CAT_H = 96;
const DOC_W = 286;
const DOC_H = 76;
const COL_GAP_1 = 96;
const COL_GAP_2 = 104;
const DOC_GAP_Y = 14;
const CAT_GAP_Y = 18;
const CANVAS_PAD = 44;
const MIN_SCALE = 0.4;
const MAX_SCALE = 1.8;

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back to execCommand below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

function renderInlineMarkdown(text: string): ReactNode[] {
  const tokens: ReactNode[] = [];
  const pattern = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index));
    }
    const raw = match[0];
    if (raw.startsWith('`') && raw.endsWith('`')) {
      tokens.push(
        <code
          key={key++}
          className="px-1.5 py-0.5 rounded-sm bg-neutral-100 border border-neutral-200 font-mono text-[0.82em] text-neutral-900 break-words"
        >
          {raw.slice(1, -1)}
        </code>
      );
    } else if (raw.startsWith('**') && raw.endsWith('**')) {
      tokens.push(
        <strong key={key++} className="font-bold text-neutral-900">
          {raw.slice(2, -2)}
        </strong>
      );
    } else if (raw.startsWith('*') && raw.endsWith('*')) {
      tokens.push(
        <em key={key++} className="italic">
          {raw.slice(1, -1)}
        </em>
      );
    } else if (match[2] && match[3]) {
      tokens.push(
        <a
          key={key++}
          href={match[3]}
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary-600 underline decoration-primary-300 underline-offset-2 hover:text-primary-700 break-words"
        >
          {match[2]}
        </a>
      );
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex));
  }
  return tokens;
}

function splitTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  return /^\|?[\s:-]+\|[\s|:-]*$/.test(trimmed);
}

function MarkdownBlock({ content }: { content: string }) {
  const blocks = useMemo(() => {
    const lines = content.replace(/\r\n/g, '\n').split('\n');
    const out: ReactNode[] = [];
    let i = 0;
    let key = 0;

    while (i < lines.length) {
      const line = lines[i];
      const trimmed = line.trim();

      if (!trimmed) {
        i += 1;
        continue;
      }

      // Fenced code block
      if (trimmed.startsWith('```')) {
        const lang = trimmed.slice(3).trim();
        const codeLines: string[] = [];
        i += 1;
        while (i < lines.length && !lines[i].trim().startsWith('```')) {
          codeLines.push(lines[i]);
          i += 1;
        }
        if (i < lines.length) i += 1;
        out.push(
          <div key={key++} className="my-3 max-w-full rounded-md overflow-hidden border border-neutral-800 bg-neutral-900">
            {lang && (
              <div className="px-3 py-1.5 text-[11px] font-mono uppercase tracking-wider text-neutral-400 border-b border-neutral-800">
                {lang}
              </div>
            )}
            <pre className="p-3.5 max-w-full overflow-x-auto text-xs font-mono leading-relaxed text-neutral-100">
              <code>{codeLines.join('\n')}</code>
            </pre>
          </div>
        );
        continue;
      }

      // Horizontal rule
      if (/^([-*_])\1{2,}$/.test(trimmed)) {
        out.push(<hr key={key++} className="my-4 border-neutral-200" />);
        i += 1;
        continue;
      }

      // Headings
      const headingMatch = trimmed.match(/^(#{2,4})\s+(.+)$/);
      if (headingMatch) {
        const level = headingMatch[1].length;
        const text = headingMatch[2];
        const cls =
          level === 2
            ? 'text-base font-bold text-neutral-900 mt-5 mb-2 tracking-tight'
            : level === 3
              ? 'text-sm font-bold text-neutral-900 mt-4 mb-1.5 tracking-tight'
              : 'text-xs font-bold uppercase tracking-wider text-neutral-700 mt-3.5 mb-1';
        out.push(
          <h4 key={key++} className={cls}>
            {renderInlineMarkdown(text)}
          </h4>
        );
        i += 1;
        continue;
      }

      // Pipe table
      if (trimmed.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
        const headers = splitTableRow(trimmed);
        i += 2;
        const rows: string[][] = [];
        while (i < lines.length && lines[i].trim().includes('|') && lines[i].trim() !== '') {
          rows.push(splitTableRow(lines[i]));
          i += 1;
        }
        out.push(
          <div key={key++} className="my-3 max-w-full overflow-x-auto rounded-md border border-neutral-200 bg-surface">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-neutral-100 border-b border-neutral-200">
                  {headers.map((h, idx) => (
                    <th key={idx} className="px-3 py-2 font-bold text-neutral-900 whitespace-nowrap">
                      {renderInlineMarkdown(h)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200">
                {rows.map((row, rIdx) => (
                  <tr key={rIdx} className="align-top">
                    {headers.map((_, cIdx) => (
                      <td key={cIdx} className="px-3 py-2 text-neutral-700">
                        {renderInlineMarkdown(row[cIdx] ?? '')}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
        continue;
      }

      // Blockquote
      if (trimmed.startsWith('>')) {
        const quoteLines: string[] = [];
        while (i < lines.length && lines[i].trim().startsWith('>')) {
          quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
          i += 1;
        }
        out.push(
          <blockquote
            key={key++}
            className="my-3 pl-3.5 border-l-2 border-primary-600 text-sm text-neutral-700 bg-neutral-50 py-2 pr-3 rounded-r-sm"
          >
            {renderInlineMarkdown(quoteLines.join(' '))}
          </blockquote>
        );
        continue;
      }

      // Unordered or checkbox list
      if (/^[-*+]\s+/.test(trimmed)) {
        const items: { checked: boolean | null; text: string }[] = [];
        while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
          const itemRaw = lines[i].trim().replace(/^[-*+]\s+/, '');
          const cbMatch = itemRaw.match(/^\[( |x|X)\]\s+(.+)$/);
          if (cbMatch) {
            items.push({ checked: cbMatch[1].toLowerCase() === 'x', text: cbMatch[2] });
          } else {
            items.push({ checked: null, text: itemRaw });
          }
          i += 1;
        }
        out.push(
          <ul key={key++} className="my-2.5 space-y-1.5 text-sm text-neutral-700">
            {items.map((item, idx) => (
              <li key={idx} className="flex items-start gap-2 leading-relaxed">
                {item.checked !== null ? (
                  <span
                    className={`mt-1 w-4 h-4 rounded-sm border flex items-center justify-center shrink-0 ${
                      item.checked
                        ? 'bg-neutral-900 border-neutral-900 text-neutral-50'
                        : 'bg-surface border-neutral-300'
                    }`}
                    aria-hidden="true"
                  >
                    {item.checked && <CheckIcon className="w-3 h-3" />}
                  </span>
                ) : (
                  <span className="mt-2 w-1.5 h-1.5 rounded-full bg-neutral-400 shrink-0" aria-hidden="true" />
                )}
                <span className="min-w-0 break-words">{renderInlineMarkdown(item.text)}</span>
              </li>
            ))}
          </ul>
        );
        continue;
      }

      // Ordered list
      if (/^\d+\.\s+/.test(trimmed)) {
        const items: string[] = [];
        while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
          items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
          i += 1;
        }
        out.push(
          <ol key={key++} className="my-2.5 space-y-1.5 list-decimal pl-5 text-sm text-neutral-700">
            {items.map((item, idx) => (
              <li key={idx} className="leading-relaxed break-words">
                {renderInlineMarkdown(item)}
              </li>
            ))}
          </ol>
        );
        continue;
      }

      // Paragraph
      const paraLines: string[] = [trimmed];
      i += 1;
      while (
        i < lines.length &&
        lines[i].trim() !== '' &&
        !lines[i].trim().startsWith('```') &&
        !lines[i].trim().startsWith('#') &&
        !lines[i].trim().startsWith('>') &&
        !/^[-*+]\s+/.test(lines[i].trim()) &&
        !/^\d+\.\s+/.test(lines[i].trim()) &&
        !(lines[i].trim().includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
      ) {
        paraLines.push(lines[i].trim());
        i += 1;
      }
      out.push(
        <p key={key++} className="my-2.5 text-sm text-neutral-700 leading-relaxed break-words">
          {renderInlineMarkdown(paraLines.join(' '))}
        </p>
      );
    }

    return out;
  }, [content]);

  return <div className="max-w-[65ch] min-w-0 break-words">{blocks}</div>;
}

interface LayoutCatNode {
  category: KnowledgeCategory;
  x: number;
  y: number;
  expanded: boolean;
  docs: { doc: KnowledgeDoc; x: number; y: number }[];
}

interface MindmapLayout {
  rootX: number;
  rootY: number;
  categories: LayoutCatNode[];
  width: number;
  height: number;
}

function computeMindmapLayout(categories: KnowledgeCategory[], expandedIds: Set<string>): MindmapLayout {
  let cursorY = CANVAS_PAD;
  let anyExpanded = false;
  const catNodes: LayoutCatNode[] = [];

  for (const category of categories) {
    const expanded = expandedIds.has(category.id) && category.docs.length > 0;
    if (expanded) anyExpanded = true;

    const docsBlockH = expanded
      ? category.docs.length * DOC_H + Math.max(0, category.docs.length - 1) * DOC_GAP_Y
      : 0;
    const bandH = Math.max(CAT_H, docsBlockH);
    const catX = CANVAS_PAD + ROOT_W + COL_GAP_1;
    const catY = cursorY + (bandH - CAT_H) / 2;

    const docNodes: { doc: KnowledgeDoc; x: number; y: number }[] = [];
    if (expanded) {
      const docsStartY = cursorY + (bandH - docsBlockH) / 2;
      const docX = catX + CAT_W + COL_GAP_2;
      category.docs.forEach((doc, idx) => {
        docNodes.push({
          doc,
          x: docX,
          y: docsStartY + idx * (DOC_H + DOC_GAP_Y),
        });
      });
    }

    catNodes.push({ category, x: catX, y: catY, expanded, docs: docNodes });
    cursorY += bandH + CAT_GAP_Y;
  }

  const height = Math.max(cursorY - CAT_GAP_Y + CANVAS_PAD, ROOT_H + CANVAS_PAD * 2);
  const width =
    CANVAS_PAD +
    ROOT_W +
    COL_GAP_1 +
    CAT_W +
    (anyExpanded ? COL_GAP_2 + DOC_W : 0) +
    CANVAS_PAD;

  const firstCenter = catNodes.length > 0 ? catNodes[0].y + CAT_H / 2 : height / 2;
  const lastCenter = catNodes.length > 0 ? catNodes[catNodes.length - 1].y + CAT_H / 2 : height / 2;
  const rootY = Math.max(CANVAS_PAD, (firstCenter + lastCenter) / 2 - ROOT_H / 2);

  return {
    rootX: CANVAS_PAD,
    rootY,
    categories: catNodes,
    width,
    height,
  };
}

function bezierPath(x1: number, y1: number, x2: number, y2: number): string {
  const mx = x1 + (x2 - x1) * 0.5;
  return `M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`;
}

export function KnowledgeMapView({ openPath = null, backToTool = null, onOpenStudio, ai, onConnect }: KnowledgeMapViewProps) {
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['knowledge-index'],
    queryFn: fetchKnowledgeIndex,
    staleTime: 5 * 60 * 1000,
  });

  const [displayMode, setDisplayMode] = useState<DisplayMode>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'directory' : 'mindmap'
  );
  const [query, setQuery] = useState('');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [selected, setSelected] = useState<{ category: KnowledgeCategory; doc: KnowledgeDoc } | null>(null);

  // Ask AI Chapter Navigator state
  const [askAiOpen, setAskAiOpen] = useState(false);
  const [aiQuestion, setAiQuestion] = useState('');
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<KnowledgeAiResult | null>(null);
  const [highlightedDocId, setHighlightedDocId] = useState<string | null>(null);
  const [focusedSectionId, setFocusedSectionId] = useState<string | null>(null);
  const [focusNonce, setFocusNonce] = useState(0);

  // Copy states
  const contextCacheRef = useRef<string | null>(null);
  const [copyFullState, setCopyFullState] = useState<'idle' | 'loading' | 'copied' | 'error'>('idle');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const copyFullTimer = useRef<number | null>(null);
  const copyItemTimer = useRef<number | null>(null);

  // Mindmap viewport pan & zoom
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const aiInputRef = useRef<HTMLInputElement | null>(null);
  const [transform, setTransform] = useState({ x: 16, y: 16, scale: 0.92 });
  const transformRef = useRef(transform);
  transformRef.current = transform;
  const [dragging, setDragging] = useState(false);
  const [animateCamera, setAnimateCamera] = useState(false);
  const dragOrigin = useRef<{ pointerId: number; startX: number; startY: number; origX: number; origY: number } | null>(
    null
  );
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{
    dist: number;
    scale: number;
    midX: number;
    midY: number;
    origX: number;
    origY: number;
  } | null>(null);
  const hasFittedOnce = useRef(false);

  // Keyboard shortcuts: / focuses search, Ctrl/Cmd+K reveals & focuses Ask AI
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setAskAiOpen(true);
        requestAnimationFrame(() => {
          aiInputRef.current?.focus();
        });
        return;
      }
      if (e.key === '/' && !isEditableTarget(e.target) && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    return () => {
      if (copyFullTimer.current) window.clearTimeout(copyFullTimer.current);
      if (copyItemTimer.current) window.clearTimeout(copyItemTimer.current);
    };
  }, []);

  // Close drawer on Escape
  useEffect(() => {
    if (!selected) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelected(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selected]);

  // Smooth-scroll focused section into view when opened via AI navigator
  useEffect(() => {
    if (!selected || !focusedSectionId) return;
    const timer = window.setTimeout(() => {
      const el = document.getElementById(`section-${focusedSectionId}`);
      if (!el) return;
      const reducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
    }, 60);
    return () => window.clearTimeout(timer);
  }, [selected, focusedSectionId, focusNonce]);

  const openMatch = useCallback(
    (match: KnowledgeAiMatch) => {
      if (!data) return;
      for (const category of data.categories) {
        const doc = category.docs.find((d) => d.id === match.docId);
        if (doc) {
          setQuery('');
          setExpandedIds((prev) => {
            if (prev.has(category.id)) return prev;
            const next = new Set(prev);
            next.add(category.id);
            return next;
          });
          setHighlightedDocId(doc.id);
          setSelected({ category, doc });
          setFocusedSectionId(match.sectionId ?? null);
          setFocusNonce((n) => n + 1);
          return;
        }
      }
    },
    [data]
  );
  // a tool asked for its guide (the "Guide" button in the header): open that document
  const handledGuideNonce = useRef(0);
  useEffect(() => {
    if (!openPath || !data || openPath.nonce === handledGuideNonce.current) return;
    for (const category of data.categories) {
      const doc = category.docs.find((d) => d.path === openPath.path);
      if (doc) {
        handledGuideNonce.current = openPath.nonce;
        setQuery('');
        setExpandedIds((prev) => (prev.has(category.id) ? prev : new Set(prev).add(category.id)));
        setHighlightedDocId(doc.id);
        setSelected({ category, doc });
        return;
      }
    }
  }, [openPath, data]);


  const runAiQuestion = useCallback(
    async (rawQuestion: string) => {
      const trimmed = rawQuestion.trim();
      if (!trimmed || !data || aiBusy) return;
      setAiQuestion(trimmed);
      setAiError(null);
      if (!ai) {
        setPendingQuestion(trimmed);
        onConnect();
        return;
      }
      setAiBusy(true);
      try {
        const res = await askKnowledgeAi(data, trimmed, ai);
        setAiResult(res);
        if (res.primary) {
          openMatch(res.primary);
        }
      } catch (e) {
        setAiError(e instanceof Error ? e.message : 'AI lookup failed.');
      } finally {
        setAiBusy(false);
      }
    },
    [ai, aiBusy, data, onConnect, openMatch]
  );

  // Automatically execute a queued question as soon as the user connects their AI key
  useEffect(() => {
    if (ai && pendingQuestion && data && !aiBusy) {
      const queued = pendingQuestion;
      setPendingQuestion(null);
      void runAiQuestion(queued);
    }
  }, [ai, pendingQuestion, data, aiBusy, runAiQuestion]);

  const trimmedQuery = query.trim().toLowerCase();

  const filteredCategories = useMemo<KnowledgeCategory[]>(() => {
    if (!data) return [];
    if (!trimmedQuery) return data.categories;

    const result: KnowledgeCategory[] = [];
    for (const cat of data.categories) {
      const catMatches =
        cat.label.toLowerCase().includes(trimmedQuery) ||
        cat.dir.toLowerCase().includes(trimmedQuery) ||
        cat.description.toLowerCase().includes(trimmedQuery);

      if (catMatches) {
        result.push(cat);
        continue;
      }

      const matchingDocs = cat.docs.filter(
        (doc) =>
          doc.title.toLowerCase().includes(trimmedQuery) ||
          doc.filename.toLowerCase().includes(trimmedQuery) ||
          doc.path.toLowerCase().includes(trimmedQuery) ||
          doc.summary.toLowerCase().includes(trimmedQuery) ||
          doc.sections.some((sec) => sec.title.toLowerCase().includes(trimmedQuery))
      );

      if (matchingDocs.length > 0) {
        result.push({ ...cat, docs: matchingDocs });
      }
    }
    return result;
  }, [data, trimmedQuery]);

  const effectiveExpanded = useMemo<Set<string>>(() => {
    if (trimmedQuery) {
      return new Set(filteredCategories.map((c) => c.id));
    }
    return expandedIds;
  }, [trimmedQuery, filteredCategories, expandedIds]);

  const layout = useMemo(
    () => computeMindmapLayout(filteredCategories, effectiveExpanded),
    [filteredCategories, effectiveExpanded]
  );

  const fitToViewport = useCallback(
    (targetLayout: MindmapLayout = layout) => {
      const el = viewportRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const scaleX = (rect.width - 36) / targetLayout.width;
      const scaleY = (rect.height - 36) / targetLayout.height;
      const nextScale = Math.min(1.0, Math.max(MIN_SCALE, Math.min(scaleX, scaleY)));

      const scaledW = targetLayout.width * nextScale;
      const scaledH = targetLayout.height * nextScale;
      const nextX = scaledW < rect.width ? Math.round((rect.width - scaledW) / 2) : 18;
      const nextY = scaledH < rect.height ? Math.round((rect.height - scaledH) / 2) : 18;

      setAnimateCamera(true);
      setTransform({ x: nextX, y: nextY, scale: Number(nextScale.toFixed(3)) });
    },
    [layout]
  );

  const focusOnBox = useCallback(
    (
      minX: number,
      minY: number,
      maxX: number,
      maxY: number,
      opts?: { maxScale?: number; anchorXRatio?: number; pad?: number }
    ) => {
      const el = viewportRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const pad = opts?.pad ?? 56;
      const maxS = opts?.maxScale ?? 1.05;
      const anchorX = opts?.anchorXRatio ?? 0.5;
      const boxW = Math.max(1, maxX - minX);
      const boxH = Math.max(1, maxY - minY);
      const availW = Math.max(160, rect.width - pad * 2);
      const availH = Math.max(160, rect.height - pad * 2);
      const nextScale = Math.min(maxS, Math.max(MIN_SCALE, Math.min(availW / boxW, availH / boxH)));

      const cx = (minX + maxX) / 2;
      const cy = (minY + maxY) / 2;
      const nextX = Math.round(rect.width * anchorX - cx * nextScale);
      const nextY = Math.round(rect.height * 0.5 - cy * nextScale);

      setAnimateCamera(true);
      setTransform({ x: nextX, y: nextY, scale: Number(nextScale.toFixed(3)) });
    },
    []
  );

  // Wheel scroll to pan & Ctrl/Pinch+Wheel to zoom toward cursor
  useEffect(() => {
    const el = viewportRef.current;
    if (!el || displayMode !== 'mindmap') return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setAnimateCamera(false);
      if (e.ctrlKey || e.metaKey) {
        const rect = el.getBoundingClientRect();
        const cursorX = e.clientX - rect.left;
        const cursorY = e.clientY - rect.top;
        const factor = Math.exp(-e.deltaY * 0.0025);
        setTransform((prev) => {
          const nextScale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, Number((prev.scale * factor).toFixed(3))));
          const ratio = nextScale / prev.scale;
          return {
            x: cursorX - (cursorX - prev.x) * ratio,
            y: cursorY - (cursorY - prev.y) * ratio,
            scale: nextScale,
          };
        });
      } else {
        setTransform((prev) => ({
          ...prev,
          x: prev.x - e.deltaX,
          y: prev.y - e.deltaY,
        }));
      }
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [displayMode, data]);

  // Auto-fit once when index arrives and mindmap is visible
  useEffect(() => {
    if (data && displayMode === 'mindmap' && !hasFittedOnce.current) {
      hasFittedOnce.current = true;
      requestAnimationFrame(() => fitToViewport(layout));
    }
  }, [data, displayMode, fitToViewport, layout]);

  const toggleCategory = (catId: string) => {
    const willExpand = !effectiveExpanded.has(catId);
    const nextExpanded = new Set(expandedIds);
    if (nextExpanded.has(catId)) {
      nextExpanded.delete(catId);
    } else {
      nextExpanded.add(catId);
    }
    setExpandedIds(nextExpanded);

    if (displayMode === 'mindmap') {
      const nextLayout = computeMindmapLayout(filteredCategories, nextExpanded);
      const targetCat = nextLayout.categories.find((c) => c.category.id === catId);
      if (targetCat) {
        requestAnimationFrame(() => {
          if (willExpand && targetCat.docs.length > 0) {
            const minX = targetCat.x;
            const maxX = targetCat.docs[0].x + DOC_W;
            const minY = Math.min(targetCat.y, ...targetCat.docs.map((d) => d.y));
            const maxY = Math.max(targetCat.y + CAT_H, ...targetCat.docs.map((d) => d.y + DOC_H));
            focusOnBox(minX, minY, maxX, maxY, { maxScale: 1.02, pad: 48 });
          } else {
            focusOnBox(targetCat.x, targetCat.y, targetCat.x + CAT_W, targetCat.y + CAT_H, {
              maxScale: 0.95,
              pad: 64,
            });
          }
        });
      }
    }
  };

  const expandAll = () => {
    if (!data) return;
    setExpandedIds(new Set(data.categories.map((c) => c.id)));
  };

  const collapseAll = () => {
    setExpandedIds(new Set());
  };

  const zoomBy = (delta: number) => {
    setAnimateCamera(true);
    setTransform((prev) => {
      const nextScale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, Number((prev.scale + delta).toFixed(2))));
      return { ...prev, scale: nextScale };
    });
  };

  const handleCopyFullContext = async () => {
    if (copyFullState === 'loading') return;
    setCopyFullState('loading');
    try {
      let text = contextCacheRef.current;
      if (!text) {
        text = await fetchFullKnowledgeContext();
        contextCacheRef.current = text;
      }
      const ok = await copyToClipboard(text);
      setCopyFullState(ok ? 'copied' : 'error');
    } catch {
      setCopyFullState('error');
    }
    if (copyFullTimer.current) window.clearTimeout(copyFullTimer.current);
    copyFullTimer.current = window.setTimeout(() => setCopyFullState('idle'), 2200);
  };

  const handleCopyText = async (key: string, text: string) => {
    const ok = await copyToClipboard(text);
    if (!ok) return;
    setCopiedKey(key);
    if (copyItemTimer.current) window.clearTimeout(copyItemTimer.current);
    copyItemTimer.current = window.setTimeout(() => setCopiedKey(null), 2200);
  };

  const handleCopyAll = () => {
    void handleCopyFullContext();
  };

  const handleCopyCategory = (cat: KnowledgeCategory) => {
    void handleCopyText(`cat:${cat.id}`, buildCategoryContext(cat));
  };

  const handleCopyDoc = (doc: KnowledgeDoc) => {
    void handleCopyText(`doc:${doc.id}`, doc.content);
  };

  const handleCanvasPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (pointersRef.current.size === 0 && target?.closest('button, [data-node="true"]')) return;

    e.currentTarget.setPointerCapture(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    setAnimateCamera(false);

    if (pointersRef.current.size === 1) {
      const curr = transformRef.current;
      dragOrigin.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        origX: curr.x,
        origY: curr.y,
      };
      pinchRef.current = null;
      setDragging(true);
    } else if (pointersRef.current.size === 2) {
      const [p1, p2] = Array.from(pointersRef.current.values());
      const rect = e.currentTarget.getBoundingClientRect();
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      const midX = (p1.x + p2.x) / 2 - rect.left;
      const midY = (p1.y + p2.y) / 2 - rect.top;
      const curr = transformRef.current;
      pinchRef.current = {
        dist: Math.max(dist, 1),
        scale: curr.scale,
        midX,
        midY,
        origX: curr.x,
        origY: curr.y,
      };
      dragOrigin.current = null;
      setDragging(true);
    }
  };

  const handleCanvasPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size >= 2 && pinchRef.current) {
      const [p1, p2] = Array.from(pointersRef.current.values());
      const rect = e.currentTarget.getBoundingClientRect();
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      const midX = (p1.x + p2.x) / 2 - rect.left;
      const midY = (p1.y + p2.y) / 2 - rect.top;
      const start = pinchRef.current;
      const rawScale = start.scale * (dist / start.dist);
      const nextScale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, Number(rawScale.toFixed(3))));
      const ratio = nextScale / start.scale;
      setTransform({
        x: midX - (start.midX - start.origX) * ratio,
        y: midY - (start.midY - start.origY) * ratio,
        scale: nextScale,
      });
      return;
    }

    const origin = dragOrigin.current;
    if (!origin || origin.pointerId !== e.pointerId) return;
    setTransform((prev) => ({
      ...prev,
      x: origin.origX + (e.clientX - origin.startX),
      y: origin.origY + (e.clientY - origin.startY),
    }));
  };

  const handleCanvasPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if capture was already released
      }
    }

    if (pointersRef.current.size < 2) {
      pinchRef.current = null;
    }

    if (pointersRef.current.size === 1) {
      const [[remainingId, pt]] = Array.from(pointersRef.current.entries());
      const curr = transformRef.current;
      dragOrigin.current = {
        pointerId: remainingId,
        startX: pt.x,
        startY: pt.y,
        origX: curr.x,
        origY: curr.y,
      };
      setDragging(true);
    } else if (pointersRef.current.size === 0) {
      dragOrigin.current = null;
      setDragging(false);
    }
  };

  // Loading state
  if (isLoading) {
    return (
      <div className="space-y-3" aria-busy="true" aria-label="Loading repository knowledge map">
        <div className="bg-surface rounded-lg border border-neutral-200 shadow-elevation-1 p-2.5 flex flex-wrap items-center gap-2">
          <div className="skeleton h-11 w-full sm:flex-1 sm:min-w-[200px]" />
          <div className="skeleton h-11 w-24 sm:w-28" />
          <div className="skeleton h-11 w-28 sm:w-32" />
          <div className="skeleton h-11 flex-1 sm:flex-initial sm:w-36" />
        </div>
        <div className="bg-surface rounded-lg border border-neutral-200 shadow-elevation-1 p-6 grid grid-cols-1 md:grid-cols-3 gap-4 min-h-[560px] h-[75svh]">
          <div className="skeleton h-32 self-center" />
          <div className="space-y-3 self-center">
            <div className="skeleton h-20" />
            <div className="skeleton h-20" />
            <div className="skeleton h-20" />
            <div className="skeleton h-20" />
          </div>
          <div className="space-y-3 self-center">
            <div className="skeleton h-16" />
            <div className="skeleton h-16" />
            <div className="skeleton h-16" />
          </div>
        </div>
      </div>
    );
  }

  // Error state
  if (isError || !data) {
    const msg = error instanceof Error ? error.message : 'Unable to load the knowledge index.';
    return (
      <div
        className="bg-surface rounded-lg border border-red-200 shadow-elevation-1 p-6 max-w-xl mx-auto my-8 space-y-4"
        role="alert"
      >
        <div className="flex items-start gap-3">
          <span className="w-10 h-10 rounded-md bg-red-50 border border-red-200 text-red-700 flex items-center justify-center shrink-0">
            <AlertIcon className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-neutral-900">Knowledge index unavailable</h2>
            <p className="text-sm text-neutral-600 mt-1">{msg}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => refetch()}
            className="t-press inline-flex items-center gap-2 px-4 min-h-[48px] rounded-md bg-primary-600 hover:bg-primary-700 text-white text-sm font-medium"
          >
            <RefreshIcon className="w-4 h-4" />
            <span>Retry</span>
          </button>
          <button
            type="button"
            onClick={onOpenStudio}
            className="t-press inline-flex items-center gap-2 px-4 min-h-[48px] rounded-md border border-neutral-300 bg-surface hover:bg-neutral-50 text-neutral-900 text-sm font-medium"
          >
            <TypeStudioIcon className="w-4 h-4" />
            <span>Open FontGen Studio</span>
          </button>
        </div>
      </div>
    );
  }

  const { stats } = data;
  const totalMatches = filteredCategories.reduce((acc, c) => acc + c.docs.length, 0);

  return (
    <div className="space-y-3">
      {/* Single Compact Top Bar */}
      <section aria-label="Knowledge Map Controls" className="space-y-2.5 min-w-0">
        <div className="bg-surface border border-neutral-200 rounded-lg shadow-elevation-1 p-2.5 flex flex-wrap sm:flex-nowrap items-center gap-2">
          {/* Search Input */}
          <div className="relative w-full sm:flex-1 sm:min-w-[200px]">
            <SearchIcon className="w-4 h-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search guides, folders, or H2 sections…"
              aria-label="Search repository guides"
              className="w-full min-h-[44px] pl-9 pr-10 rounded-md border border-neutral-200 bg-surface-subtle text-sm text-neutral-900 placeholder:text-neutral-500 focus:bg-surface focus:border-neutral-900 transition-colors"
            />
            {!query && (
              <kbd
                aria-hidden="true"
                className="hidden sm:inline-flex pointer-events-none items-center px-1.5 py-0.5 rounded border border-neutral-300 bg-surface font-mono text-[11px] text-neutral-500 absolute right-2.5 top-1/2 -translate-y-1/2 leading-none"
              >
                /
              </kbd>
            )}
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="t-press absolute right-1 top-1/2 -translate-y-1/2 w-9 h-9 rounded-md flex items-center justify-center text-neutral-500 hover:text-neutral-900 hover:bg-neutral-200/70"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 sm:gap-2 w-full sm:w-auto">
            {/* Ask AI Toggle Pill */}
            <button
              type="button"
              onClick={() => {
                setAskAiOpen((prev) => {
                  const next = !prev;
                  if (next) {
                    requestAnimationFrame(() => aiInputRef.current?.focus());
                  }
                  return next;
                });
              }}
              aria-expanded={askAiOpen}
              className={`t-press shrink-0 inline-flex items-center justify-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 min-h-[44px] rounded-md border text-xs font-medium whitespace-nowrap transition-colors ${
                askAiOpen || aiResult
                  ? 'bg-neutral-900 border-neutral-900 text-neutral-50 shadow-elevation-1'
                  : 'bg-surface-subtle border-neutral-200 hover:bg-neutral-100 hover:border-neutral-300 text-neutral-800'
              }`}
            >
              <SparkIcon
                className={`w-4 h-4 shrink-0 ${
                  askAiOpen || aiResult ? 'text-primary-400' : 'text-primary-600'
                }`}
              />
              <span>Ask AI</span>
              <kbd
                aria-hidden="true"
                className={`hidden sm:inline-flex items-center px-1.5 py-0.5 rounded font-mono text-[10px] leading-none border ${
                  askAiOpen || aiResult
                    ? 'border-neutral-700 bg-neutral-800 text-neutral-300'
                    : 'border-neutral-300 bg-surface text-neutral-500'
                }`}
              >
                ⌘K
              </kbd>
            </button>

            {/* View Toggle: Map / List */}
            <div
              className="inline-flex items-center p-0.5 rounded-md bg-neutral-100 border border-neutral-200 gap-0.5 shrink-0 min-h-[44px]"
              role="group"
              aria-label="Display mode"
            >
              <button
                type="button"
                onClick={() => setDisplayMode('mindmap')}
                aria-pressed={displayMode === 'mindmap'}
                className={`t-press inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 min-h-[40px] rounded-[5px] text-xs font-medium whitespace-nowrap transition-colors ${
                  displayMode === 'mindmap'
                    ? 'bg-neutral-900 text-neutral-50 shadow-elevation-1'
                    : 'text-neutral-600 hover:text-neutral-900 hover:bg-neutral-200/70'
                }`}
              >
                <MindmapIcon className="w-4 h-4 shrink-0" />
                <span>Map</span>
              </button>
              <button
                type="button"
                onClick={() => setDisplayMode('directory')}
                aria-pressed={displayMode === 'directory'}
                className={`t-press inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 min-h-[40px] rounded-[5px] text-xs font-medium whitespace-nowrap transition-colors ${
                  displayMode === 'directory'
                    ? 'bg-neutral-900 text-neutral-50 shadow-elevation-1'
                    : 'text-neutral-600 hover:text-neutral-900 hover:bg-neutral-200/70'
                }`}
              >
                <ListTreeIcon className="w-4 h-4 shrink-0" />
                <span>List</span>
              </button>
            </div>

            {/* Primary CTA: Copy Context */}
            <button
              type="button"
              onClick={handleCopyFullContext}
              disabled={copyFullState === 'loading'}
              title={`Copy full repo context (${formatTokenCount(stats.estimatedTokens)} · excludes FontGen)`}
              className="t-press flex-1 sm:flex-initial shrink-0 inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-4 min-h-[44px] rounded-md bg-primary-600 hover:bg-primary-700 disabled:opacity-70 text-white text-xs sm:text-sm font-medium whitespace-nowrap shadow-elevation-1 transition-colors"
            >
              {copyFullState === 'copied' ? (
                <>
                  <CheckIcon className="w-4 h-4 t-success-check shrink-0" />
                  <span className="t-success-check">Copied {formatTokenCount(stats.estimatedTokens)}</span>
                </>
              ) : copyFullState === 'loading' ? (
                <>
                  <span className="spinner !w-4 !h-4 !border-white/30 !border-t-white" aria-hidden="true" />
                  <span>Preparing…</span>
                </>
              ) : copyFullState === 'error' ? (
                <>
                  <AlertIcon className="w-4 h-4 shrink-0" />
                  <span>Retry copy</span>
                </>
              ) : (
                <>
                  <CopyIcon className="w-4 h-4 shrink-0" />
                  <span>Copy Context</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Progressive Disclosure: Compact Inline Ask AI Drawer */}
        {askAiOpen && (
          <div className="t-panel-reveal bg-surface border border-neutral-200 rounded-lg shadow-elevation-1 p-3 space-y-2.5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!ai && !aiQuestion.trim()) {
                  onConnect();
                  return;
                }
                void runAiQuestion(aiQuestion);
              }}
              className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
              aria-label="Ask AI Chapter Navigator"
            >
              <div className="relative w-full sm:flex-1 min-w-0">
                <SparkIcon className="w-4 h-4 text-primary-600 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={aiInputRef}
                  type="text"
                  value={aiQuestion}
                  onChange={(e) => setAiQuestion(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape' && !selected) {
                      e.stopPropagation();
                      setAskAiOpen(false);
                    }
                  }}
                  placeholder="Ask AI about any principle, rule or UX pattern…"
                  aria-label="Ask AI about any principle, rule or UX pattern"
                  disabled={aiBusy}
                  className="w-full min-h-[44px] pl-9 pr-10 rounded-md border border-neutral-300 bg-surface-subtle text-sm text-neutral-900 placeholder:text-neutral-500 focus:bg-surface focus:border-primary-600 disabled:opacity-70 transition-colors"
                />
                {aiQuestion && !aiBusy && (
                  <button
                    type="button"
                    onClick={() => setAiQuestion('')}
                    aria-label="Clear AI question"
                    className="t-press absolute right-1 top-1/2 -translate-y-1/2 w-9 h-9 rounded-md flex items-center justify-center text-neutral-500 hover:text-neutral-900 hover:bg-neutral-200/70"
                  >
                    <CloseIcon className="w-4 h-4" />
                  </button>
                )}
              </div>

              <button
                type="submit"
                disabled={aiBusy || (Boolean(ai) && !aiQuestion.trim())}
                className="t-press shrink-0 inline-flex items-center justify-center gap-2 px-4 min-h-[44px] rounded-md bg-neutral-900 hover:bg-neutral-800 disabled:opacity-60 text-neutral-50 text-xs sm:text-sm font-medium shadow-elevation-1 transition-colors"
              >
                {aiBusy ? (
                  <>
                    <span className="spinner !w-4 !h-4 !border-white/30 !border-t-white" aria-hidden="true" />
                    <span>Searching…</span>
                  </>
                ) : ai ? (
                  <>
                    <SendIcon className="w-4 h-4 shrink-0" />
                    <span>Ask AI</span>
                  </>
                ) : (
                  <>
                    <SparkIcon className="w-4 h-4 shrink-0" />
                    <span>{aiQuestion.trim() ? 'Ask AI · Connect key' : 'Connect AI key'}</span>
                  </>
                )}
              </button>
            </form>

            {!aiResult && !aiBusy && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-neutral-500 mr-1">Try:</span>
                {AI_EXAMPLE_CHIPS.map((example) => (
                  <button
                    key={example}
                    type="button"
                    onClick={() => void runAiQuestion(example)}
                    className="t-press inline-flex items-center gap-1.5 px-3 min-h-[34px] rounded-pill border border-neutral-200 bg-surface-subtle hover:bg-neutral-100 hover:border-neutral-300 text-xs font-medium text-neutral-700 hover:text-neutral-900 transition-colors"
                  >
                    <SparkIcon className="w-3 h-3 text-primary-600 shrink-0" />
                    <span>{example}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Inline AI Loading Status */}
        {aiBusy && (
          <div
            className="flex items-center gap-2.5 text-xs text-neutral-600 px-3 py-2 bg-surface border border-neutral-200 rounded-md"
            role="status"
            aria-live="polite"
          >
            <span className="spinner !w-3.5 !h-3.5" aria-hidden="true" />
            <span>Searching knowledge map…</span>
          </div>
        )}

        {/* AI Error Banner */}
        {aiError && (
          <div
            className="t-shake flex items-start justify-between gap-2.5 text-sm text-red-800 bg-red-50 border border-red-200 rounded-md p-3"
            role="alert"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <AlertIcon className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
              <span className="min-w-0">{aiError}</span>
            </div>
            <button
              type="button"
              onClick={() => setAiError(null)}
              aria-label="Dismiss AI error"
              className="t-press shrink-0 w-8 h-8 rounded-md flex items-center justify-center text-red-700 hover:bg-red-100"
            >
              <CloseIcon className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* AI Answer Banner */}
        {aiResult && !aiBusy && (
          <div
            className="t-panel-reveal bg-primary-50/60 border border-primary-200 rounded-lg p-4 space-y-3"
            role="region"
            aria-label="AI Answer"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <span className="w-7 h-7 rounded-md bg-primary-600 text-white flex items-center justify-center shrink-0 mt-0.5">
                  <SparkIcon className="w-4 h-4" />
                </span>
                <p className="text-sm text-neutral-900 leading-relaxed max-w-[65ch]">
                  {aiResult.answer}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAiResult(null);
                  setHighlightedDocId(null);
                  setFocusedSectionId(null);
                }}
                aria-label="Dismiss AI answer"
                className="t-press shrink-0 w-10 h-10 rounded-md flex items-center justify-center text-neutral-600 hover:text-neutral-900 hover:bg-primary-100/70"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </div>

            {(aiResult.primary || aiResult.related.length > 0) && (
              <div className="flex flex-wrap items-center gap-2 pl-0 sm:pl-9">
                {aiResult.primary && (
                  <button
                    type="button"
                    onClick={() => openMatch(aiResult.primary!)}
                    className="t-press inline-flex items-center gap-1.5 px-3.5 min-h-[44px] rounded-md bg-primary-600 hover:bg-primary-700 text-white text-xs font-medium shadow-elevation-1 transition-colors"
                  >
                    <FileTextIcon className="w-3.5 h-3.5 shrink-0" />
                    <span>{aiResult.primary.label}</span>
                  </button>
                )}
                {aiResult.related.map((rel) => (
                  <button
                    key={`${rel.docId}:${rel.sectionId ?? ''}`}
                    type="button"
                    onClick={() => openMatch(rel)}
                    className="t-press inline-flex items-center gap-1.5 px-3 min-h-[44px] rounded-md border border-primary-200 bg-surface hover:bg-primary-50 text-neutral-900 text-xs font-medium transition-colors"
                  >
                    <ChevronRightIcon className="w-3.5 h-3.5 text-primary-700 shrink-0" />
                    <span>{rel.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Empty Search State */}
      {filteredCategories.length === 0 ? (
        <section className="bg-surface rounded-lg border border-neutral-200 shadow-elevation-1 p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-md bg-neutral-100 border border-neutral-200 text-neutral-500 mx-auto flex items-center justify-center">
            <SearchIcon className="w-5 h-5" />
          </div>
          <h2 className="text-base font-bold text-neutral-900">No guides matched “{query}”</h2>
          <p className="text-sm text-neutral-600 max-w-md mx-auto">
            Try searching for a folder name like <code className="font-mono text-xs bg-neutral-100 px-1.5 py-0.5 rounded-sm">KERN</code>, a topic like <code className="font-mono text-xs bg-neutral-100 px-1.5 py-0.5 rounded-sm">motion</code>, or clear the filter.
          </p>
          <button
            type="button"
            onClick={() => setQuery('')}
            className="t-press inline-flex items-center gap-2 px-4 min-h-[48px] rounded-md bg-neutral-900 hover:bg-neutral-800 text-neutral-50 text-sm font-medium"
          >
            <CloseIcon className="w-4 h-4" />
            <span>Clear search</span>
          </button>
        </section>
      ) : displayMode === 'mindmap' ? (
        /* Interactive Mindmap Canvas */
        <section
          className="bg-surface rounded-lg border border-neutral-200 shadow-elevation-1 overflow-hidden relative"
          aria-label="Interactive Knowledge Mindmap"
        >
          {/* Quiet Top-Left Stats Chip */}
          <div
            className="absolute top-3 left-3 z-10 pointer-events-none inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-surface/90 backdrop-blur-sm border border-neutral-200/90 text-xs font-medium text-neutral-600 shadow-elevation-1"
            aria-live="polite"
          >
            <span>
              {trimmedQuery
                ? `${totalMatches} ${totalMatches === 1 ? 'guide' : 'guides'} · ${filteredCategories.length} ${filteredCategories.length === 1 ? 'folder' : 'folders'}`
                : `${stats.documents} guides · ${stats.sections} sections`}
            </span>
          </div>

          {/* Floating Bottom-Left Canvas Controls Pill (Miro / Excalidraw style) */}
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute inset-x-2 sm:inset-x-auto sm:left-3 bottom-3 z-10 w-fit max-w-[calc(100%-1rem)] overflow-x-auto no-scrollbar inline-flex items-center gap-1 p-1 rounded-full bg-surface/95 backdrop-blur-sm border border-neutral-200 shadow-elevation-2"
            role="group"
            aria-label="Mindmap canvas controls"
          >
            <button
              type="button"
              onClick={() => zoomBy(-0.15)}
              aria-label="Zoom out"
              title="Zoom out"
              className="t-press shrink-0 w-9 h-9 rounded-full hover:bg-neutral-100 text-neutral-700 hover:text-neutral-900 flex items-center justify-center transition-colors"
            >
              <ZoomOutIcon className="w-4 h-4" />
            </button>
            <span className="px-1.5 font-mono text-[11px] font-medium text-neutral-600 tabular-nums select-none min-w-[42px] text-center shrink-0">
              {Math.round(transform.scale * 100)}%
            </span>
            <button
              type="button"
              onClick={() => zoomBy(0.15)}
              aria-label="Zoom in"
              title="Zoom in"
              className="t-press shrink-0 w-9 h-9 rounded-full hover:bg-neutral-100 text-neutral-700 hover:text-neutral-900 flex items-center justify-center transition-colors"
            >
              <ZoomInIcon className="w-4 h-4" />
            </button>
            <span className="w-px h-4 bg-neutral-200 mx-0.5 shrink-0" aria-hidden="true" />
            <button
              type="button"
              onClick={() => fitToViewport(layout)}
              aria-label="Fit mindmap to view"
              title="Fit to view"
              className="t-press shrink-0 inline-flex items-center gap-1 px-2.5 h-9 rounded-full hover:bg-neutral-100 text-xs font-medium text-neutral-700 hover:text-neutral-900 whitespace-nowrap transition-colors"
            >
              <MaximizeIcon className="w-3.5 h-3.5 shrink-0" />
              <span>Fit</span>
            </button>
            <span className="w-px h-4 bg-neutral-200 mx-0.5 hidden sm:block shrink-0" aria-hidden="true" />
            <button
              type="button"
              onClick={expandAll}
              className="t-press shrink-0 hidden sm:inline-flex items-center px-2.5 h-9 rounded-full hover:bg-neutral-100 text-xs font-medium text-neutral-700 hover:text-neutral-900 whitespace-nowrap transition-colors"
            >
              Expand all
            </button>
            <button
              type="button"
              onClick={collapseAll}
              className="t-press shrink-0 hidden sm:inline-flex items-center px-2.5 h-9 rounded-full hover:bg-neutral-100 text-xs font-medium text-neutral-700 hover:text-neutral-900 whitespace-nowrap transition-colors"
            >
              Collapse all
            </button>
          </div>

          <div
            ref={viewportRef}
            onPointerDown={handleCanvasPointerDown}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={handleCanvasPointerUp}
            onPointerCancel={handleCanvasPointerUp}
            className={`relative w-full min-h-[440px] h-[calc(100svh-240px)] sm:min-h-[580px] sm:h-[calc(100svh-164px)] overflow-hidden select-none touch-none ${
              dragging ? 'cursor-grabbing' : 'cursor-grab'
            }`}
            style={{
              backgroundColor: 'var(--bg-canvas)',
              backgroundImage: 'radial-gradient(hsl(34 15% 81% / 0.85) 1px, transparent 1px)',
              backgroundSize: '20px 20px',
            }}
          >
            <div
              style={{
                width: layout.width,
                height: layout.height,
                transform: `translate3d(${transform.x}px, ${transform.y}px, 0) scale(${transform.scale})`,
                transformOrigin: '0 0',
                willChange: 'transform',
                transition: animateCamera ? 'transform 320ms var(--ease-smooth-out, cubic-bezier(0.22, 1, 0.36, 1))' : 'none',
              }}
              className="relative"
            >
              {/* SVG Connector Layer */}
              <svg
                width={layout.width}
                height={layout.height}
                className="absolute inset-0 pointer-events-none"
                aria-hidden="true"
              >
                {layout.categories.map((catNode) => {
                  const accent = ACCENT_THEMES[catNode.category.accent] ?? ACCENT_THEMES.stone;
                  const rootEdge = bezierPath(
                    layout.rootX + ROOT_W,
                    layout.rootY + ROOT_H / 2,
                    catNode.x,
                    catNode.y + CAT_H / 2
                  );
                  return (
                    <Fragment key={catNode.category.id}>
                      <path
                        d={rootEdge}
                        fill="none"
                        stroke={catNode.expanded ? accent.stroke : '#c7c1b6'}
                        strokeWidth={catNode.expanded ? 2.25 : 1.5}
                        strokeOpacity={catNode.expanded ? 0.85 : 0.9}
                      />
                      {catNode.docs.map((docNode) => {
                        const docEdge = bezierPath(
                          catNode.x + CAT_W,
                          catNode.y + CAT_H / 2,
                          docNode.x,
                          docNode.y + DOC_H / 2
                        );
                        return (
                          <path
                            key={docNode.doc.id}
                            d={docEdge}
                            fill="none"
                            stroke={accent.stroke}
                            strokeWidth={1.75}
                            strokeOpacity={0.65}
                          />
                        );
                      })}
                    </Fragment>
                  );
                })}
              </svg>

              {/* Column 0: Root Node */}
              <div
                data-node="true"
                style={{
                  left: layout.rootX,
                  top: layout.rootY,
                  width: ROOT_W,
                  height: ROOT_H,
                }}
                className="absolute rounded-lg bg-neutral-900 text-neutral-50 border border-neutral-800 shadow-elevation-2 overflow-hidden flex items-stretch"
              >
                <button
                  type="button"
                  onClick={() => fitToViewport(layout)}
                  className="t-press flex-1 min-w-0 p-4 pr-2 text-left flex flex-col justify-between hover:bg-neutral-800 transition-colors"
                  title="Click to center and fit mindmap"
                >
                  <div className="flex items-center gap-2">
                    <MindmapIcon className="w-4 h-4 text-neutral-300 shrink-0" />
                    <span className="text-[11px] font-mono uppercase tracking-wider text-neutral-400 truncate">
                      Repository Root
                    </span>
                  </div>
                  <div className="min-w-0">
                    <span className="block text-base font-bold leading-snug tracking-tight truncate">
                      Design &amp; Web Framework
                    </span>
                    <span className="block text-xs text-neutral-300 mt-1 truncate">
                      {stats.categories} folders · {stats.documents} guides
                    </span>
                  </div>
                </button>
                <div className="shrink-0 flex items-start p-2.5 pl-0">
                  <button
                    type="button"
                    disabled={copyFullState === 'loading'}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleCopyAll();
                    }}
                    title="Copy full repo context"
                    aria-label="Copy full repo context"
                    className="t-press w-9 h-9 rounded-md border border-neutral-700 bg-neutral-800/80 hover:bg-neutral-700 text-neutral-200 hover:text-white disabled:opacity-60 flex items-center justify-center transition-colors"
                  >
                    {copyFullState === 'copied' ? (
                      <CheckIcon className="w-4 h-4 text-emerald-400 t-success-check" />
                    ) : copyFullState === 'loading' ? (
                      <span className="spinner !w-3.5 !h-3.5 !border-white/30 !border-t-white" aria-hidden="true" />
                    ) : (
                      <CopyIcon className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              {/* Column 1: Category Nodes + Column 2: Document Nodes */}
              {layout.categories.map((catNode) => {
                const { category, expanded, docs } = catNode;
                const accent = ACCENT_THEMES[category.accent] ?? ACCENT_THEMES.stone;
                const isCatCopied = copiedKey === `cat:${category.id}`;

                return (
                  <Fragment key={category.id}>
                    <div
                      data-node="true"
                      style={{
                        left: catNode.x,
                        top: catNode.y,
                        width: CAT_W,
                        height: CAT_H,
                      }}
                      className={`t-hover-lift absolute rounded-md bg-surface border overflow-hidden flex items-stretch shadow-elevation-1 ${
                        expanded ? 'border-neutral-900 ring-1 ring-neutral-900/10' : 'border-neutral-200 hover:border-neutral-400'
                      }`}
                    >
                      <span className={`absolute inset-y-0 left-0 w-1.5 ${accent.bar}`} aria-hidden="true" />
                      <button
                        type="button"
                        onClick={() => toggleCategory(category.id)}
                        aria-expanded={expanded}
                        className="t-press flex-1 min-w-0 h-full text-left flex flex-col justify-between p-3.5 pl-4 pr-2 hover:bg-neutral-50/70 transition-colors"
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-neutral-500 truncate">
                            <FolderIcon className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{category.dir}</span>
                          </span>
                          <span className="inline-flex items-center gap-1 shrink-0">
                            <span
                              className={`px-2 py-0.5 rounded-pill border text-[11px] font-medium ${accent.badge}`}
                            >
                              {category.docs.length}
                            </span>
                            <ChevronRightIcon
                              className={`w-4 h-4 text-neutral-500 transition-transform duration-200 ${
                                expanded ? 'rotate-90 text-neutral-900' : ''
                              }`}
                            />
                          </span>
                        </div>
                        <div className="min-w-0">
                          <span className="block text-sm font-bold text-neutral-900 leading-tight truncate">
                            {category.label}
                          </span>
                          <span className="block text-xs text-neutral-600 truncate mt-0.5">
                            {category.description}
                          </span>
                        </div>
                      </button>
                      <div className="shrink-0 flex items-center pr-2.5">
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleCopyCategory(category);
                          }}
                          title={`Copy ${category.label}`}
                          aria-label={`Copy ${category.label}`}
                          className="t-press w-9 h-9 rounded-md border border-neutral-200 bg-surface-subtle hover:bg-neutral-100 hover:border-neutral-300 text-neutral-600 hover:text-neutral-900 flex items-center justify-center transition-colors"
                        >
                          {isCatCopied ? (
                            <CheckIcon className="w-4 h-4 text-emerald-700 t-success-check" />
                          ) : (
                            <CopyIcon className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    {docs.map(({ doc, x, y }) => {
                      const isActive = selected?.doc.id === doc.id;
                      const isHighlighted = highlightedDocId === doc.id;
                      const isDocCopied = copiedKey === `doc:${doc.id}`;
                      return (
                        <div
                          key={doc.id}
                          data-node="true"
                          style={{
                            left: x,
                            top: y,
                            width: DOC_W,
                            height: DOC_H,
                          }}
                          className={`t-hover-lift absolute rounded-md bg-surface border overflow-hidden flex items-stretch shadow-elevation-1 ${
                            isHighlighted
                              ? 'border-primary-600 ring-2 ring-primary-600'
                              : isActive
                                ? 'border-primary-600 ring-2 ring-primary-600/20'
                                : 'border-neutral-200 hover:border-neutral-400'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              focusOnBox(x, y, x + DOC_W, y + DOC_H, { maxScale: 1.08, anchorXRatio: 0.36, pad: 48 });
                              setFocusedSectionId(null);
                              setSelected({ category, doc });
                            }}
                            className="t-press flex-1 min-w-0 h-full text-left px-3.5 py-2.5 pr-2 flex flex-col justify-between hover:bg-neutral-50/70 transition-colors"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-neutral-500 truncate">
                                <span className={`w-2 h-2 rounded-full shrink-0 ${accent.dot}`} aria-hidden="true" />
                                <span className="truncate">{doc.filename}</span>
                              </span>
                              <span className="text-[11px] text-neutral-500 shrink-0 font-medium">
                                {doc.sections.length} {doc.sections.length === 1 ? 'sec' : 'secs'}
                              </span>
                            </div>
                            <span className="block text-sm font-bold text-neutral-900 leading-snug truncate">
                              {doc.title}
                            </span>
                          </button>
                          <div className="shrink-0 flex items-center pr-2">
                            <button
                              type="button"
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleCopyDoc(doc);
                              }}
                              title={`Copy ${doc.title}`}
                              aria-label={`Copy ${doc.title}`}
                              className="t-press w-9 h-9 rounded-md border border-neutral-200 bg-surface-subtle hover:bg-neutral-100 hover:border-neutral-300 text-neutral-600 hover:text-neutral-900 flex items-center justify-center transition-colors"
                            >
                              {isDocCopied ? (
                                <CheckIcon className="w-4 h-4 text-emerald-700 t-success-check" />
                              ) : (
                                <CopyIcon className="w-4 h-4" />
                              )}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </Fragment>
                );
              })}
            </div>
          </div>
        </section>
      ) : (
        /* Directory Tree View (Alternative & Mobile-First) */
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4" aria-label="Knowledge Directory Tree">
          {filteredCategories.map((category) => {
            const accent = ACCENT_THEMES[category.accent] ?? ACCENT_THEMES.stone;
            const catCopyKey = `cat:${category.id}`;
            const isCatCopied = copiedKey === catCopyKey;
            const isDefaultOpen = Boolean(trimmedQuery) || category.id === 'kern';

            return (
              <article
                key={category.id}
                className="bg-surface rounded-lg border border-neutral-200 shadow-elevation-1 overflow-hidden flex flex-col"
              >
                <div className={`h-1.5 w-full ${accent.bar}`} aria-hidden="true" />
                <div className="p-4 space-y-3 flex-1 flex flex-col">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <span className="inline-flex items-center gap-1.5 font-mono text-xs text-neutral-500">
                        <FolderIcon className="w-3.5 h-3.5 shrink-0" />
                        <span>{category.dir}</span>
                      </span>
                      <h2 className="text-base font-bold text-neutral-900 leading-tight mt-0.5">
                        {category.label}
                      </h2>
                      <p className="text-xs text-neutral-600 mt-1">{category.description}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopyText(catCopyKey, buildCategoryContext(category))}
                      className="t-press shrink-0 inline-flex items-center gap-1.5 px-3 min-h-[48px] rounded-md border border-neutral-200 bg-surface-subtle hover:bg-neutral-100 text-xs font-medium text-neutral-800"
                      title={`Copy all guides in ${category.label}`}
                    >
                      {isCatCopied ? (
                        <>
                          <CheckIcon className="w-4 h-4 text-emerald-700 t-success-check" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <CopyIcon className="w-4 h-4 text-neutral-600" />
                          <span>Copy folder</span>
                        </>
                      )}
                    </button>
                  </div>

                  <Disclosure
                    title={`${category.docs.length} ${category.docs.length === 1 ? 'guide' : 'guides'} in this folder`}
                    defaultOpen={isDefaultOpen}
                  >
                    <div className="space-y-2 pt-1">
                      {category.docs.map((doc) => {
                        const isDocCopied = copiedKey === `doc:${doc.id}`;
                        const isHighlighted = highlightedDocId === doc.id;
                        return (
                          <div
                            key={doc.id}
                            className={`t-hover-lift w-full rounded-md border bg-surface flex items-stretch overflow-hidden ${
                              isHighlighted
                                ? 'border-primary-600 ring-2 ring-primary-600'
                                : 'border-neutral-200 hover:border-neutral-400'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setFocusedSectionId(null);
                                setSelected({ category, doc });
                              }}
                              className="t-press flex-1 min-w-0 min-h-[48px] text-left p-3 pr-2 flex items-start justify-between gap-3 hover:bg-neutral-50/70 transition-colors"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <FileTextIcon className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
                                  <span className="text-sm font-bold text-neutral-900 truncate">{doc.title}</span>
                                </div>
                                <span className="block text-xs font-mono text-neutral-500 mt-0.5 truncate">
                                  {doc.filename}
                                </span>
                                {doc.summary && (
                                  <span className="block text-xs text-neutral-600 mt-1 line-clamp-2">
                                    {doc.summary}
                                  </span>
                                )}
                              </div>
                              <span className="shrink-0 px-2 py-0.5 rounded-pill bg-neutral-100 border border-neutral-200 text-[11px] font-medium text-neutral-600">
                                {doc.sections.length} {doc.sections.length === 1 ? 'sec' : 'secs'}
                              </span>
                            </button>
                            <div className="shrink-0 flex items-center pr-2.5 pl-1">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleCopyDoc(doc);
                                }}
                                title={`Copy ${doc.title}`}
                                aria-label={`Copy ${doc.title}`}
                                className="t-press w-10 h-10 rounded-md border border-neutral-200 bg-surface-subtle hover:bg-neutral-100 hover:border-neutral-300 text-neutral-600 hover:text-neutral-900 flex items-center justify-center transition-colors"
                              >
                                {isDocCopied ? (
                                  <CheckIcon className="w-4 h-4 text-emerald-700 t-success-check" />
                                ) : (
                                  <CopyIcon className="w-4 h-4" />
                                )}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </Disclosure>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* Slide-Over Detail Drawer (Progressive Disclosure Level 2) */}
      {selected && (
        <div className="fixed inset-0 z-50 flex justify-end" role="presentation">
          <div
            className="fixed inset-0 bg-neutral-900/40 backdrop-blur-[2px] t-backdrop"
            onClick={() => setSelected(null)}
            aria-hidden="true"
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-labelledby="knowledge-drawer-title"
            className="relative z-10 w-full sm:max-w-2xl h-full bg-surface sm:border-l border-neutral-200 shadow-elevation-3 flex flex-col overflow-x-hidden t-modal"
          >
            {/* Drawer Header */}
            <div className="px-4 py-4 sm:px-6 sm:py-5 border-b border-neutral-200 bg-surface space-y-3 shrink-0">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <p className="font-mono text-xs text-neutral-500 break-all">
                    {selected.category.dir} / {selected.doc.filename}
                  </p>
                  <h2
                    id="knowledge-drawer-title"
                    className="text-lg sm:text-xl font-bold text-neutral-900 tracking-tight leading-snug"
                  >
                    {selected.doc.title}
                  </h2>
                  {selected.doc.summary && (
                    <p className="text-sm text-neutral-600 leading-snug max-w-[65ch]">
                      {selected.doc.summary}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  aria-label="Close guide drawer"
                  className="t-press shrink-0 w-12 h-12 rounded-md border border-neutral-200 bg-surface hover:bg-neutral-100 text-neutral-700 flex items-center justify-center"
                >
                  <CloseIcon className="w-5 h-5" />
                </button>
              </div>

              {backToTool && openPath && selected.doc.path === openPath.path && (
                <button
                  type="button"
                  onClick={() => {
                    setSelected(null);
                    backToTool.go();
                  }}
                  className="t-press w-full sm:w-auto inline-flex items-center justify-center min-h-[48px] px-4 rounded-md bg-neutral-900 text-neutral-50 text-sm font-semibold hover:bg-neutral-800"
                >
                  ← Back to {backToTool.label}
                </button>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-xs text-neutral-500 font-medium">
                  {selected.doc.wordCount.toLocaleString()} words · {formatTokenCount(selected.doc.estimatedTokens)} · {selected.doc.sections.length} sections
                </span>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopyText(`doc:${selected.doc.id}`, selected.doc.content)}
                    className="t-press inline-flex items-center gap-1.5 px-3.5 min-h-[48px] rounded-md bg-primary-600 hover:bg-primary-700 text-white text-xs font-medium"
                  >
                    {copiedKey === `doc:${selected.doc.id}` ? (
                      <>
                        <CheckIcon className="w-4 h-4 t-success-check" />
                        <span>Guide copied</span>
                      </>
                    ) : (
                      <>
                        <CopyIcon className="w-4 h-4" />
                        <span>Copy this guide</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      handleCopyText(
                        `drawer-cat:${selected.category.id}`,
                        buildCategoryContext(selected.category)
                      )
                    }
                    className="t-press inline-flex items-center gap-1.5 px-3.5 min-h-[48px] rounded-md border border-neutral-300 bg-surface hover:bg-neutral-100 text-neutral-900 text-xs font-medium"
                  >
                    {copiedKey === `drawer-cat:${selected.category.id}` ? (
                      <>
                        <CheckIcon className="w-4 h-4 text-emerald-700 t-success-check" />
                        <span>Folder copied</span>
                      </>
                    ) : (
                      <>
                        <FolderIcon className="w-4 h-4 text-neutral-600" />
                        <span>Copy folder ({selected.category.label})</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>

            {/* Drawer Body */}
            <div className="flex-1 overflow-y-auto overflow-x-hidden px-4 py-4 sm:px-6 sm:py-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] space-y-4 bg-canvas min-w-0">
              {selected.doc.intro && (
                <div className="rounded-md border border-neutral-200 bg-surface p-4 min-w-0 overflow-hidden">
                  <MarkdownBlock content={selected.doc.intro} />
                </div>
              )}

              {selected.doc.sections.length > 0 ? (
                <div className="space-y-2.5 min-w-0">
                  {selected.doc.sections.map((section, idx) => {
                    const isFocused = focusedSectionId === section.id;
                    return (
                      <div
                        key={`${selected.doc.id}:${section.id}:${isFocused ? focusNonce : 0}`}
                        id={`section-${section.id}`}
                        className={`scroll-mt-4 rounded-md ${isFocused ? 'ring-2 ring-primary-600/30' : ''}`}
                      >
                        <Disclosure
                          title={
                            isFocused ? (
                              <span className="inline-flex flex-wrap items-center gap-2">
                                <span>{section.title}</span>
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-pill bg-primary-50 border border-primary-200 text-primary-800 text-[11px] font-semibold">
                                  <SparkIcon className="w-3 h-3 shrink-0" />
                                  <span>AI match</span>
                                </span>
                              </span>
                            ) : (
                              section.title
                            )
                          }
                          hint={section.preview || undefined}
                          defaultOpen={focusedSectionId ? isFocused : idx === 0}
                        >
                          <MarkdownBlock content={section.content} />
                        </Disclosure>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-md border border-neutral-200 bg-surface p-4 min-w-0 overflow-hidden">
                  <MarkdownBlock content={selected.doc.content} />
                </div>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
