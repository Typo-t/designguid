import {
  ChangeEvent,
  Fragment,
  ReactNode,
  DragEvent,
  PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  flipLogoDoc,
  CENTER,
  LOGO_TEMPLATES,
  LogoDoc,
  LogoGridType,
  LogoOperation,
  LogoShape,
  LogoShapeKind,
  LogoTraceImage,
  SymmetryMode,
  VIEWBOX_SIZE,
  compileLogo,
  exportCleanSvg,
  exportFaviconSnippet,
  flipShapesInPlace,
  getGridPoints,
  mirrorShapesAcrossCanvas,
  snapToGrid,
} from '../lib/logoEngine';
import { applyStack, buildStack, moveTokens } from '../lib/logoStack';
import {
  AlignMode,
  Sel,
  alignSelection,
  centerOnCanvas,
  distributeSelection,
  expandGroups,
  flipSelection,
  groupItems,
  mirrorCopySelection,
  moveItems,
  scaleSelection,
  selCount,
  selectionBox,
  ungroupItems,
} from '../lib/logoSelection';
import {
  MAX_GUIDES,
  GuideCircle,
  GuideLine,
  LogoFill,
  LogoGuides,
  conditionKey,
  conditionsAt,
  emptyGuides,
  exportConstructionSvg,
  faceKeyAt,
  fillsAt,
  foldPointForSymmetry,
  mirroredGuides,
  withMirroredGuides,
  guideCount,
  guideSnapPoints,
  pathsToD,
  pointInPathD,
  regionPaths,
  snapRadius,
  snapToGuides,
  spiralCircles,
} from '../lib/logoConstruction';
import { SavedLogo, saveLogoToLibrary } from '../lib/brandStore';
import { Disclosure } from './Disclosure';
import {
  AlertIcon,
  ArrowDownIcon,
  ArrowLeftIcon,
  ArrowUpIcon,
  BrandKitIcon,
  CheckIcon,
  ChevronRightIcon,
  CircleIcon,
  CopyIcon,
  DownloadIcon,
  EyeIcon,
  EyeOffIcon,
  FillPenIcon,
  GridIcon,
  GuideCircleIcon,
  GuideLineIcon,
  ImageIcon,
  IntersectIcon,
  LayersIcon,
  PenLineIcon,
  PlusIcon,
  PointerIcon,
  RedoIcon,
  SaveIcon,
  SquareIcon,
  SubtractIcon,
  SymmetryIcon,
  TrashIcon,
  TriangleIcon,
  UndoIcon,
} from './Icons';

export interface LogoStudioViewProps {
  brandName?: string;
  previewFontFamily?: string;
  initialDoc?: LogoDoc;
  initialSavedId?: string | null;
  docKey?: number;
  onDocChange?: (doc: LogoDoc, isDirty: boolean) => void;
  onLogoSaved?: (saved: SavedLogo) => void;
  onOpenBrandKit?: (doc: LogoDoc) => void;
  returnToBrandKit?: boolean;
  onBackToBrandKit?: () => void;
  onRequestConfirm?: (req: {
    title: string;
    description: string;
    saveLabel?: string;
    onSaveAndContinue?: () => void;
    discardLabel?: string;
    onDiscard: () => void;
  }) => void;
}

type ToolId = 'select' | LogoShapeKind | 'guide-circle' | 'guide-line' | 'pen';
type ResizeHandle = 'nw' | 'ne' | 'se' | 'sw';

/** Construction guides and the fill pen: what the pointer is doing right now. */
type GuideGesture =
  | { type: 'new-circle'; cx: number; cy: number }   // (cx, cy) = the corner where the drag started (the centre with Alt)
  | { type: 'new-line'; x1: number; y1: number }
  | { type: 'edit'; doc: LogoDoc; snapshot: LogoDoc; moved: boolean; apply: (rawX: number, rawY: number, mods: { alt: boolean; shift: boolean }) => LogoGuides; delta?: () => [number, number]; carry?: string[] }
  | { type: 'pen'; mode: 'paint' | 'erase'; painted: Set<string>; snapshot: LogoDoc; doc: LogoDoc };

type GuideDraft =
  | { kind: 'circle'; cx: number; cy: number; r: number; box?: [number, number, number, number] }
  | { kind: 'line'; x1: number; y1: number; x2: number; y2: number };
type ExportVariant = 'brand' | 'black' | 'white';

interface HistoryState {
  past: LogoDoc[];
  present: LogoDoc;
  future: LogoDoc[];
}

interface DrawDraft {
  kind: 'circle' | 'rect' | 'polygon';
  startX: number;
  startY: number;
  curX: number;
  curY: number;
  shift: boolean;
}

interface MarqueeRect {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  shift: boolean;
}

type DragInteraction =
  | {
      type: 'move-shape';
      primaryId: string;
      origins: Record<string, { x: number; y: number; points?: [number, number][] }>;
      startSvgX: number;
      startSvgY: number;
      snapshotDoc: LogoDoc;
      moved: boolean;
      narrowOnClickId?: string;
      guideIds?: string[];
    }
  | {
      type: 'resize-shape';
      shapeId: string;
      handle: ResizeHandle;
      originBounds: ShapeBounds;
      originShape: LogoShape;
      snapshotDoc: LogoDoc;
      moved: boolean;
    }
  | {
      type: 'marquee';
      startX: number;
      startY: number;
      curX: number;
      curY: number;
      shift: boolean;
    }
  | {
      type: 'move-trace';
      startSvgX: number;
      startSvgY: number;
      originX: number;
      originY: number;
    }
  | {
      type: 'scale-selection';
      ax: number;
      ay: number;
      startDist: number;
      snapshotDoc: LogoDoc;
      sel: Sel;
      moved: boolean;
    }
  | {
      type: 'scale-trace';
      cx: number;
      cy: number;
      startDist: number;
      originScale: number;
    };

interface ShapeBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  cx: number;
  cy: number;
  w: number;
  h: number;
}

const PHI = 1.618033988749895;
const MAX_HISTORY = 50;

const BRAND_SWATCHES: { label: string; hex: string }[] = [
  { label: 'Ink', hex: '#18181b' },
  { label: 'Vermilion', hex: '#a13114' },
  { label: 'Cobalt', hex: '#1d4ed8' },
  { label: 'Forest', hex: '#15803d' },
  { label: 'Slate', hex: '#334155' },
];

const KIND_LABELS: Record<LogoShapeKind, string> = {
  circle: 'Circle',
  rect: 'Squircle',
  polygon: 'Polygon',
  line: 'Grid Path',
};

const NEXT_OP: Record<LogoOperation, LogoOperation> = {
  add: 'cut',
  cut: 'intersect',
  intersect: 'add',
};

const OP_SHORT_LABEL: Record<LogoOperation, string> = {
  add: 'Add',
  cut: 'Cut',
  intersect: 'Int',
};

/** Slot of a stacked item: -1 = below every layer, k = right above layer k (applied after it). Legacy Add fills sit at the bottom. */
function stackSlot(shapes: LogoShape[], after: string | null | undefined, op?: 'add' | 'cut'): number {
  const n = shapes.length;
  if (after === null) return -1;
  if (after === undefined) return op === 'add' ? -1 : n - 1;
  const idx = shapes.findIndex((sh) => sh.id === after);
  return idx >= 0 ? idx : n - 1;
}

/** Guides and fills at one slot, in the order the layer list shows them (top to bottom). */
function stackItemsAtSlot(d: LogoDoc, slot: number): { kind: 'circle' | 'line' | 'fill'; id: string }[] {
  const out: { kind: 'circle' | 'line' | 'fill'; id: string }[] = [];
  for (const c of d.guides?.circles ?? []) if (stackSlot(d.shapes, c.after) === slot) out.push({ kind: 'circle', id: c.id });
  for (const l of d.guides?.lines ?? []) if (stackSlot(d.shapes, l.after) === slot) out.push({ kind: 'line', id: l.id });
  for (const f of d.fills ?? []) if (stackSlot(d.shapes, f.after, f.op) === slot) out.push({ kind: 'fill', id: f.id });
  return out;
}

function restackItem(d: LogoDoc, item: { kind: 'circle' | 'line' | 'fill'; id: string }, after: string | null): LogoDoc {
  const set = <T extends { id: string }>(it: T): T => (it.id === item.id ? { ...it, after } : it);
  if (item.kind === 'fill') return { ...d, fills: (d.fills ?? []).map(set) };
  const g = d.guides;
  if (!g) return d;
  return { ...d, guides: { circles: item.kind === 'circle' ? g.circles.map(set) : g.circles, lines: item.kind === 'line' ? g.lines.map(set) : g.lines } };
}

/** A fill is stacked right after one shape. When that shape is deleted, the fill slides down to the next shape below it. */
function reanchorFills(prev: LogoDoc, next: LogoDoc): LogoDoc {
  if ((!next.fills || next.fills.length === 0) && guideCount(next.guides) === 0) return next;
  const nextIds = new Set(next.shapes.map((sh) => sh.id));
  let changed = false;
  const fills = (next.fills ?? []).map((f) => {
    if (typeof f.after !== 'string' || nextIds.has(f.after)) return f;
    const pi = prev.shapes.findIndex((sh) => sh.id === f.after);
    if (pi < 0) return f;
    changed = true;
    for (let k = pi - 1; k >= 0; k--) if (nextIds.has(prev.shapes[k].id)) return { ...f, after: prev.shapes[k].id };
    return { ...f, after: null };
  });
  const fix = <T extends { after?: string | null }>(it: T): T => {
    if (typeof it.after !== 'string' || nextIds.has(it.after)) return it;
    const pi = prev.shapes.findIndex((sh) => sh.id === it.after);
    if (pi < 0) return it;
    changed = true;
    for (let k = pi - 1; k >= 0; k--) if (nextIds.has(prev.shapes[k].id)) return { ...it, after: prev.shapes[k].id };
    return { ...it, after: null };
  };
  const guides = next.guides ? { circles: next.guides.circles.map(fix), lines: next.guides.lines.map(fix) } : next.guides;
  return changed ? { ...next, fills: fills.length ? fills : next.fills, guides } : next;
}

function cloneDoc(doc: LogoDoc): LogoDoc {
  return {
    ...doc,
    ...(doc.guides ? { guides: { circles: doc.guides.circles.map((c) => ({ ...c })), lines: doc.guides.lines.map((l) => ({ ...l })) } } : {}),
    ...(doc.fills ? { fills: doc.fills.map((f) => ({ ...f, cond: f.cond.map((c) => ({ ...c })), seed: [f.seed[0], f.seed[1]] as [number, number] })) } : {}),
    shapes: doc.shapes.map((s) => ({
      ...s,
      ...(s.points ? { points: s.points.map(([px, py]): [number, number] => [px, py]) } : {}),
    })),
  };
}

type ArrangeIcon = 'grow' | 'shrink' | 'left' | 'centerH' | 'right' | 'top' | 'middleV' | 'bottom' | 'distH' | 'distV' | 'center' | 'flipH' | 'flipV' | 'mirrorH' | 'mirrorV' | 'group' | 'ungroup';
function ArrangeGlyph({ name }: { name: ArrangeIcon }) {
  const common = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  const paths: Record<ArrangeIcon, JSX.Element> = {
    grow: <><rect x="3" y="11" width="10" height="10" /><path d="M14 10l7-7M15 3h6v6" /></>,
    shrink: <><rect x="3" y="3" width="12" height="12" /><path d="M21 21l-6-6M15 20v-5h5" /></>,
    left: <><path d="M4 3v18" /><rect x="7" y="6" width="13" height="4" /><rect x="7" y="14" width="8" height="4" /></>,
    centerH: <><path d="M12 3v18" /><rect x="5" y="6" width="14" height="4" /><rect x="8" y="14" width="8" height="4" /></>,
    right: <><path d="M20 3v18" /><rect x="4" y="6" width="13" height="4" /><rect x="9" y="14" width="8" height="4" /></>,
    top: <><path d="M3 4h18" /><rect x="6" y="7" width="4" height="13" /><rect x="14" y="7" width="4" height="8" /></>,
    middleV: <><path d="M3 12h18" /><rect x="6" y="5" width="4" height="14" /><rect x="14" y="8" width="4" height="8" /></>,
    bottom: <><path d="M3 20h18" /><rect x="6" y="4" width="4" height="13" /><rect x="14" y="9" width="4" height="8" /></>,
    distH: <><path d="M4 3v18M20 3v18" /><rect x="9" y="7" width="6" height="10" /></>,
    distV: <><path d="M3 4h18M3 20h18" /><rect x="7" y="9" width="10" height="6" /></>,
    center: <><circle cx="12" cy="12" r="3" /><path d="M12 3v4M12 17v4M3 12h4M17 12h4" /></>,
    flipH: <><path d="M12 3v18" strokeDasharray="2 2.5" /><path d="M9 7l-6 5 6 5z" /><path d="M15 7l6 5-6 5z" /></>,
    flipV: <><path d="M3 12h18" strokeDasharray="2 2.5" /><path d="M7 9l5-6 5 6z" /><path d="M7 15l5 6 5-6z" /></>,
    mirrorH: <><path d="M12 3v18" strokeDasharray="2 2.5" /><path d="M9 7l-6 5 6 5z" /><path d="M15 7l6 5-6 5z" fill="currentColor" fillOpacity="0.25" /></>,
    mirrorV: <><path d="M3 12h18" strokeDasharray="2 2.5" /><path d="M7 9l5-6 5 6z" /><path d="M7 15l5 6 5-6z" fill="currentColor" fillOpacity="0.25" /></>,
    group: <><rect x="3" y="3" width="9" height="9" /><rect x="12" y="12" width="9" height="9" /><path d="M3 15v6h6M15 3h6v6" strokeDasharray="2 2" /></>,
    ungroup: <><rect x="3" y="3" width="8" height="8" /><rect x="13" y="13" width="8" height="8" /></>,
  };
  return (
    <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true" {...common}>
      {paths[name]}
    </svg>
  );
}

/** Number fields for one guide; a value is applied on blur or Enter. */
function GuideFields({
  fields,
  cols,
  onCommit,
}: {
  fields: { key: string; label: string; value: number }[];
  cols: string;
  onCommit: (key: string, value: number) => void;
}) {
  return (
    <div className={`grid gap-1.5 ${cols}`}>
      {fields.map((f) => (
        <label key={`${f.key}-${f.value}`} className="block min-w-0 text-[11px] text-neutral-500">
          {f.label}
          <input
            type="number"
            inputMode="decimal"
            step="any"
            defaultValue={f.value}
            onBlur={(e) => {
              const v = parseFloat(e.target.value);
              if (isFinite(v) && v !== f.value) onCommit(f.key, v);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
            }}
            className="mt-0.5 w-full min-w-0 px-1.5 min-h-[48px] border border-neutral-300 rounded-md text-sm"
          />
        </label>
      ))}
    </div>
  );
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function makeShapeId(kind: LogoShapeKind): string {
  return `${kind}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function getShapeBounds(shape: LogoShape): ShapeBounds {
  if (shape.kind === 'line' && shape.points && shape.points.length > 0) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const [px, py] of shape.points) {
      if (px < minX) minX = px;
      if (py < minY) minY = py;
      if (px > maxX) maxX = px;
      if (py > maxY) maxY = py;
    }
    const pad = Math.max(20, (shape.strokeWidth ?? 56) / 2);
    minX = clamp(minX - pad, 0, VIEWBOX_SIZE);
    minY = clamp(minY - pad, 0, VIEWBOX_SIZE);
    maxX = clamp(maxX + pad, 0, VIEWBOX_SIZE);
    maxY = clamp(maxY + pad, 0, VIEWBOX_SIZE);
    const w = Math.max(24, maxX - minX);
    const h = Math.max(24, maxY - minY);
    return { minX, minY, maxX, maxY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, w, h };
  }
  const w = Math.max(20, shape.w);
  const h = Math.max(20, shape.h);
  const minX = shape.x - w / 2;
  const minY = shape.y - h / 2;
  const maxX = shape.x + w / 2;
  const maxY = shape.y + h / 2;
  return { minX, minY, maxX, maxY, cx: shape.x, cy: shape.y, w, h };
}

function polygonPointsAttr(cx: number, cy: number, w: number, h: number, sides: number): string {
  const n = Math.max(3, Math.min(8, Math.round(sides)));
  const rx = w / 2;
  const ry = h / 2;
  const pts: string[] = [];
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (i / n) * Math.PI * 2;
    pts.push(`${round1(cx + Math.cos(a) * rx)},${round1(cy + Math.sin(a) * ry)}`);
  }
  return pts.join(' ');
}

function slugifyFile(name: string): string {
  const s = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return s || 'logo-mark';
}

function isLightHex(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.72;
}

export function LogoStudioView({
  brandName,
  previewFontFamily,
  initialDoc,
  initialSavedId,
  docKey,
  onDocChange,
  onLogoSaved,
  onOpenBrandKit,
  returnToBrandKit,
  onBackToBrandKit,
  onRequestConfirm,
}: LogoStudioViewProps) {
  const [history, setHistory] = useState<HistoryState>(() => ({
    past: [],
    present: cloneDoc(initialDoc ?? LOGO_TEMPLATES[0].doc),
    future: [],
  }));
  const doc = history.present;
  const [savedId, setSavedId] = useState<string | null>(() => initialSavedId ?? null);
  const [isDirty, setIsDirty] = useState(false);

  const [tool, setTool] = useState<ToolId>('select');
  const [opMode, setOpMode] = useState<LogoOperation>('add');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [showSafeZone, setShowSafeZone] = useState(true);
  // Open-canvas mode: the inspector can be folded away (Ctrl+\\); remembered per browser
  const [panelOpen, setPanelOpen] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('logo_panel_open') !== '0';
    } catch {
      return true;
    }
  });
  // Full-height workspace on desktop: the grid fills the viewport below the header, the canvas is the largest square that fits
  const workspaceRef = useRef<HTMLDivElement | null>(null);
  const headerBarRef = useRef<HTMLElement | null>(null);
  const canvasAreaRef = useRef<HTMLDivElement | null>(null);
  const [canvasSide, setCanvasSide] = useState<number | null>(null);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const layout = () => {
      const ws = workspaceRef.current;
      if (!ws) return;
      if (!mq.matches) {
        ws.style.height = '';
        setCanvasSide(null);
        return;
      }
      const top = ws.getBoundingClientRect().top + window.scrollY;
      ws.style.height = `${Math.max(460, Math.floor(window.innerHeight - top - 12))}px`;
      const area = canvasAreaRef.current;
      if (area) setCanvasSide(Math.max(280, Math.floor(Math.min(area.clientWidth, area.clientHeight))));
    };
    layout();
    const ro = new ResizeObserver(layout);
    if (headerBarRef.current) ro.observe(headerBarRef.current);
    if (canvasAreaRef.current) ro.observe(canvasAreaRef.current);
    window.addEventListener('resize', layout);
    mq.addEventListener('change', layout);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', layout);
      mq.removeEventListener('change', layout);
    };
  }, [panelOpen]);
  // Zoom & pan: the svg viewBox is a square window into the 1000x1000 canvas (scroll = zoom at the cursor, Space/middle drag = pan)
  const [view, setView] = useState<{ x: number; y: number; w: number }>({ x: 0, y: 0, w: VIEWBOX_SIZE });
  const viewU = view.w / VIEWBOX_SIZE; // canvas units per "unzoomed unit"; handle sizes and hit areas scale with it
  const zoomAt = useCallback((clientX: number, clientY: number, factor: number) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return;
    setView((v) => {
      const w = clamp(v.w / factor, VIEWBOX_SIZE / 16, VIEWBOX_SIZE);
      const fx = (clientX - rect.left) / rect.width, fy = (clientY - rect.top) / rect.height;
      const cx = v.x + fx * v.w, cy = v.y + fy * v.w;
      return { w, x: clamp(cx - fx * w, 0, VIEWBOX_SIZE - w), y: clamp(cy - fy * w, 0, VIEWBOX_SIZE - w) };
    });
  }, []);
  const zoomStep = useCallback((factor: number) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (rect) zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, factor);
  }, [zoomAt]);
  const fitView = useCallback(() => setView({ x: 0, y: 0, w: VIEWBOX_SIZE }), []);
  const panRef = useRef<{ cx: number; cy: number; vx: number; vy: number } | null>(null);
  const spaceRef = useRef(false);
  const [spaceHeld, setSpaceHeld] = useState(false);
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const k = e.deltaMode === 1 ? 33 : 1; // lines -> px
      zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * k * (e.ctrlKey ? 0.01 : 0.0018)));
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, [zoomAt]);
  useEffect(() => {
    const isTyping = (t: EventTarget | null) => {
      const el = t as HTMLElement | null;
      return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
    };
    const inCanvas = (t: EventTarget | null) => {
      const el = t as HTMLElement | null;
      return !el || el === document.body || !!el.closest?.('section[aria-label="Logo Studio Canvas"]');
    };
    const down = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || isTyping(e.target) || !inCanvas(e.target)) return;
      e.preventDefault();
      spaceRef.current = true;
      setSpaceHeld(true);
    };
    const up = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      spaceRef.current = false;
      setSpaceHeld(false);
    };
    const blur = () => {
      spaceRef.current = false;
      setSpaceHeld(false);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, []);
  const togglePanel = useCallback(() => {
    setPanelOpen((v) => {
      try {
        window.localStorage.setItem('logo_panel_open', v ? '0' : '1');
      } catch {
        /* storage unavailable */
      }
      return !v;
    });
  }, []);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [marquee, setMarquee] = useState<MarqueeRect | null>(null);

  const [traceImage, setTraceImage] = useState<LogoTraceImage | null>(null);
  // Trace edit mode: the reference image gets a frame with handles; drag it to move, drag a corner to scale
  const [traceEdit, setTraceEdit] = useState(false);
  const [traceNat, setTraceNat] = useState<{ w: number; h: number } | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  const [inspectorTab, setInspectorTab] = useState<'design' | 'layers' | 'preview'>('design');
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [traceOpenKey, setTraceOpenKey] = useState(0);
  const [traceDefaultOpen, setTraceDefaultOpen] = useState(false);

  const [hoverSnap, setHoverSnap] = useState<[number, number] | null>(null);
  const [showGuides, setShowGuides] = useState(true);
  const [guideDraft, setGuideDraft] = useState<GuideDraft | null>(null);
  const [penHover, setPenHover] = useState<{ d: string; filled: boolean } | null>(null);
  const [selGuides, setSelGuides] = useState<string[]>([]);
  const [selFills, setSelFills] = useState<string[]>([]);
  const [penMode, setPenMode] = useState<'fill' | 'cut' | 'erase'>('fill');
  const modsRef = useRef(false);
  const keepGuidesRef = useRef(false);
  const [spiral, setSpiral] = useState({ r0: 380, ratio: 0.618, count: 7, angle: 0 });
  const guideGesture = useRef<GuideGesture | null>(null);
  const deleteGuideRef = useRef<(id: string) => void>(() => undefined);
  const deleteFillRef = useRef<(id: string) => void>(() => undefined);
  // Guides and fills are part of the same multi-selection as layers: adding layers with Shift/Ctrl keeps them,
  // a plain selection of layers replaces them.
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      modsRef.current = e.shiftKey || e.ctrlKey || e.metaKey;
    };
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  }, []);
  useEffect(() => {
    if (keepGuidesRef.current) {
      keepGuidesRef.current = false;
      return;
    }
    if (selectedIds.length > 0 && !modsRef.current) {
      setSelGuides([]);
      setSelFills([]);
    }
  }, [selectedIds]);
  const nudgeGuidesRef = useRef<(ids: string[], dx: number, dy: number) => void>(() => undefined);
  const deleteSelectionRef = useRef<() => void>(() => undefined);
  const [drawDraft, setDrawDraft] = useState<DrawDraft | null>(null);
  const [draftLine, setDraftLine] = useState<[number, number][]>([]);

  const [wordmarkText, setWordmarkText] = useState(
    () => brandName?.trim() || initialDoc?.name || LOGO_TEMPLATES[0].doc.name
  );
  const [wordmarkEdited, setWordmarkEdited] = useState(false);
  const [useFontGenFont, setUseFontGenFont] = useState(Boolean(previewFontFamily));

  const [exportVariant, setExportVariant] = useState<ExportVariant>('brand');
  const [copiedSvg, setCopiedSvg] = useState(false);
  const [copiedFavicon, setCopiedFavicon] = useState(false);
  const [savedToLib, setSavedToLib] = useState(false);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const templatesMenuRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragInteraction | null>(null);
  const sliderSnapshotRef = useRef<LogoDoc | null>(null);
  const lastDocKeyRef = useRef<number | undefined>(docKey);
  const onDocChangeRef = useRef(onDocChange);
  onDocChangeRef.current = onDocChange;

  useEffect(() => {
    if (initialDoc && docKey !== undefined && docKey !== lastDocKeyRef.current) {
      lastDocKeyRef.current = docKey;
      setHistory({
        past: [],
        present: cloneDoc(initialDoc),
        future: [],
      });
      setSavedId(initialSavedId ?? null);
      setIsDirty(false);
      setSelectedIds([]);
      setHoveredId(null);
      setMarquee(null);
      setDraftLine([]);
      setDrawDraft(null);
      if (initialDoc.name.trim()) {
        setWordmarkText(initialDoc.name.trim());
        setWordmarkEdited(false);
      }
    }
  }, [initialDoc, initialSavedId, docKey]);

  useEffect(() => {
    onDocChangeRef.current?.(doc, isDirty);
  }, [doc, isDirty]);

  useEffect(() => {
    if (!wordmarkEdited && brandName?.trim()) {
      setWordmarkText(brandName.trim());
    }
  }, [brandName, wordmarkEdited]);

  useEffect(() => {
    if (previewFontFamily) {
      setUseFontGenFont(true);
    }
  }, [previewFontFamily]);

  useEffect(() => {
    if (!templatesOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (templatesMenuRef.current && !templatesMenuRef.current.contains(e.target as Node)) {
        setTemplatesOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setTemplatesOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [templatesOpen]);

  const compiled = useMemo(() => compileLogo(doc), [doc]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const selectedShapes = useMemo(
    () => doc.shapes.filter((s) => selectedSet.has(s.id)),
    [doc.shapes, selectedSet]
  );
  const selectedShape = selectedShapes.length === 1 ? selectedShapes[0] : null;
  const selectedId = selectedShape ? selectedShape.id : null;
  const hasSelectedGroup = useMemo(
    () => selectedShapes.some((s) => Boolean(s.groupId)),
    [selectedShapes]
  );

  const expandGroupIds = useCallback(
    (id: string, bypassGroup: boolean): string[] => {
      if (bypassGroup) return [id];
      const target = doc.shapes.find((s) => s.id === id);
      if (!target?.groupId) return [id];
      return doc.shapes.filter((s) => s.groupId === target.groupId).map((s) => s.id);
    },
    [doc.shapes]
  );

  const applySelection = useCallback((targetIds: string[], shiftKey: boolean) => {
    if (!shiftKey) {
      setSelectedIds(targetIds);
      return;
    }
    setSelectedIds((prev) => {
      const prevSet = new Set(prev);
      const allSelected = targetIds.length > 0 && targetIds.every((tid) => prevSet.has(tid));
      if (allSelected) {
        const removeSet = new Set(targetIds);
        return prev.filter((id) => !removeSet.has(id));
      }
      const next = [...prev];
      for (const tid of targetIds) {
        if (!prevSet.has(tid)) next.push(tid);
      }
      return next;
    });
  }, []);

  // History helpers
  const commitDoc = useCallback((next: LogoDoc) => {
    setHistory((h) => ({
      past: [...h.past.slice(-(MAX_HISTORY - 1)), h.present],
      present: reanchorFills(h.present, next),
      future: [],
    }));
    setIsDirty(true);
  }, []);

  const setLiveDoc = useCallback((next: LogoDoc) => {
    setHistory((h) => ({ ...h, present: next }));
  }, []);

  const commitFromSnapshot = useCallback((snapshot: LogoDoc, current: LogoDoc) => {
    setHistory((h) => ({
      past: [...h.past.slice(-(MAX_HISTORY - 1)), snapshot],
      present: current,
      future: [],
    }));
    setIsDirty(true);
  }, []);

  const undo = useCallback(() => {
    setHistory((h) => {
      if (h.past.length === 0) return h;
      const previous = h.past[h.past.length - 1];
      setIsDirty(true);
      return {
        past: h.past.slice(0, -1),
        present: previous,
        future: [h.present, ...h.future.slice(0, MAX_HISTORY - 1)],
      };
    });
  }, []);

  const redo = useCallback(() => {
    setHistory((h) => {
      if (h.future.length === 0) return h;
      const next = h.future[0];
      setIsDirty(true);
      return {
        past: [...h.past.slice(-(MAX_HISTORY - 1)), h.present],
        present: next,
        future: h.future.slice(1),
      };
    });
  }, []);

  const loadTraceFile = useCallback((file: File) => {
    if (!file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      setTraceImage({
        dataUrl: reader.result,
        name: file.name || 'Reference image',
        opacity: 0.32,
        scale: 1,
        x: CENTER,
        y: CENTER,
        rotation: 0,
        locked: false,
      });
      setTraceDefaultOpen(true);
      setTraceOpenKey((k) => k + 1);
    };
    reader.readAsDataURL(file);
  }, []);

  const finishDraftLine = useCallback(
    (points: [number, number][]) => {
      if (points.length < 2) {
        setDraftLine([]);
        return;
      }
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const [px, py] of points) {
        if (px < minX) minX = px;
        if (py < minY) minY = py;
        if (px > maxX) maxX = px;
        if (py > maxY) maxY = py;
      }
      const newShape: LogoShape = {
        id: makeShapeId('line'),
        kind: 'line',
        op: opMode,
        x: round1((minX + maxX) / 2),
        y: round1((minY + maxY) / 2),
        w: round1(Math.max(0, maxX - minX)),
        h: round1(Math.max(0, maxY - minY)),
        strokeWidth: 56,
        points: points.map(([px, py]): [number, number] => [round1(px), round1(py)]),
      };
      commitDoc({ ...doc, shapes: [...doc.shapes, newShape] });
      setSelectedIds([newShape.id]);
      setDraftLine([]);
    },
    [commitDoc, doc, opMode]
  );

  const deleteShapes = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      const removeSet = new Set(ids);
      commitDoc({ ...doc, shapes: doc.shapes.filter((s) => !removeSet.has(s.id)) });
      setSelectedIds((prev) => prev.filter((id) => !removeSet.has(id)));
    },
    [commitDoc, doc]
  );

  const deleteShape = useCallback(
    (id: string) => {
      deleteShapes([id]);
    },
    [deleteShapes]
  );

  const moveLayer = useCallback(
    (index: number, delta: 1 | -1) => {
      // a shape first passes the guides / fills that sit right next to it in the list, then it swaps with the next shape
      const neighbours = stackItemsAtSlot(doc, delta === 1 ? index : index - 1);
      if (neighbours.length > 0) {
        if (delta === 1) {
          const item = neighbours[neighbours.length - 1];
          commitDoc(restackItem(doc, item, index > 0 ? doc.shapes[index - 1].id : null));
        } else {
          commitDoc(restackItem(doc, neighbours[0], doc.shapes[index].id));
        }
        return;
      }
      const targetIndex = index + delta;
      if (targetIndex < 0 || targetIndex >= doc.shapes.length) return;
      const nextShapes = [...doc.shapes];
      const [moved] = nextShapes.splice(index, 1);
      nextShapes.splice(targetIndex, 0, moved);
      commitDoc({ ...doc, shapes: nextShapes });
    },
    [commitDoc, doc]
  );

  const moveGroupBlock = useCallback(
    (minIndex: number, maxIndex: number, delta: 1 | -1) => {
      if (delta === 1) {
        if (maxIndex >= doc.shapes.length - 1) return;
        let targetEnd = maxIndex + 1;
        const neighborGroupId = doc.shapes[targetEnd]?.groupId;
        if (neighborGroupId) {
          while (
            targetEnd + 1 < doc.shapes.length &&
            doc.shapes[targetEnd + 1]?.groupId === neighborGroupId
          ) {
            targetEnd += 1;
          }
        }
        const before = doc.shapes.slice(0, minIndex);
        const block = doc.shapes.slice(minIndex, maxIndex + 1);
        const neighbor = doc.shapes.slice(maxIndex + 1, targetEnd + 1);
        const after = doc.shapes.slice(targetEnd + 1);
        commitDoc({ ...doc, shapes: [...before, ...neighbor, ...block, ...after] });
      } else {
        if (minIndex <= 0) return;
        let targetStart = minIndex - 1;
        const neighborGroupId = doc.shapes[targetStart]?.groupId;
        if (neighborGroupId) {
          while (targetStart - 1 >= 0 && doc.shapes[targetStart - 1]?.groupId === neighborGroupId) {
            targetStart -= 1;
          }
        }
        const before = doc.shapes.slice(0, targetStart);
        const neighbor = doc.shapes.slice(targetStart, minIndex);
        const block = doc.shapes.slice(minIndex, maxIndex + 1);
        const after = doc.shapes.slice(maxIndex + 1);
        commitDoc({ ...doc, shapes: [...before, ...block, ...neighbor, ...after] });
      }
    },
    [commitDoc, doc]
  );

  const toggleLayerVisibility = useCallback(
    (id: string) => {
      commitDoc({
        ...doc,
        shapes: doc.shapes.map((s) =>
          s.id === id ? { ...s, visible: s.visible === false ? true : false } : s
        ),
      });
    },
    [commitDoc, doc]
  );

  const toggleGroupVisibility = useCallback(
    (groupId: string) => {
      const members = doc.shapes.filter((s) => s.groupId === groupId);
      if (members.length === 0) return;
      const allHidden = members.every((s) => s.visible === false);
      const nextVisible = allHidden ? true : false;
      commitDoc({
        ...doc,
        shapes: doc.shapes.map((s) => (s.groupId === groupId ? { ...s, visible: nextVisible } : s)),
      });
    },
    [commitDoc, doc]
  );

  const cycleLayerOp = useCallback(
    (id: string) => {
      const target = doc.shapes.find((s) => s.id === id);
      if (!target) return;
      const nextOp = NEXT_OP[target.op];
      commitDoc({
        ...doc,
        shapes: doc.shapes.map((s) => (s.id === id ? { ...s, op: nextOp } : s)),
      });
      if (selectedId === id) {
        setOpMode(nextOp);
      }
    },
    [commitDoc, doc, selectedId]
  );

  const groupSelected = useCallback(() => {
    const total = selectedShapes.length + selGuides.length + selFills.length;
    if (total < 2) return;
    let maxGroupNum = 0;
    for (const sh of doc.shapes) {
      const m = sh.groupName?.match(/^Group\s+(\d+)$/i);
      if (m) {
        const n = Number(m[1]);
        if (n > maxGroupNum) maxGroupNum = n;
      }
    }
    const groupId = `grp-${Date.now().toString(36)}`;
    commitDoc(groupItems(doc, { shapes: selectedShapes.map((sh) => sh.id), guides: selGuides, fills: selFills }, groupId, `Group ${maxGroupNum + 1}`));
  }, [commitDoc, doc, selFills, selGuides, selectedShapes]);

  const ungroupById = useCallback(
    (groupId: string) => {
      commitDoc({
        ...doc,
        shapes: doc.shapes.map((s) => {
          if (s.groupId !== groupId) return s;
          const { groupId: _g, groupName: _gn, ...rest } = s;
          return rest;
        }),
      });
    },
    [commitDoc, doc]
  );

  const ungroupSelected = useCallback(() => {
    const next = ungroupItems(doc, { shapes: selectedShapes.map((sh) => sh.id), guides: selGuides, fills: selFills });
    if (next !== doc) commitDoc(next);
  }, [commitDoc, doc, selFills, selGuides, selectedShapes]);

  const deleteGroup = useCallback(
    (groupId: string) => {
      const ids = doc.shapes.filter((s) => s.groupId === groupId).map((s) => s.id);
      deleteShapes(ids);
    },
    [deleteShapes, doc.shapes]
  );

  const mirrorSelectedCopy = useCallback(
    (axis: 'x' | 'y') => {
      if (selectedShapes.length === 0) return;
      const mirrored = mirrorShapesAcrossCanvas(selectedShapes, axis, makeShapeId);
      commitDoc({ ...doc, shapes: [...doc.shapes, ...mirrored] });
      setSelectedIds(mirrored.map((s) => s.id));
    },
    [commitDoc, doc, selectedShapes]
  );

  const flipSelectedInPlace = useCallback(
    (axis: 'x' | 'y') => {
      if (selectedShapes.length === 0) return;
      const flipped = flipShapesInPlace(selectedShapes, axis);
      const flippedById = new Map(flipped.map((s) => [s.id, s]));
      commitDoc({
        ...doc,
        shapes: doc.shapes.map((s) => flippedById.get(s.id) ?? s),
      });
    },
    [commitDoc, doc, selectedShapes]
  );

  const setSelectedSymmetry = useCallback(
    (mode: SymmetryMode) => {
      if (selectedShapes.length + selGuides.length + selFills.length === 0) return;
      const gset = new Set(selGuides), fset = new Set(selFills);
      commitDoc({
        ...doc,
        shapes: doc.shapes.map((s) => (selectedSet.has(s.id) ? { ...s, symmetry: mode } : s)),
        ...(doc.guides
          ? {
              guides: {
                circles: doc.guides.circles.map((c) => (gset.has(c.id) ? { ...c, symmetry: mode } : c)),
                lines: doc.guides.lines.map((l) => (gset.has(l.id) ? { ...l, symmetry: mode } : l)),
              },
            }
          : {}),
        ...(doc.fills ? { fills: doc.fills.map((f) => (fset.has(f.id) ? { ...f, symmetry: mode } : f)) } : {}),
      });
    },
    [commitDoc, doc, selFills, selGuides, selectedSet, selectedShapes.length]
  );

  const copiedShapesRef = useRef<LogoShape[]>([]);
  const pasteCountRef = useRef(0);
  const pasteFallbackTimerRef = useRef<number | null>(null);
  const [clipboardNotice, setClipboardNotice] = useState<string | null>(null);
  const noticeTimerRef = useRef<number | null>(null);

  const flashClipboardNotice = useCallback((msg: string) => {
    setClipboardNotice(msg);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setClipboardNotice(null), 1800);
  }, []);

  const cloneShapesWithOffset = useCallback((source: LogoShape[], offset: number): LogoShape[] => {
    const groupMap = new Map<string, string>();
    const ts = Date.now().toString(36);
    let grpSeq = 0;

    return source.map((src) => {
      let nextGroupId = src.groupId;
      if (src.groupId) {
        const mapped = groupMap.get(src.groupId);
        if (mapped) {
          nextGroupId = mapped;
        } else {
          grpSeq += 1;
          nextGroupId = `grp-${ts}-${grpSeq}`;
          groupMap.set(src.groupId, nextGroupId);
        }
      }
      return {
        ...src,
        id: makeShapeId(src.kind),
        ...(nextGroupId ? { groupId: nextGroupId } : {}),
        x: clamp(round1(src.x + offset), 40, VIEWBOX_SIZE - 40),
        y: clamp(round1(src.y + offset), 40, VIEWBOX_SIZE - 40),
        ...(src.points
          ? {
              points: src.points.map(([px, py]): [number, number] => [
                clamp(round1(px + offset), 0, VIEWBOX_SIZE),
                clamp(round1(py + offset), 0, VIEWBOX_SIZE),
              ]),
            }
          : {}),
      };
    });
  }, []);

  // guides share the clipboard with layers: Ctrl+C / X / V / D work on the whole selection
  const guideClipRef = useRef<{ circles: GuideCircle[]; lines: GuideLine[] } | null>(null);
  const selectedGuideParts = useCallback(() => {
    const g = doc.guides;
    return {
      circles: (g?.circles ?? []).filter((c) => selGuides.includes(c.id)),
      lines: (g?.lines ?? []).filter((l) => selGuides.includes(l.id)),
    };
  }, [doc.guides, selGuides]);
  const cloneGuides = useCallback((src: { circles: GuideCircle[]; lines: GuideLine[] }, offset: number) => {
    const room = Math.max(0, MAX_GUIDES - guideCount(doc.guides));
    const circles = src.circles.slice(0, room).map((c) => ({ ...c, id: newGuideId('gc'), cx: round1(c.cx + offset), cy: round1(c.cy + offset) }));
    const lines = src.lines.slice(0, Math.max(0, room - circles.length)).map((l) => ({ ...l, id: newGuideId('gl'), x1: round1(l.x1 + offset), y1: round1(l.y1 + offset), x2: round1(l.x2 + offset), y2: round1(l.y2 + offset) }));
    return { circles, lines };
  }, [doc.guides]);
  const addGuideCopies = (d: LogoDoc, copies: { circles: GuideCircle[]; lines: GuideLine[] }): LogoDoc => {
    if (copies.circles.length + copies.lines.length === 0) return d;
    const g = d.guides ?? emptyGuides();
    return { ...d, guides: { circles: [...g.circles, ...copies.circles], lines: [...g.lines, ...copies.lines] } };
  };
  const selectGuideCopies = (copies: { circles: GuideCircle[]; lines: GuideLine[] }) => {
    const ids = [...copies.circles.map((c) => c.id), ...copies.lines.map((l) => l.id)];
    if (ids.length > 0) {
      keepGuidesRef.current = true;
      setSelGuides(ids);
      setSelFills([]);
      setShowGuides(true);
    }
  };

  const duplicateSelected = useCallback(() => {
    if (selGuides.length > 0) {
      const step = VIEWBOX_SIZE / Math.max(2, doc.gridSteps);
      const offset = round1(Math.min(step, 48));
      const gCopies = cloneGuides(selectedGuideParts(), offset);
      const sCopies = selectedShapes.length > 0 ? cloneShapesWithOffset(selectedShapes, offset) : [];
      commitDoc(addGuideCopies({ ...doc, shapes: [...doc.shapes, ...sCopies] }, gCopies));
      if (sCopies.length > 0) {
        keepGuidesRef.current = true;
        setSelectedIds(sCopies.map((c) => c.id));
      }
      selectGuideCopies(gCopies);
      return;
    }
    if (selectedShapes.length === 0) return;
    const step = VIEWBOX_SIZE / Math.max(2, doc.gridSteps);
    const offset = round1(Math.min(step, 48));
    const copies = cloneShapesWithOffset(selectedShapes, offset);
    commitDoc({ ...doc, shapes: [...doc.shapes, ...copies] });
    setSelectedIds(copies.map((c) => c.id));
  }, [cloneGuides, cloneShapesWithOffset, commitDoc, doc, selGuides, selectedGuideParts, selectedShapes]);

  const copySelected = useCallback(() => {
    if (selectedShapes.length === 0 && selGuides.length === 0) return;
    const gParts = selectedGuideParts();
    guideClipRef.current = gParts.circles.length + gParts.lines.length > 0 ? gParts : null;
    if (selectedShapes.length === 0) {
      copiedShapesRef.current = [];
      pasteCountRef.current = 0;
      flashClipboardNotice(`Copied ${gParts.circles.length + gParts.lines.length} guide(s) · Ctrl+V to paste`);
      return;
    }
    copiedShapesRef.current = selectedShapes.map((s) => ({
      ...s,
      ...(s.points ? { points: s.points.map(([px, py]): [number, number] => [px, py]) } : {}),
    }));
    pasteCountRef.current = 0;
    flashClipboardNotice(
      `Copied ${selectedShapes.length} ${selectedShapes.length === 1 ? 'layer' : 'layers'} · Ctrl+V to paste`
    );
  }, [flashClipboardNotice, selGuides.length, selectedGuideParts, selectedShapes]);

  const cutSelected = useCallback(() => {
    if (selectedShapes.length === 0 && selGuides.length === 0) return;
    if (selGuides.length > 0) {
      // guides (and layers) in one undo step; fills that depend on a removed guide go with it
      const gParts = selectedGuideParts();
      guideClipRef.current = gParts;
      copiedShapesRef.current = selectedShapes.map((s) => ({ ...s, ...(s.points ? { points: s.points.map(([px, py]): [number, number] => [px, py]) } : {}) }));
      pasteCountRef.current = -1;
      const gIds = new Set(selGuides);
      const g = doc.guides;
      const guides = g ? { circles: g.circles.filter((c) => !gIds.has(c.id)), lines: g.lines.filter((l) => !gIds.has(l.id)) } : undefined;
      const fills = (doc.fills ?? []).filter((f) => !f.cond.some((c) => gIds.has(c.id)));
      commitDoc({ ...doc, shapes: doc.shapes.filter((x) => !selectedIds.includes(x.id)), guides: guides && guideCount(guides) > 0 ? guides : undefined, fills: fills.length > 0 ? fills : undefined });
      setSelectedIds([]);
      setSelGuides([]);
      setSelFills([]);
      flashClipboardNotice('Cut · Ctrl+V to paste');
      return;
    }
    guideClipRef.current = null;
    const count = selectedShapes.length;
    copiedShapesRef.current = selectedShapes.map((s) => ({
      ...s,
      ...(s.points ? { points: s.points.map(([px, py]): [number, number] => [px, py]) } : {}),
    }));
    pasteCountRef.current = -1;
    deleteShapes(selectedIds);
    flashClipboardNotice(`Cut ${count} ${count === 1 ? 'layer' : 'layers'} · Ctrl+V to paste`);
  }, [commitDoc, deleteShapes, doc, flashClipboardNotice, selGuides, selectedGuideParts, selectedIds, selectedShapes]);

  const pasteCopiedShapes = useCallback(() => {
    const src = copiedShapesRef.current;
    const gClip = guideClipRef.current;
    if (src.length === 0 && !gClip) return false;
    pasteCountRef.current += 1;
    const step = VIEWBOX_SIZE / Math.max(2, doc.gridSteps);
    const offset = round1(Math.min(step, 48) * pasteCountRef.current);
    const copies = src.length > 0 ? cloneShapesWithOffset(src, offset) : [];
    const gCopies = gClip ? cloneGuides(gClip, offset) : { circles: [], lines: [] };
    commitDoc(addGuideCopies({ ...doc, shapes: [...doc.shapes, ...copies] }, gCopies));
    if (copies.length > 0) {
      keepGuidesRef.current = true;
      setSelectedIds(copies.map((c) => c.id));
    } else {
      setSelectedIds([]);
    }
    selectGuideCopies(gCopies);
    const gN = gCopies.circles.length + gCopies.lines.length;
    flashClipboardNotice(`Pasted ${[copies.length > 0 ? `${copies.length} ${copies.length === 1 ? 'layer' : 'layers'}` : '', gN > 0 ? `${gN} guide${gN === 1 ? '' : 's'}` : ''].filter(Boolean).join(' + ')}`);
    return true;
  }, [cloneGuides, cloneShapesWithOffset, commitDoc, doc, flashClipboardNotice]);

  // Tool & Operation switching
  const selectTool = useCallback((next: ToolId) => {
    setTraceEdit(false);
    setTool(next);
    setDrawDraft(null);
    setGuideDraft(null);
    setPenHover(null);
    setPenMode('fill');
    guideGesture.current = null;
    // the construction controls live in the canvas settings, which show when no layer is selected
    if (next === 'guide-circle' || next === 'guide-line' || next === 'pen') setSelectedIds([]);
    if (next !== 'line') setDraftLine([]);
  }, []);

  const handleSaveToLibrary = useCallback(() => {
    const namedDoc: LogoDoc = { ...doc, name: wordmarkText.trim() || doc.name };
    const saved = saveLogoToLibrary(namedDoc, savedId ?? undefined);
    setSavedId(saved.id);
    setIsDirty(false);
    onLogoSaved?.(saved);
    setSavedToLib(true);
    setTimeout(() => setSavedToLib(false), 2000);
  }, [doc, onLogoSaved, savedId, wordmarkText]);

  // Global keyboard shortcuts & Ctrl+V image paste
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditing =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.key === 'Escape') {
        if (traceEdit) {
          setTraceEdit(false);
          dragRef.current = null;
          return;
        }
        if (templatesOpen) {
          setTemplatesOpen(false);
          return;
        }
        if (draftLine.length > 0) {
          setDraftLine([]);
          return;
        }
        if (drawDraft) {
          setDrawDraft(null);
          return;
        }
        if (marquee) {
          setMarquee(null);
          dragRef.current = null;
          return;
        }
        setSelectedIds([]);
        return;
      }

      if (isEditing) return;

      const key = e.key.toLowerCase();
      const mod = e.metaKey || e.ctrlKey;
      if (mod && key === 's') {
        e.preventDefault();
        if (compiled.pathD) {
          handleSaveToLibrary();
        }
        return;
      }
      if (mod && key === 'a') {
        e.preventDefault();
        const allIds = doc.shapes.filter((s) => s.visible !== false).map((s) => s.id);
        if (allIds.length > 0) keepGuidesRef.current = true; // a new array always re-runs the selection effect, which would otherwise drop the guides
        selectTool('select');
        setSelectedIds(allIds);
        setSelGuides([...(doc.guides?.circles ?? []).map((c) => c.id), ...(doc.guides?.lines ?? []).map((l) => l.id)]);
        setSelFills((doc.fills ?? []).map((f) => f.id));
        return;
      }
      if (mod && (e.key === '0' || e.key === '=' || e.key === '+' || e.key === '-')) {
        e.preventDefault();
        if (e.key === '0') fitView();
        else zoomStep(e.key === '-' ? 1 / 1.4 : 1.4);
        return;
      }
      if (mod && e.key === '\\') {
        e.preventDefault();
        togglePanel();
        return;
      }
      if (mod && key === 'g') {
        e.preventDefault();
        if (e.shiftKey) {
          ungroupSelected();
        } else {
          groupSelected();
        }
        return;
      }
      if (mod && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && key === 'y') {
        e.preventDefault();
        redo();
        return;
      }
      if (mod && key === 'c' && (selectedShapes.length > 0 || selGuides.length > 0)) {
        const selText = window.getSelection?.()?.toString();
        if (!selText) {
          e.preventDefault();
          copySelected();
          return;
        }
      }
      if (mod && key === 'x' && (selectedShapes.length > 0 || selGuides.length > 0)) {
        const selText = window.getSelection?.()?.toString();
        if (!selText) {
          e.preventDefault();
          cutSelected();
          return;
        }
      }
      if (mod && key === 'v' && (copiedShapesRef.current.length > 0 || guideClipRef.current)) {
        if (pasteFallbackTimerRef.current) window.clearTimeout(pasteFallbackTimerRef.current);
        pasteFallbackTimerRef.current = window.setTimeout(() => {
          pasteFallbackTimerRef.current = null;
          pasteCopiedShapes();
        }, 30);
        return;
      }
      if (mod && key === 'd' && (selectedShapes.length > 0 || selGuides.length > 0)) {
        e.preventDefault();
        duplicateSelected();
        return;
      }
      if (!mod && !e.altKey) {
        if (key === 'v') {
          e.preventDefault();
          selectTool('select');
          return;
        }
        if (key === 'c') {
          e.preventDefault();
          selectTool('circle');
          return;
        }
        if (key === 'r') {
          e.preventDefault();
          selectTool('rect');
          return;
        }
        if (key === 'p') {
          e.preventDefault();
          selectTool('polygon');
          return;
        }
        if (key === 'l') {
          e.preventDefault();
          selectTool('line');
          return;
        }
        if (key === 'g') {
          e.preventDefault();
          selectTool('guide-circle');
          return;
        }
        if (key === 'h') {
          e.preventDefault();
          selectTool('guide-line');
          return;
        }
        if (key === 'f') {
          e.preventDefault();
          selectTool('pen');
          return;
        }
      }
      if (e.key === 'Enter' && tool === 'line' && draftLine.length >= 2) {
        e.preventDefault();
        finishDraftLine(draftLine);
        return;
      }
      if (e.key === 'Escape' && (guideGesture.current || guideDraft)) {
        guideGesture.current = null;
        rulerRef.current = null;
        setGuideDraft(null);
        return;
      }
      if (selGuides.length > 0 && selectedIds.length === 0 && /^Arrow(Left|Right|Up|Down)$/.test(e.key)) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        nudgeGuidesRef.current(selGuides, e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0, e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0);
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && (selGuides.length > 0 || selFills.length > 0)) {
        e.preventDefault();
        deleteSelectionRef.current();
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedIds.length > 0) {
        e.preventDefault();
        deleteShapes(selectedIds);
      }
    };

    const onPaste = (e: ClipboardEvent) => {
      if (pasteFallbackTimerRef.current) {
        window.clearTimeout(pasteFallbackTimerRef.current);
        pasteFallbackTimerRef.current = null;
      }
      const target = e.target as HTMLElement | null;
      const isEditing =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      const items = e.clipboardData?.items;
      if (items) {
        for (let i = 0; i < items.length; i++) {
          const item = items[i];
          if (item.type.startsWith('image/')) {
            const file = item.getAsFile();
            if (file) {
              e.preventDefault();
              loadTraceFile(file);
              return;
            }
          }
        }
      }
      if (!isEditing && (copiedShapesRef.current.length > 0 || guideClipRef.current)) {
        e.preventDefault();
        pasteCopiedShapes();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('paste', onPaste);
      if (pasteFallbackTimerRef.current) {
        window.clearTimeout(pasteFallbackTimerRef.current);
        pasteFallbackTimerRef.current = null;
      }
    };
  }, [compiled.pathD, copySelected, cutSelected, deleteShapes, doc.shapes, draftLine, drawDraft, duplicateSelected, finishDraftLine, groupSelected, handleSaveToLibrary, loadTraceFile, marquee, pasteCopiedShapes, redo, selectTool, selectedIds, selectedShapes.length, templatesOpen, tool, undo, ungroupSelected, guideDraft, selGuides, selFills, traceEdit, togglePanel, fitView, zoomStep, doc.guides, doc.fills, groupSelected, ungroupSelected]);

  // Pointer coordinate mapping
  const clientToSvg = useCallback((clientX: number, clientY: number): [number, number] => {
    const svg = svgRef.current;
    if (!svg) return [CENTER, CENTER];
    const rect = svg.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return [CENTER, CENTER];
    const x = clamp(view.x + ((clientX - rect.left) / rect.width) * view.w, 0, VIEWBOX_SIZE);
    const y = clamp(view.y + ((clientY - rect.top) / rect.height) * view.w, 0, VIEWBOX_SIZE);
    return [x, y];
  }, [view]);

  const handleOpMode = (nextOp: LogoOperation) => {
    setOpMode(nextOp);
    if (selectedShapes.length > 0 && selectedShapes.some((s) => s.op !== nextOp)) {
      commitDoc({
        ...doc,
        shapes: doc.shapes.map((s) => (selectedSet.has(s.id) ? { ...s, op: nextOp } : s)),
      });
    }
  };

  const applyTemplate = (tplId: string) => {
    const tpl = LOGO_TEMPLATES.find((t) => t.id === tplId);
    if (!tpl) return;
    setHistory({
      past: [],
      present: cloneDoc(tpl.doc),
      future: [],
    });
    setSavedId(null);
    setIsDirty(false);
    setSelectedIds([]);
    setMarquee(null);
    setDraftLine([]);
    setDrawDraft(null);
    if (!wordmarkEdited && !brandName?.trim()) {
      setWordmarkText(tpl.doc.name);
    }
  };

  const loadTemplate = (tplId: string) => {
    const tpl = LOGO_TEMPLATES.find((t) => t.id === tplId);
    if (!tpl) return;
    if (isDirty && doc.shapes.length > 0 && onRequestConfirm) {
      onRequestConfirm({
        title: `Switch to "${tpl.label}" template?`,
        description:
          'You have unsaved edits on your current logo mark. Save it to your library before switching, or discard the changes.',
        saveLabel: 'Save logo & switch',
        onSaveAndContinue: () => {
          handleSaveToLibrary();
          applyTemplate(tplId);
        },
        discardLabel: 'Discard & switch',
        onDiscard: () => applyTemplate(tplId),
      });
      return;
    }
    applyTemplate(tplId);
  };

  const applyClearCanvas = () => {
    commitDoc({ ...doc, shapes: [] });
    setSelectedIds([]);
    setMarquee(null);
    setDraftLine([]);
    setDrawDraft(null);
  };

  const handleClearCanvas = () => {
    if (doc.shapes.length === 0) return;
    if (isDirty && onRequestConfirm) {
      onRequestConfirm({
        title: 'Clear the canvas?',
        description:
          'This removes all layers from your current logo mark. Save it to your library first, or discard and clear.',
        saveLabel: 'Save logo & clear',
        onSaveAndContinue: () => {
          handleSaveToLibrary();
          applyClearCanvas();
        },
        discardLabel: 'Discard & clear',
        onDiscard: applyClearCanvas,
      });
      return;
    }
    applyClearCanvas();
  };

  // Shape property updates
  const updateSelectedLive = (patch: Partial<LogoShape>) => {
    if (!selectedId) return;
    setLiveDoc({
      ...doc,
      shapes: doc.shapes.map((s) => (s.id === selectedId ? { ...s, ...patch } : s)),
    });
  };

  const updateSelectedCommit = (patch: Partial<LogoShape>) => {
    if (!selectedId) return;
    commitDoc({
      ...doc,
      shapes: doc.shapes.map((s) => (s.id === selectedId ? { ...s, ...patch } : s)),
    });
  };

  const beginSliderGesture = () => {
    if (!sliderSnapshotRef.current) {
      sliderSnapshotRef.current = cloneDoc(doc);
    }
  };

  const endSliderGesture = () => {
    if (sliderSnapshotRef.current) {
      commitFromSnapshot(sliderSnapshotRef.current, doc);
      sliderSnapshotRef.current = null;
    }
  };

  // ── Construction guides and the fill pen ──────────────────────────────────────────────────────────────────────────
  const newGuideId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;

  const snapIn = (guides: LogoGuides | undefined, x: number, y: number, alt: boolean): [number, number] =>
    alt ? [round1(x), round1(y)] : snapToGuides(x, y, withMirroredGuides(guides, doc.symmetry), 14 * viewU) ?? snapToGrid(x, y, doc.grid, doc.gridSteps);
  const snapPoint = (x: number, y: number, alt: boolean) => snapIn(doc.guides, x, y, alt);

  const withGuides = (next: LogoGuides): LogoDoc => ({ ...doc, guides: guideCount(next) > 0 ? next : undefined });

  const deleteGuide = (id: string) => {
    const g = doc.guides;
    if (!g) return;
    const fills = (doc.fills ?? []).filter((f) => !f.cond.some((c) => c.id === id));
    const next: LogoGuides = { circles: g.circles.filter((c) => c.id !== id), lines: g.lines.filter((l) => l.id !== id) };
    commitDoc({ ...withGuides(next), fills: fills.length > 0 ? fills : undefined });
    setSelGuides((prev) => prev.filter((x) => x !== id));
  };

  deleteGuideRef.current = deleteGuide;

  const updateGuide = (id: string, patch: Record<string, number>) => {
    const g = doc.guides;
    if (!g) return;
    commitDoc(withGuides({
      circles: g.circles.map((c) => (c.id === id ? { ...c, ...patch, r: Math.max(1, patch.r ?? c.r) } : c)),
      lines: g.lines.map((l) => (l.id === id ? { ...l, ...patch } : l)),
    }));
  };

  const addSpiral = () => {
    const room = MAX_GUIDES - guideCount(doc.guides);
    if (room <= 0) return;
    const circles = spiralCircles(CENTER, CENTER, clamp(spiral.r0, 20, 900), clamp(spiral.ratio, 0.2, 0.95), clamp(Math.round(spiral.count), 2, 16), spiral.angle, () => newGuideId('gc')).slice(0, room);
    const g = doc.guides ?? emptyGuides();
    commitDoc({ ...doc, guides: { ...g, circles: [...g.circles, ...circles] } });
    setShowGuides(true);
  };

  const deleteFill = (id: string) => {
    const fills = (doc.fills ?? []).filter((f) => f.id !== id);
    commitDoc({ ...doc, fills: fills.length > 0 ? fills : undefined });
    setSelFills((prev) => prev.filter((x) => x !== id));
  };
  deleteFillRef.current = deleteFill;

  const toggleFillOp = (id: string) =>
    commitDoc({ ...doc, fills: (doc.fills ?? []).map((f) => (f.id === id ? { ...f, op: f.op === 'add' ? ('cut' as const) : ('add' as const) } : f)) });

  /** Click = select only this; Shift/Ctrl/Cmd-click = add to / remove from the selection (together with layers). */
  const pickGuide = (id: string, additive = false) => {
    if (additive) {
      setSelGuides((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
      return;
    }
    const ex = expandGroups(doc, { shapes: [], guides: [id], fills: [] });
    keepGuidesRef.current = ex.shapes.length > 0;
    setSelectedIds(ex.shapes);
    setSelFills(ex.fills);
    setSelGuides(ex.guides);
  };
  const pickFill = (id: string, additive = false) => {
    if (additive) {
      setSelFills((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
      return;
    }
    const ex = expandGroups(doc, { shapes: [], guides: [], fills: [id] });
    keepGuidesRef.current = ex.shapes.length > 0;
    setSelectedIds(ex.shapes);
    setSelGuides(ex.guides);
    setSelFills(ex.fills);
  };

  // the editor and the arrow keys work on exactly one guide
  const selectedGuideId = selGuides.length === 1 && selFills.length === 0 && selectedIds.length === 0 ? selGuides[0] : null;
  const selectionCount = selGuides.length + selFills.length + selectedIds.length;

  const selectedFillD = useMemo(() => {
    const parts = (doc.fills ?? []).filter((f) => selFills.includes(f.id)).map((f) => pathsToD(regionPaths(doc.guides, f.cond, f.seed)));
    return parts.join(' ');
  }, [doc.fills, doc.guides, selFills]);

  /** Deletes everything selected (layers, guides and fills) in one undo step; fills that use a deleted guide go with it. */
  // Arrange: works on the whole selection (shapes, guides and fills)
  const arrangeSel = (): Sel => ({ shapes: selectedIds, guides: selGuides, fills: selFills });
  const applyArrange = (next: LogoDoc) => {
    if (next !== doc) commitDoc(next);
  };
  const alignSel = (mode: AlignMode) => applyArrange(alignSelection(doc, arrangeSel(), mode));
  const distributeSel = (axis: 'h' | 'v') => applyArrange(distributeSelection(doc, arrangeSel(), axis));
  const centerSel = () => applyArrange(centerOnCanvas(doc, selCount(arrangeSel()) > 0 ? arrangeSel() : null, compiled.bounds));
  const scaleSelBy = (f: number) => {
    const box = selectionBox(doc, arrangeSel());
    if (!box) return;
    applyArrange(scaleSelection(doc, arrangeSel(), (box.minX + box.maxX) / 2, (box.minY + box.maxY) / 2, f));
  };
  const flipSel = (axis: 'x' | 'y') => {
    if (selCount(arrangeSel()) === 0) commitDoc(flipLogoDoc(doc, axis));
    else applyArrange(flipSelection(doc, arrangeSel(), axis));
  };
  const mirrorCopySel = (axis: 'x' | 'y') => {
    if (selCount(arrangeSel()) === 0) return;
    const r = mirrorCopySelection(doc, arrangeSel(), axis, { shape: makeShapeId, guide: newGuideId });
    commitDoc(r.doc);
    keepGuidesRef.current = true;
    setSelectedIds(r.sel.shapes);
    setSelGuides(r.sel.guides);
    setSelFills(r.sel.fills);
    setShowGuides(true);
  };
  const deleteSelection = () => {
    const gIds = new Set(selGuides), fIds = new Set(selFills), sIds = new Set(selectedIds);
    if (gIds.size + fIds.size + sIds.size === 0) return;
    const g = doc.guides;
    const guides = g ? { circles: g.circles.filter((c) => !gIds.has(c.id)), lines: g.lines.filter((l) => !gIds.has(l.id)) } : undefined;
    const fills = (doc.fills ?? []).filter((f) => !fIds.has(f.id) && !f.cond.some((c) => gIds.has(c.id)));
    commitDoc({
      ...doc,
      shapes: doc.shapes.filter((x) => !sIds.has(x.id)),
      guides: guides && guideCount(guides) > 0 ? guides : undefined,
      fills: fills.length > 0 ? fills : undefined,
    });
    setSelectedIds([]);
    setSelGuides([]);
    setSelFills([]);
  };
  deleteSelectionRef.current = deleteSelection;

  const nudgeGuides = (ids: string[], dx: number, dy: number) => {
    const g = doc.guides;
    if (!g) return;
    commitDoc(withGuides({
      circles: g.circles.map((c) => (ids.includes(c.id) ? { ...c, cx: round1(c.cx + dx), cy: round1(c.cy + dy) } : c)),
      lines: g.lines.map((l) => (ids.includes(l.id) ? { ...l, x1: round1(l.x1 + dx), y1: round1(l.y1 + dy), x2: round1(l.x2 + dx), y2: round1(l.y2 + dy) } : l)),
    }));
  };
  nudgeGuidesRef.current = nudgeGuides;

  const duplicateGuide = (id: string) => {
    const g = doc.guides;
    if (!g || guideCount(g) >= MAX_GUIDES) return;
    const c = g.circles.find((x) => x.id === id);
    const l = g.lines.find((x) => x.id === id);
    if (c) {
      const nid = newGuideId('gc');
      commitDoc({ ...doc, guides: { ...g, circles: [...g.circles, { ...c, id: nid, cx: round1(c.cx + 40), cy: round1(c.cy + 40) }] } });
      pickGuide(nid);
    } else if (l) {
      const nid = newGuideId('gl');
      commitDoc({ ...doc, guides: { ...g, lines: [...g.lines, { ...l, id: nid, x1: round1(l.x1 + 40), y1: round1(l.y1 + 40), x2: round1(l.x2 + 40), y2: round1(l.y2 + 40) }] } });
      pickGuide(nid);
    }
  };

  /** Scale a circle's radius (for example by 0.618 or 1.618). */
  const scaleCircle = (id: string, k: number) => {
    const c = doc.guides?.circles.find((x) => x.id === id);
    if (c) updateGuide(id, { r: round1(c.r * k) });
  };

  const straightenLine = (id: string, axis: 'h' | 'v') => {
    const l = doc.guides?.lines.find((x) => x.id === id);
    if (l) updateGuide(id, axis === 'h' ? { y2: l.y1 } : { x2: l.x1 });
  };

  /** Editor for the selected guide: numbers, golden scaling, straighten, duplicate, delete. */
  // Fill stacking: slot -1 = below every layer, slot k = right above layer k (applied after it)
  const fillSlot = (f: LogoFill): number => stackSlot(doc.shapes, f.after, f.op);
  const guideSlot = (g: { after?: string | null }): number => stackSlot(doc.shapes, g.after);
  const moveGuideRow = (id: string, dir: 1 | -1) => {
    const g = doc.guides;
    if (!g) return;
    const n = doc.shapes.length;
    const mv = <T extends { id: string; after?: string | null }>(it: T): T => {
      if (it.id !== id) return it;
      const slot = Math.max(-1, Math.min(n - 1, guideSlot(it) + dir));
      return { ...it, after: slot < 0 ? null : doc.shapes[slot].id };
    };
    commitDoc({ ...doc, guides: { circles: g.circles.map(mv), lines: g.lines.map(mv) } });
  };
  const toggleGuideHidden = (id: string) => {
    const g = doc.guides;
    if (!g) return;
    const tg = <T extends { id: string; hidden?: boolean }>(it: T): T => (it.id === id ? { ...it, hidden: !it.hidden } : it);
    commitDoc({ ...doc, guides: { circles: g.circles.map(tg), lines: g.lines.map(tg) } });
  };
  // Drag & drop in the layer list: drop a row above / below another row (shapes, guides and fills share one stack)
  const [dragTokens, setDragTokens] = useState<string[] | null>(null);
  const [dropHint, setDropHint] = useState<{ key: string; above: boolean } | null>(null);
  const performDrop = (rowIds: string[], above: boolean) => {
    if (!dragTokens || dragTokens.length === 0) return;
    const stack = buildStack(doc);
    const pos = (id: string) => stack.findIndex((t) => t.id === id);
    const inRow = rowIds.filter((id) => pos(id) >= 0).sort((a, b) => pos(a) - pos(b));
    if (inRow.length === 0) return;
    const targetId = above ? inRow[inRow.length - 1] : inRow[0];
    const next = moveTokens(stack, dragTokens, targetId, above);
    if (next.some((t, i) => t.id !== stack[i].id)) commitDoc(applyStack(doc, next));
  };
  const rowDnd = (rowIds: string[]) => ({
    draggable: true,
    onDragStart: (e: DragEvent<HTMLElement>) => {
      e.stopPropagation();
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', 'layer');
      setDragTokens(rowIds);
    },
    onDragEnd: () => {
      setDragTokens(null);
      setDropHint(null);
    },
    onDragOver: (e: DragEvent<HTMLElement>) => {
      if (!dragTokens) return;
      e.preventDefault();
      e.stopPropagation();
      const r = e.currentTarget.getBoundingClientRect();
      const above = e.clientY < r.top + r.height / 2;
      setDropHint((prev) => (prev && prev.key === rowIds[0] && prev.above === above ? prev : { key: rowIds[0], above }));
    },
    onDrop: (e: DragEvent<HTMLElement>) => {
      if (!dragTokens) return;
      e.preventDefault();
      e.stopPropagation();
      const r = e.currentTarget.getBoundingClientRect();
      performDrop(rowIds, e.clientY < r.top + r.height / 2);
      setDragTokens(null);
      setDropHint(null);
    },
  });
  const dropClass = (rowIds: string[]) =>
    dragTokens && dropHint && dropHint.key === rowIds[0] && !dragTokens.includes(rowIds[0])
      ? dropHint.above
        ? ' shadow-[0_-3px_0_0_#2563eb]'
        : ' shadow-[0_3px_0_0_#2563eb]'
      : dragTokens && dragTokens.includes(rowIds[0])
        ? ' opacity-40'
        : '';
  const renderGuideRow = (kind: 'circle' | 'line', it: GuideCircle | GuideLine, i: number) => {
    const slot = guideSlot(it);
    const on = selGuides.includes(it.id);
    const editing = selectedGuideId === it.id;
    const label = kind === 'circle' ? `Guide circle ${i + 1} · r ${Math.round((it as GuideCircle).r)}` : `Guide line ${i + 1}`;
    return (
      <li key={it.id} {...rowDnd([it.id])} className={`flex flex-wrap items-center gap-0.5 rounded-md border pl-1 ${on ? 'border-orange-500 bg-orange-50/60' : 'border-neutral-200'} ${it.hidden ? 'opacity-60' : ''}${dropClass([it.id])}`}>
        <button type="button" onClick={(e) => pickGuide(it.id, e.shiftKey || e.ctrlKey || e.metaKey)} aria-pressed={selGuides.includes(it.id)} className="t-press flex-1 min-w-0 inline-flex items-center gap-2 min-h-[48px] px-1 text-left text-xs text-neutral-800">
          {kind === 'circle' ? <GuideCircleIcon className="w-4 h-4 shrink-0 text-neutral-500" /> : <GuideLineIcon className="w-4 h-4 shrink-0 text-neutral-500" />}
          <span className={`truncate ${it.hidden ? 'line-through' : ''}`}>{label}</span>
          {it.groupId && <span className="shrink-0 px-1.5 rounded-pill bg-neutral-200 text-[10px] font-medium text-neutral-700" title="Grouped">Group</span>}
        </button>
        <button type="button" onClick={() => moveGuideRow(it.id, 1)} disabled={slot >= doc.shapes.length - 1} aria-label={`Move ${label} up`} title="Move up" className="t-press inline-flex items-center justify-center min-w-[40px] min-h-[48px] rounded-md text-neutral-600 hover:bg-neutral-100 disabled:opacity-30 disabled:pointer-events-none">
          <ArrowUpIcon className="w-3.5 h-3.5" />
        </button>
        <button type="button" onClick={() => moveGuideRow(it.id, -1)} disabled={slot <= -1} aria-label={`Move ${label} down`} title="Move down" className="t-press inline-flex items-center justify-center min-w-[40px] min-h-[48px] rounded-md text-neutral-600 hover:bg-neutral-100 disabled:opacity-30 disabled:pointer-events-none">
          <ArrowDownIcon className="w-3.5 h-3.5" />
        </button>
        <button type="button" onClick={() => toggleGuideHidden(it.id)} aria-pressed={Boolean(it.hidden)} aria-label={it.hidden ? `Show ${label}` : `Hide ${label}`} title={it.hidden ? 'Show' : 'Hide'} className="t-press inline-flex items-center justify-center min-w-[44px] min-h-[48px] rounded-md text-neutral-600 hover:bg-neutral-100">
          {it.hidden ? <EyeOffIcon className="w-4 h-4" /> : <EyeIcon className="w-4 h-4" />}
        </button>
        <button type="button" onClick={() => deleteGuide(it.id)} aria-label={`Delete ${label}`} className="t-press inline-flex items-center justify-center min-w-[44px] min-h-[48px] rounded-md text-neutral-600 hover:bg-neutral-100">
          <TrashIcon className="w-4 h-4" />
        </button>
        {editing && <div className="basis-full px-1 pb-2 pr-2">{renderGuideEditor(it.id)}</div>}
      </li>
    );
  };
  /** Everything that sits in the stack at a given slot: guides first, then fills. */
  const stackItemsAt = (pred: (slot: number) => boolean) => [
    ...(doc.guides?.circles ?? []).map((c, i) => ({ c, i })).filter(({ c }) => pred(guideSlot(c))).map(({ c, i }) => renderGuideRow('circle', c, i)),
    ...(doc.guides?.lines ?? []).map((l, i) => ({ l, i })).filter(({ l }) => pred(guideSlot(l))).map(({ l, i }) => renderGuideRow('line', l, i)),
    ...(doc.fills ?? []).filter((f) => pred(fillSlot(f))).map(renderFillRow),
  ];
  const moveFill = (id: string, dir: 1 | -1) => {
    const n = doc.shapes.length;
    commitDoc({
      ...doc,
      fills: (doc.fills ?? []).map((f) => {
        if (f.id !== id) return f;
        const slot = Math.max(-1, Math.min(n - 1, fillSlot(f) + dir));
        return { ...f, after: slot < 0 ? null : doc.shapes[slot].id };
      }),
    });
  };
  const renderFillRow = (f: LogoFill) => {
    const i = (doc.fills ?? []).findIndex((x) => x.id === f.id);
    const slot = fillSlot(f);
    return (
      <li key={f.id} {...rowDnd([f.id])} className={`flex items-center gap-0.5 rounded-md border pl-1 ${selFills.includes(f.id) ? 'border-orange-500 bg-orange-50/60' : 'border-neutral-200'}${dropClass([f.id])}`}>
        <button type="button" onClick={(e) => pickFill(f.id, e.shiftKey || e.ctrlKey || e.metaKey)} aria-pressed={selFills.includes(f.id)} className="t-press flex-1 min-w-0 inline-flex items-center gap-2 min-h-[48px] px-1 text-left text-xs text-neutral-800">
          <FillPenIcon className="w-4 h-4 shrink-0 text-neutral-500" />
          <span className="truncate">Fill {i + 1}</span>
          {f.groupId && <span className="shrink-0 px-1.5 rounded-pill bg-neutral-200 text-[10px] font-medium text-neutral-700" title="Grouped">Group</span>}
        </button>
        <button type="button" onClick={() => toggleFillOp(f.id)} title="Switch between Add and Cut" className="t-press px-2 min-h-[48px] min-w-[48px] rounded-md text-[11px] font-medium text-neutral-700 hover:bg-neutral-100">
          {f.op === 'add' ? 'Add' : 'Cut'}
        </button>
        <button type="button" onClick={() => moveFill(f.id, 1)} disabled={slot >= doc.shapes.length - 1} title="Move up (acts later: shapes above it can cut it)" aria-label={`Move fill ${i + 1} up`} className="t-press inline-flex items-center justify-center min-w-[40px] min-h-[48px] rounded-md text-neutral-600 hover:bg-neutral-100 disabled:opacity-30 disabled:pointer-events-none">
          <ArrowUpIcon className="w-3.5 h-3.5" />
        </button>
        <button type="button" onClick={() => moveFill(f.id, -1)} disabled={slot <= -1} title="Move down (acts earlier: shapes above it cut it)" aria-label={`Move fill ${i + 1} down`} className="t-press inline-flex items-center justify-center min-w-[40px] min-h-[48px] rounded-md text-neutral-600 hover:bg-neutral-100 disabled:opacity-30 disabled:pointer-events-none">
          <ArrowDownIcon className="w-3.5 h-3.5" />
        </button>
        <button type="button" onClick={() => deleteFill(f.id)} aria-label={`Delete fill ${i + 1}`} className="t-press inline-flex items-center justify-center min-w-[44px] min-h-[48px] rounded-md text-neutral-600 hover:bg-neutral-100">
          <TrashIcon className="w-4 h-4" />
        </button>
      </li>
    );
  };

  const renderGuideEditor = (id: string) => {
    const c = doc.guides?.circles.find((x) => x.id === id);
    const l = doc.guides?.lines.find((x) => x.id === id);
    if (!c && !l) return null;
    const action = 't-press px-2.5 min-h-[48px] rounded-md border border-neutral-300 bg-surface text-xs font-medium text-neutral-700 hover:bg-neutral-50';
    return (
      <div className="space-y-2 min-w-0" aria-label="Edit guide">
        {c && (
          <>
            <GuideFields
              cols="grid-cols-3"
              fields={[
                { key: 'cx', label: 'X', value: c.cx },
                { key: 'cy', label: 'Y', value: c.cy },
                { key: 'r', label: 'Radius', value: c.r },
              ]}
              onCommit={(k, v) => updateGuide(id, { [k]: v })}
            />
            <div className="flex flex-wrap gap-1.5">
              <button type="button" onClick={() => scaleCircle(id, 0.618)} className={action} title="Radius × 0.618 (golden ratio)">× 0.618</button>
              <button type="button" onClick={() => scaleCircle(id, 1.618)} className={action} title="Radius × 1.618 (golden ratio)">× 1.618</button>
              <button type="button" onClick={() => duplicateGuide(id)} className={action}>Duplicate</button>
            </div>
          </>
        )}
        {l && (
          <>
            <GuideFields
              cols="grid-cols-2"
              fields={[
                { key: 'x1', label: 'x1', value: l.x1 },
                { key: 'y1', label: 'y1', value: l.y1 },
                { key: 'x2', label: 'x2', value: l.x2 },
                { key: 'y2', label: 'y2', value: l.y2 },
              ]}
              onCommit={(k, v) => updateGuide(id, { [k]: v })}
            />
            <div className="flex flex-wrap gap-1.5">
              <button type="button" onClick={() => straightenLine(id, 'h')} className={action}>Horizontal</button>
              <button type="button" onClick={() => straightenLine(id, 'v')} className={action}>Vertical</button>
              <button type="button" onClick={() => duplicateGuide(id)} className={action}>Duplicate</button>
            </div>
          </>
        )}
        <p className="text-[11px] text-neutral-500">Drag the circle or line to move it, a square handle to resize a circle, an end point to stretch a line. Or type exact values, or nudge with the arrow keys (Shift = 10).</p>
      </div>
    );
  };

  const clearFills = () => commitDoc({ ...doc, fills: undefined });
  const clearGuides = () => {
    commitDoc({ ...doc, guides: undefined, fills: undefined });
    setSelGuides([]);
    setSelFills([]);
  };

  const handleDownloadConstruction = () => {
    if (!compiled.pathD && guideCount(doc.guides) === 0) return;
    const svg = exportConstructionSvg(doc.guides, compiled.pathD, doc.fgColor, doc.bgColor, wordmarkText || doc.name);
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slugifyFile(wordmarkText || doc.name)}-construction.svg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  /** Picks an existing guide under the pointer: centre and line ends first, then the rim or the line itself. */
  /** Moving a guide: snaps to guide points and grid points only when they are close, otherwise it follows the pointer freely. */
  const snapMove = (guides: LogoGuides | undefined, x: number, y: number, alt: boolean): [number, number] => {
    if (alt) return [round1(x), round1(y)];
    const gp = snapToGuides(x, y, withMirroredGuides(guides, doc.symmetry), 12 * viewU);
    if (gp) return gp;
    const [gx, gy] = snapToGrid(x, y, doc.grid, doc.gridSteps);
    return Math.hypot(gx - x, gy - y) <= 12 ? [gx, gy] : [round1(x), round1(y)];
  };

  /**
   * Picks a guide under the pointer. Circles: drag the outline or the centre to MOVE, drag one of the four square handles of a
   * selected circle to RESIZE. Lines: drag an end point to move it, the line itself to move the whole line.
   */
  const hitGuide = (rawX: number, rawY: number, kIn = 1, group: string[] = []): { id: string; gesture: GuideGesture } | null => {
    const k = kIn * viewU;
    const g = doc.guides;
    if (!g) return null;
    const vis = { circles: g.circles.filter((c) => !c.hidden), lines: g.lines.filter((l) => !l.hidden) };
    const edit = (apply: (x: number, y: number, m: { alt: boolean; shift: boolean }) => LogoGuides, delta?: () => [number, number], primary?: string): GuideGesture => ({ type: 'edit', doc, snapshot: doc, moved: false, apply, delta, carry: delta && primary ? expandGroups(doc, { shapes: selectedIds, guides: group.length > 1 && group.includes(primary) ? group : [primary], fills: [] }).shapes : undefined });
    const others = (id: string): LogoGuides => ({ circles: g.circles.filter((c) => c.id !== id), lines: g.lines.filter((l) => l.id !== id) });
    let lastD: [number, number] = [0, 0];
    const moveCircle = (c: GuideCircle) => ({
      id: c.id,
      gesture: edit((x, y, m) => {
        const [nx, ny] = snapMove(others(c.id), c.cx + (x - rawX), c.cy + (y - rawY), m.alt);
        const moving = expandGroups(doc, { shapes: [], guides: group.length > 1 && group.includes(c.id) ? group : [c.id], fills: [] }).guides;
        const dx = nx - c.cx, dy = ny - c.cy;
        lastD = [dx, dy];
        return {
          circles: g.circles.map((q) => (q.id === c.id ? { ...q, cx: nx, cy: ny } : moving.includes(q.id) ? { ...q, cx: round1(q.cx + dx), cy: round1(q.cy + dy) } : q)),
          lines: g.lines.map((l) => (moving.includes(l.id) ? { ...l, x1: round1(l.x1 + dx), y1: round1(l.y1 + dy), x2: round1(l.x2 + dx), y2: round1(l.y2 + dy) } : l)),
        };
      }, () => lastD, c.id),
    });

    // 1. the four square handles of a selected circle resize it
    for (const c of vis.circles) {
      if (!selGuides.includes(c.id)) continue;
      for (const [hx, hy] of [[c.cx + c.r, c.cy], [c.cx - c.r, c.cy], [c.cx, c.cy - c.r], [c.cx, c.cy + c.r]]) {
        if (Math.hypot(rawX - hx, rawY - hy) < 16 * k) {
          return { id: c.id, gesture: edit((x, y) => {
            const r = round1(Math.max(4, snapRadius(c.cx, c.cy, Math.hypot(x - c.cx, y - c.cy), others(c.id))));
            return { ...g, circles: g.circles.map((q) => (q.id === c.id ? { ...q, r } : q)) };
          }) };
        }
      }
    }
    // 2. centres move the circle
    for (const c of vis.circles) if (Math.hypot(rawX - c.cx, rawY - c.cy) < 18 * k) return moveCircle(c);
    // 3. line end points
    for (const l of vis.lines) {
      for (const end of [1, 2] as const) {
        const ex = end === 1 ? l.x1 : l.x2, ey = end === 1 ? l.y1 : l.y2;
        if (Math.hypot(rawX - ex, rawY - ey) < 14 * k) {
          return { id: l.id, gesture: edit((x, y, m) => {
            const [nx, ny] = snapMove(others(l.id), x, y, m.alt);
            return { ...g, lines: g.lines.map((q) => (q.id === l.id ? (end === 1 ? { ...q, x1: nx, y1: ny } : { ...q, x2: nx, y2: ny }) : q)) };
          }) };
        }
      }
    }
    // 4. the outline of a circle moves it as well
    for (const c of vis.circles) if (Math.abs(Math.hypot(rawX - c.cx, rawY - c.cy) - c.r) < 12 * k) return moveCircle(c);
    // 5. a line moves as a whole
    for (const l of vis.lines) {
      const dx = l.x2 - l.x1, dy = l.y2 - l.y1, len = Math.hypot(dx, dy);
      if (len > 1e-6 && Math.abs((dx * (rawY - l.y1) - dy * (rawX - l.x1)) / len) < 8 * k) {
        return { id: l.id, gesture: edit((x, y) => {
          const mx = round1(x - rawX), my = round1(y - rawY);
          lastD = [mx, my];
          const moving = expandGroups(doc, { shapes: [], guides: group.length > 1 && group.includes(l.id) ? group : [l.id], fills: [] }).guides;
          return {
            circles: g.circles.map((c) => (moving.includes(c.id) ? { ...c, cx: round1(c.cx + mx), cy: round1(c.cy + my) } : c)),
            lines: g.lines.map((q) => (moving.includes(q.id) ? { ...q, x1: round1(q.x1 + mx), y1: round1(q.y1 + my), x2: round1(q.x2 + mx), y2: round1(q.y2 + my) } : q)),
          };
        }, () => lastD, l.id) };
      }
    }
    return null;
  };

  const beginGuide = (rawX: number, rawY: number, sx: number, sy: number, e: ReactPointerEvent<SVGSVGElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const additive = e.shiftKey || e.ctrlKey || e.metaKey;
    const touchK = e.pointerType === 'touch' ? 2 : 1;
    const probe = hitGuide(rawX, rawY, touchK);
    const hit = probe ? hitGuide(rawX, rawY, touchK, additive ? [...new Set([...selGuides, probe.id])] : selGuides) : null;
    if (hit) {
      if (additive && selGuides.includes(hit.id)) {
        pickGuide(hit.id, true);
        return;
      }
      pickGuide(hit.id, additive);
      guideGesture.current = hit.gesture;
      return;
    }
    if (!additive) setSelGuides([]);
    if (tool === 'guide-circle') {
      guideGesture.current = { type: 'new-circle', cx: sx, cy: sy };
      setGuideDraft({ kind: 'circle', cx: sx, cy: sy, r: 0 });
    } else {
      guideGesture.current = { type: 'new-line', x1: sx, y1: sy };
      setGuideDraft({ kind: 'line', x1: sx, y1: sy, x2: sx, y2: sy });
    }
  };

  // Rulers (like Figma / Illustrator): drag a vertical or horizontal guide line out of any edge of the canvas
  const rulerRef = useRef<{ axis: 'v' | 'h' } | null>(null);

  const rulerPosition = (e: ReactPointerEvent<HTMLElement>, axis: 'v' | 'h') => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return null;
    const raw = axis === 'v' ? view.x + ((e.clientX - rect.left) / rect.width) * view.w : view.y + ((e.clientY - rect.top) / rect.height) * view.w;
    const inside = e.clientX > rect.left + 18 && e.clientX < rect.right - 18 && e.clientY > rect.top + 18 && e.clientY < rect.bottom - 18;
    let pos = raw;
    if (!e.altKey) {
      const candidates = [CENTER, VIEWBOX_SIZE * 0.1, VIEWBOX_SIZE * 0.9, ...guideSnapPoints(doc.guides).map((q) => (axis === 'v' ? q[0] : q[1]))];
      let best = 8 * viewU;
      for (const c of candidates) if (Math.abs(c - raw) < best) { best = Math.abs(c - raw); pos = c; }
    }
    return { pos: round1(pos), raw, valid: inside && raw > 0 && raw < VIEWBOX_SIZE };
  };

  const beginRuler = (e: ReactPointerEvent<HTMLElement>, axis: 'v' | 'h') => {
    if (e.button !== 0 || guideCount(doc.guides) >= MAX_GUIDES) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    rulerRef.current = { axis };
  };
  const moveRuler = (e: ReactPointerEvent<HTMLElement>) => {
    const r = rulerRef.current;
    if (!r) return;
    const p = rulerPosition(e, r.axis);
    if (!p || !p.valid) {
      setGuideDraft(null);
      return;
    }
    setGuideDraft(r.axis === 'v' ? { kind: 'line', x1: p.pos, y1: 0, x2: p.pos, y2: VIEWBOX_SIZE } : { kind: 'line', x1: 0, y1: p.pos, x2: VIEWBOX_SIZE, y2: p.pos });
  };
  const endRuler = (e: ReactPointerEvent<HTMLElement>) => {
    const r = rulerRef.current;
    rulerRef.current = null;
    setGuideDraft(null);
    if (!r) return;
    const p = rulerPosition(e, r.axis);
    if (!p || !p.valid || guideCount(doc.guides) >= MAX_GUIDES) return;
    const g = doc.guides ?? emptyGuides();
    const id = newGuideId('gl');
    const line = r.axis === 'v' ? { id, x1: p.pos, y1: 0, x2: p.pos, y2: VIEWBOX_SIZE } : { id, x1: 0, y1: p.pos, x2: VIEWBOX_SIZE, y2: p.pos };
    commitDoc({ ...doc, guides: { ...g, lines: [...g.lines, line] } });
    setShowGuides(true);
    pickGuide(id);
  };
  const cancelRuler = () => {
    rulerRef.current = null;
    setGuideDraft(null);
  };

  const moveGuide = (rawX: number, rawY: number, snapped: [number, number], e: ReactPointerEvent<SVGSVGElement>) => {
    const gg = guideGesture.current;
    if (!gg) return;
    if (gg.type === 'new-circle') {
      if (e.altKey) {
        // Alt: from the centre
        const r = round1(snapRadius(gg.cx, gg.cy, Math.hypot(rawX - gg.cx, rawY - gg.cy), doc.guides));
        setGuideDraft({ kind: 'circle', cx: gg.cx, cy: gg.cy, r });
      } else {
        // like Figma / Illustrator: drag from a corner to the opposite corner (any direction), the circle fills that square
        const dx = rawX - gg.cx, dy = rawY - gg.cy;
        const sx = dx >= 0 ? 1 : -1, sy = dy >= 0 ? 1 : -1;
        const side0 = Math.max(Math.abs(dx), Math.abs(dy));
        const r0 = side0 / 2;
        const r = round1(snapRadius(gg.cx + (sx * side0) / 2, gg.cy + (sy * side0) / 2, r0, doc.guides));
        const cx = round1(gg.cx + sx * r);
        const cy = round1(gg.cy + sy * r);
        setGuideDraft({ kind: 'circle', cx, cy, r, box: [Math.min(gg.cx, gg.cx + sx * 2 * r), Math.min(gg.cy, gg.cy + sy * 2 * r), 2 * r, 2 * r] });
      }
    } else if (gg.type === 'new-line') {
      let [x2, y2] = snapped;
      if (e.shiftKey) {
        const len = Math.hypot(x2 - gg.x1, y2 - gg.y1);
        const a = Math.round(Math.atan2(y2 - gg.y1, x2 - gg.x1) / (Math.PI / 12)) * (Math.PI / 12);
        x2 = round1(gg.x1 + Math.cos(a) * len);
        y2 = round1(gg.y1 + Math.sin(a) * len);
      }
      setGuideDraft({ kind: 'line', x1: gg.x1, y1: gg.y1, x2, y2 });
    } else if (gg.type === 'edit') {
      gg.doc = { ...gg.doc, guides: gg.apply(rawX, rawY, { alt: e.altKey, shift: e.shiftKey }) };
      if (gg.delta && gg.carry && gg.carry.length > 0) {
        // selected layers travel with the guides
        const d = gg.delta();
        gg.doc = { ...gg.doc, shapes: moveItems({ ...gg.snapshot, fills: undefined, guides: undefined }, new Map(gg.carry.map((id) => [id, d]))).shapes };
      }
      gg.moved = true;
      setLiveDoc(gg.doc);
    }
  };

  const finishGuideGesture = () => {
    const gg = guideGesture.current;
    guideGesture.current = null;
    if (!gg) return;
    if (gg.type === 'pen') {
      if (gg.doc !== gg.snapshot) commitFromSnapshot(gg.snapshot, gg.doc);
      return;
    }
    if (gg.type === 'edit') {
      if (gg.moved) commitFromSnapshot(gg.snapshot, gg.doc);
      return;
    }
    const draft = guideDraft;
    setGuideDraft(null);
    if (!draft || guideCount(doc.guides) >= MAX_GUIDES) return;
    const g = doc.guides ?? emptyGuides();
    if (gg.type === 'new-circle' && draft.kind === 'circle' && draft.r >= 8) {
      const id = newGuideId('gc');
      commitDoc({ ...doc, guides: { ...g, circles: [...g.circles, { id, cx: draft.cx, cy: draft.cy, r: draft.r }] } });
      setSelGuides([id]);
    } else if (gg.type === 'new-line' && draft.kind === 'line' && Math.hypot(draft.x2 - draft.x1, draft.y2 - draft.y1) >= 20) {
      const id = newGuideId('gl');
      commitDoc({ ...doc, guides: { ...g, lines: [...g.lines, { id, x1: draft.x1, y1: draft.y1, x2: draft.x2, y2: draft.y2 }] } });
      setSelGuides([id]);
    }
  };

  /** Is this region already set the way the pen would set it (visibly filled for Add, cut out for Cut)? Then a click erases it instead. */
  const penFaceIsSet = (x: number, y: number, d: LogoDoc = doc): boolean => {
    if (!d.guides) return false;
    const wanted: 'add' | 'cut' = penMode === 'cut' ? 'cut' : 'add';
    // Cut: set when this face has a Cut fill. Fill: set when the face is visibly filled (whatever makes it so), a click then erases it
    if (wanted === 'cut') return fillsAt(d.guides, d.fills, x, y).some((f) => f.op === 'cut');
    // visibly filled AND that comes from fills (a plain shape under the guides is not something the pen can un-fill)
    return pointInPathD(d === doc ? compiled.pathD : compileLogo(d).pathD, x, y) && pointInPathD(compileLogo({ ...d, shapes: [] }).pathD, x, y);
  };

  /** Fill pen: a click fills the region under the pointer, dragging paints on, clicking a filled region erases it. */
  const penApply = (x0: number, y0: number) => {
    const g = guideGesture.current;
    if (!g || g.type !== 'pen' || !g.doc.guides) return;
    const [x, y] = foldPointForSymmetry(g.doc.guides, g.doc.symmetry, x0, y0);
    const cond = conditionsAt(g.doc.guides, x, y);
    const faceKey = faceKeyAt(g.doc.guides, x, y);
    if (g.painted.has(faceKey)) return;
    g.painted.add(faceKey);
    const fills = g.doc.fills ?? [];
    const wanted: 'add' | 'cut' = penMode === 'cut' ? 'cut' : 'add';
    // only fills of exactly this piece count (a condition can describe several separate pieces)
    const here = new Set(fillsAt(g.doc.guides, fills, x, y).map((f) => f.id));
    let next = fills;
    const topAfter = g.doc.shapes.length > 0 ? g.doc.shapes[g.doc.shapes.length - 1].id : null;
    if (g.mode === 'erase') {
      const rest = here.size > 0 ? fills.filter((f) => !here.has(f.id)) : fills;
      // still visibly filled (by an older, bigger fill or a layer)? then cut this face out
      const restDoc = { ...g.doc, fills: rest.length > 0 ? rest : undefined };
      const still = pointInPathD(compileLogo(restDoc).pathD, x, y) && pointInPathD(compileLogo({ ...restDoc, shapes: [] }).pathD, x, y);
      next = still ? [...rest, { id: newGuideId('fill'), op: 'cut' as const, cond, seed: [round1(x), round1(y)] as [number, number], after: topAfter }] : rest;
    } else if (!penFaceIsSet(x, y, g.snapshot)) {
      // latest action wins: drop older fills of this piece (also ones hidden under a later cut) and add a fresh one
      next = [...fills.filter((f) => !here.has(f.id)), { id: newGuideId('fill'), op: wanted, cond, seed: [round1(x), round1(y)] as [number, number], after: topAfter }];
    }
    if (next !== fills) {
      g.doc = { ...g.doc, fills: next.length > 0 ? next : undefined };
      setLiveDoc(g.doc);
    }
  };

  const beginPen = (x0: number, y0: number, e: ReactPointerEvent<SVGSVGElement>) => {
    const [x, y] = foldPointForSymmetry(doc.guides, doc.symmetry, x0, y0);
    const guides = doc.guides;
    if (!guides || guideCount(guides) === 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const key = conditionKey(conditionsAt(guides, x, y));
    // Fill mode toggles like before: a click on an unfilled region fills it, a click on a region filled the same way erases it
    const mode = e.altKey || penMode === 'erase' ? 'erase' : penFaceIsSet(x, y) ? 'erase' : 'paint';
    guideGesture.current = { type: 'pen', mode, painted: new Set(), snapshot: doc, doc };
    penApply(x, y);
  };

  const updatePenHover = (x0: number, y0: number) => {
    const [x, y] = foldPointForSymmetry(doc.guides, doc.symmetry, x0, y0);
    const g = doc.guides;
    if (!g || guideCount(g) === 0) {
      setPenHover(null);
      return;
    }
    const cond = conditionsAt(g, x, y);
    const filled = penFaceIsSet(x, y);
    const d = pathsToD(regionPaths(g, cond, [x, y]));
    setPenHover((prev) => (prev && prev.d === d && prev.filled === filled ? prev : { d, filled }));
  };

  // Canvas pointer handlers
  // natural size of the trace image (for an exact frame)
  useEffect(() => {
    if (!traceImage) {
      setTraceNat(null);
      setTraceEdit(false);
      return;
    }
    let alive = true;
    const img = new Image();
    img.onload = () => alive && setTraceNat({ w: img.naturalWidth || 1, h: img.naturalHeight || 1 });
    img.src = traceImage.dataUrl;
    return () => {
      alive = false;
    };
  }, [traceImage?.dataUrl]);

  /** Frame of the trace image in canvas space: the four corners plus the centre, after move / scale / rotation. */
  const traceFrame = useMemo(() => {
    if (!traceImage) return null;
    const nw = traceNat?.w ?? 1, nh = traceNat?.h ?? 1;
    const fit = Math.min(VIEWBOX_SIZE / nw, VIEWBOX_SIZE / nh);
    const dw = nw * fit, dh = nh * fit;
    const x0 = (VIEWBOX_SIZE - dw) / 2, y0 = (VIEWBOX_SIZE - dh) / 2;
    const rad = (traceImage.rotation * Math.PI) / 180;
    const cos = Math.cos(rad), sin = Math.sin(rad);
    const toCanvas = (lx: number, ly: number): [number, number] => {
      const ax = (lx - CENTER) * traceImage.scale, ay = (ly - CENTER) * traceImage.scale;
      return [traceImage.x + ax * cos - ay * sin, traceImage.y + ax * sin + ay * cos];
    };
    const toLocal = (px: number, py: number): [number, number] => {
      const dx = px - traceImage.x, dy = py - traceImage.y;
      return [CENTER + (dx * cos + dy * sin) / traceImage.scale, CENTER + (-dx * sin + dy * cos) / traceImage.scale];
    };
    const corners = [toCanvas(x0, y0), toCanvas(x0 + dw, y0), toCanvas(x0 + dw, y0 + dh), toCanvas(x0, y0 + dh)];
    return { corners, toLocal, box: [x0, y0, dw, dh] as const };
  }, [traceImage, traceNat]);

  const beginTraceEdit = (rawX: number, rawY: number, e: ReactPointerEvent<SVGSVGElement>) => {
    if (!traceImage || !traceFrame) return;
    const rect = svgRef.current?.getBoundingClientRect();
    const unit = rect && rect.width > 0 ? view.w / rect.width : 1; // canvas units per screen pixel
    const reach = (e.pointerType === 'touch' ? 28 : 18) * unit;
    const corner = traceFrame.corners.find(([cx, cy]) => Math.hypot(rawX - cx, rawY - cy) < reach);
    if (corner) {
      e.currentTarget.setPointerCapture(e.pointerId);
      dragRef.current = { type: 'scale-trace', cx: traceImage.x, cy: traceImage.y, startDist: Math.max(10, Math.hypot(rawX - traceImage.x, rawY - traceImage.y)), originScale: traceImage.scale };
      return;
    }
    const [lx, ly] = traceFrame.toLocal(rawX, rawY);
    const [bx, by, bw, bh] = traceFrame.box;
    if (lx >= bx && lx <= bx + bw && ly >= by && ly <= by + bh) {
      e.currentTarget.setPointerCapture(e.pointerId);
      dragRef.current = { type: 'move-trace', startSvgX: rawX, startSvgY: rawY, originX: traceImage.x, originY: traceImage.y };
    }
  };

  const handleCanvasPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.button === 1 || (e.button === 0 && spaceRef.current)) {
      // pan: middle mouse button, or Space + drag
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      panRef.current = { cx: e.clientX, cy: e.clientY, vx: view.x, vy: view.y };
      return;
    }
    if (e.button !== 0) return;
    const [rawX, rawY] = clientToSvg(e.clientX, e.clientY);
    const [sx, sy] = snapPoint(rawX, rawY, e.altKey);

    if (traceEdit && traceImage) {
      beginTraceEdit(rawX, rawY, e);
      return;
    }

    if (tool === 'pen') {
      if (e.ctrlKey || e.metaKey) {
        // Ctrl/Cmd + drag moves guides without leaving the pen
        const k = e.pointerType === 'touch' ? 2 : 1;
        const probe = hitGuide(rawX, rawY, k);
        const hit = probe ? hitGuide(rawX, rawY, k, selGuides.includes(probe.id) ? selGuides : [probe.id]) : null;
        if (hit) {
          e.currentTarget.setPointerCapture(e.pointerId);
          if (!selGuides.includes(hit.id)) pickGuide(hit.id);
          guideGesture.current = hit.gesture;
          return;
        }
      }
      beginPen(rawX, rawY, e);
      return;
    }
    if (tool === 'guide-circle' || tool === 'guide-line') {
      beginGuide(rawX, rawY, sx, sy, e);
      return;
    }

    if (tool === 'line') {
      if (draftLine.length >= 3) {
        const [fx, fy] = draftLine[0];
        if (Math.hypot(sx - fx, sy - fy) <= 24) {
          finishDraftLine([...draftLine, [fx, fy]]);
          return;
        }
      }
      setDraftLine((prev) => [...prev, [sx, sy]]);
      return;
    }

    if (tool === 'circle' || tool === 'rect' || tool === 'polygon') {
      e.currentTarget.setPointerCapture(e.pointerId);
      setDrawDraft({
        kind: tool,
        startX: sx,
        startY: sy,
        curX: sx,
        curY: sy,
        shift: e.shiftKey,
      });
      return;
    }

    // tool === 'select' clicked empty canvas background: a visible guide under the pointer is picked (and can be dragged)
    if (guideCount(doc.guides) > 0 && showGuides) {
      const additive = e.shiftKey || e.ctrlKey || e.metaKey;
      const probe = hitGuide(rawX, rawY, e.pointerType === 'touch' ? 2 : 1);
      const hit = probe ? hitGuide(rawX, rawY, e.pointerType === 'touch' ? 2 : 1, additive ? [...new Set([...selGuides, probe.id])] : selGuides) : null;
      if (hit) {
        if (additive && selGuides.includes(hit.id)) {
          pickGuide(hit.id, true);
          return;
        }
        e.currentTarget.setPointerCapture(e.pointerId);
        pickGuide(hit.id, additive);
        guideGesture.current = hit.gesture;
        return;
      }
      if (!additive) {
        setSelGuides([]);
        setSelFills([]);
      }
    }

    // tool === 'select' clicked empty canvas background (the trace image only moves in its own adjust mode)
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      type: 'marquee',
      startX: rawX,
      startY: rawY,
      curX: rawX,
      curY: rawY,
      shift: e.shiftKey,
    };
    setMarquee({ x1: rawX, y1: rawY, x2: rawX, y2: rawY, shift: e.shiftKey });
  };

  const handleShapePointerDown = (e: ReactPointerEvent<SVGElement>, shape: LogoShape) => {
    if (tool !== 'select' || e.button !== 0) return;
    e.stopPropagation();
    svgRef.current?.setPointerCapture(e.pointerId);
    const [rawX, rawY] = clientToSvg(e.clientX, e.clientY);

    const targetIds = expandGroupIds(shape.id, e.altKey);
    let dragIds: string[];
    let narrowOnClickId: string | undefined;

    if (e.shiftKey) {
      const prevSet = new Set(selectedIds);
      const allSelected = targetIds.every((tid) => prevSet.has(tid));
      if (allSelected) {
        const removeSet = new Set(targetIds);
        const remaining = selectedIds.filter((id) => !removeSet.has(id));
        setSelectedIds(remaining);
        dragRef.current = null;
        return;
      }
      const next = [...selectedIds];
      for (const tid of targetIds) {
        if (!prevSet.has(tid)) next.push(tid);
      }
      setSelectedIds(next);
      dragIds = next;
    } else if (selectedSet.has(shape.id) && !e.altKey) {
      dragIds = selectedIds;
      if (selectedIds.length > targetIds.length) {
        narrowOnClickId = shape.id;
      }
    } else {
      setSelectedIds(targetIds);
      dragIds = targetIds;
    }

    // guides / fills that move together with the shapes: the members of the shape's group, or the current guide selection
    let carry: string[] = [];
    if (!e.altKey && shape.groupId) {
      const ex = expandGroups(doc, { shapes: [shape.id], guides: [], fills: [] });
      if (ex.guides.length > 0 || ex.fills.length > 0) {
        keepGuidesRef.current = true;
        setSelGuides(ex.guides);
        setSelFills(ex.fills);
        carry = ex.guides;
      }
    } else if (!e.shiftKey && selectedSet.has(shape.id)) {
      carry = selGuides;
    }
    setOpMode(shape.op);
    const dragIdSet = new Set(dragIds);
    const origins: Record<string, { x: number; y: number; points?: [number, number][] }> = {};
    for (const s of doc.shapes) {
      if (dragIdSet.has(s.id)) {
        origins[s.id] = {
          x: s.x,
          y: s.y,
          ...(s.points ? { points: s.points.map(([px, py]): [number, number] => [px, py]) } : {}),
        };
      }
    }

    dragRef.current = {
      type: 'move-shape',
      primaryId: shape.id,
      origins,
      startSvgX: rawX,
      startSvgY: rawY,
      snapshotDoc: cloneDoc(doc),
      moved: false,
      narrowOnClickId,
      guideIds: carry,
    };
  };

  const handleResizePointerDown = (
    e: ReactPointerEvent<SVGElement>,
    shape: LogoShape,
    handle: ResizeHandle
  ) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    svgRef.current?.setPointerCapture(e.pointerId);
    dragRef.current = {
      type: 'resize-shape',
      shapeId: shape.id,
      handle,
      originBounds: getShapeBounds(shape),
      originShape: {
        ...shape,
        ...(shape.points ? { points: shape.points.map(([px, py]): [number, number] => [px, py]) } : {}),
      },
      snapshotDoc: cloneDoc(doc),
      moved: false,
    };
  };

  const handleCanvasPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (panRef.current) {
      const rect = svgRef.current?.getBoundingClientRect();
      if (rect && rect.width > 0) {
        const p = panRef.current;
        const k = view.w / rect.width;
        setView((v) => ({ ...v, x: clamp(p.vx - (e.clientX - p.cx) * k, 0, VIEWBOX_SIZE - v.w), y: clamp(p.vy - (e.clientY - p.cy) * k, 0, VIEWBOX_SIZE - v.w) }));
      }
      return;
    }
    const [rawX, rawY] = clientToSvg(e.clientX, e.clientY);
    const snapped = snapPoint(rawX, rawY, e.altKey);

    if (tool !== 'select' && tool !== 'pen') {
      setHoverSnap(snapped);
    } else if (hoverSnap) {
      setHoverSnap(null);
    }

    if (dragRef.current?.type === 'scale-selection') {
      const d = dragRef.current;
      const f = clamp(Math.hypot(rawX - d.ax, rawY - d.ay) / d.startDist, 0.05, 20);
      d.moved = true;
      setLiveDoc(scaleSelection(d.snapshotDoc, d.sel, d.ax, d.ay, Math.round(f * 1000) / 1000));
      return;
    }
    if (dragRef.current?.type === 'scale-trace') {
      const d = dragRef.current;
      const next = clamp((d.originScale * Math.hypot(rawX - d.cx, rawY - d.cy)) / d.startDist, 0.05, 6);
      setTraceImage((prev) => (prev ? { ...prev, scale: Math.round(next * 1000) / 1000 } : null));
      return;
    }
    if (guideGesture.current && guideGesture.current.type !== 'pen') {
      moveGuide(rawX, rawY, snapped, e);
      return;
    }
    if (tool === 'pen') {
      if (guideGesture.current?.type === 'pen') penApply(rawX, rawY);
      else updatePenHover(rawX, rawY);
      return;
    }

    if (drawDraft) {
      setDrawDraft((prev) => (prev ? { ...prev, curX: snapped[0], curY: snapped[1], shift: e.shiftKey } : null));
      return;
    }

    const drag = dragRef.current;
    if (!drag) return;

    if (drag.type === 'marquee') {
      drag.curX = rawX;
      drag.curY = rawY;
      setMarquee({ x1: drag.startX, y1: drag.startY, x2: rawX, y2: rawY, shift: drag.shift });
      return;
    }

    if (drag.type === 'move-trace') {
      const dx = rawX - drag.startSvgX;
      const dy = rawY - drag.startSvgY;
      setTraceImage((prev) =>
        prev ? { ...prev, x: round1(drag.originX + dx), y: round1(drag.originY + dy) } : null
      );
      return;
    }

    if (drag.type === 'move-shape') {
      const dx = rawX - drag.startSvgX;
      const dy = rawY - drag.startSvgY;
      if (Math.hypot(dx, dy) > 1.5) drag.moved = true;

      const primaryOrigin = drag.origins[drag.primaryId];
      if (!primaryOrigin) return;

      const targetX = primaryOrigin.x + dx;
      const targetY = primaryOrigin.y + dy;
      const [nx, ny] = e.altKey
        ? [round1(clamp(targetX, 0, VIEWBOX_SIZE)), round1(clamp(targetY, 0, VIEWBOX_SIZE))]
        : snapToGrid(targetX, targetY, doc.grid, doc.gridSteps);
      const appliedDx = nx - primaryOrigin.x;
      const appliedDy = ny - primaryOrigin.y;

      const carried =
        drag.guideIds && drag.guideIds.length > 0
          ? moveItems({ ...drag.snapshotDoc, shapes: [] }, new Map(drag.guideIds.map((id) => [id, [appliedDx, appliedDy] as [number, number]])))
          : null;
      setLiveDoc({
        ...doc,
        ...(carried ? { guides: carried.guides, fills: carried.fills } : {}),
        shapes: doc.shapes.map((s) => {
          const origin = drag.origins[s.id];
          if (!origin) return s;
          const nextX = round1(clamp(origin.x + appliedDx, 0, VIEWBOX_SIZE));
          const nextY = round1(clamp(origin.y + appliedDy, 0, VIEWBOX_SIZE));
          if (s.kind === 'line' && origin.points) {
            return {
              ...s,
              x: nextX,
              y: nextY,
              points: origin.points.map(([px, py]): [number, number] => [
                round1(clamp(px + appliedDx, 0, VIEWBOX_SIZE)),
                round1(clamp(py + appliedDy, 0, VIEWBOX_SIZE)),
              ]),
            };
          }
          return { ...s, x: nextX, y: nextY };
        }),
      });
      return;
    }

    if (drag.type === 'resize-shape') {
      drag.moved = true;
      const ob = drag.originBounds;
      const anchorX = drag.handle === 'nw' || drag.handle === 'sw' ? ob.maxX : ob.minX;
      const anchorY = drag.handle === 'nw' || drag.handle === 'ne' ? ob.maxY : ob.minY;

      let [px, py] = snapped;
      let newW = Math.max(32, Math.abs(px - anchorX));
      let newH = Math.max(32, Math.abs(py - anchorY));

      if (e.shiftKey) {
        const size = Math.max(newW, newH);
        newW = size;
        newH = size;
      }

      const dirX = drag.handle === 'nw' || drag.handle === 'sw' ? -1 : 1;
      const dirY = drag.handle === 'nw' || drag.handle === 'ne' ? -1 : 1;
      const nextMinX = Math.min(anchorX, anchorX + dirX * newW);
      const nextMaxX = Math.max(anchorX, anchorX + dirX * newW);
      const nextMinY = Math.min(anchorY, anchorY + dirY * newH);
      const nextMaxY = Math.max(anchorY, anchorY + dirY * newH);
      const cx = round1((nextMinX + nextMaxX) / 2);
      const cy = round1((nextMinY + nextMaxY) / 2);

      setLiveDoc({
        ...doc,
        shapes: doc.shapes.map((s) => {
          if (s.id !== drag.shapeId) return s;
          if (drag.originShape.kind === 'line' && drag.originShape.points) {
            const scaleX = newW / Math.max(24, ob.w);
            const scaleY = newH / Math.max(24, ob.h);
            return {
              ...s,
              x: cx,
              y: cy,
              w: round1(newW),
              h: round1(newH),
              points: drag.originShape.points.map(([ptx, pty]): [number, number] => [
                round1(clamp(anchorX + (ptx - anchorX) * scaleX, 0, VIEWBOX_SIZE)),
                round1(clamp(anchorY + (pty - anchorY) * scaleY, 0, VIEWBOX_SIZE)),
              ]),
            };
          }
          return { ...s, x: cx, y: cy, w: round1(newW), h: round1(newH) };
        }),
      });
    }
  };

  const handleCanvasPointerUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (panRef.current) {
      panRef.current = null;
      setSpaceHeld(spaceRef.current);
      return;
    }

    if (guideGesture.current) {
      finishGuideGesture();
      return;
    }

    if (drawDraft) {
      const dx = drawDraft.curX - drawDraft.startX;
      const dy = drawDraft.curY - drawDraft.startY;
      const dist = Math.hypot(dx, dy);

      let x = drawDraft.startX;
      let y = drawDraft.startY;
      let w = 240;
      let h = 240;

      if (dist >= 14) {
        let absW = Math.max(40, Math.abs(dx));
        let absH = Math.max(40, Math.abs(dy));
        if (drawDraft.shift) {
          const size = Math.max(absW, absH);
          absW = size;
          absH = size;
        }
        const signX = dx >= 0 ? 1 : -1;
        const signY = dy >= 0 ? 1 : -1;
        x = round1(drawDraft.startX + (signX * absW) / 2);
        y = round1(drawDraft.startY + (signY * absH) / 2);
        w = round1(absW);
        h = round1(absH);
      }

      const newShape: LogoShape = {
        id: makeShapeId(drawDraft.kind),
        kind: drawDraft.kind,
        op: opMode,
        x: clamp(x, 20, VIEWBOX_SIZE - 20),
        y: clamp(y, 20, VIEWBOX_SIZE - 20),
        w,
        h,
        ...(drawDraft.kind === 'rect' ? { radius: 28 } : {}),
        ...(drawDraft.kind === 'polygon' ? { sides: 6 } : {}),
      };
      commitDoc({ ...doc, shapes: [...doc.shapes, newShape] });
      setSelectedIds([newShape.id]);
      setDrawDraft(null);
      return;
    }

    const drag = dragRef.current;
    dragRef.current = null;

    if (drag && drag.type === 'marquee') {
      setMarquee(null);
      const mw = Math.abs(drag.curX - drag.startX);
      const mh = Math.abs(drag.curY - drag.startY);
      if (mw > 12 || mh > 12) {
        const mMinX = Math.min(drag.startX, drag.curX);
        const mMaxX = Math.max(drag.startX, drag.curX);
        const mMinY = Math.min(drag.startY, drag.curY);
        const mMaxY = Math.max(drag.startY, drag.curY);
        const hitSet = new Set<string>(drag.shift ? selectedIds : []);
        for (const s of doc.shapes) {
          if (s.visible === false) continue;
          const b = getShapeBounds(s);
          if (b.maxX >= mMinX && b.minX <= mMaxX && b.maxY >= mMinY && b.minY <= mMaxY) {
            for (const gid of expandGroupIds(s.id, false)) {
              hitSet.add(gid);
            }
          }
        }
        keepGuidesRef.current = true;
        setSelectedIds(Array.from(hitSet));
        const inside = (x: number, y: number) => x >= mMinX && x <= mMaxX && y >= mMinY && y <= mMaxY;
        const hitGuides = new Set<string>(drag.shift ? selGuides : []);
        if (showGuides) {
          for (const c of doc.guides?.circles ?? []) if (inside(c.cx, c.cy)) hitGuides.add(c.id);
          for (const l of doc.guides?.lines ?? []) if (inside(l.x1, l.y1) && inside(l.x2, l.y2)) hitGuides.add(l.id);
        }
        setSelGuides(Array.from(hitGuides));
        if (!drag.shift) setSelFills([]);
      } else if (!drag.shift) {
        setSelectedIds([]);
        setSelGuides([]);
        setSelFills([]);
      }
      return;
    }

    if (drag && drag.type === 'move-shape' && !drag.moved && drag.narrowOnClickId) {
      setSelectedIds(expandGroupIds(drag.narrowOnClickId, false));
      return;
    }

    if (drag && (drag.type === 'move-shape' || drag.type === 'resize-shape' || drag.type === 'scale-selection') && drag.moved) {
      commitFromSnapshot(drag.snapshotDoc, doc);
    }
  };

  const handleCanvasDoubleClick = () => {
    if (tool === 'line' && draftLine.length >= 2) {
      // Double-click also fires two pointerDowns; deduplicate identical trailing point
      const cleaned =
        draftLine.length >= 3 &&
        draftLine[draftLine.length - 1][0] === draftLine[draftLine.length - 2][0] &&
        draftLine[draftLine.length - 1][1] === draftLine[draftLine.length - 2][1]
          ? draftLine.slice(0, -1)
          : draftLine;
      finishDraftLine(cleaned);
    }
  };

  // Drag & drop image onto canvas
  const handleDragOver = (e: DragEvent<HTMLElement>) => {
    if (Array.from(e.dataTransfer.types).includes('Files')) {
      e.preventDefault();
      setIsDraggingFile(true);
    }
  };

  const handleDragLeave = () => {
    setIsDraggingFile(false);
  };

  const handleDrop = (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    setIsDraggingFile(false);
    const file = e.dataTransfer.files?.[0];
    if (file) loadTraceFile(file);
  };

  const handleFileInput = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) loadTraceFile(file);
    e.target.value = '';
  };

  // Grid geometry memoization
  const gridGeometry = useMemo(() => {
    const steps = Math.max(4, Math.round(doc.gridSteps));
    if (doc.grid === 'free') return { type: 'free' as const };
    if (doc.grid === 'square') {
      const lines: number[] = [];
      const step = VIEWBOX_SIZE / steps;
      for (let i = 1; i < steps; i++) {
        lines.push(round1(i * step));
      }
      return { type: 'square' as const, lines };
    }
    if (doc.grid === 'iso') {
      const pts = getGridPoints('iso', steps);
      const dy = VIEWBOX_SIZE / steps;
      const dx = dy * (Math.sqrt(3) / 2);
      const verticals: number[] = [];
      const maxCols = Math.ceil(CENTER / dx) + 1;
      for (let col = -maxCols; col <= maxCols; col++) {
        const x = CENTER + col * dx;
        if (x > 20 && x < VIEWBOX_SIZE - 20) verticals.push(round1(x));
      }
      const diagonals: [number, number, number, number][] = [];
      const slope = 1 / Math.sqrt(3);
      const span = 1200;
      const maxRows = Math.ceil(VIEWBOX_SIZE / dy) + 6;
      for (let k = -maxRows; k <= maxRows; k++) {
        const yAtCenter = CENTER + k * dy;
        diagonals.push([
          round1(CENTER - span),
          round1(yAtCenter - span * slope),
          round1(CENTER + span),
          round1(yAtCenter + span * slope),
        ]);
        diagonals.push([
          round1(CENTER - span),
          round1(yAtCenter + span * slope),
          round1(CENTER + span),
          round1(yAtCenter - span * slope),
        ]);
      }
      return { type: 'iso' as const, pts, verticals, diagonals };
    }
    const radii = [0, 1, 2, 3, 4].map((k) => round1(420 / Math.pow(PHI, k)));
    const radials: [number, number, number, number][] = [];
    for (let i = 0; i < 4; i++) {
      const a = (i * 45) * (Math.PI / 180);
      radials.push([
        round1(CENTER - Math.cos(a) * 460),
        round1(CENTER - Math.sin(a) * 460),
        round1(CENTER + Math.cos(a) * 460),
        round1(CENTER + Math.sin(a) * 460),
      ]);
    }
    return { type: 'golden' as const, radii, radials };
  }, [doc.grid, doc.gridSteps]);

  // Draft shape preview box
  const draftBox = useMemo(() => {
    if (!drawDraft) return null;
    const dx = drawDraft.curX - drawDraft.startX;
    const dy = drawDraft.curY - drawDraft.startY;
    let w = Math.max(24, Math.abs(dx));
    let h = Math.max(24, Math.abs(dy));
    if (drawDraft.shift) {
      const size = Math.max(w, h);
      w = size;
      h = size;
    }
    const sx = dx >= 0 ? 1 : -1;
    const sy = dy >= 0 ? 1 : -1;
    return {
      cx: drawDraft.startX + (sx * w) / 2,
      cy: drawDraft.startY + (sy * h) / 2,
      w,
      h,
      kind: drawDraft.kind,
    };
  }, [drawDraft]);

  // Export handlers
  const handleCopySvg = async () => {
    if (!compiled.pathD) return;
    const svg = exportCleanSvg({ ...doc, name: wordmarkText || doc.name }, compiled, exportVariant);
    try {
      await navigator.clipboard.writeText(svg);
      setCopiedSvg(true);
      setTimeout(() => setCopiedSvg(false), 2000);
    } catch {
      /* clipboard unavailable */
    }
  };

  const handleDownloadSvg = () => {
    if (!compiled.pathD) return;
    const svg = exportCleanSvg({ ...doc, name: wordmarkText || doc.name }, compiled, exportVariant);
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slugifyFile(wordmarkText || doc.name)}-${exportVariant}.svg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleCopyFavicon = async () => {
    if (!compiled.pathD) return;
    const snippet = exportFaviconSnippet({ ...doc, name: wordmarkText || doc.name }, compiled);
    try {
      await navigator.clipboard.writeText(snippet);
      setCopiedFavicon(true);
      setTimeout(() => setCopiedFavicon(false), 2000);
    } catch {
      /* clipboard unavailable */
    }
  };

  const handleOpenBrandKit = () => {
    const namedDoc: LogoDoc = { ...doc, name: wordmarkText.trim() || doc.name };
    onOpenBrandKit?.(namedDoc);
  };

  // Order shapes for hit overlays so boolean modifiers stay clickable above positive shapes;
  // skip hidden shapes unless currently selected (shown as faint dashed ghost).
  const interactiveShapes = useMemo(() => {
    const visibleOrSelected = doc.shapes.filter((s) => s.visible !== false || selectedSet.has(s.id));
    const adds = visibleOrSelected.filter((s) => s.op === 'add');
    const modifiers = visibleOrSelected.filter((s) => s.op === 'cut' || s.op === 'intersect');
    return [...adds, ...modifiers];
  }, [doc.shapes, selectedSet]);

  // Top-to-bottom layers list (index = real index in doc.shapes, where higher = later/top)
  const layersTopDown = useMemo(
    () =>
      doc.shapes
        .map((shape, index) => ({ shape, index }))
        .reverse(),
    [doc.shapes]
  );

  // Group consecutive layers sharing the same groupId into collapsible group cards
  const layerEntries = useMemo(() => {
    type SingleEntry = { type: 'single'; shape: LogoShape; index: number };
    type GroupEntry = {
      type: 'group';
      groupId: string;
      groupName: string;
      items: { shape: LogoShape; index: number }[];
      minIndex: number;
      maxIndex: number;
    };
    const entries: (SingleEntry | GroupEntry)[] = [];
    for (const item of layersTopDown) {
      const gid = item.shape.groupId;
      if (!gid) {
        entries.push({ type: 'single', shape: item.shape, index: item.index });
        continue;
      }
      const last = entries[entries.length - 1];
      if (last && last.type === 'group' && last.groupId === gid) {
        last.items.push(item);
        last.minIndex = Math.min(last.minIndex, item.index);
        last.maxIndex = Math.max(last.maxIndex, item.index);
      } else {
        entries.push({
          type: 'group',
          groupId: gid,
          groupName: item.shape.groupName?.trim() || 'Group',
          items: [item],
          minIndex: item.index,
          maxIndex: item.index,
        });
      }
    }
    return entries;
  }, [layersTopDown]);

  const selectedBounds = selectedShape ? getShapeBounds(selectedShape) : null;

  const multiSelectionBounds = useMemo(() => {
    if (selectedShapes.length < 2) return null;
    const pool = selectedShapes.filter((s) => s.visible !== false);
    const list = pool.length > 0 ? pool : selectedShapes;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const s of list) {
      const b = getShapeBounds(s);
      if (b.minX < minX) minX = b.minX;
      if (b.minY < minY) minY = b.minY;
      if (b.maxX > maxX) maxX = b.maxX;
      if (b.maxY > maxY) maxY = b.maxY;
    }
    if (!Number.isFinite(minX)) return null;
    return {
      minX,
      minY,
      maxX,
      maxY,
      cx: (minX + maxX) / 2,
      cy: (minY + maxY) / 2,
      w: Math.max(24, maxX - minX),
      h: Math.max(24, maxY - minY),
    };
  }, [selectedShapes]);

  const showVerticalAxis =
    doc.symmetry === 'vertical' ||
    doc.symmetry === 'quad' ||
    selectedShapes.some((s) => s.symmetry === 'vertical' || s.symmetry === 'quad');
  const showHorizontalAxis =
    doc.symmetry === 'horizontal' ||
    doc.symmetry === 'quad' ||
    selectedShapes.some((s) => s.symmetry === 'horizontal' || s.symmetry === 'quad');

  const commonSelectedSymmetry: SymmetryMode | null = useMemo(() => {
    const all: SymmetryMode[] = [
      ...selectedShapes.map((s) => s.symmetry ?? 'none'),
      ...(doc.guides?.circles ?? []).filter((c) => selGuides.includes(c.id)).map((c) => c.symmetry ?? 'none'),
      ...(doc.guides?.lines ?? []).filter((l) => selGuides.includes(l.id)).map((l) => l.symmetry ?? 'none'),
      ...(doc.fills ?? []).filter((f) => selFills.includes(f.id)).map((f) => f.symmetry ?? 'none'),
    ];
    if (all.length === 0) return null;
    return all.every((m) => m === all[0]) ? all[0] : null;
  }, [doc.fills, doc.guides, selFills, selGuides, selectedShapes]);

  const commonSelectedOp: LogoOperation | null = useMemo(() => {
    if (selectedShapes.length === 0) return null;
    const first = selectedShapes[0].op;
    return selectedShapes.every((s) => s.op === first) ? first : null;
  }, [selectedShapes]);

  const selectedGroupLabel = useMemo(() => {
    if (selectedShapes.length < 2) return null;
    const firstGid = selectedShapes[0].groupId;
    if (!firstGid) return null;
    if (selectedShapes.every((s) => s.groupId === firstGid)) {
      return selectedShapes[0].groupName?.trim() || 'Group';
    }
    return null;
  }, [selectedShapes]);

  const brandIconFg = isLightHex(doc.fgColor) ? '#18181b' : '#ffffff';

  const tools: { id: ToolId; label: string; shortcut: string; icon: JSX.Element }[] = [
    { id: 'select', label: 'Select', shortcut: 'V', icon: <PointerIcon className="w-4 h-4 shrink-0" /> },
    { id: 'circle', label: 'Circle', shortcut: 'C', icon: <CircleIcon className="w-4 h-4 shrink-0" /> },
    { id: 'rect', label: 'Squircle', shortcut: 'R', icon: <SquareIcon className="w-4 h-4 shrink-0" /> },
    { id: 'polygon', label: 'Polygon', shortcut: 'P', icon: <TriangleIcon className="w-4 h-4 shrink-0" /> },
    { id: 'line', label: 'Path', shortcut: 'L', icon: <PenLineIcon className="w-4 h-4 shrink-0" /> },
    { id: 'guide-circle', label: 'Guide circle', shortcut: 'G', icon: <GuideCircleIcon className="w-4 h-4 shrink-0" /> },
    { id: 'guide-line', label: 'Guide line', shortcut: 'H', icon: <GuideLineIcon className="w-4 h-4 shrink-0" /> },
    { id: 'pen', label: 'Fill pen', shortcut: 'F', icon: <FillPenIcon className="w-4 h-4 shrink-0" /> },
  ];

  const gridOptions: { id: LogoGridType; label: string }[] = [
    { id: 'square', label: 'Square' },
    { id: 'iso', label: 'Iso' },
    { id: 'golden', label: 'Golden' },
    { id: 'free', label: 'Free' },
  ];

  const symmetryOptions: { id: SymmetryMode; label: string }[] = [
    { id: 'none', label: 'Off' },
    { id: 'vertical', label: 'X' },
    { id: 'horizontal', label: 'Y' },
    { id: 'quad', label: '4×' },
  ];

  const handleTopTraceClick = () => {
    setInspectorTab('design');
    setSelectedIds([]);
    setTraceDefaultOpen(true);
    setTraceOpenKey((k) => k + 1);
    if (!traceImage) {
      fileInputRef.current?.click();
    }
  };

  return (
    <div className="space-y-4 min-w-0">
      {returnToBrandKit && onBackToBrandKit && (
        <div
          className="bg-primary-50 border border-primary-200 rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-3"
          role="region"
          aria-label="Brand Kit editing session"
        >
          <div className="flex items-center gap-2.5 min-w-0 text-sm text-primary-900">
            <BrandKitIcon className="w-4 h-4 text-primary-700 shrink-0" />
            <span className="font-medium">
              Editing logo for Brand Kit — changes sync automatically
            </span>
          </div>
          <button
            type="button"
            onClick={onBackToBrandKit}
            className="t-press inline-flex items-center gap-1.5 px-3.5 min-h-[44px] rounded-md bg-neutral-900 hover:bg-neutral-800 text-neutral-50 text-xs font-semibold transition-colors shrink-0"
          >
            <ArrowLeftIcon className="w-3.5 h-3.5 shrink-0" />
            <span>Back to Brand Kit</span>
          </button>
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileInput}
        className="visually-hidden"
        aria-label="Upload background tracing image"
      />

      {/* ZONE 1 — Slim Top Canvas Bar */}
      <header
        ref={headerBarRef}
        className="px-1 flex flex-wrap items-center justify-between gap-2 min-w-0"
        aria-label="Logo Studio Header"
      >
        <div className="flex items-center gap-2 min-w-0 flex-1 basis-[200px]">
          <input
            type="text"
            value={wordmarkText}
            onChange={(e) => {
              setWordmarkEdited(true);
              setWordmarkText(e.target.value);
            }}
            placeholder={doc.name}
            aria-label="Logo name"
            className="flex-1 min-w-[140px] max-w-[240px] min-h-[44px] px-2.5 rounded-md border border-transparent hover:border-neutral-200 hover:bg-surface-subtle focus:border-neutral-300 focus:bg-surface-subtle text-sm font-semibold text-neutral-900 bg-transparent transition-colors truncate"
          />
          <span
            className="inline-flex items-center gap-1.5 text-xs text-neutral-500 shrink-0"
            aria-live="polite"
            title={isDirty ? 'Unsaved edits · cached locally' : 'Saved to library'}
          >
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                isDirty ? 'bg-amber-500' : 'bg-emerald-600'
              }`}
              aria-hidden="true"
            />
            <span>{isDirty ? 'Cached' : 'Saved'}</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 min-w-0 max-w-full">
          {/* Templates Popover */}
          <div ref={templatesMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setTemplatesOpen((o) => !o)}
              aria-expanded={templatesOpen}
              aria-haspopup="menu"
              className={`t-press inline-flex items-center gap-1.5 px-3 min-h-[44px] rounded-md border text-xs font-medium transition-colors ${
                templatesOpen
                  ? 'border-neutral-900 bg-neutral-100 text-neutral-900'
                  : 'border-neutral-200 bg-surface text-neutral-700 hover:bg-neutral-50 hover:border-neutral-300'
              }`}
            >
              <span>Templates</span>
              <ChevronRightIcon
                className={`w-3.5 h-3.5 text-neutral-500 transition-transform ${
                  templatesOpen ? 'rotate-90' : ''
                }`}
              />
            </button>

            {templatesOpen && (
              <>
                <div
                  className="fixed inset-0 z-40 bg-neutral-900/30 sm:hidden"
                  onClick={() => setTemplatesOpen(false)}
                  aria-hidden="true"
                />
                <div
                  role="menu"
                  aria-label="Starter logo templates"
                  className="fixed inset-x-3 top-20 max-h-[70svh] overflow-y-auto overscroll-contain sm:absolute sm:inset-auto sm:right-0 sm:top-full sm:mt-2 sm:w-64 sm:max-h-none rounded-lg border border-neutral-200 bg-surface shadow-elevation-3 p-1.5 z-50 sm:z-30 space-y-0.5"
                >
                  {LOGO_TEMPLATES.map((tpl) => {
                    const active = doc.name === tpl.doc.name && doc.shapes.length === tpl.doc.shapes.length;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setTemplatesOpen(false);
                          loadTemplate(tpl.id);
                        }}
                        className={`t-press w-full text-left px-3 py-2 min-h-[44px] rounded-md transition-colors flex items-start justify-between gap-2 ${
                          active
                            ? 'bg-neutral-100 text-neutral-900'
                            : 'text-neutral-700 hover:bg-neutral-50 hover:text-neutral-900'
                        }`}
                      >
                        <span className="min-w-0">
                          <span className="block text-xs font-semibold leading-snug">{tpl.label}</span>
                          <span className="block text-[11px] text-neutral-500 leading-snug mt-0.5">
                            {tpl.description}
                          </span>
                        </span>
                        {active && <CheckIcon className="w-4 h-4 text-neutral-900 shrink-0 mt-0.5" />}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {/* Trace Toggle */}
          <button
            type="button"
            onClick={handleTopTraceClick}
            title="Upload or configure background tracing image (or press Ctrl+V)"
            className={`t-press inline-flex items-center gap-1.5 px-3 min-h-[44px] rounded-md border text-xs font-medium transition-colors ${
              traceImage
                ? 'border-primary-300 bg-primary-50 text-primary-800 hover:bg-primary-100'
                : 'border-neutral-200 bg-surface text-neutral-700 hover:bg-neutral-50 hover:border-neutral-300'
            }`}
          >
            <ImageIcon className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">Trace</span>
          </button>

          {/* Save */}
          <button
            type="button"
            disabled={!compiled.pathD}
            onClick={handleSaveToLibrary}
            title="Save to Logo Library (Ctrl+S)"
            className="t-press inline-flex items-center gap-1.5 px-3 min-h-[44px] rounded-md border border-neutral-200 bg-surface hover:bg-neutral-50 hover:border-neutral-300 text-xs font-medium text-neutral-900 transition-colors disabled:opacity-45 disabled:pointer-events-none"
          >
            {savedToLib ? (
              <>
                <CheckIcon className="w-4 h-4 text-emerald-700 t-success-check shrink-0" />
                <span className="hidden sm:inline">Saved</span>
              </>
            ) : (
              <>
                <SaveIcon className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">Save</span>
              </>
            )}
          </button>

          {/* Brand Kit */}
          <button
            type="button"
            disabled={!compiled.pathD || !onOpenBrandKit}
            onClick={handleOpenBrandKit}
            className="t-press inline-flex items-center gap-1.5 px-3.5 min-h-[44px] rounded-md bg-neutral-900 hover:bg-neutral-800 text-neutral-50 text-xs font-semibold transition-colors disabled:opacity-45 disabled:pointer-events-none"
          >
            <BrandKitIcon className="w-4 h-4 shrink-0" />
            <span>Brand Kit &rarr;</span>
          </button>

          {/* Fold the inspector away for a fully open canvas */}
          <button
            type="button"
            onClick={togglePanel}
            aria-pressed={!panelOpen}
            aria-label={panelOpen ? 'Hide panel' : 'Show panel'}
            title={`${panelOpen ? 'Hide' : 'Show'} panel (Ctrl+\\)`}
            className="t-press hidden lg:inline-flex items-center gap-1.5 px-3 min-h-[44px] rounded-md border border-neutral-200 bg-surface hover:bg-neutral-50 text-xs font-medium text-neutral-800"
          >
            <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
              <rect x="3" y="4" width="18" height="16" rx="2" />
              <path d="M15 4v16" />
            </svg>
            <span>{panelOpen ? 'Focus' : 'Panel'}</span>
          </button>
        </div>
      </header>

      {/* MAIN WORKSPACE — Zone 2 (Dominant Canvas ~68%) + Zone 3 (Tabbed Inspector ~32%) */}
      <div ref={workspaceRef} className="grid grid-cols-1 lg:grid-cols-12 gap-3 lg:gap-4 items-start lg:items-stretch lg:grid-rows-[minmax(0,1fr)]">
      {/* ZONE 2 — Dominant Canvas + Floating Bottom Tool Pill */}
      <section
        className={`${panelOpen ? 'lg:col-span-8 xl:col-span-9' : 'lg:col-span-12'} min-w-0 relative bg-surface border border-neutral-200 rounded-lg p-1.5 sm:p-2 lg:h-full lg:min-h-0 lg:flex lg:flex-col`}
        aria-label="Logo Studio Canvas"
      >
        {/* Interactive SVG Canvas */}
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          ref={canvasAreaRef}
          className={`relative rounded-md border overflow-hidden bg-white transition-colors lg:flex-1 lg:min-h-0 lg:flex lg:items-center lg:justify-center ${
            isDraggingFile
              ? 'border-primary-600 ring-2 ring-primary-200'
              : 'border-neutral-200'
          }`}
        >
          <div className="relative mx-auto w-full max-w-[68svh] lg:max-w-none" style={canvasSide ? { width: canvasSide, height: canvasSide } : undefined}>
          <svg
            ref={svgRef}
            viewBox={`${view.x} ${view.y} ${view.w} ${view.w}`}
            onPointerDown={handleCanvasPointerDown}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={handleCanvasPointerUp}
            onPointerLeave={() => {
              setHoverSnap(null);
              setPenHover(null);
            }}
            onDoubleClick={handleCanvasDoubleClick}
            className={`block aspect-square w-full max-h-[58svh] sm:max-h-[calc(100svh-170px)] min-h-[280px] sm:min-h-[420px] lg:max-h-none lg:min-h-0 lg:h-full mx-auto select-none touch-none [&_*]:[vector-effect:non-scaling-stroke] ${
              spaceHeld || panRef.current ? 'cursor-grab' : traceEdit ? 'cursor-move' : tool === 'select' ? 'cursor-default' : 'cursor-crosshair'
            }`}
            role="application"
            aria-label="Interactive magnetic grid logo canvas"
          >
            {/* Layer 1: Background Tracing Image */}
            {traceImage && (
              <image
                href={traceImage.dataUrl}
                x={0}
                y={0}
                width={VIEWBOX_SIZE}
                height={VIEWBOX_SIZE}
                preserveAspectRatio="xMidYMid meet"
                opacity={traceImage.opacity}
                transform={`translate(${traceImage.x} ${traceImage.y}) rotate(${traceImage.rotation}) scale(${traceImage.scale}) translate(${-CENTER} ${-CENTER})`}
                className="pointer-events-none"
              />
            )}
            {traceEdit && traceImage && traceFrame && (
              <g className="pointer-events-none" aria-label="Trace image frame">
                <polygon points={traceFrame.corners.map(([cx, cy]) => `${cx},${cy}`).join(' ')} fill="rgba(37,99,235,0.05)" stroke="#2563eb" strokeWidth={2.5} strokeDasharray="10 6" vectorEffect="non-scaling-stroke" />
                {traceFrame.corners.map(([cx, cy], i) => (
                  <rect key={i} x={cx - 11 * viewU} y={cy - 11 * viewU} width={22 * viewU} height={22 * viewU} fill="#ffffff" stroke="#2563eb" strokeWidth={3} />
                ))}
                <circle cx={traceImage.x} cy={traceImage.y} r={6 * viewU} fill="#2563eb" />
              </g>
            )}

            {/* Layer 2: Magnetic Construction Grid */}
            <g className="pointer-events-none" aria-hidden="true">
              {gridGeometry.type === 'square' && (
                <>
                  {gridGeometry.lines.map((pos) => (
                    <g key={pos}>
                      <line x1={pos} y1={0} x2={pos} y2={VIEWBOX_SIZE} stroke="#e7e3dc" strokeWidth={1} />
                      <line x1={0} y1={pos} x2={VIEWBOX_SIZE} y2={pos} stroke="#e7e3dc" strokeWidth={1} />
                    </g>
                  ))}
                  <line x1={CENTER} y1={0} x2={CENTER} y2={VIEWBOX_SIZE} stroke="#cfc9be" strokeWidth={1.25} />
                  <line x1={0} y1={CENTER} x2={VIEWBOX_SIZE} y2={CENTER} stroke="#cfc9be" strokeWidth={1.25} />
                </>
              )}

              {gridGeometry.type === 'free' && (
                <>
                  <line x1={CENTER} y1={0} x2={CENTER} y2={VIEWBOX_SIZE} stroke="#e7e3dc" strokeWidth={1} />
                  <line x1={0} y1={CENTER} x2={VIEWBOX_SIZE} y2={CENTER} stroke="#e7e3dc" strokeWidth={1} />
                </>
              )}

              {gridGeometry.type === 'iso' && (
                <>
                  {gridGeometry.verticals.map((x) => (
                    <line key={`v-${x}`} x1={x} y1={0} x2={x} y2={VIEWBOX_SIZE} stroke="#ece8e1" strokeWidth={1} />
                  ))}
                  {gridGeometry.diagonals.map(([x1, y1, x2, y2], idx) => (
                    <line key={`d-${idx}`} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#ece8e1" strokeWidth={1} />
                  ))}
                  {gridGeometry.pts.map(([px, py], idx) => (
                    <circle key={`p-${idx}`} cx={px} cy={py} r={2.2} fill="#c8c1b6" />
                  ))}
                </>
              )}

              {gridGeometry.type === 'golden' && (
                <>
                  {gridGeometry.radials.map(([x1, y1, x2, y2], idx) => (
                    <line key={`r-${idx}`} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#e7e3dc" strokeWidth={1} />
                  ))}
                  {gridGeometry.radii.map((r) => (
                    <circle key={r} cx={CENTER} cy={CENTER} r={r} fill="none" stroke="#dbd5cb" strokeWidth={1.15} />
                  ))}
                  <line x1={CENTER} y1={0} x2={CENTER} y2={VIEWBOX_SIZE} stroke="#cfc9be" strokeWidth={1.25} />
                  <line x1={0} y1={CENTER} x2={VIEWBOX_SIZE} y2={CENTER} stroke="#cfc9be" strokeWidth={1.25} />
                </>
              )}

              {/* Symmetry axis indicators */}
              {showVerticalAxis && (
                <line
                  x1={CENTER}
                  y1={0}
                  x2={CENTER}
                  y2={VIEWBOX_SIZE}
                  stroke="#a13114"
                  strokeOpacity={0.35}
                  strokeWidth={1.5}
                  strokeDasharray="8 6"
                />
              )}
              {showHorizontalAxis && (
                <line
                  x1={0}
                  y1={CENTER}
                  x2={VIEWBOX_SIZE}
                  y2={CENTER}
                  stroke="#a13114"
                  strokeOpacity={0.35}
                  strokeWidth={1.5}
                  strokeDasharray="8 6"
                />
              )}

              {/* Safe Zone Box */}
              {showSafeZone && (
                <rect
                  x={100}
                  y={100}
                  width={800}
                  height={800}
                  fill="none"
                  stroke="#c5beb3"
                  strokeWidth={1.25}
                  strokeDasharray="8 8"
                />
              )}
            </g>

            {/* Layer 3: Live Compiled Boolean Logo */}
            {compiled.pathD && (
              <path
                d={compiled.pathD}
                fill={doc.fgColor}
                fillRule="evenodd"
                className="pointer-events-none"
              />
            )}

            {/* Layer 3b: Construction guides, pen hover and drafts */}
            {doc.guides && (showGuides || tool === 'guide-circle' || tool === 'guide-line' || tool === 'pen' || selGuides.length > 0) && (
              <g className="pointer-events-none" aria-hidden="true">
                {doc.guides.circles.filter((c) => !c.hidden).map((c) => {
                  const on = selGuides.includes(c.id);
                  return (
                    <g key={c.id}>
                      <circle cx={c.cx} cy={c.cy} r={c.r} fill="none" stroke={on ? '#ea580c' : '#2563eb'} strokeOpacity={0.85} strokeWidth={on ? 3 : 1.75} />
                      <circle cx={c.cx} cy={c.cy} r={(on ? 9 : 4) * viewU} fill={on ? '#ea580c' : '#2563eb'} />
                      {on &&
                        ([[c.cx + c.r, c.cy], [c.cx - c.r, c.cy], [c.cx, c.cy - c.r], [c.cx, c.cy + c.r]] as const).map(([hx, hy], hi) => (
                          <rect key={hi} x={hx - 8 * viewU} y={hy - 8 * viewU} width={16 * viewU} height={16 * viewU} fill="#fff" stroke="#ea580c" strokeWidth={2.5} />
                        ))}
                      {!on && tool === 'guide-circle' && <rect x={c.cx + c.r - 5 * viewU} y={c.cy - 5 * viewU} width={10 * viewU} height={10 * viewU} fill="#fff" stroke="#2563eb" strokeWidth={2} />}
                    </g>
                  );
                })}
                {doc.guides.lines.filter((l) => !l.hidden).map((l) => {
                  const on = selGuides.includes(l.id);
                  const dx = l.x2 - l.x1, dy = l.y2 - l.y1, len = Math.hypot(dx, dy) || 1;
                  const ux = dx / len, uy = dy / len;
                  return (
                    <g key={l.id}>
                      <line x1={l.x1 - ux * 3000} y1={l.y1 - uy * 3000} x2={l.x1 + ux * 3000} y2={l.y1 + uy * 3000} stroke={on ? '#ea580c' : '#2563eb'} strokeOpacity={0.85} strokeWidth={on ? 3 : 1.75} />
                      <circle cx={l.x1} cy={l.y1} r={(on ? 10 : 4.5) * viewU} fill="#fff" stroke={on ? '#ea580c' : '#2563eb'} strokeWidth={on ? 3 : 2} />
                      <circle cx={l.x2} cy={l.y2} r={(on ? 10 : 4.5) * viewU} fill="#fff" stroke={on ? '#ea580c' : '#2563eb'} strokeWidth={on ? 3 : 2} />
                    </g>
                  );
                })}
              </g>
            )}
            {doc.guides && (showGuides || tool === 'guide-circle' || tool === 'guide-line' || tool === 'pen') && (() => {
              const m = mirroredGuides(doc.guides, doc.symmetry);
              if (m.circles.length + m.lines.length === 0) return null;
              return (
                <g className="pointer-events-none" aria-hidden="true" opacity={0.5}>
                  {m.circles.map((c) => (
                    <circle key={c.id} cx={c.cx} cy={c.cy} r={c.r} fill="none" stroke="#2563eb" strokeWidth={1.5} strokeDasharray="6 5" />
                  ))}
                  {m.lines.map((l) => {
                    const dx = l.x2 - l.x1, dy = l.y2 - l.y1, len = Math.hypot(dx, dy) || 1;
                    return <line key={l.id} x1={l.x1 - (dx / len) * 3000} y1={l.y1 - (dy / len) * 3000} x2={l.x1 + (dx / len) * 3000} y2={l.y1 + (dy / len) * 3000} stroke="#2563eb" strokeWidth={1.5} strokeDasharray="6 5" />;
                  })}
                </g>
              );
            })()}
            {selectedFillD && (
              <path d={selectedFillD} fill="none" stroke="#ea580c" strokeWidth={3} strokeDasharray="10 6" fillRule="evenodd" className="pointer-events-none" />
            )}
            {tool === 'pen' && penHover && penHover.d && (penMode !== 'erase' || penHover.filled) && (
              <path
                d={penHover.d}
                fill={penMode === 'erase' || penHover.filled ? 'rgba(220,38,38,0.28)' : penMode === 'cut' ? 'rgba(217,119,6,0.3)' : 'rgba(37,99,235,0.3)'}
                stroke={penMode === 'erase' || penHover.filled ? '#dc2626' : penMode === 'cut' ? '#d97706' : '#2563eb'}
                strokeWidth={2}
                fillRule="evenodd"
                className="pointer-events-none"
              />
            )}
            {guideDraft && guideDraft.kind === 'circle' && guideDraft.r > 0 && (
              <g className="pointer-events-none">
                {guideDraft.box && <rect x={guideDraft.box[0]} y={guideDraft.box[1]} width={guideDraft.box[2]} height={guideDraft.box[3]} fill="none" stroke="#ea580c" strokeOpacity={0.5} strokeWidth={1.5} strokeDasharray="4 5" />}
                <circle cx={guideDraft.cx} cy={guideDraft.cy} r={guideDraft.r} fill="none" stroke="#ea580c" strokeWidth={2.5} strokeDasharray="8 6" />
                <line x1={guideDraft.cx} y1={guideDraft.cy} x2={guideDraft.cx + guideDraft.r} y2={guideDraft.cy} stroke="#ea580c" strokeWidth={1.5} />
                <text x={guideDraft.cx + guideDraft.r / 2} y={guideDraft.cy - 8} fontSize={22} textAnchor="middle" fill="#ea580c">{`r ${guideDraft.r}`}</text>
              </g>
            )}
            {guideDraft && guideDraft.kind === 'line' && (
              <line
                x1={guideDraft.x1}
                y1={guideDraft.y1}
                x2={guideDraft.x2}
                y2={guideDraft.y2}
                stroke="#ea580c"
                strokeWidth={2.5}
                strokeDasharray="8 6"
                className="pointer-events-none"
              />
            )}

            {/* Interactive Shape Hit & Cutout/Intersect Outlines */}
            <g>
              {interactiveShapes.map((shape) => {
                const isSelected = selectedSet.has(shape.id);
                const isHovered = shape.id === hoveredId;
                const isHidden = shape.visible === false;
                const isCut = shape.op === 'cut';
                const isIntersect = shape.op === 'intersect';
                const isModifier = isCut || isIntersect;
                const showOutline = isHidden
                  ? isSelected
                  : isSelected || isHovered || (isModifier && tool === 'select');
                const strokeColor = isIntersect ? '#0f766e' : '#a13114';
                const strokeOpacity = isHidden
                  ? 0.35
                  : isSelected
                    ? 0.95
                    : isHovered
                      ? 0.75
                      : isModifier
                        ? 0.48
                        : 0;
                const strokeDash = isHidden ? '6 6' : isModifier ? '10 8' : undefined;
                const rot = shape.rotation ?? 0;
                const transform = rot ? `rotate(${rot} ${shape.x} ${shape.y})` : undefined;
                const commonProps = isHidden
                  ? { className: 'pointer-events-none' }
                  : {
                      onPointerDown: (e: ReactPointerEvent<SVGElement>) => handleShapePointerDown(e, shape),
                      onPointerEnter: () => setHoveredId(shape.id),
                      onPointerLeave: () => setHoveredId((prev) => (prev === shape.id ? null : prev)),
                      className: tool === 'select' ? 'cursor-move' : 'pointer-events-none',
                    };

                if (shape.kind === 'circle') {
                  return (
                    <ellipse
                      key={shape.id}
                      cx={shape.x}
                      cy={shape.y}
                      rx={Math.max(8, shape.w / 2)}
                      ry={Math.max(8, shape.h / 2)}
                      transform={transform}
                      fill="transparent"
                      stroke={showOutline ? strokeColor : 'none'}
                      strokeOpacity={strokeOpacity}
                      strokeWidth={isSelected ? 2.5 : 1.75}
                      strokeDasharray={strokeDash}
                      {...commonProps}
                    />
                  );
                }

                if (shape.kind === 'rect') {
                  const rPx = Math.min(shape.w, shape.h) * ((shape.radius ?? 0) / 100);
                  return (
                    <rect
                      key={shape.id}
                      x={shape.x - shape.w / 2}
                      y={shape.y - shape.h / 2}
                      width={Math.max(12, shape.w)}
                      height={Math.max(12, shape.h)}
                      rx={rPx}
                      ry={rPx}
                      transform={transform}
                      fill="transparent"
                      stroke={showOutline ? strokeColor : 'none'}
                      strokeOpacity={strokeOpacity}
                      strokeWidth={isSelected ? 2.5 : 1.75}
                      strokeDasharray={strokeDash}
                      {...commonProps}
                    />
                  );
                }

                if (shape.kind === 'polygon') {
                  return (
                    <polygon
                      key={shape.id}
                      points={polygonPointsAttr(shape.x, shape.y, shape.w, shape.h, shape.sides ?? 6)}
                      transform={transform}
                      fill="transparent"
                      stroke={showOutline ? strokeColor : 'none'}
                      strokeOpacity={strokeOpacity}
                      strokeWidth={isSelected ? 2.5 : 1.75}
                      strokeDasharray={strokeDash}
                      {...commonProps}
                    />
                  );
                }

                if (shape.kind === 'line' && shape.points && shape.points.length >= 2) {
                  const ptsAttr = shape.points.map(([px, py]) => `${px},${py}`).join(' ');
                  return (
                    <g key={shape.id} transform={transform}>
                      {!isHidden && (
                        <polyline
                          points={ptsAttr}
                          fill="none"
                          stroke="transparent"
                          strokeWidth={Math.max(36, shape.strokeWidth ?? 56)}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          {...commonProps}
                        />
                      )}
                      {showOutline && (
                        <polyline
                          points={ptsAttr}
                          fill="none"
                          stroke={strokeColor}
                          strokeOpacity={strokeOpacity}
                          strokeWidth={isSelected ? 3 : 2}
                          strokeDasharray={strokeDash}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          className="pointer-events-none"
                        />
                      )}
                    </g>
                  );
                }

                return null;
              })}
            </g>

            {/* Single-Selection Bounding Box & 4 Corner Resize Handles */}
            {tool === 'select' && selectedShape && selectedShape.visible !== false && selectedBounds && (
              <g>
                <rect
                  x={selectedBounds.minX}
                  y={selectedBounds.minY}
                  width={selectedBounds.w}
                  height={selectedBounds.h}
                  fill="none"
                  stroke={selectedShape.op === 'intersect' ? '#0f766e' : '#a13114'}
                  strokeWidth={2}
                  strokeDasharray="8 6"
                  className="pointer-events-none"
                />
                {(
                  [
                    { id: 'nw' as const, x: selectedBounds.minX, y: selectedBounds.minY, cursor: 'nwse-resize' },
                    { id: 'ne' as const, x: selectedBounds.maxX, y: selectedBounds.minY, cursor: 'nesw-resize' },
                    { id: 'se' as const, x: selectedBounds.maxX, y: selectedBounds.maxY, cursor: 'nwse-resize' },
                    { id: 'sw' as const, x: selectedBounds.minX, y: selectedBounds.maxY, cursor: 'nesw-resize' },
                  ] as const
                ).map((h) => (
                  <g
                    key={h.id}
                    style={{ cursor: h.cursor }}
                    onPointerDown={(e) => handleResizePointerDown(e, selectedShape, h.id)}
                  >
                    <circle
                      cx={h.x}
                      cy={h.y}
                      r={28}
                      fill="transparent"
                    />
                    <rect
                      x={h.x - 10}
                      y={h.y - 10}
                      width={20}
                      height={20}
                      rx={3}
                      fill="#ffffff"
                      stroke={selectedShape.op === 'intersect' ? '#0f766e' : '#a13114'}
                      strokeWidth={3}
                      className="pointer-events-none"
                    />
                  </g>
                ))}
              </g>
            )}

            {/* Marquee Selection Rectangle */}
            {marquee && (
              <rect
                x={Math.min(marquee.x1, marquee.x2)}
                y={Math.min(marquee.y1, marquee.y2)}
                width={Math.abs(marquee.x2 - marquee.x1)}
                height={Math.abs(marquee.y2 - marquee.y1)}
                fill="hsl(var(--color-primary-600, 14 76% 36%) / 0.1)"
                stroke="hsl(var(--color-primary-600, 14 76% 36%))"
                strokeWidth={2}
                strokeDasharray="10 6"
                className="pointer-events-none"
              />
            )}

            {/* Live Drawing Preview for Circle / Rect / Polygon */}
            {draftBox && (
              <g className="pointer-events-none">
                {draftBox.kind === 'circle' && (
                  <ellipse
                    cx={draftBox.cx}
                    cy={draftBox.cy}
                    rx={draftBox.w / 2}
                    ry={draftBox.h / 2}
                    fill={opMode === 'intersect' ? '#0f766e' : opMode === 'cut' ? '#a13114' : doc.fgColor}
                    fillOpacity={0.18}
                    stroke={opMode === 'intersect' ? '#0f766e' : '#a13114'}
                    strokeWidth={2.5}
                    strokeDasharray="10 6"
                  />
                )}
                {draftBox.kind === 'rect' && (
                  <rect
                    x={draftBox.cx - draftBox.w / 2}
                    y={draftBox.cy - draftBox.h / 2}
                    width={draftBox.w}
                    height={draftBox.h}
                    rx={Math.min(draftBox.w, draftBox.h) * 0.28}
                    fill={opMode === 'intersect' ? '#0f766e' : opMode === 'cut' ? '#a13114' : doc.fgColor}
                    fillOpacity={0.18}
                    stroke={opMode === 'intersect' ? '#0f766e' : '#a13114'}
                    strokeWidth={2.5}
                    strokeDasharray="10 6"
                  />
                )}
                {draftBox.kind === 'polygon' && (
                  <polygon
                    points={polygonPointsAttr(draftBox.cx, draftBox.cy, draftBox.w, draftBox.h, 6)}
                    fill={opMode === 'intersect' ? '#0f766e' : opMode === 'cut' ? '#a13114' : doc.fgColor}
                    fillOpacity={0.18}
                    stroke={opMode === 'intersect' ? '#0f766e' : '#a13114'}
                    strokeWidth={2.5}
                    strokeDasharray="10 6"
                  />
                )}
              </g>
            )}

            {/* Live Polyline Preview for Grid Path tool */}
            {tool === 'line' && draftLine.length > 0 && (
              <g className="pointer-events-none">
                <polyline
                  points={[...draftLine, ...(hoverSnap ? [hoverSnap] : [])]
                    .map(([px, py]) => `${px},${py}`)
                    .join(' ')}
                  fill="none"
                  stroke={opMode === 'intersect' ? '#0f766e' : '#a13114'}
                  strokeWidth={6}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeDasharray="12 8"
                />
                {draftLine.map(([px, py], idx) => (
                  <circle
                    key={idx}
                    cx={px}
                    cy={py}
                    r={idx === 0 ? 9 : 6}
                    fill="#ffffff"
                    stroke="#a13114"
                    strokeWidth={3}
                  />
                ))}
              </g>
            )}

            {/* Combined selection frame (shapes + guides + fills): drag a corner to scale everything proportionally (Alt = from the centre) */}
            {tool === 'select' && !traceEdit && selCount(arrangeSel()) >= 2 && (() => {
              const box = selectionBox(doc, arrangeSel());
              if (!box) return null;
              const hs = 10 * viewU;
              // the grips stay inside the canvas even when the selection (e.g. a big guide circle) reaches beyond it
              const edge = hs + 26 * viewU; // keeps the grips clear of the rulers that cover the outer 16px of the canvas
              const inside = (v: number) => clamp(v, edge, VIEWBOX_SIZE - edge);
              const corners: [number, number, number, number, string][] = [
                [inside(box.minX), inside(box.minY), box.maxX, box.maxY, 'cursor-nwse-resize'],
                [inside(box.maxX), inside(box.minY), box.minX, box.maxY, 'cursor-nesw-resize'],
                [inside(box.maxX), inside(box.maxY), box.minX, box.minY, 'cursor-nwse-resize'],
                [inside(box.minX), inside(box.maxY), box.maxX, box.minY, 'cursor-nesw-resize'],
              ];
              return (
                <g>
                  <rect x={box.minX} y={box.minY} width={box.maxX - box.minX} height={box.maxY - box.minY} fill="none" stroke="#a13114" strokeWidth={2} strokeDasharray="8 6" className="pointer-events-none" />
                  {corners.map(([hx, hy, ox, oy, cur], i) => (
                    <rect
                      key={i}
                      x={hx - hs}
                      y={hy - hs}
                      width={hs * 2}
                      height={hs * 2}
                      fill="#ffffff"
                      stroke="#a13114"
                      strokeWidth={2.5}
                      className={cur}
                      onPointerDown={(e) => {
                        if (e.button !== 0) return;
                        e.stopPropagation();
                        svgRef.current?.setPointerCapture(e.pointerId);
                        const cx = (box.minX + box.maxX) / 2, cy = (box.minY + box.maxY) / 2;
                        const ax = e.altKey ? cx : ox, ay = e.altKey ? cy : oy;
                        dragRef.current = { type: 'scale-selection', ax, ay, startDist: Math.max(10, Math.hypot(hx - ax, hy - ay)), snapshotDoc: cloneDoc(doc), sel: arrangeSel(), moved: false };
                      }}
                    />
                  ))}
                </g>
              );
            })()}

            {/* Magnetic Hover Snap Cursor */}
            {tool !== 'select' && hoverSnap && (
              <g className="pointer-events-none">
                <circle cx={hoverSnap[0]} cy={hoverSnap[1]} r={9 * viewU} fill="#ffffff" stroke="#a13114" strokeWidth={3} />
                <circle cx={hoverSnap[0]} cy={hoverSnap[1]} r={3 * viewU} fill="#a13114" />
              </g>
            )}
          </svg>
          {/* Rulers: drag a guide line out of any edge */}
          {([
            ['left', 'v', 'left-0 top-0 bottom-0 w-4 [@media(pointer:coarse)]:w-6 border-r cursor-col-resize', 'to bottom'],
            ['right', 'v', 'right-0 top-0 bottom-0 w-4 [@media(pointer:coarse)]:w-6 border-l cursor-col-resize', 'to bottom'],
            ['top', 'h', 'left-0 right-0 top-0 h-4 [@media(pointer:coarse)]:h-6 border-b cursor-row-resize', 'to right'],
            ['bottom', 'h', 'left-0 right-0 bottom-0 h-4 [@media(pointer:coarse)]:h-6 border-t cursor-row-resize', 'to right'],
          ] as const).map(([side, axis, cls, dir]) => (
            <div
              key={side}
              role="presentation"
              title={axis === 'v' ? 'Drag out a vertical guide line' : 'Drag out a horizontal guide line'}
              onPointerDown={(e) => beginRuler(e, axis)}
              onPointerMove={moveRuler}
              onPointerUp={endRuler}
              onPointerCancel={cancelRuler}
              className={`absolute z-10 touch-none select-none border-neutral-200/70 bg-neutral-100/60 opacity-70 hover:opacity-100 transition-opacity ${cls}`}
              style={{ backgroundImage: `repeating-linear-gradient(${dir}, rgba(0,0,0,0.18) 0, rgba(0,0,0,0.18) 1px, transparent 1px, transparent 5%)` }}
            />
          ))}
          </div>
          {traceImage && (
            <button
              type="button"
              onClick={() => {
                setTraceEdit((v) => !v);
                if (!traceEdit) setTraceImage((prev) => (prev ? { ...prev, locked: false } : prev));
              }}
              aria-pressed={traceEdit}
              title="Move and scale the trace image on the canvas"
              className={`t-press absolute right-6 top-6 z-20 inline-flex items-center gap-1.5 px-3 min-h-[44px] rounded-md border text-xs font-medium shadow-elevation-2 ${
                traceEdit ? 'border-primary-600 bg-primary-600 text-white' : 'border-neutral-200 bg-surface/95 text-neutral-800 hover:bg-neutral-50'
              }`}
            >
              <ImageIcon className="w-4 h-4 shrink-0" />
              <span>{traceEdit ? 'Done' : 'Adjust trace'}</span>
            </button>
          )}
          {traceEdit && (
            <div className="pointer-events-none absolute inset-x-3 bottom-16 z-20 mx-auto max-w-xl rounded-md bg-neutral-900/85 px-3 py-2 text-xs text-neutral-50" role="status">
              Trace mode: drag the image to move it, drag a corner handle to scale it. Esc or Done leaves the mode.
            </div>
          )}
          {/* Arrange bar: align / distribute / centre / flip / mirror copy / group, for shapes and guides together */}
          {tool === 'select' && !traceEdit && selCount(arrangeSel()) > 0 && (() => {
            const movable = selectedIds.length + selGuides.length;
            const btn = 't-press inline-flex items-center justify-center min-w-[44px] min-h-[44px] lg:min-w-[40px] lg:min-h-[40px] rounded-md text-neutral-700 hover:bg-neutral-100 disabled:opacity-30 disabled:pointer-events-none';
            const sep = <span className="w-px h-6 bg-neutral-200 mx-0.5 shrink-0" aria-hidden="true" />;
            const items: [ArrangeIcon, string, () => void, boolean][] = [
              ['left', 'Align left', () => alignSel('left'), movable === 0],
              ['centerH', 'Align horizontal centres', () => alignSel('centerH'), movable === 0],
              ['right', 'Align right', () => alignSel('right'), movable === 0],
              ['top', 'Align top', () => alignSel('top'), movable === 0],
              ['middleV', 'Align vertical middles', () => alignSel('middleV'), movable === 0],
              ['bottom', 'Align bottom', () => alignSel('bottom'), movable === 0],
            ];
            return (
              <div className="absolute left-1/2 top-3 z-30 -translate-x-1/2 w-max max-w-[min(30rem,calc(100%-9rem))] flex flex-wrap items-center justify-center gap-0.5 p-1 rounded-2xl bg-surface/95 backdrop-blur-sm border border-neutral-200 shadow-elevation-3" role="toolbar" aria-label="Arrange selection">
                {items.map(([icon, label, fn, off]) => (
                  <button key={icon} type="button" onClick={fn} disabled={off} title={`${label}${movable < 2 ? ' (to canvas)' : ''}`} aria-label={label} className={btn}>
                    <ArrangeGlyph name={icon} />
                  </button>
                ))}
                {sep}
                <button type="button" onClick={() => distributeSel('h')} disabled={movable < 3} title="Distribute horizontally (3+ items)" aria-label="Distribute horizontally" className={btn}><ArrangeGlyph name="distH" /></button>
                <button type="button" onClick={() => distributeSel('v')} disabled={movable < 3} title="Distribute vertically (3+ items)" aria-label="Distribute vertically" className={btn}><ArrangeGlyph name="distV" /></button>
                <button type="button" onClick={centerSel} disabled={movable === 0} title="Centre on canvas" aria-label="Centre on canvas" className={btn}><ArrangeGlyph name="center" /></button>
                <button type="button" onClick={() => scaleSelBy(1 / 1.1)} disabled={movable === 0} title="Scale the selection down 10% (proportional, around its centre)" aria-label="Scale down" className={btn}><ArrangeGlyph name="shrink" /></button>
                <button type="button" onClick={() => scaleSelBy(1.1)} disabled={movable === 0} title="Scale the selection up 10% (proportional, around its centre)" aria-label="Scale up" className={btn}><ArrangeGlyph name="grow" /></button>
                {sep}
                <button type="button" onClick={() => flipSel('x')} title="Flip left-right" aria-label="Flip horizontally" className={btn}><ArrangeGlyph name="flipH" /></button>
                <button type="button" onClick={() => flipSel('y')} title="Flip top-bottom" aria-label="Flip vertically" className={btn}><ArrangeGlyph name="flipV" /></button>
                <button type="button" onClick={() => mirrorCopySel('x')} title="Mirror copy across the canvas centre (left-right)" aria-label="Mirror copy horizontally" className={btn}><ArrangeGlyph name="mirrorH" /></button>
                <button type="button" onClick={() => mirrorCopySel('y')} title="Mirror copy across the canvas centre (top-bottom)" aria-label="Mirror copy vertically" className={btn}><ArrangeGlyph name="mirrorV" /></button>
                {sep}
                <button type="button" onClick={groupSelected} disabled={selCount(arrangeSel()) < 2} title="Group (Ctrl+G)" aria-label="Group" className={btn}><ArrangeGlyph name="group" /></button>
                <button type="button" onClick={ungroupSelected} title="Ungroup (Ctrl+Shift+G)" aria-label="Ungroup" className={btn}><ArrangeGlyph name="ungroup" /></button>
              </div>
            );
          })()}
          {/* Zoom controls: scroll to zoom at the cursor, Space or middle mouse to pan */}
          <div className="absolute right-6 bottom-16 lg:bottom-3 z-30 inline-flex items-center gap-0.5 p-1 rounded-full bg-surface/95 backdrop-blur-sm border border-neutral-200 shadow-elevation-3" role="group" aria-label="Zoom">
            <button type="button" onClick={() => zoomStep(1 / 1.4)} disabled={view.w >= VIEWBOX_SIZE - 0.5} aria-label="Zoom out" title="Zoom out (Ctrl+-)" className="t-press inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-full text-neutral-700 hover:bg-neutral-100 disabled:opacity-35 disabled:pointer-events-none text-base leading-none">&minus;</button>
            <button type="button" onClick={fitView} aria-label="Fit canvas" title="Fit (Ctrl+0) · scroll = zoom, Space + drag = pan" className="t-press min-w-[56px] min-h-[44px] rounded-full text-xs font-medium tabular-nums text-neutral-800 hover:bg-neutral-100">{Math.round((VIEWBOX_SIZE / view.w) * 100)}%</button>
            <button type="button" onClick={() => zoomStep(1.4)} disabled={view.w <= VIEWBOX_SIZE / 16 + 0.5} aria-label="Zoom in" title="Zoom in (Ctrl+=)" className="t-press inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-full text-neutral-700 hover:bg-neutral-100 disabled:opacity-35 disabled:pointer-events-none text-base leading-none">+</button>
          </div>
          {tool === 'pen' && (
            <div className="absolute left-6 top-6 lg:left-[4.75rem] lg:top-3 inline-flex p-1 rounded-md bg-surface/95 border border-neutral-200 shadow-elevation-2 gap-1" role="group" aria-label="Pen mode">
              {(['fill', 'cut', 'erase'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setPenMode(m)}
                  aria-pressed={penMode === m}
                  className={`t-press px-3 min-h-[48px] min-w-[48px] rounded-sm text-xs font-medium transition-colors ${
                    penMode === m ? (m === 'erase' ? 'bg-red-600 text-white' : m === 'cut' ? 'bg-amber-600 text-white' : 'bg-neutral-900 text-neutral-50') : 'text-neutral-700 hover:bg-neutral-100'
                  }`}
                >
                  {m === 'fill' ? 'Fill' : m === 'cut' ? 'Cut' : 'Erase'}
                </button>
              ))}
            </div>
          )}
          {!traceEdit && (tool === 'guide-circle' || tool === 'guide-line' || tool === 'pen') && (
            <div className="pointer-events-none absolute inset-x-3 bottom-16 z-20 mx-auto max-w-xl rounded-md bg-neutral-900/85 px-3 py-2 text-xs text-neutral-50" role="status">
              {tool === 'guide-circle' && 'Guide circle: drag from one corner to the opposite one (any direction; Alt = from the centre). Snaps to centres, intersections and tangents. Drag a circle to move it; select it, then drag a square handle to resize. Delete removes the selected guide.'}
              {tool === 'guide-line' && 'Guide line: drag from one point to another (Shift = 15° steps). Drag an end point or the line to edit.'}
              {tool === 'pen' &&
                (guideCount(doc.guides) === 0
                  ? 'Fill pen: draw guide circles or lines first (G / H), then fill the regions between them.'
                  : `Fill pen (${penMode === 'erase' ? 'Erase' : opMode === 'cut' ? 'Cut' : 'Fill'}): click a region to ${penMode === 'erase' ? 'erase its fill' : opMode === 'cut' ? 'cut it out' : 'fill it'}, drag to paint more. Blue = will be filled, red = already filled, click erases it. Alt+click erases, Ctrl/Cmd+drag moves guides.`)}
            </div>
          )}

          {/* Floating Top-Center Clipboard Feedback Pill */}
          {clipboardNotice && draftLine.length === 0 && (
            <div
              role="status"
              aria-live="polite"
              className="t-panel-reveal pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-10 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-neutral-900/90 backdrop-blur-sm text-neutral-50 text-xs font-medium shadow-elevation-2"
            >
              <CheckIcon className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="whitespace-nowrap">{clipboardNotice}</span>
            </div>
          )}

          {/* Floating Top-Center Grid Path Helper Pill */}
          {draftLine.length > 0 && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-10 inline-flex flex-wrap items-center justify-center gap-2 max-w-[calc(100%-1.5rem)] px-3 py-1.5 rounded-2xl sm:rounded-full bg-neutral-900/90 backdrop-blur-sm text-neutral-50 text-xs shadow-elevation-2">
              <span className="text-center">Click grid points · Enter to finish · Esc to cancel</span>
              {draftLine.length >= 2 && (
                <button
                  type="button"
                  onClick={() => finishDraftLine(draftLine)}
                  className="t-press px-2.5 py-1 rounded-full bg-primary-600 hover:bg-primary-700 text-white font-medium"
                >
                  Finish
                </button>
              )}
              <button
                type="button"
                onClick={() => setDraftLine([])}
                className="t-press px-2 py-1 rounded-full bg-neutral-700 hover:bg-neutral-600 text-neutral-100"
              >
                Cancel
              </button>
            </div>
          )}

        {/* Floating Bottom-Center Tool Pill (Excalidraw style) */}
        <div className="flex justify-center px-2 py-2 min-w-0 lg:pointer-events-none lg:absolute lg:left-6 lg:top-3 lg:bottom-[4.5rem] lg:z-30 lg:block lg:p-0 lg:w-auto">
          <div
            className="pointer-events-auto inline-flex flex-nowrap lg:flex-col items-center justify-start sm:justify-center gap-1 lg:gap-0.5 p-1.5 lg:p-1 max-w-full lg:max-h-full overflow-x-auto lg:overflow-x-visible lg:overflow-y-auto no-scrollbar rounded-full lg:rounded-2xl bg-surface/95 backdrop-blur-sm border border-neutral-200 shadow-elevation-3"
            role="toolbar"
            aria-label="Drawing tools and history"
          >
            {tools.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => selectTool(t.id)}
                aria-pressed={tool === t.id}
                title={`${t.label} (${t.shortcut})`}
                className={`t-press inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 min-w-[44px] min-h-[44px] shrink-0 rounded-full text-xs font-medium transition-colors ${
                  tool === t.id
                    ? 'bg-neutral-900 text-neutral-50 shadow-elevation-1'
                    : 'text-neutral-700 hover:text-neutral-900 hover:bg-neutral-100'
                }`}
              >
                {t.icon}
                <span className="hidden sm:inline lg:hidden">{t.label}</span>
                <kbd
                  className={`hidden md:inline-block lg:hidden text-[10px] font-mono px-1 py-0.5 rounded leading-none ${
                    tool === t.id
                      ? 'bg-neutral-800 text-neutral-300'
                      : 'bg-neutral-100 text-neutral-500 border border-neutral-200'
                  }`}
                >
                  {t.shortcut}
                </kbd>
              </button>
            ))}

            <span className="w-px h-6 bg-neutral-200 mx-0.5 shrink-0 lg:hidden" aria-hidden="true" />

            <div className="contents lg:hidden">
            <button
              type="button"
              onClick={undo}
              disabled={history.past.length === 0}
              title="Undo (Ctrl+Z)"
              aria-label="Undo"
              className="t-press inline-flex items-center justify-center min-w-[44px] min-h-[44px] shrink-0 rounded-full text-neutral-700 hover:bg-neutral-100 disabled:opacity-35 disabled:pointer-events-none transition-colors"
            >
              <UndoIcon className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={redo}
              disabled={history.future.length === 0}
              title="Redo (Ctrl+Y)"
              aria-label="Redo"
              className="t-press inline-flex items-center justify-center min-w-[44px] min-h-[44px] shrink-0 rounded-full text-neutral-700 hover:bg-neutral-100 disabled:opacity-35 disabled:pointer-events-none transition-colors"
            >
              <RedoIcon className="w-4 h-4" />
            </button>
            </div>
          </div>
        </div>
        <div className="hidden lg:flex absolute left-6 bottom-3 z-30 items-center gap-1 p-1.5 rounded-full bg-surface/95 backdrop-blur-sm border border-neutral-200 shadow-elevation-3" role="toolbar" aria-label="History">
          <button
            type="button"
            onClick={undo}
            disabled={history.past.length === 0}
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
            className="t-press inline-flex items-center justify-center min-w-[44px] min-h-[44px] shrink-0 rounded-full text-neutral-700 hover:bg-neutral-100 disabled:opacity-35 disabled:pointer-events-none transition-colors"
          >
            <UndoIcon className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={redo}
            disabled={history.future.length === 0}
            title="Redo (Ctrl+Y)"
            aria-label="Redo"
            className="t-press inline-flex items-center justify-center min-w-[44px] min-h-[44px] shrink-0 rounded-full text-neutral-700 hover:bg-neutral-100 disabled:opacity-35 disabled:pointer-events-none transition-colors"
          >
            <RedoIcon className="w-4 h-4" />
          </button>
        </div>

          {/* Empty-canvas hint */}
          {doc.shapes.length === 0 && guideCount(doc.guides) === 0 && !traceImage && tool === 'select' && (
            <p className="pointer-events-none absolute inset-x-0 top-1/3 px-6 text-center text-sm text-neutral-500">
              Pick a tool below and draw, or start from <span className="font-medium text-neutral-700">Templates</span>.
            </p>
          )}

          {/* Drag-and-drop overlay */}
          {isDraggingFile && (
            <div className="absolute inset-0 bg-primary-50/90 flex items-center justify-center pointer-events-none">
              <div className="flex items-center gap-2.5 px-4 py-3 rounded-md bg-surface border border-primary-300 shadow-elevation-2 text-sm font-medium text-primary-800">
                <ImageIcon className="w-5 h-5" />
                <span>Drop image to set as tracing guide</span>
              </div>
            </div>
          )}
        </div>

      </section>

      {/* ZONE 3 — ONE Clean Right-Side Tabbed Inspector */}
      <aside className={`lg:col-span-4 xl:col-span-3 min-w-0 lg:h-full lg:min-h-0 ${panelOpen ? '' : 'lg:hidden'}`} aria-label="Logo Inspector">
        <div className="bg-surface border border-neutral-200 rounded-lg shadow-elevation-1 overflow-hidden min-w-0 lg:h-full lg:flex lg:flex-col">
          {/* 3 Crisp Inspector Tabs */}
          <div
            className="grid grid-cols-3 border-b border-neutral-200 bg-surface-subtle min-w-0"
            role="tablist"
            aria-label="Inspector sections"
          >
            <button
              type="button"
              role="tab"
              aria-selected={inspectorTab === 'design'}
              onClick={() => setInspectorTab('design')}
              className={`min-w-0 min-h-[48px] px-2 text-xs font-semibold truncate transition-colors ${
                inspectorTab === 'design'
                  ? 'bg-surface text-neutral-900 border-b-2 border-neutral-900 -mb-px'
                  : 'text-neutral-500 hover:text-neutral-800 hover:bg-neutral-100/60'
              }`}
            >
              Design
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={inspectorTab === 'layers'}
              onClick={() => setInspectorTab('layers')}
              className={`min-w-0 min-h-[48px] px-2 text-xs font-semibold truncate transition-colors ${
                inspectorTab === 'layers'
                  ? 'bg-surface text-neutral-900 border-b-2 border-neutral-900 -mb-px'
                  : 'text-neutral-500 hover:text-neutral-800 hover:bg-neutral-100/60'
              }`}
            >
              Layers ({doc.shapes.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={inspectorTab === 'preview'}
              onClick={() => setInspectorTab('preview')}
              className={`min-w-0 min-h-[48px] px-2 text-xs font-semibold truncate transition-colors ${
                inspectorTab === 'preview'
                  ? 'bg-surface text-neutral-900 border-b-2 border-neutral-900 -mb-px'
                  : 'text-neutral-500 hover:text-neutral-800 hover:bg-neutral-100/60'
              }`}
            >
              Preview
            </button>
          </div>

          {/* Tab Body */}
          <div
            role="tabpanel"
            className="p-4 space-y-4 min-w-0 overflow-x-hidden lg:flex-1 lg:min-h-0 lg:overflow-y-auto"
          >
            {/* TAB 1: DESIGN (Context-Sensitive) */}
            {inspectorTab === 'design' && (
              <>
                {selectedShapes.length >= 1 ? (
                  /* SELECTION INSPECTOR */
                  <div className="t-panel-reveal space-y-4 min-w-0">
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-neutral-200 min-w-0">
                      <span className="text-xs font-bold uppercase tracking-wider text-neutral-700 truncate">
                        {selectedShape
                          ? KIND_LABELS[selectedShape.kind]
                          : selectedGroupLabel
                            ? `${selectedGroupLabel} (${selectedShapes.length})`
                            : `${selectedShapes.length} layers`}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedIds([])}
                        className="t-press inline-flex items-center gap-1 px-2 min-h-[44px] rounded-sm text-xs font-medium text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100 shrink-0"
                      >
                        <ArrowLeftIcon className="w-3.5 h-3.5" />
                        <span>Canvas settings</span>
                      </button>
                    </div>

                    {/* Boolean Mode */}
                    <div className="space-y-1.5 min-w-0">
                      <span className="block text-xs font-medium text-neutral-600">Boolean Mode</span>
                      <div
                        className="grid grid-cols-3 p-1 rounded-md bg-neutral-100 border border-neutral-200 gap-1 min-w-0"
                        role="group"
                        aria-label="Boolean operation"
                      >
                        <button
                          type="button"
                          onClick={() => handleOpMode('add')}
                          aria-pressed={commonSelectedOp === 'add'}
                          className={`t-press min-w-0 inline-flex items-center justify-center gap-1 min-h-[44px] rounded-sm text-xs font-medium transition-colors ${
                            commonSelectedOp === 'add'
                              ? 'bg-neutral-900 text-neutral-50'
                              : 'text-neutral-600 hover:text-neutral-900 hover:bg-neutral-200/70'
                          }`}
                        >
                          <PlusIcon className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">Add</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpMode('cut')}
                          aria-pressed={commonSelectedOp === 'cut'}
                          className={`t-press min-w-0 inline-flex items-center justify-center gap-1 min-h-[44px] rounded-sm text-xs font-medium transition-colors ${
                            commonSelectedOp === 'cut'
                              ? 'bg-primary-600 text-white'
                              : 'text-neutral-600 hover:text-neutral-900 hover:bg-neutral-200/70'
                          }`}
                        >
                          <SubtractIcon className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">Cut</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpMode('intersect')}
                          aria-pressed={commonSelectedOp === 'intersect'}
                          className={`t-press min-w-0 inline-flex items-center justify-center gap-1 min-h-[44px] rounded-sm text-xs font-medium transition-colors ${
                            commonSelectedOp === 'intersect'
                              ? 'bg-[#0f766e] text-white'
                              : 'text-neutral-600 hover:text-neutral-900 hover:bg-neutral-200/70'
                          }`}
                        >
                          <IntersectIcon className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">Int</span>
                        </button>
                      </div>
                    </div>

                    {/* Selection Actions */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {selectedShapes.length >= 2 && !selectedGroupLabel && (
                        <button
                          type="button"
                          onClick={groupSelected}
                          title="Group selected layers (Ctrl+G)"
                          className="t-press flex-1 min-w-[84px] inline-flex items-center justify-center gap-1.5 px-3 min-h-[44px] rounded-md border border-neutral-300 bg-surface text-xs font-medium text-neutral-900 hover:bg-neutral-50"
                        >
                          <span>Group</span>
                        </button>
                      )}
                      {hasSelectedGroup && (
                        <button
                          type="button"
                          onClick={ungroupSelected}
                          title="Ungroup selected layers (Ctrl+Shift+G)"
                          className="t-press flex-1 min-w-[84px] inline-flex items-center justify-center gap-1.5 px-3 min-h-[44px] rounded-md border border-neutral-200 bg-surface text-xs font-medium text-neutral-700 hover:bg-neutral-50"
                        >
                          <span>Ungroup</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={duplicateSelected}
                        title="Duplicate (Ctrl+D)"
                        className="t-press flex-1 min-w-[96px] inline-flex items-center justify-center gap-1.5 px-3 min-h-[44px] rounded-md border border-neutral-200 bg-surface text-xs font-medium text-neutral-700 hover:bg-neutral-50"
                      >
                        <CopyIcon className="w-3.5 h-3.5" />
                        <span>Duplicate</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteShapes(selectedShapes.map((s) => s.id))}
                        title="Delete (Del)"
                        className="t-press flex-1 min-w-[88px] inline-flex items-center justify-center gap-1.5 px-3 min-h-[44px] rounded-md border border-neutral-200 bg-surface text-xs font-medium text-red-700 hover:bg-red-50 hover:border-red-200"
                      >
                        <TrashIcon className="w-3.5 h-3.5" />
                        <span>Delete</span>
                      </button>
                    </div>

                    {/* Single-Shape Geometry Controls */}
                    {selectedShape && (
                      <div className="space-y-3 pt-3 border-t border-neutral-200 min-w-0">
                        {selectedShape.kind === 'rect' && (
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <label htmlFor="logo-radius" className="text-xs font-medium text-neutral-700">
                                Corner Radius: {Math.round(selectedShape.radius ?? 0)}%
                              </label>
                              <button
                                type="button"
                                onClick={() => updateSelectedCommit({ radius: 28 })}
                                className="t-press px-2.5 min-h-[44px] rounded-sm border border-neutral-200 bg-surface-subtle text-xs font-medium text-neutral-700 hover:bg-neutral-100"
                              >
                                28% Squircle
                              </button>
                            </div>
                            <input
                              id="logo-radius"
                              type="range"
                              min={0}
                              max={50}
                              step={1}
                              value={selectedShape.radius ?? 0}
                              onPointerDown={beginSliderGesture}
                              onPointerUp={endSliderGesture}
                              onChange={(e) => updateSelectedLive({ radius: Number(e.target.value) })}
                              className="w-full min-w-0 min-h-[44px]"
                            />
                          </div>
                        )}

                        {selectedShape.kind === 'polygon' && (
                          <div className="space-y-1.5 min-w-0">
                            <span className="block text-xs font-medium text-neutral-700">
                              Sides: {selectedShape.sides ?? 6}
                            </span>
                            <div className="grid grid-cols-6 gap-1 min-w-0">
                              {[3, 4, 5, 6, 7, 8].map((n) => (
                                <button
                                  key={n}
                                  type="button"
                                  onClick={() => updateSelectedCommit({ sides: n })}
                                  className={`t-press min-w-0 min-h-[44px] rounded-md text-xs font-medium border ${
                                    (selectedShape.sides ?? 6) === n
                                      ? 'bg-neutral-900 text-neutral-50 border-neutral-900'
                                      : 'bg-surface text-neutral-700 border-neutral-200 hover:bg-neutral-100'
                                  }`}
                                >
                                  {n}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        <div className="space-y-1 min-w-0">
                          <label htmlFor="logo-stroke" className="block text-xs font-medium text-neutral-700">
                            {selectedShape.kind === 'line'
                              ? `Path Width: ${Math.round(selectedShape.strokeWidth ?? 56)}u`
                              : `Stroke / Ring: ${selectedShape.strokeWidth ? `${Math.round(selectedShape.strokeWidth)}u` : 'Filled'}`}
                          </label>
                          <input
                            id="logo-stroke"
                            type="range"
                            min={selectedShape.kind === 'line' ? 12 : 0}
                            max={140}
                            step={4}
                            value={selectedShape.strokeWidth ?? (selectedShape.kind === 'line' ? 56 : 0)}
                            onPointerDown={beginSliderGesture}
                            onPointerUp={endSliderGesture}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              updateSelectedLive({
                                strokeWidth: selectedShape.kind === 'line' ? Math.max(12, val) : val < 12 ? 0 : val,
                              });
                            }}
                            className="w-full min-w-0 min-h-[44px]"
                          />
                        </div>

                        <div className="space-y-1 min-w-0">
                          <label htmlFor="logo-rot" className="block text-xs font-medium text-neutral-700">
                            Rotation: {Math.round(selectedShape.rotation ?? 0)}°
                          </label>
                          <input
                            id="logo-rot"
                            type="range"
                            min={0}
                            max={345}
                            step={15}
                            value={(((selectedShape.rotation ?? 0) % 360) + 360) % 360}
                            onPointerDown={beginSliderGesture}
                            onPointerUp={endSliderGesture}
                            onChange={(e) => updateSelectedLive({ rotation: Number(e.target.value) })}
                            className="w-full min-w-0 min-h-[44px]"
                          />
                        </div>
                      </div>
                    )}

                    {/* Compact Mirror Selection */}
                    <div className="space-y-2.5 pt-3 border-t border-neutral-200 min-w-0">
                      <span className="block text-xs font-medium text-neutral-600">Mirror Selection</span>
                      <div className="grid grid-cols-2 gap-1.5 min-w-0">
                        <button
                          type="button"
                          onClick={() => mirrorCopySel('x')}
                          title="Create a horizontally mirrored copy across the canvas center"
                          className="t-press min-w-0 px-2.5 min-h-[44px] rounded-md border border-neutral-200 bg-surface text-xs font-medium text-neutral-700 hover:bg-neutral-50"
                        >
                          Mirror X
                        </button>
                        <button
                          type="button"
                          onClick={() => mirrorCopySel('y')}
                          title="Create a vertically mirrored copy across the canvas center"
                          className="t-press min-w-0 px-2.5 min-h-[44px] rounded-md border border-neutral-200 bg-surface text-xs font-medium text-neutral-700 hover:bg-neutral-50"
                        >
                          Mirror Y
                        </button>
                        <button
                          type="button"
                          onClick={() => flipSel('x')}
                          title="Flip the selection (shapes, guides, fills) horizontally in place"
                          className="t-press min-w-0 px-2.5 min-h-[44px] rounded-md border border-neutral-200 bg-surface text-xs font-medium text-neutral-700 hover:bg-neutral-50"
                        >
                          Flip X
                        </button>
                        <button
                          type="button"
                          onClick={() => flipSel('y')}
                          title="Flip the selection (shapes, guides, fills) vertically in place"
                          className="t-press min-w-0 px-2.5 min-h-[44px] rounded-md border border-neutral-200 bg-surface text-xs font-medium text-neutral-700 hover:bg-neutral-50"
                        >
                          Flip Y
                        </button>
                      </div>

                      <div className="space-y-1 min-w-0">
                        <span className="block text-xs font-medium text-neutral-600">Live Mirror</span>
                        <div
                          className="grid grid-cols-4 p-1 rounded-md bg-neutral-100 border border-neutral-200 gap-0.5 min-w-0"
                          role="group"
                          aria-label="Live mirror for selection only"
                        >
                          {symmetryOptions.map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setSelectedSymmetry(opt.id)}
                              aria-pressed={commonSelectedSymmetry === opt.id}
                              className={`t-press min-w-0 min-h-[44px] rounded-sm text-xs font-medium transition-colors ${
                                commonSelectedSymmetry === opt.id
                                  ? 'bg-neutral-900 text-neutral-50'
                                  : 'text-neutral-600 hover:text-neutral-900 hover:bg-neutral-200/70'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  /* CANVAS & TRACING SETTINGS */
                  <div className="t-panel-reveal space-y-4 min-w-0">
                    {selGuides.length + selFills.length > 0 && (
                      <div className="space-y-2.5 pb-3 border-b border-neutral-200 min-w-0" role="group" aria-label="Mirror selected guides and fills">
                        <span className="block text-xs font-bold uppercase tracking-wider text-orange-700">
                          {selGuides.length} guide{selGuides.length === 1 ? '' : 's'}{selFills.length > 0 ? ` · ${selFills.length} fill${selFills.length === 1 ? '' : 's'}` : ''} selected
                        </span>
                        <div className="grid grid-cols-2 gap-1.5 min-w-0">
                          <button type="button" onClick={() => mirrorCopySel('x')} title="Mirrored copy across the canvas centre (left-right)" className="t-press min-w-0 px-2.5 min-h-[44px] rounded-md border border-neutral-200 bg-surface text-xs font-medium text-neutral-700 hover:bg-neutral-50">Mirror X</button>
                          <button type="button" onClick={() => mirrorCopySel('y')} title="Mirrored copy across the canvas centre (top-bottom)" className="t-press min-w-0 px-2.5 min-h-[44px] rounded-md border border-neutral-200 bg-surface text-xs font-medium text-neutral-700 hover:bg-neutral-50">Mirror Y</button>
                          <button type="button" onClick={() => flipSel('x')} title="Flip in place (left-right)" className="t-press min-w-0 px-2.5 min-h-[44px] rounded-md border border-neutral-200 bg-surface text-xs font-medium text-neutral-700 hover:bg-neutral-50">Flip X</button>
                          <button type="button" onClick={() => flipSel('y')} title="Flip in place (top-bottom)" className="t-press min-w-0 px-2.5 min-h-[44px] rounded-md border border-neutral-200 bg-surface text-xs font-medium text-neutral-700 hover:bg-neutral-50">Flip Y</button>
                        </div>
                        <div className="space-y-1 min-w-0">
                          <span className="block text-xs font-medium text-neutral-600">Live Mirror</span>
                          <div className="grid grid-cols-4 p-1 rounded-md bg-neutral-100 border border-neutral-200 gap-0.5 min-w-0" role="group" aria-label="Live mirror for the selected guides and fills">
                            {symmetryOptions.map((opt) => (
                              <button key={opt.id} type="button" onClick={() => setSelectedSymmetry(opt.id)} aria-pressed={commonSelectedSymmetry === opt.id} className={`t-press min-w-0 min-h-[44px] rounded-sm text-xs font-medium transition-colors ${commonSelectedSymmetry === opt.id ? 'bg-neutral-900 text-neutral-50' : 'text-neutral-600 hover:text-neutral-900 hover:bg-neutral-200/70'}`}>
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}
                    {selectedGuideId && renderGuideEditor(selectedGuideId) && (
                      <div className="space-y-2 pb-3 border-b border-neutral-200 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-orange-700">
                            <GuideCircleIcon className="w-3.5 h-3.5 shrink-0" />
                            <span>Selected guide</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => deleteGuide(selectedGuideId)}
                            aria-label="Delete selected guide"
                            className="t-press inline-flex items-center justify-center min-w-[48px] min-h-[48px] rounded-md text-neutral-600 hover:bg-neutral-100"
                          >
                            <TrashIcon className="w-4 h-4" />
                          </button>
                        </div>
                        {renderGuideEditor(selectedGuideId)}
                      </div>
                    )}
                    {/* Grid */}
                    <div className="space-y-2.5 min-w-0">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-700">
                        <GridIcon className="w-3.5 h-3.5 text-neutral-500" />
                        <span>Grid</span>
                      </span>
                      <div
                        className="grid grid-cols-4 p-1 rounded-md bg-neutral-100 border border-neutral-200 gap-0.5 min-w-0"
                        role="group"
                        aria-label="Construction grid"
                      >
                        {gridOptions.map((g) => (
                          <button
                            key={g.id}
                            type="button"
                            onClick={() => commitDoc({ ...doc, grid: g.id })}
                            aria-pressed={doc.grid === g.id}
                            className={`t-press min-w-0 min-h-[44px] rounded-sm text-xs font-medium transition-colors ${
                              doc.grid === g.id
                                ? 'bg-neutral-900 text-neutral-50'
                                : 'text-neutral-600 hover:text-neutral-900 hover:bg-neutral-200/70'
                            }`}
                          >
                            {g.label}
                          </button>
                        ))}
                      </div>

                      {doc.grid === 'free' && (
                        <p className="text-[11px] text-neutral-500">Free: no grid. Shapes follow the pointer exactly; guides and the centre lines still snap. Alt is not needed.</p>
                      )}
                      <div className={`space-y-1 min-w-0 ${doc.grid === 'free' ? 'hidden' : ''}`}>
                        <label htmlFor="grid-density" className="block text-xs font-medium text-neutral-600">
                          Density: {doc.gridSteps}×{doc.gridSteps}
                        </label>
                        <input
                          id="grid-density"
                          type="range"
                          min={8}
                          max={20}
                          step={2}
                          value={doc.gridSteps}
                          onPointerDown={beginSliderGesture}
                          onPointerUp={endSliderGesture}
                          onChange={(e) => setLiveDoc({ ...doc, gridSteps: Number(e.target.value) })}
                          className="w-full min-w-0 min-h-[44px]"
                        />
                      </div>

                      <label className="inline-flex items-center gap-2.5 min-h-[44px] text-xs font-medium text-neutral-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={showSafeZone}
                          onChange={(e) => setShowSafeZone(e.target.checked)}
                          className="w-4 h-4 accent-neutral-900"
                        />
                        <span>Show safe zone (10% margin)</span>
                      </label>
                    </div>

                    {/* Global Mirror (All) */}
                    <div className="space-y-2 pt-3 border-t border-neutral-200 min-w-0">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-700">
                        <SymmetryIcon className="w-3.5 h-3.5 text-neutral-500" />
                        <span>Global Mirror (All)</span>
                      </span>
                      <div
                        className="grid grid-cols-4 p-1 rounded-md bg-neutral-100 border border-neutral-200 gap-0.5 min-w-0"
                        role="group"
                        aria-label="Mirror entire canvas"
                      >
                        {symmetryOptions.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => commitDoc({ ...doc, symmetry: s.id })}
                            aria-pressed={doc.symmetry === s.id}
                            title={`Mirror entire canvas: ${s.label}`}
                            className={`t-press min-w-0 min-h-[44px] rounded-sm text-xs font-medium transition-colors ${
                              doc.symmetry === s.id
                                ? 'bg-neutral-900 text-neutral-50'
                                : 'text-neutral-600 hover:text-neutral-900 hover:bg-neutral-200/70'
                            }`}
                          >
                            {s.label}
                          </button>
                        ))}
                      </div>
                      <div className="grid grid-cols-2 gap-2 pt-2" role="group" aria-label="Flip the whole logo">
                        <button type="button" onClick={() => commitDoc(flipLogoDoc(doc, 'x'))} title="Flip the whole logo (shapes, guides, fills) left ↔ right" className="t-press min-h-[48px] rounded-md border border-neutral-200 bg-surface text-xs font-medium text-neutral-800 hover:bg-neutral-50">Flip ↔</button>
                        <button type="button" onClick={() => commitDoc(flipLogoDoc(doc, 'y'))} title="Flip the whole logo (shapes, guides, fills) top ↕ bottom" className="t-press min-h-[48px] rounded-md border border-neutral-200 bg-surface text-xs font-medium text-neutral-800 hover:bg-neutral-50">Flip ↕</button>
                      </div>
                    </div>

                    {/* Construction: guides, spiral generator, fill pen */}
                    <div className="space-y-3 pt-3 border-t border-neutral-200 min-w-0">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-700">
                        <GuideCircleIcon className="w-3.5 h-3.5 text-neutral-500" />
                        <span>Construction</span>
                      </span>

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setShowGuides((v) => !v)}
                          aria-pressed={showGuides}
                          className={`t-press min-w-0 px-2 min-h-[48px] rounded-md border text-xs font-medium transition-colors ${
                            showGuides ? 'bg-neutral-900 text-neutral-50 border-neutral-900' : 'bg-surface text-neutral-700 border-neutral-300 hover:bg-neutral-50'
                          }`}
                        >
                          {showGuides ? 'Guides shown' : 'Guides hidden'}
                        </button>
                        <button
                          type="button"
                          onClick={handleDownloadConstruction}
                          disabled={guideCount(doc.guides) === 0}
                          className="t-press min-w-0 inline-flex items-center justify-center gap-1.5 px-2 min-h-[48px] rounded-md border border-neutral-300 bg-surface text-xs font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-40"
                          title="Logo with its construction circles and lines, as a brand construction sheet"
                        >
                          <DownloadIcon className="w-4 h-4 shrink-0" />
                          <span className="truncate">Construction sheet</span>
                        </button>
                        <button
                          type="button"
                          onClick={clearFills}
                          disabled={!doc.fills || doc.fills.length === 0}
                          className="t-press min-w-0 px-2 min-h-[48px] rounded-md border border-neutral-300 bg-surface text-xs font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-40"
                        >
                          Clear fills ({doc.fills?.length ?? 0})
                        </button>
                        <button
                          type="button"
                          onClick={clearGuides}
                          disabled={guideCount(doc.guides) === 0}
                          className="t-press min-w-0 px-2 min-h-[48px] rounded-md border border-neutral-300 bg-surface text-xs font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-40"
                        >
                          Clear guides ({guideCount(doc.guides)})
                        </button>
                      </div>

                      <fieldset className="rounded-md border border-neutral-200 p-2.5 min-w-0">
                        <legend className="px-1 text-xs font-medium text-neutral-600">Spiral from circles</legend>
                        <div className="grid grid-cols-2 gap-2">
                          {([
                            ['Start radius', 'r0', 20, 900, 1],
                            ['Ratio', 'ratio', 0.2, 0.95, 0.001],
                            ['Circles', 'count', 2, 16, 1],
                            ['Start angle°', 'angle', -360, 360, 15],
                          ] as const).map(([label, key, min, max, step]) => (
                            <label key={key} className="block min-w-0 text-[11px] text-neutral-600">
                              {label}
                              <input
                                type="number"
                                min={min}
                                max={max}
                                step={step}
                                value={spiral[key]}
                                onChange={(e) => setSpiral((sp) => ({ ...sp, [key]: parseFloat(e.target.value) || 0 }))}
                                className="mt-0.5 w-full min-w-0 px-2 min-h-[48px] border border-neutral-300 rounded-md text-sm"
                              />
                            </label>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={addSpiral}
                          className="t-press mt-2 w-full px-3 min-h-[48px] rounded-md bg-neutral-900 text-neutral-50 text-xs font-medium hover:bg-neutral-700"
                        >
                          Add spiral
                        </button>
                        <p className="mt-2 text-[11px] text-neutral-500">Each circle touches the previous one from the inside; 0.618 gives the golden spiral.</p>
                      </fieldset>

                      {guideCount(doc.guides) > 0 && (
                        <div className="max-h-64 overflow-y-auto space-y-2 pr-1" aria-label="Guides">
                          {doc.guides?.circles.map((c, i) => (
                            <div key={c.id} className={`rounded-md border p-2 min-w-0 ${selGuides.includes(c.id) ? 'border-orange-500' : 'border-neutral-200'}`}>
                              <div className="flex items-center justify-between gap-2">
                                <button type="button" onClick={(e) => pickGuide(c.id, e.shiftKey || e.ctrlKey || e.metaKey)} className="text-xs font-medium text-neutral-700 min-h-[48px] min-w-[48px] text-left">
                                  Circle {i + 1}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => deleteGuide(c.id)}
                                  aria-label={`Delete circle ${i + 1}`}
                                  className="t-press inline-flex items-center justify-center min-w-[48px] min-h-[48px] rounded-md text-neutral-600 hover:bg-neutral-100"
                                >
                                  <TrashIcon className="w-4 h-4" />
                                </button>
                              </div>
                              <div className="grid grid-cols-3 gap-1.5">
                                {(['cx', 'cy', 'r'] as const).map((k) => (
                                  <label key={`${c.id}-${k}-${c[k]}`} className="block min-w-0 text-[11px] text-neutral-500">
                                    {k === 'r' ? 'Radius' : k === 'cx' ? 'X' : 'Y'}
                                    <input
                                      type="number"
                                      defaultValue={c[k]}
                                      onBlur={(e) => {
                                        const v = parseFloat(e.target.value);
                                        if (isFinite(v) && v !== c[k]) updateGuide(c.id, { [k]: v });
                                      }}
                                      className="mt-0.5 w-full min-w-0 px-1.5 min-h-[48px] border border-neutral-300 rounded-md text-sm"
                                    />
                                  </label>
                                ))}
                              </div>
                            </div>
                          ))}
                          {doc.guides?.lines.map((l, i) => (
                            <div key={l.id} className={`rounded-md border p-2 min-w-0 ${selGuides.includes(l.id) ? 'border-orange-500' : 'border-neutral-200'}`}>
                              <div className="flex items-center justify-between gap-2">
                                <button type="button" onClick={(e) => pickGuide(l.id, e.shiftKey || e.ctrlKey || e.metaKey)} className="text-xs font-medium text-neutral-700 min-h-[48px] min-w-[48px] text-left">
                                  Line {i + 1}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => deleteGuide(l.id)}
                                  aria-label={`Delete line ${i + 1}`}
                                  className="t-press inline-flex items-center justify-center min-w-[48px] min-h-[48px] rounded-md text-neutral-600 hover:bg-neutral-100"
                                >
                                  <TrashIcon className="w-4 h-4" />
                                </button>
                              </div>
                              <div className="grid grid-cols-2 gap-1.5">
                                {(['x1', 'y1', 'x2', 'y2'] as const).map((k) => (
                                  <label key={`${l.id}-${k}-${l[k]}`} className="block min-w-0 text-[11px] text-neutral-500">
                                    {k}
                                    <input
                                      type="number"
                                      defaultValue={l[k]}
                                      onBlur={(e) => {
                                        const v = parseFloat(e.target.value);
                                        if (isFinite(v) && v !== l[k]) updateGuide(l.id, { [k]: v });
                                      }}
                                      className="mt-0.5 w-full min-w-0 px-1.5 min-h-[48px] border border-neutral-300 rounded-md text-sm"
                                    />
                                  </label>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Brand Color */}
                    <div className="space-y-2 pt-3 border-t border-neutral-200 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-neutral-700">Brand Color</span>
                        <span className="text-[11px] font-mono text-neutral-500">{doc.fgColor}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {BRAND_SWATCHES.map((sw) => (
                          <button
                            key={sw.hex}
                            type="button"
                            onClick={() => commitDoc({ ...doc, fgColor: sw.hex })}
                            title={`${sw.label} (${sw.hex})`}
                            aria-label={`${sw.label} (${sw.hex})`}
                            aria-pressed={doc.fgColor.toLowerCase() === sw.hex.toLowerCase()}
                            className={`t-press w-11 h-11 rounded-full border-2 flex items-center justify-center transition-transform ${
                              doc.fgColor.toLowerCase() === sw.hex.toLowerCase()
                                ? 'border-neutral-900 scale-105'
                                : 'border-transparent hover:scale-105'
                            }`}
                          >
                            <span
                              className="w-7 h-7 rounded-full border border-black/15"
                              style={{ backgroundColor: sw.hex }}
                              aria-hidden="true"
                            />
                          </button>
                        ))}
                        <label
                          className="inline-flex items-center gap-1.5 px-2.5 min-h-[44px] rounded-md border border-neutral-200 bg-surface text-xs font-medium text-neutral-700 cursor-pointer hover:bg-neutral-50"
                          title="Custom brand color"
                        >
                          <input
                            type="color"
                            value={doc.fgColor}
                            onChange={(e) => commitDoc({ ...doc, fgColor: e.target.value })}
                            className="w-5 h-5 border-0 bg-transparent cursor-pointer"
                            aria-label="Custom brand color"
                          />
                          <span>Custom</span>
                        </label>
                      </div>
                    </div>

                    {/* Background Trace Image */}
                    <div className="pt-3 border-t border-neutral-200">
                      <Disclosure
                        key={traceOpenKey}
                        defaultOpen={traceDefaultOpen || Boolean(traceImage)}
                        title="Background Trace Image"
                        hint={
                          traceImage
                            ? `${traceImage.name} · ${Math.round(traceImage.opacity * 100)}%`
                            : 'Drop on canvas, upload, or Ctrl+V'
                        }
                      >
                        <div className="space-y-3 pt-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => fileInputRef.current?.click()}
                              className="t-press flex-1 inline-flex items-center justify-center gap-2 px-3 min-h-[44px] rounded-md border border-dashed border-neutral-300 bg-surface text-xs font-medium text-neutral-900 hover:bg-neutral-50"
                            >
                              <ImageIcon className="w-4 h-4 shrink-0" />
                              <span>{traceImage ? 'Replace Image' : 'Upload Image'}</span>
                            </button>
                            {traceImage && (
                              <button
                                type="button"
                                onClick={() => setTraceImage(null)}
                                aria-label="Remove trace image"
                                title="Remove trace image"
                                className="t-press inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-md border border-neutral-200 bg-surface text-red-700 hover:bg-red-50"
                              >
                                <TrashIcon className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                          {!traceImage && (
                            <p className="text-[11px] text-neutral-500">
                              Drop an image directly on the canvas or press <kbd className="font-mono">Ctrl+V</kbd>. 100% local.
                            </p>
                          )}

                          {traceImage && (
                            <div className="space-y-2.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setTraceEdit((v) => !v);
                                  if (!traceEdit) setTraceImage((prev) => (prev ? { ...prev, locked: false } : prev));
                                }}
                                aria-pressed={traceEdit}
                                className={`t-press w-full inline-flex items-center justify-center gap-2 px-3 min-h-[44px] rounded-md border text-xs font-medium ${
                                  traceEdit ? 'border-primary-600 bg-primary-600 text-white' : 'border-neutral-300 bg-surface text-neutral-900 hover:bg-neutral-50'
                                }`}
                              >
                                {traceEdit ? 'Done adjusting' : 'Move & scale on canvas'}
                              </button>
                              <div>
                                <label htmlFor="trace-opacity" className="block text-xs font-medium text-neutral-700">
                                  Opacity: {Math.round(traceImage.opacity * 100)}%
                                </label>
                                <input
                                  id="trace-opacity"
                                  type="range"
                                  min={0}
                                  max={100}
                                  value={Math.round(traceImage.opacity * 100)}
                                  onChange={(e) =>
                                    setTraceImage((prev) =>
                                      prev ? { ...prev, opacity: Number(e.target.value) / 100 } : null
                                    )
                                  }
                                  className="w-full min-w-0 min-h-[44px]"
                                />
                              </div>
                              <div>
                                <label htmlFor="trace-scale" className="block text-xs font-medium text-neutral-700">
                                  Scale: {Math.round(traceImage.scale * 100)}%
                                </label>
                                <input
                                  id="trace-scale"
                                  type="range"
                                  min={20}
                                  max={250}
                                  value={Math.round(traceImage.scale * 100)}
                                  onChange={(e) =>
                                    setTraceImage((prev) =>
                                      prev ? { ...prev, scale: Number(e.target.value) / 100 } : null
                                    )
                                  }
                                  className="w-full min-w-0 min-h-[44px]"
                                />
                              </div>
                              <div>
                                <label htmlFor="trace-rotation" className="block text-xs font-medium text-neutral-700">
                                  Rotation: {Math.round(traceImage.rotation)}°
                                </label>
                                <input
                                  id="trace-rotation"
                                  type="range"
                                  min={-180}
                                  max={180}
                                  step={5}
                                  value={Math.round(traceImage.rotation)}
                                  onChange={(e) =>
                                    setTraceImage((prev) =>
                                      prev ? { ...prev, rotation: Number(e.target.value) } : null
                                    )
                                  }
                                  className="w-full min-w-0 min-h-[44px]"
                                />
                              </div>
                              <label className="inline-flex items-center gap-2.5 min-h-[44px] text-xs font-medium text-neutral-700 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={traceImage.locked}
                                  onChange={(e) =>
                                    setTraceImage((prev) =>
                                      prev ? { ...prev, locked: e.target.checked } : null
                                    )
                                  }
                                  className="w-4 h-4 accent-neutral-900"
                                />
                                <span>Lock trace position</span>
                              </label>
                            </div>
                          )}
                        </div>
                      </Disclosure>
                    </div>

                    {/* Clear Canvas */}
                    <div className="pt-3 border-t border-neutral-200 flex items-center justify-between gap-2">
                      <span className="text-[11px] text-neutral-500">
                        {doc.shapes.length} {doc.shapes.length === 1 ? 'layer' : 'layers'} · {compiled.polygonCount} contours
                      </span>
                      <button
                        type="button"
                        onClick={handleClearCanvas}
                        disabled={doc.shapes.length === 0}
                        className="t-press inline-flex items-center gap-1.5 px-3 min-h-[44px] rounded-md border border-neutral-200 bg-surface text-xs font-medium text-neutral-600 hover:text-red-700 hover:bg-red-50 hover:border-red-200 disabled:opacity-40 disabled:pointer-events-none transition-colors"
                      >
                        <TrashIcon className="w-3.5 h-3.5" />
                        <span>Clear canvas</span>
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}

            {/* TAB 2: LAYERS */}
            {inspectorTab === 'layers' && (
              <div className="t-panel-reveal space-y-3 min-w-0">
                <div className="flex items-start justify-between gap-2 min-w-0">
                  <div className="min-w-0">
                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-800">
                      <LayersIcon className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
                      <span>Layers (top &rarr; bottom)</span>
                    </div>
                    <p className="text-[11px] text-neutral-500 mt-0.5">
                      Cut &amp; Intersect only affect layers below.
                    </p>
                  </div>
                  <span className="text-[11px] text-neutral-500 shrink-0">
                    {compiled.polygonCount} contours
                  </span>
                </div>

                {(selectedShapes.length >= 2 || hasSelectedGroup) && (
                  <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-md bg-neutral-100/90 border border-neutral-200 min-w-0">
                    <span className="text-xs font-medium text-neutral-700">
                      {selectedShapes.length} selected
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {selectedShapes.length >= 2 && (
                        <button
                          type="button"
                          onClick={groupSelected}
                          title="Group selected layers (Ctrl+G)"
                          className="t-press px-2.5 min-h-[44px] rounded-sm bg-neutral-900 hover:bg-neutral-800 text-neutral-50 text-xs font-medium transition-colors"
                        >
                          Group (Ctrl+G)
                        </button>
                      )}
                      {hasSelectedGroup && (
                        <button
                          type="button"
                          onClick={ungroupSelected}
                          title="Ungroup selected layers (Ctrl+Shift+G)"
                          className="t-press px-2.5 min-h-[44px] rounded-sm border border-neutral-300 bg-surface hover:bg-neutral-50 text-neutral-800 text-xs font-medium transition-colors"
                        >
                          Ungroup
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {(guideCount(doc.guides) > 0 || (doc.fills?.length ?? 0) > 0) && (
                  <div className="flex flex-wrap items-center justify-between gap-2 min-w-0" role="group" aria-label="Construction layers">
                    <span className="inline-flex flex-wrap items-center gap-1.5 text-[11px] text-neutral-600 min-w-0">
                      <GuideCircleIcon className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
                      <span>{guideCount(doc.guides)} guides · {doc.fills?.length ?? 0} fills in the list</span>
                    </span>
                    <div className="flex items-center gap-1">
                      {selGuides.length + selFills.length > 0 && (
                        <button
                          type="button"
                          onClick={deleteSelection}
                          className="t-press inline-flex items-center gap-1.5 px-3 min-h-[48px] rounded-md border border-neutral-300 bg-surface text-xs font-medium text-neutral-800 hover:bg-neutral-50"
                        >
                          <TrashIcon className="w-4 h-4" />
                          Delete {selectionCount} selected
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setShowGuides((v) => !v)}
                        aria-pressed={showGuides}
                        aria-label={showGuides ? 'Hide guides' : 'Show guides'}
                        title={showGuides ? 'Hide guides' : 'Show guides'}
                        className="t-press shrink-0 inline-flex items-center justify-center min-w-[48px] min-h-[48px] rounded-md text-neutral-600 hover:bg-neutral-100"
                      >
                        {showGuides ? <EyeIcon className="w-4 h-4" /> : <EyeOffIcon className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                )}

                {layerEntries.length === 0 && guideCount(doc.guides) === 0 && (doc.fills?.length ?? 0) === 0 ? (
                  <p className="text-xs text-neutral-500 py-4 text-center">
                    No shapes yet. Pick a tool below the canvas to draw on the grid.
                  </p>
                ) : (
                  <ul className="space-y-1.5" aria-label="Logo layers from top to bottom">
                    {layerEntries.map((entry) => {
                      const lo = entry.type === 'group' ? entry.minIndex : entry.index;
                      const hi = entry.type === 'group' ? entry.maxIndex : entry.index;
                      // guides and fills sit right above the entry that contains the layer they are stacked on
                      const aboveHere = stackItemsAt((sl) => sl >= lo && sl <= hi);
                      const node = ((): ReactNode => {
                      if (entry.type === 'group') {
                        const isCollapsed = Boolean(collapsedGroups[entry.groupId]);
                        const groupShapeIds = entry.items.map((it) => it.shape.id);
                        const allGroupSelected =
                          groupShapeIds.length > 0 && groupShapeIds.every((id) => selectedSet.has(id));
                        const allGroupHidden = entry.items.every((it) => it.shape.visible === false);
                        const isGroupTop = entry.maxIndex === doc.shapes.length - 1;
                        const isGroupBottom = entry.minIndex === 0;

                        return (
                          <li
                            key={`grp-${entry.groupId}`}
                            {...rowDnd(groupShapeIds)}
                            className={`rounded-md border overflow-hidden transition-colors ${
                              allGroupSelected
                                ? 'border-neutral-900 bg-neutral-50'
                                : 'border-neutral-200 bg-surface'
                            }${dropClass(groupShapeIds)}`}
                          >
                            <div
                              className={`flex items-center gap-0.5 px-1 py-1 min-h-[44px] bg-neutral-50/90 ${
                                !isCollapsed ? 'border-b border-neutral-200' : ''
                              } ${allGroupHidden ? 'opacity-55' : ''}`}
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  setCollapsedGroups((prev) => ({
                                    ...prev,
                                    [entry.groupId]: !prev[entry.groupId],
                                  }))
                                }
                                aria-expanded={!isCollapsed}
                                aria-label={isCollapsed ? `Expand ${entry.groupName}` : `Collapse ${entry.groupName}`}
                                className="t-press inline-flex items-center justify-center min-w-[32px] min-h-[36px] rounded-sm text-neutral-600 hover:text-neutral-900 hover:bg-neutral-200/70"
                              >
                                <ChevronRightIcon
                                  className={`w-3.5 h-3.5 transition-transform ${isCollapsed ? '' : 'rotate-90'}`}
                                />
                              </button>

                              <button
                                type="button"
                                onClick={(e) => {
                                  setTool('select');
                                  applySelection(groupShapeIds, e.shiftKey);
                                }}
                                className="flex-1 min-w-0 text-left px-1 min-h-[36px] text-xs font-semibold text-neutral-900 truncate"
                              >
                                <span className={allGroupHidden ? 'line-through text-neutral-500' : ''}>
                                  {entry.groupName} ({entry.items.length})
                                </span>
                              </button>

                              <button
                                type="button"
                                onClick={() => moveGroupBlock(entry.minIndex, entry.maxIndex, 1)}
                                disabled={isGroupTop}
                                title="Bring group forward"
                                aria-label={`Move ${entry.groupName} up`}
                                className="t-press inline-flex items-center justify-center min-w-[32px] min-h-[36px] rounded-sm text-neutral-600 hover:text-neutral-900 hover:bg-neutral-200/70 disabled:opacity-30 disabled:pointer-events-none"
                              >
                                <ArrowUpIcon className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => moveGroupBlock(entry.minIndex, entry.maxIndex, -1)}
                                disabled={isGroupBottom}
                                title="Send group backward"
                                aria-label={`Move ${entry.groupName} down`}
                                className="t-press inline-flex items-center justify-center min-w-[32px] min-h-[36px] rounded-sm text-neutral-600 hover:text-neutral-900 hover:bg-neutral-200/70 disabled:opacity-30 disabled:pointer-events-none"
                              >
                                <ArrowDownIcon className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => toggleGroupVisibility(entry.groupId)}
                                title={allGroupHidden ? 'Show group' : 'Hide group'}
                                aria-label={allGroupHidden ? `Show ${entry.groupName}` : `Hide ${entry.groupName}`}
                                aria-pressed={allGroupHidden}
                                className={`t-press inline-flex items-center justify-center min-w-[32px] min-h-[36px] rounded-sm transition-colors ${
                                  allGroupHidden
                                    ? 'text-neutral-400 hover:text-neutral-800 hover:bg-neutral-200/70'
                                    : 'text-neutral-600 hover:text-neutral-900 hover:bg-neutral-200/70'
                                }`}
                              >
                                {allGroupHidden ? <EyeOffIcon className="w-3.5 h-3.5" /> : <EyeIcon className="w-3.5 h-3.5" />}
                              </button>
                              <button
                                type="button"
                                onClick={() => ungroupById(entry.groupId)}
                                title="Ungroup layers"
                                className="t-press px-2 min-h-[32px] rounded-pill border border-neutral-300 bg-surface hover:bg-neutral-100 text-[11px] font-medium text-neutral-700"
                              >
                                Ungroup
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteGroup(entry.groupId)}
                                title="Delete group"
                                aria-label={`Delete ${entry.groupName}`}
                                className="t-press inline-flex items-center justify-center min-w-[32px] min-h-[36px] rounded-sm text-neutral-500 hover:text-red-700 hover:bg-red-50"
                              >
                                <TrashIcon className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            {!isCollapsed && (
                              <ul className="pl-3 pr-1.5 py-1.5 space-y-1 bg-surface" aria-label={`${entry.groupName} layers`}>
                                {entry.items.map(({ shape, index }) => {
                                  const active = selectedSet.has(shape.id);
                                  const isHidden = shape.visible === false;
                                  const opBadgeClass =
                                    shape.op === 'cut'
                                      ? 'bg-primary-100 text-primary-800 border-primary-200'
                                      : shape.op === 'intersect'
                                        ? 'bg-[#0f766e]/15 text-[#0f766e] border-[#0f766e]/30'
                                        : 'bg-neutral-200/80 text-neutral-800 border-neutral-300/70';

                                  return (
                                    <li
                                      key={shape.id}
                                      className={`flex items-center gap-1 px-1.5 py-1 min-h-[40px] rounded-md border transition-colors ${
                                        active
                                          ? 'border-neutral-900 bg-neutral-100'
                                          : 'border-neutral-200/80 bg-surface hover:bg-neutral-50'
                                      } ${isHidden ? 'opacity-55' : ''}`}
                                    >
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          setTool('select');
                                          applySelection([shape.id], e.shiftKey);
                                          setOpMode(shape.op);
                                        }}
                                        className="flex-1 min-w-0 text-left px-1 min-h-[36px] text-xs font-medium text-neutral-800 truncate"
                                      >
                                        <span className="text-neutral-400 mr-1">{index + 1}.</span>
                                        <span className={isHidden ? 'line-through text-neutral-500' : ''}>
                                          {shape.name?.trim() || KIND_LABELS[shape.kind]}
                                        </span>
                                        {shape.symmetry && shape.symmetry !== 'none' && (
                                          <span className="ml-1 text-[10px] font-mono text-primary-700">
                                            {shape.symmetry === 'quad' ? '4×' : shape.symmetry === 'vertical' ? 'X' : 'Y'}
                                          </span>
                                        )}
                                      </button>

                                      <button
                                        type="button"
                                        onClick={() => cycleLayerOp(shape.id)}
                                        title="Cycle boolean mode (Add → Cut → Intersect)"
                                        aria-label={`Boolean mode ${OP_SHORT_LABEL[shape.op]}, click to cycle`}
                                        className={`t-press px-2 min-h-[32px] min-w-[40px] rounded-sm border text-[11px] font-medium transition-colors ${opBadgeClass}`}
                                      >
                                        {OP_SHORT_LABEL[shape.op]}
                                      </button>

                                      <button
                                        type="button"
                                        onClick={() => toggleLayerVisibility(shape.id)}
                                        title={isHidden ? 'Show layer' : 'Hide layer'}
                                        aria-label={isHidden ? `Show ${KIND_LABELS[shape.kind]}` : `Hide ${KIND_LABELS[shape.kind]}`}
                                        aria-pressed={isHidden}
                                        className={`t-press inline-flex items-center justify-center min-w-[32px] min-h-[36px] rounded-sm transition-colors ${
                                          isHidden
                                            ? 'text-neutral-400 hover:text-neutral-800 hover:bg-neutral-200/70'
                                            : 'text-neutral-600 hover:text-neutral-900 hover:bg-neutral-200/70'
                                        }`}
                                      >
                                        {isHidden ? <EyeOffIcon className="w-3.5 h-3.5" /> : <EyeIcon className="w-3.5 h-3.5" />}
                                      </button>

                                      <button
                                        type="button"
                                        onClick={() => deleteShape(shape.id)}
                                        title="Delete layer"
                                        aria-label={`Delete ${KIND_LABELS[shape.kind]}`}
                                        className="t-press inline-flex items-center justify-center min-w-[32px] min-h-[36px] rounded-sm text-neutral-500 hover:text-red-700 hover:bg-red-50"
                                      >
                                        <TrashIcon className="w-3.5 h-3.5" />
                                      </button>
                                    </li>
                                  );
                                })}
                              </ul>
                            )}
                          </li>
                        );
                      }

                      const { shape, index } = entry;
                      const active = selectedSet.has(shape.id);
                      const isHidden = shape.visible === false;
                      const isTop = index === doc.shapes.length - 1;
                      const isBottom = index === 0;
                      const opBadgeClass =
                        shape.op === 'cut'
                          ? 'bg-primary-100 text-primary-800 border-primary-200'
                          : shape.op === 'intersect'
                            ? 'bg-[#0f766e]/15 text-[#0f766e] border-[#0f766e]/30'
                            : 'bg-neutral-200/80 text-neutral-800 border-neutral-300/70';

                      return (
                        <li
                          key={shape.id}
                          {...rowDnd([shape.id])}
                          className={`flex items-center gap-1 px-1.5 py-1 min-h-[44px] rounded-md border transition-colors ${
                            active
                              ? 'border-neutral-900 bg-neutral-100'
                              : 'border-neutral-200 bg-surface hover:bg-neutral-50'
                          } ${isHidden ? 'opacity-55' : ''}${dropClass([shape.id])}`}
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              setTool('select');
                              applySelection(expandGroupIds(shape.id, e.altKey), e.shiftKey);
                              setOpMode(shape.op);
                            }}
                            className="flex-1 min-w-0 text-left px-1 min-h-[36px] text-xs font-medium text-neutral-800 truncate"
                          >
                            <span className="text-neutral-400 mr-1">{index + 1}.</span>
                            <span className={isHidden ? 'line-through text-neutral-500' : ''}>
                              {shape.name?.trim() || KIND_LABELS[shape.kind]}
                            </span>
                            {shape.symmetry && shape.symmetry !== 'none' && (
                              <span className="ml-1 text-[10px] font-mono text-primary-700">
                                {shape.symmetry === 'quad' ? '4×' : shape.symmetry === 'vertical' ? 'X' : 'Y'}
                              </span>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => cycleLayerOp(shape.id)}
                            title="Cycle boolean mode (Add → Cut → Intersect)"
                            aria-label={`Boolean mode ${OP_SHORT_LABEL[shape.op]}, click to cycle`}
                            className={`t-press px-2 min-h-[34px] min-w-[40px] rounded-sm border text-[11px] font-medium transition-colors ${opBadgeClass}`}
                          >
                            {OP_SHORT_LABEL[shape.op]}
                          </button>

                          <button
                            type="button"
                            onClick={() => moveLayer(index, 1)}
                            disabled={isTop && stackItemsAtSlot(doc, index).length === 0}
                            title="Bring forward (affect more layers below)"
                            aria-label={`Move ${KIND_LABELS[shape.kind]} up`}
                            className="t-press inline-flex items-center justify-center min-w-[32px] min-h-[36px] rounded-sm text-neutral-600 hover:text-neutral-900 hover:bg-neutral-200/70 disabled:opacity-30 disabled:pointer-events-none"
                          >
                            <ArrowUpIcon className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveLayer(index, -1)}
                            disabled={isBottom && stackItemsAtSlot(doc, -1).length === 0}
                            title="Send backward"
                            aria-label={`Move ${KIND_LABELS[shape.kind]} down`}
                            className="t-press inline-flex items-center justify-center min-w-[32px] min-h-[36px] rounded-sm text-neutral-600 hover:text-neutral-900 hover:bg-neutral-200/70 disabled:opacity-30 disabled:pointer-events-none"
                          >
                            <ArrowDownIcon className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => toggleLayerVisibility(shape.id)}
                            title={isHidden ? 'Show layer' : 'Hide layer'}
                            aria-label={isHidden ? `Show ${KIND_LABELS[shape.kind]}` : `Hide ${KIND_LABELS[shape.kind]}`}
                            aria-pressed={isHidden}
                            className={`t-press inline-flex items-center justify-center min-w-[32px] min-h-[36px] rounded-sm transition-colors ${
                              isHidden
                                ? 'text-neutral-400 hover:text-neutral-800 hover:bg-neutral-200/70'
                                : 'text-neutral-600 hover:text-neutral-900 hover:bg-neutral-200/70'
                            }`}
                          >
                            {isHidden ? <EyeOffIcon className="w-3.5 h-3.5" /> : <EyeIcon className="w-3.5 h-3.5" />}
                          </button>

                          <button
                            type="button"
                            onClick={() => deleteShape(shape.id)}
                            title="Delete layer"
                            aria-label={`Delete ${KIND_LABELS[shape.kind]}`}
                            className="t-press inline-flex items-center justify-center min-w-[32px] min-h-[36px] rounded-sm text-neutral-500 hover:text-red-700 hover:bg-red-50"
                          >
                            <TrashIcon className="w-3.5 h-3.5" />
                          </button>
                        </li>
                      );
                      })();
                      return (
                        <Fragment key={entry.type === 'group' ? `g-${entry.groupId}` : `s-${entry.shape.id}`}>
                          {aboveHere}
                          {node}
                        </Fragment>
                      );
                    })}
                    {stackItemsAt((sl) => sl < 0 || doc.shapes.length === 0)}
                  </ul>
                )}
              </div>
            )}

            {/* TAB 3: PREVIEW (5 Live Stress Tests + Clean SVG & Favicon Export) */}
            {inspectorTab === 'preview' && (
              <div className="t-panel-reveal space-y-5 min-w-0">
                {/* 1. Silhouette Test */}
                <div className="space-y-2">
                  <span className="block text-xs font-medium text-neutral-600">1. Silhouette Test (B&amp;W)</span>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="aspect-square rounded-md border border-neutral-200 bg-white p-4 flex items-center justify-center">
                      <svg viewBox="0 0 1000 1000" className="w-full h-full max-w-[88px] max-h-[88px]" aria-label="Black on white silhouette">
                        {compiled.pathD && <path d={compiled.pathD} fill="#000000" fillRule="evenodd" />}
                      </svg>
                    </div>
                    <div className="aspect-square rounded-md border border-neutral-800 bg-neutral-900 p-4 flex items-center justify-center">
                      <svg viewBox="0 0 1000 1000" className="w-full h-full max-w-[88px] max-h-[88px]" aria-label="White on ink silhouette">
                        {compiled.pathD && <path d={compiled.pathD} fill="#ffffff" fillRule="evenodd" />}
                      </svg>
                    </div>
                  </div>
                </div>

                {/* 2. Favicon Test */}
                <div className="space-y-2">
                  <span className="block text-xs font-medium text-neutral-600">2. Favicon Test (16px &amp; 32px)</span>
                  <div className="flex flex-wrap items-center gap-3 p-3 rounded-md bg-neutral-100 border border-neutral-200">
                    <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-t-md bg-surface border border-neutral-200 shadow-elevation-1 min-w-0 max-w-full">
                      <svg viewBox="0 0 1000 1000" width={16} height={16} className="w-4 h-4 shrink-0" aria-hidden="true">
                        {compiled.pathD && <path d={compiled.pathD} fill={doc.fgColor} fillRule="evenodd" />}
                      </svg>
                      <span className="text-xs font-medium text-neutral-800 truncate max-w-[120px]">
                        {wordmarkText || doc.name}
                      </span>
                    </div>
                    <div className="inline-flex items-center gap-2 ml-auto">
                      <span className="inline-flex items-center justify-center w-8 h-8 rounded-sm bg-surface border border-neutral-200">
                        <svg viewBox="0 0 1000 1000" width={32} height={32} className="w-7 h-7" aria-hidden="true">
                          {compiled.pathD && <path d={compiled.pathD} fill={doc.fgColor} fillRule="evenodd" />}
                        </svg>
                      </span>
                      <span className="text-xs text-neutral-500">32px</span>
                    </div>
                  </div>
                </div>

                {/* 3. App Icon (28% Squircle) */}
                <div className="space-y-2">
                  <span className="block text-xs font-medium text-neutral-600">3. App Icon (28% Squircle)</span>
                  <div className="flex items-center gap-4">
                    <div className="flex items-center gap-2.5">
                      <div
                        className="w-14 h-14 rounded-squircle shadow-elevation-2 p-2.5 flex items-center justify-center shrink-0"
                        style={{ backgroundColor: doc.fgColor }}
                      >
                        <svg viewBox="0 0 1000 1000" className="w-full h-full" aria-label="Brand color squircle app icon">
                          {compiled.pathD && <path d={compiled.pathD} fill={brandIconFg} fillRule="evenodd" />}
                        </svg>
                      </div>
                      <span className="text-xs text-neutral-500">Brand</span>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <div className="w-14 h-14 rounded-squircle bg-neutral-900 shadow-elevation-2 p-2.5 flex items-center justify-center shrink-0">
                        <svg viewBox="0 0 1000 1000" className="w-full h-full" aria-label="Dark ink squircle app icon">
                          {compiled.pathD && <path d={compiled.pathD} fill="#ffffff" fillRule="evenodd" />}
                        </svg>
                      </div>
                      <span className="text-xs text-neutral-500">Dark Ink</span>
                    </div>
                  </div>
                </div>

                {/* 4. Wordmark Lockup */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-neutral-600">4. Wordmark Lockup</span>
                    <button
                      type="button"
                      disabled={!previewFontFamily}
                      onClick={() => setUseFontGenFont((v) => !v)}
                      className={`t-press px-2.5 min-h-[44px] rounded-sm border text-xs font-medium transition-colors disabled:opacity-45 shrink-0 ${
                        useFontGenFont && previewFontFamily
                          ? 'bg-neutral-900 text-neutral-50 border-neutral-900'
                          : 'bg-surface-subtle text-neutral-700 border-neutral-200 hover:bg-neutral-100'
                      }`}
                    >
                      {useFontGenFont && previewFontFamily ? 'FontGen Font' : 'Editorial Sans'}
                    </button>
                  </div>
                  <div className="p-3.5 rounded-md border border-neutral-200 bg-surface-subtle flex items-center gap-3 overflow-hidden">
                    <svg viewBox="0 0 1000 1000" className="w-9 h-9 shrink-0" aria-hidden="true">
                      {compiled.pathD && <path d={compiled.pathD} fill={doc.fgColor} fillRule="evenodd" />}
                    </svg>
                    <span
                      className="text-xl font-bold text-neutral-900 tracking-tight truncate"
                      style={{
                        fontFamily:
                          useFontGenFont && previewFontFamily ? `'${previewFontFamily}', var(--font-base)` : 'var(--font-base)',
                      }}
                    >
                      {wordmarkText || doc.name}
                    </span>
                  </div>
                </div>

                {/* 5. Reduction & Health Checks */}
                <div className="space-y-2 pt-3 border-t border-neutral-200">
                  <span className="block text-xs font-medium text-neutral-600">5. Reduction &amp; Health Checks</span>
                  <ul className="space-y-2">
                    {compiled.checks.map((chk) => (
                      <li key={chk.label} className="flex items-start gap-2.5 text-xs">
                        {chk.passed ? (
                          <span className="mt-0.5 text-emerald-700 shrink-0" aria-hidden="true">
                            <CheckIcon className="w-4 h-4" />
                          </span>
                        ) : (
                          <span className="mt-0.5 text-amber-600 shrink-0" aria-hidden="true">
                            <AlertIcon className="w-4 h-4" />
                          </span>
                        )}
                        <div className="min-w-0">
                          <span className="font-medium text-neutral-900">{chk.label}</span>
                          <span className="block text-neutral-500">{chk.detail}</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Clean SVG & Favicon Export */}
                <div className="space-y-3 pt-4 border-t border-neutral-200 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                    <h2 className="text-sm font-bold text-neutral-900 leading-tight tracking-tight">
                      Clean SVG Export
                    </h2>
                    <div
                      className="inline-flex items-center p-0.5 rounded-md bg-neutral-100 border border-neutral-200 gap-0.5"
                      role="group"
                      aria-label="Export color variant"
                    >
                      {(
                        [
                          { id: 'brand', label: 'Brand' },
                          { id: 'black', label: 'Black' },
                          { id: 'white', label: 'White' },
                        ] as const
                      ).map((v) => (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => setExportVariant(v.id)}
                          aria-pressed={exportVariant === v.id}
                          className={`t-press px-2 min-h-[44px] rounded-sm text-xs font-medium transition-colors ${
                            exportVariant === v.id
                              ? 'bg-neutral-900 text-neutral-50'
                              : 'text-neutral-600 hover:text-neutral-900'
                          }`}
                        >
                          {v.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={!compiled.pathD}
                    onClick={handleCopySvg}
                    className="t-press w-full min-h-[44px] px-4 rounded-md bg-primary-600 hover:bg-primary-700 text-white text-sm font-medium inline-flex items-center justify-center gap-2 shadow-elevation-1 disabled:opacity-45 disabled:pointer-events-none"
                  >
                    {copiedSvg ? (
                      <>
                        <CheckIcon className="w-4 h-4 t-success-check" />
                        <span>Copied SVG!</span>
                      </>
                    ) : (
                      <>
                        <CopyIcon className="w-4 h-4" />
                        <span>Copy Clean SVG</span>
                      </>
                    )}
                  </button>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={!compiled.pathD}
                      onClick={handleDownloadSvg}
                      className="t-press min-h-[44px] px-3 rounded-md border border-neutral-300 bg-surface hover:bg-neutral-50 text-xs font-medium text-neutral-900 inline-flex items-center justify-center gap-1.5 disabled:opacity-45 disabled:pointer-events-none"
                    >
                      <DownloadIcon className="w-4 h-4 shrink-0" />
                      <span>Download .svg</span>
                    </button>
                    <button
                      type="button"
                      disabled={!compiled.pathD}
                      onClick={handleCopyFavicon}
                      className="t-press min-h-[44px] px-3 rounded-md border border-neutral-300 bg-surface hover:bg-neutral-50 text-xs font-medium text-neutral-900 inline-flex items-center justify-center gap-1.5 disabled:opacity-45 disabled:pointer-events-none"
                    >
                      {copiedFavicon ? (
                        <>
                          <CheckIcon className="w-4 h-4 text-emerald-700 t-success-check shrink-0" />
                          <span>Copied!</span>
                        </>
                      ) : (
                        <>
                          <CopyIcon className="w-4 h-4 shrink-0" />
                          <span>Favicon &lt;link&gt;</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </aside>
      </div>
    </div>
  );
}
