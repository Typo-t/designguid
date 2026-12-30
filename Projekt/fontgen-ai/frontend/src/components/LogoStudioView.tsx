import {
  ChangeEvent,
  DragEvent,
  PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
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
  getGridPoints,
  snapToGrid,
} from '../lib/logoEngine';
import { SavedLogo, saveLogoToLibrary } from '../lib/brandStore';
import { Disclosure } from './Disclosure';
import {
  AlertIcon,
  ArrowDownIcon,
  ArrowLeftIcon,
  ArrowUpIcon,
  BrandKitIcon,
  CheckIcon,
  CircleIcon,
  CopyIcon,
  DownloadIcon,
  EyeIcon,
  EyeOffIcon,
  GridIcon,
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

type ToolId = 'select' | LogoShapeKind;
type ResizeHandle = 'nw' | 'ne' | 'se' | 'sw';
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

type DragInteraction =
  | {
      type: 'move-shape';
      shapeId: string;
      startSvgX: number;
      startSvgY: number;
      originShape: LogoShape;
      snapshotDoc: LogoDoc;
      moved: boolean;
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
      type: 'move-trace';
      startSvgX: number;
      startSvgY: number;
      originX: number;
      originY: number;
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

function cloneDoc(doc: LogoDoc): LogoDoc {
  return {
    ...doc,
    shapes: doc.shapes.map((s) => ({
      ...s,
      ...(s.points ? { points: s.points.map(([px, py]): [number, number] => [px, py]) } : {}),
    })),
  };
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
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [showSafeZone, setShowSafeZone] = useState(true);

  const [traceImage, setTraceImage] = useState<LogoTraceImage | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  const [hoverSnap, setHoverSnap] = useState<[number, number] | null>(null);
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
      setSelectedId(null);
      setHoveredId(null);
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

  const compiled = useMemo(() => compileLogo(doc), [doc]);

  const selectedShape = useMemo(
    () => (selectedId ? doc.shapes.find((s) => s.id === selectedId) ?? null : null),
    [doc.shapes, selectedId]
  );

  // History helpers
  const commitDoc = useCallback((next: LogoDoc) => {
    setHistory((h) => ({
      past: [...h.past.slice(-(MAX_HISTORY - 1)), h.present],
      present: next,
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
      setSelectedId(newShape.id);
      setDraftLine([]);
    },
    [commitDoc, doc, opMode]
  );

  const deleteShape = useCallback(
    (id: string) => {
      commitDoc({ ...doc, shapes: doc.shapes.filter((s) => s.id !== id) });
      setSelectedId((prev) => (prev === id ? null : prev));
    },
    [commitDoc, doc]
  );

  const moveLayer = useCallback(
    (index: number, delta: 1 | -1) => {
      const targetIndex = index + delta;
      if (targetIndex < 0 || targetIndex >= doc.shapes.length) return;
      const nextShapes = [...doc.shapes];
      const [moved] = nextShapes.splice(index, 1);
      nextShapes.splice(targetIndex, 0, moved);
      commitDoc({ ...doc, shapes: nextShapes });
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

  const copiedShapeRef = useRef<LogoShape | null>(null);
  const pasteCountRef = useRef(0);

  const duplicateSelected = useCallback(() => {
    if (!selectedShape) return;
    const step = VIEWBOX_SIZE / Math.max(2, doc.gridSteps);
    const offset = round1(Math.min(step, 48));
    const copy: LogoShape = {
      ...selectedShape,
      id: makeShapeId(selectedShape.kind),
      x: clamp(round1(selectedShape.x + offset), 40, VIEWBOX_SIZE - 40),
      y: clamp(round1(selectedShape.y + offset), 40, VIEWBOX_SIZE - 40),
      ...(selectedShape.points
        ? {
            points: selectedShape.points.map(([px, py]): [number, number] => [
              clamp(round1(px + offset), 0, VIEWBOX_SIZE),
              clamp(round1(py + offset), 0, VIEWBOX_SIZE),
            ]),
          }
        : {}),
    };
    commitDoc({ ...doc, shapes: [...doc.shapes, copy] });
    setSelectedId(copy.id);
  }, [commitDoc, doc, selectedShape]);

  const copySelected = useCallback(() => {
    if (!selectedShape) return;
    copiedShapeRef.current = {
      ...selectedShape,
      ...(selectedShape.points
        ? { points: selectedShape.points.map(([px, py]): [number, number] => [px, py]) }
        : {}),
    };
    pasteCountRef.current = 0;
  }, [selectedShape]);

  const pasteCopiedShape = useCallback(() => {
    const src = copiedShapeRef.current;
    if (!src) return false;
    pasteCountRef.current += 1;
    const step = VIEWBOX_SIZE / Math.max(2, doc.gridSteps);
    const offset = round1(Math.min(step, 48) * pasteCountRef.current);
    const copy: LogoShape = {
      ...src,
      id: makeShapeId(src.kind),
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
    commitDoc({ ...doc, shapes: [...doc.shapes, copy] });
    setSelectedId(copy.id);
    return true;
  }, [commitDoc, doc]);

  // Tool & Operation switching
  const selectTool = useCallback((next: ToolId) => {
    setTool(next);
    setDrawDraft(null);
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
        if (draftLine.length > 0) {
          setDraftLine([]);
          return;
        }
        if (drawDraft) {
          setDrawDraft(null);
          return;
        }
        setSelectedId(null);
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
      if (mod && key === 'c' && selectedShape) {
        const selText = window.getSelection?.()?.toString();
        if (!selText) {
          e.preventDefault();
          copySelected();
          return;
        }
      }
      if (mod && key === 'd' && selectedShape) {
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
      }
      if (e.key === 'Enter' && tool === 'line' && draftLine.length >= 2) {
        e.preventDefault();
        finishDraftLine(draftLine);
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) {
        e.preventDefault();
        deleteShape(selectedId);
      }
    };

    const onPaste = (e: ClipboardEvent) => {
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
      if (!isEditing && copiedShapeRef.current) {
        e.preventDefault();
        pasteCopiedShape();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('paste', onPaste);
    };
  }, [compiled.pathD, copySelected, deleteShape, draftLine, drawDraft, duplicateSelected, finishDraftLine, handleSaveToLibrary, loadTraceFile, pasteCopiedShape, redo, selectTool, selectedId, selectedShape, tool, undo]);

  // Pointer coordinate mapping
  const clientToSvg = useCallback((clientX: number, clientY: number): [number, number] => {
    const svg = svgRef.current;
    if (!svg) return [CENTER, CENTER];
    const rect = svg.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return [CENTER, CENTER];
    const x = clamp(((clientX - rect.left) / rect.width) * VIEWBOX_SIZE, 0, VIEWBOX_SIZE);
    const y = clamp(((clientY - rect.top) / rect.height) * VIEWBOX_SIZE, 0, VIEWBOX_SIZE);
    return [x, y];
  }, []);

  const handleOpMode = (nextOp: LogoOperation) => {
    setOpMode(nextOp);
    if (selectedShape && selectedShape.op !== nextOp) {
      commitDoc({
        ...doc,
        shapes: doc.shapes.map((s) => (s.id === selectedShape.id ? { ...s, op: nextOp } : s)),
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
    setSelectedId(null);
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
    setSelectedId(null);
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

  // Canvas pointer handlers
  const handleCanvasPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    const [rawX, rawY] = clientToSvg(e.clientX, e.clientY);
    const [sx, sy] = e.altKey ? [round1(rawX), round1(rawY)] : snapToGrid(rawX, rawY, doc.grid, doc.gridSteps);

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

    // tool === 'select' clicked empty canvas background
    setSelectedId(null);
    if (traceImage && !traceImage.locked) {
      e.currentTarget.setPointerCapture(e.pointerId);
      dragRef.current = {
        type: 'move-trace',
        startSvgX: rawX,
        startSvgY: rawY,
        originX: traceImage.x,
        originY: traceImage.y,
      };
    }
  };

  const handleShapePointerDown = (e: ReactPointerEvent<SVGElement>, shape: LogoShape) => {
    if (tool !== 'select' || e.button !== 0) return;
    e.stopPropagation();
    svgRef.current?.setPointerCapture(e.pointerId);
    const [rawX, rawY] = clientToSvg(e.clientX, e.clientY);
    setSelectedId(shape.id);
    setOpMode(shape.op);
    dragRef.current = {
      type: 'move-shape',
      shapeId: shape.id,
      startSvgX: rawX,
      startSvgY: rawY,
      originShape: {
        ...shape,
        ...(shape.points ? { points: shape.points.map(([px, py]): [number, number] => [px, py]) } : {}),
      },
      snapshotDoc: cloneDoc(doc),
      moved: false,
    };
  };

  const handleResizePointerDown = (
    e: ReactPointerEvent<SVGRectElement>,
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
    const [rawX, rawY] = clientToSvg(e.clientX, e.clientY);
    const snapped = e.altKey ? ([round1(rawX), round1(rawY)] as [number, number]) : snapToGrid(rawX, rawY, doc.grid, doc.gridSteps);

    if (tool !== 'select') {
      setHoverSnap(snapped);
    } else if (hoverSnap) {
      setHoverSnap(null);
    }

    if (drawDraft) {
      setDrawDraft((prev) => (prev ? { ...prev, curX: snapped[0], curY: snapped[1], shift: e.shiftKey } : null));
      return;
    }

    const drag = dragRef.current;
    if (!drag) return;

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

      const targetX = drag.originShape.x + dx;
      const targetY = drag.originShape.y + dy;
      const [nx, ny] = e.altKey
        ? [round1(clamp(targetX, 0, VIEWBOX_SIZE)), round1(clamp(targetY, 0, VIEWBOX_SIZE))]
        : snapToGrid(targetX, targetY, doc.grid, doc.gridSteps);
      const appliedDx = nx - drag.originShape.x;
      const appliedDy = ny - drag.originShape.y;

      setLiveDoc({
        ...doc,
        shapes: doc.shapes.map((s) => {
          if (s.id !== drag.shapeId) return s;
          if (drag.originShape.kind === 'line' && drag.originShape.points) {
            return {
              ...s,
              x: nx,
              y: ny,
              points: drag.originShape.points.map(([px, py]): [number, number] => [
                round1(clamp(px + appliedDx, 0, VIEWBOX_SIZE)),
                round1(clamp(py + appliedDy, 0, VIEWBOX_SIZE)),
              ]),
            };
          }
          return { ...s, x: nx, y: ny };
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
      setSelectedId(newShape.id);
      setDrawDraft(null);
      return;
    }

    const drag = dragRef.current;
    dragRef.current = null;
    if (drag && (drag.type === 'move-shape' || drag.type === 'resize-shape') && drag.moved) {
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
    const visibleOrSelected = doc.shapes.filter((s) => s.visible !== false || s.id === selectedId);
    const adds = visibleOrSelected.filter((s) => s.op === 'add');
    const modifiers = visibleOrSelected.filter((s) => s.op === 'cut' || s.op === 'intersect');
    return [...adds, ...modifiers];
  }, [doc.shapes, selectedId]);

  // Top-to-bottom layers list (index = real index in doc.shapes, where higher = later/top)
  const layersTopDown = useMemo(
    () =>
      doc.shapes
        .map((shape, index) => ({ shape, index }))
        .reverse(),
    [doc.shapes]
  );

  const selectedBounds = selectedShape ? getShapeBounds(selectedShape) : null;
  const brandIconFg = isLightHex(doc.fgColor) ? '#18181b' : '#ffffff';

  const tools: { id: ToolId; label: string; shortcut: string; icon: JSX.Element }[] = [
    { id: 'select', label: 'Select', shortcut: 'V', icon: <PointerIcon className="w-4 h-4 shrink-0" /> },
    { id: 'circle', label: 'Circle', shortcut: 'C', icon: <CircleIcon className="w-4 h-4 shrink-0" /> },
    { id: 'rect', label: 'Squircle', shortcut: 'R', icon: <SquareIcon className="w-4 h-4 shrink-0" /> },
    { id: 'polygon', label: 'Polygon', shortcut: 'P', icon: <TriangleIcon className="w-4 h-4 shrink-0" /> },
    { id: 'line', label: 'Grid Path', shortcut: 'L', icon: <PenLineIcon className="w-4 h-4 shrink-0" /> },
  ];

  const gridOptions: { id: LogoGridType; label: string }[] = [
    { id: 'square', label: 'Square' },
    { id: 'iso', label: 'Iso' },
    { id: 'golden', label: 'Golden' },
  ];

  const symmetryOptions: { id: SymmetryMode; label: string }[] = [
    { id: 'none', label: 'Off' },
    { id: 'vertical', label: 'Mirror X' },
    { id: 'horizontal', label: 'Mirror Y' },
    { id: 'quad', label: '4×' },
  ];

  return (
    <div className="space-y-4">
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

      <div className="grid grid-cols-1 lg:grid-cols-[1.618fr_1fr] gap-6 items-start">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileInput}
        className="visually-hidden"
        aria-label="Upload background tracing image"
      />

      {/* LEFT COLUMN — Interactive Grid Canvas & Controls */}
      <section
        className="bg-surface border border-neutral-200 rounded-lg shadow-elevation-1 p-4 sm:p-5 space-y-4 min-w-0"
        aria-label="Logo Studio Canvas"
      >
        {/* 1. Starter Templates Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Starter templates">
            {LOGO_TEMPLATES.map((tpl) => {
              const active = doc.name === tpl.doc.name && doc.shapes.length === tpl.doc.shapes.length;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => loadTemplate(tpl.id)}
                  title={tpl.description}
                  className={`t-press px-3.5 min-h-[44px] rounded-pill text-xs font-medium border transition-colors ${
                    active
                      ? 'bg-neutral-900 text-neutral-50 border-neutral-900'
                      : 'bg-surface-subtle text-neutral-700 border-neutral-200 hover:border-neutral-300 hover:bg-neutral-100'
                  }`}
                >
                  {tpl.label}
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-pill border border-neutral-200 bg-surface-subtle text-xs font-medium text-neutral-700"
              aria-live="polite"
            >
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  isDirty ? 'bg-amber-500' : 'bg-emerald-600'
                }`}
                aria-hidden="true"
              />
              <span>{isDirty ? 'Unsaved edits · cached' : 'Saved'}</span>
            </span>
            <span className="text-xs text-neutral-500">
              {doc.shapes.length} {doc.shapes.length === 1 ? 'layer' : 'layers'} · {compiled.polygonCount} contours
            </span>
          </div>
        </div>

        {/* 2. Primary 5-Tool Bar + Add/Cut Mode + Undo/Redo */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-neutral-200">
          <div
            className="inline-flex flex-wrap items-center gap-1 p-1 rounded-md bg-neutral-100 border border-neutral-200"
            role="toolbar"
            aria-label="Drawing tools"
          >
            {tools.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => selectTool(t.id)}
                aria-pressed={tool === t.id}
                title={`${t.label} (${t.shortcut})`}
                className={`t-press inline-flex items-center gap-1.5 px-3 min-h-[48px] rounded-md text-xs font-medium transition-colors ${
                  tool === t.id
                    ? 'bg-neutral-900 text-neutral-50 shadow-elevation-1'
                    : 'text-neutral-700 hover:text-neutral-900 hover:bg-neutral-200/70'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
                <kbd
                  className={`hidden sm:inline text-[10px] font-mono px-1 py-0.5 rounded border leading-none ${
                    tool === t.id
                      ? 'border-neutral-700 bg-neutral-800 text-neutral-300'
                      : 'border-neutral-300/80 bg-surface text-neutral-500'
                  }`}
                >
                  {t.shortcut}
                </kbd>
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            {/* Add / Cut / Intersect Mode */}
            <div
              className="inline-flex items-center p-1 rounded-md bg-neutral-100 border border-neutral-200 gap-1"
              role="group"
              aria-label="Boolean operation"
            >
              <button
                type="button"
                onClick={() => handleOpMode('add')}
                aria-pressed={opMode === 'add'}
                className={`t-press inline-flex items-center gap-1 px-2.5 min-h-[48px] rounded-md text-xs font-medium transition-colors ${
                  opMode === 'add'
                    ? 'bg-neutral-900 text-neutral-50'
                    : 'text-neutral-600 hover:text-neutral-900 hover:bg-neutral-200/70'
                }`}
              >
                <PlusIcon className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
              <button
                type="button"
                onClick={() => handleOpMode('cut')}
                aria-pressed={opMode === 'cut'}
                className={`t-press inline-flex items-center gap-1 px-2.5 min-h-[48px] rounded-md text-xs font-medium transition-colors ${
                  opMode === 'cut'
                    ? 'bg-primary-600 text-white'
                    : 'text-neutral-600 hover:text-neutral-900 hover:bg-neutral-200/70'
                }`}
              >
                <SubtractIcon className="w-3.5 h-3.5" />
                <span>Cut</span>
              </button>
              <button
                type="button"
                onClick={() => handleOpMode('intersect')}
                aria-pressed={opMode === 'intersect'}
                className={`t-press inline-flex items-center gap-1 px-2.5 min-h-[48px] rounded-md text-xs font-medium transition-colors ${
                  opMode === 'intersect'
                    ? 'bg-[#0f766e] text-white'
                    : 'text-neutral-600 hover:text-neutral-900 hover:bg-neutral-200/70'
                }`}
              >
                <IntersectIcon className="w-3.5 h-3.5" />
                <span>Intersect</span>
              </button>
            </div>

            {/* Undo / Redo & Clear */}
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={undo}
                disabled={history.past.length === 0}
                title="Undo (Ctrl+Z)"
                aria-label="Undo"
                className="t-press inline-flex items-center justify-center min-w-[48px] min-h-[48px] rounded-md border border-neutral-200 bg-surface text-neutral-700 hover:bg-neutral-100 disabled:opacity-40 disabled:pointer-events-none"
              >
                <UndoIcon className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={redo}
                disabled={history.future.length === 0}
                title="Redo (Ctrl+Y)"
                aria-label="Redo"
                className="t-press inline-flex items-center justify-center min-w-[48px] min-h-[48px] rounded-md border border-neutral-200 bg-surface text-neutral-700 hover:bg-neutral-100 disabled:opacity-40 disabled:pointer-events-none"
              >
                <RedoIcon className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleClearCanvas}
                disabled={doc.shapes.length === 0}
                title="Clear canvas"
                aria-label="Clear canvas"
                className="t-press inline-flex items-center justify-center min-w-[48px] min-h-[48px] rounded-md border border-neutral-200 bg-surface text-neutral-600 hover:text-red-700 hover:bg-red-50 hover:border-red-200 disabled:opacity-40 disabled:pointer-events-none"
              >
                <TrashIcon className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* 3. Grid, Symmetry & Quick Trace Image Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {/* Grid selector */}
            <div
              className="inline-flex items-center p-1 rounded-md bg-neutral-100 border border-neutral-200 gap-0.5"
              role="group"
              aria-label="Construction grid"
            >
              <span className="px-2 text-neutral-500" aria-hidden="true">
                <GridIcon className="w-3.5 h-3.5" />
              </span>
              {gridOptions.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => commitDoc({ ...doc, grid: g.id })}
                  aria-pressed={doc.grid === g.id}
                  className={`t-press px-2.5 min-h-[40px] rounded-sm text-xs font-medium transition-colors ${
                    doc.grid === g.id
                      ? 'bg-neutral-900 text-neutral-50'
                      : 'text-neutral-600 hover:text-neutral-900 hover:bg-neutral-200/70'
                  }`}
                >
                  {g.label}
                </button>
              ))}
            </div>

            {/* Symmetry selector */}
            <div
              className="inline-flex items-center p-1 rounded-md bg-neutral-100 border border-neutral-200 gap-0.5"
              role="group"
              aria-label="Symmetry mode"
            >
              <span className="px-2 text-neutral-500" aria-hidden="true">
                <SymmetryIcon className="w-3.5 h-3.5" />
              </span>
              {symmetryOptions.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => commitDoc({ ...doc, symmetry: s.id })}
                  aria-pressed={doc.symmetry === s.id}
                  className={`t-press px-2.5 min-h-[40px] rounded-sm text-xs font-medium transition-colors ${
                    doc.symmetry === s.id
                      ? 'bg-neutral-900 text-neutral-50'
                      : 'text-neutral-600 hover:text-neutral-900 hover:bg-neutral-200/70'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className={`t-press inline-flex items-center gap-2 px-3.5 min-h-[48px] rounded-md border text-xs font-medium transition-colors ${
              traceImage
                ? 'border-primary-300 bg-primary-50 text-primary-800 hover:bg-primary-100'
                : 'border-neutral-200 bg-surface-subtle text-neutral-700 hover:border-neutral-300 hover:bg-neutral-100'
            }`}
            title="Upload or drop a reference image to trace (or press Ctrl+V)"
          >
            <ImageIcon className="w-4 h-4 shrink-0" />
            <span>{traceImage ? 'Replace Trace' : 'Trace Image'}</span>
          </button>
        </div>

        {/* 4. Interactive SVG Canvas */}
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`relative rounded-md border overflow-hidden bg-white transition-colors ${
            isDraggingFile
              ? 'border-primary-600 ring-2 ring-primary-200'
              : 'border-neutral-200'
          }`}
        >
          <svg
            ref={svgRef}
            viewBox={`0 0 ${VIEWBOX_SIZE} ${VIEWBOX_SIZE}`}
            onPointerDown={handleCanvasPointerDown}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={handleCanvasPointerUp}
            onPointerLeave={() => setHoverSnap(null)}
            onDoubleClick={handleCanvasDoubleClick}
            className={`block aspect-square w-full max-h-[68svh] mx-auto select-none touch-none ${
              tool === 'select' ? 'cursor-default' : 'cursor-crosshair'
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
              {(doc.symmetry === 'vertical' || doc.symmetry === 'quad') && (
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
              {(doc.symmetry === 'horizontal' || doc.symmetry === 'quad') && (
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

            {/* Interactive Shape Hit & Cutout/Intersect Outlines */}
            <g>
              {interactiveShapes.map((shape) => {
                const isSelected = shape.id === selectedId;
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

            {/* Selection Bounding Box & 4 Corner Resize Handles */}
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
                  <rect
                    key={h.id}
                    x={h.x - 10}
                    y={h.y - 10}
                    width={20}
                    height={20}
                    rx={3}
                    fill="#ffffff"
                    stroke={selectedShape.op === 'intersect' ? '#0f766e' : '#a13114'}
                    strokeWidth={3}
                    style={{ cursor: h.cursor }}
                    onPointerDown={(e) => handleResizePointerDown(e, selectedShape, h.id)}
                  />
                ))}
              </g>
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

            {/* Magnetic Hover Snap Cursor */}
            {tool !== 'select' && hoverSnap && (
              <g className="pointer-events-none">
                <circle cx={hoverSnap[0]} cy={hoverSnap[1]} r={9} fill="#ffffff" stroke="#a13114" strokeWidth={3} />
                <circle cx={hoverSnap[0]} cy={hoverSnap[1]} r={3} fill="#a13114" />
              </g>
            )}
          </svg>

          {/* Grid Path helper chip */}
          {tool === 'line' && (
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-2 px-3 py-1.5 rounded-pill bg-neutral-900/90 text-neutral-50 text-xs shadow-elevation-2">
              <span className="whitespace-nowrap">Click grid points · Double-click or Enter to finish</span>
              {draftLine.length >= 2 && (
                <button
                  type="button"
                  onClick={() => finishDraftLine(draftLine)}
                  className="t-press px-2.5 py-1 rounded-pill bg-primary-600 hover:bg-primary-700 text-white font-medium"
                >
                  Finish
                </button>
              )}
              {draftLine.length > 0 && (
                <button
                  type="button"
                  onClick={() => setDraftLine([])}
                  className="t-press px-2 py-1 rounded-pill bg-neutral-700 hover:bg-neutral-600 text-neutral-100"
                >
                  Cancel
                </button>
              )}
            </div>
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

        {/* 5. Selected Shape Inspector */}
        {selectedShape && (
          <div className="t-panel-reveal bg-surface-subtle border border-neutral-200 rounded-md p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-neutral-500">
                  Selected: {KIND_LABELS[selectedShape.kind]}
                </span>
                <div className="inline-flex items-center p-0.5 rounded-md bg-neutral-100 border border-neutral-200 gap-0.5">
                  <button
                    type="button"
                    onClick={() => handleOpMode('add')}
                    aria-pressed={selectedShape.op === 'add'}
                    className={`t-press inline-flex items-center gap-1 px-2.5 min-h-[40px] rounded-sm text-xs font-medium ${
                      selectedShape.op === 'add'
                        ? 'bg-neutral-900 text-neutral-50'
                        : 'text-neutral-600 hover:text-neutral-900'
                    }`}
                  >
                    <PlusIcon className="w-3.5 h-3.5" />
                    <span>Add</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOpMode('cut')}
                    aria-pressed={selectedShape.op === 'cut'}
                    className={`t-press inline-flex items-center gap-1 px-2.5 min-h-[40px] rounded-sm text-xs font-medium ${
                      selectedShape.op === 'cut'
                        ? 'bg-primary-600 text-white'
                        : 'text-neutral-600 hover:text-neutral-900'
                    }`}
                  >
                    <SubtractIcon className="w-3.5 h-3.5" />
                    <span>Cut</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOpMode('intersect')}
                    aria-pressed={selectedShape.op === 'intersect'}
                    className={`t-press inline-flex items-center gap-1 px-2.5 min-h-[40px] rounded-sm text-xs font-medium ${
                      selectedShape.op === 'intersect'
                        ? 'bg-[#0f766e] text-white'
                        : 'text-neutral-600 hover:text-neutral-900'
                    }`}
                  >
                    <IntersectIcon className="w-3.5 h-3.5" />
                    <span>Intersect</span>
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={duplicateSelected}
                  className="t-press inline-flex items-center gap-1.5 px-3 min-h-[48px] rounded-md border border-neutral-200 bg-surface text-xs font-medium text-neutral-700 hover:bg-neutral-100"
                >
                  <CopyIcon className="w-3.5 h-3.5" />
                  <span>Duplicate</span>
                </button>
                <button
                  type="button"
                  onClick={() => deleteShape(selectedShape.id)}
                  className="t-press inline-flex items-center gap-1.5 px-3 min-h-[48px] rounded-md border border-neutral-200 bg-surface text-xs font-medium text-red-700 hover:bg-red-50 hover:border-red-200"
                >
                  <TrashIcon className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              {selectedShape.kind === 'rect' && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="logo-radius" className="text-xs font-medium text-neutral-700">
                      Corner Radius: {Math.round(selectedShape.radius ?? 0)}%
                    </label>
                    <button
                      type="button"
                      onClick={() => updateSelectedCommit({ radius: 28 })}
                      className="t-press px-2.5 min-h-[36px] rounded-sm border border-neutral-200 bg-surface text-xs font-medium text-neutral-700 hover:bg-neutral-100"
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
                  />
                </div>
              )}

              {selectedShape.kind === 'polygon' && (
                <div className="space-y-1">
                  <span className="block text-xs font-medium text-neutral-700">
                    Sides: {selectedShape.sides ?? 6}
                  </span>
                  <div className="inline-flex items-center gap-1 pt-1">
                    {[3, 4, 5, 6, 7, 8].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => updateSelectedCommit({ sides: n })}
                        className={`t-press min-w-[40px] min-h-[48px] rounded-md text-xs font-medium border ${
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

              <div className="space-y-1">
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
                />
              </div>

              <div className="space-y-1">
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
                />
              </div>
            </div>
          </div>
        )}

        {/* 6. First-Class Bottom-to-Top Layers Panel & Progressive Disclosures */}
        <div className="space-y-2.5">
          <Disclosure
            defaultOpen={true}
            title={
              <span className="inline-flex items-center gap-2">
                <LayersIcon className="w-4 h-4 text-neutral-700 shrink-0" />
                <span>Layers (top → bottom)</span>
                <span className="px-2 py-0.5 rounded-pill bg-neutral-200/80 text-neutral-700 text-[11px] font-medium">
                  {doc.shapes.length} {doc.shapes.length === 1 ? 'layer' : 'layers'}
                </span>
              </span>
            }
            hint="Cut & Intersect only affect layers below."
          >
            <div className="pt-1">
              {layersTopDown.length === 0 ? (
                <p className="text-xs text-neutral-500 py-2">
                  No shapes yet. Pick a tool above to draw on the grid.
                </p>
              ) : (
                <ul className="space-y-1.5" aria-label="Logo layers from top to bottom">
                  {layersTopDown.map(({ shape, index }) => {
                    const active = shape.id === selectedId;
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
                        className={`flex items-center gap-1.5 px-2 py-1 min-h-[48px] rounded-md border transition-colors ${
                          active
                            ? 'border-neutral-900 bg-neutral-100'
                            : 'border-neutral-200 bg-surface hover:bg-neutral-50'
                        } ${isHidden ? 'opacity-55' : ''}`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setTool('select');
                            setSelectedId(shape.id);
                            setOpMode(shape.op);
                          }}
                          className="flex-1 min-w-0 text-left px-1.5 min-h-[44px] text-xs font-medium text-neutral-800 truncate"
                        >
                          <span className="text-neutral-400 mr-1.5">{index + 1}.</span>
                          <span className={isHidden ? 'line-through text-neutral-500' : ''}>
                            {shape.name?.trim() || KIND_LABELS[shape.kind]}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => cycleLayerOp(shape.id)}
                          title="Cycle boolean mode (Add → Cut → Intersect)"
                          aria-label={`Boolean mode ${OP_SHORT_LABEL[shape.op]}, click to cycle`}
                          className={`t-press px-2.5 min-h-[40px] min-w-[46px] rounded-sm border text-xs font-medium transition-colors ${opBadgeClass}`}
                        >
                          {OP_SHORT_LABEL[shape.op]}
                        </button>

                        <div className="inline-flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => moveLayer(index, 1)}
                            disabled={isTop}
                            title="Bring forward (affect more layers below)"
                            aria-label={`Move ${KIND_LABELS[shape.kind]} up`}
                            className="t-press inline-flex items-center justify-center min-w-[40px] min-h-[44px] rounded-sm text-neutral-600 hover:text-neutral-900 hover:bg-neutral-200/70 disabled:opacity-30 disabled:pointer-events-none"
                          >
                            <ArrowUpIcon className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveLayer(index, -1)}
                            disabled={isBottom}
                            title="Send backward"
                            aria-label={`Move ${KIND_LABELS[shape.kind]} down`}
                            className="t-press inline-flex items-center justify-center min-w-[40px] min-h-[44px] rounded-sm text-neutral-600 hover:text-neutral-900 hover:bg-neutral-200/70 disabled:opacity-30 disabled:pointer-events-none"
                          >
                            <ArrowDownIcon className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => toggleLayerVisibility(shape.id)}
                          title={isHidden ? 'Show layer' : 'Hide layer'}
                          aria-label={isHidden ? `Show ${KIND_LABELS[shape.kind]}` : `Hide ${KIND_LABELS[shape.kind]}`}
                          aria-pressed={isHidden}
                          className={`t-press inline-flex items-center justify-center min-w-[40px] min-h-[44px] rounded-sm transition-colors ${
                            isHidden
                              ? 'text-neutral-400 hover:text-neutral-800 hover:bg-neutral-200/70'
                              : 'text-neutral-600 hover:text-neutral-900 hover:bg-neutral-200/70'
                          }`}
                        >
                          {isHidden ? <EyeOffIcon className="w-4 h-4" /> : <EyeIcon className="w-4 h-4" />}
                        </button>

                        <button
                          type="button"
                          onClick={() => deleteShape(shape.id)}
                          title="Delete layer"
                          aria-label={`Delete ${KIND_LABELS[shape.kind]}`}
                          className="t-press inline-flex items-center justify-center min-w-[40px] min-h-[44px] rounded-sm text-neutral-500 hover:text-red-700 hover:bg-red-50"
                        >
                          <TrashIcon className="w-4 h-4" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </Disclosure>

          <Disclosure
            title="Background Trace Image"
            hint={traceImage ? `${traceImage.name} · ${Math.round(traceImage.opacity * 100)}% opacity` : 'Drop an image on the canvas or press Ctrl+V (100% local)'}
          >
            <div className="space-y-3 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="t-press inline-flex items-center gap-2 px-4 min-h-[48px] rounded-md border border-neutral-300 bg-surface text-xs font-medium text-neutral-900 hover:bg-neutral-50"
                >
                  <ImageIcon className="w-4 h-4" />
                  <span>{traceImage ? 'Choose Another Image' : 'Upload Reference Image'}</span>
                </button>
                <span className="text-xs text-neutral-500">or paste with Ctrl+V</span>
                {traceImage && (
                  <button
                    type="button"
                    onClick={() => setTraceImage(null)}
                    className="t-press ml-auto inline-flex items-center gap-1.5 px-3 min-h-[48px] rounded-md border border-neutral-200 bg-surface text-xs font-medium text-red-700 hover:bg-red-50"
                  >
                    <TrashIcon className="w-3.5 h-3.5" />
                    <span>Remove image</span>
                  </button>
                )}
              </div>

              {traceImage && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
                        setTraceImage((prev) => (prev ? { ...prev, opacity: Number(e.target.value) / 100 } : null))
                      }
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
                        setTraceImage((prev) => (prev ? { ...prev, scale: Number(e.target.value) / 100 } : null))
                      }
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
                        setTraceImage((prev) => (prev ? { ...prev, rotation: Number(e.target.value) } : null))
                      }
                    />
                  </div>
                  <label className="sm:col-span-3 inline-flex items-center gap-2.5 min-h-[48px] text-xs font-medium text-neutral-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={traceImage.locked}
                      onChange={(e) =>
                        setTraceImage((prev) => (prev ? { ...prev, locked: e.target.checked } : null))
                      }
                      className="w-4 h-4 accent-neutral-900"
                    />
                    <span>Lock position (prevent dragging background in Select mode)</span>
                  </label>
                </div>
              )}
            </div>
          </Disclosure>

          <Disclosure
            title="Grid & Brand Colors"
            hint={`${doc.gridSteps}×${doc.gridSteps} grid · ${doc.fgColor}`}
          >
            <div className="space-y-4 pt-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                <div>
                  <label htmlFor="grid-density" className="block text-xs font-medium text-neutral-700">
                    Grid density: {doc.gridSteps}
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
                  />
                </div>
                <label className="inline-flex items-center gap-2.5 min-h-[48px] text-xs font-medium text-neutral-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showSafeZone}
                    onChange={(e) => setShowSafeZone(e.target.checked)}
                    className="w-4 h-4 accent-neutral-900"
                  />
                  <span>Show safe zone (10% margin)</span>
                </label>
              </div>

              {/* Brand color swatches */}
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-neutral-700">Brand Color</span>
                <div className="flex flex-wrap items-center gap-2">
                  {BRAND_SWATCHES.map((sw) => (
                    <button
                      key={sw.hex}
                      type="button"
                      onClick={() => commitDoc({ ...doc, fgColor: sw.hex })}
                      title={`${sw.label} (${sw.hex})`}
                      className={`t-press inline-flex items-center gap-2 px-3 min-h-[48px] rounded-md border text-xs font-medium ${
                        doc.fgColor.toLowerCase() === sw.hex.toLowerCase()
                          ? 'border-neutral-900 bg-neutral-100 text-neutral-900'
                          : 'border-neutral-200 bg-surface text-neutral-700 hover:bg-neutral-50'
                      }`}
                    >
                      <span
                        className="w-4 h-4 rounded-full border border-black/15 shrink-0"
                        style={{ backgroundColor: sw.hex }}
                        aria-hidden="true"
                      />
                      <span>{sw.label}</span>
                    </button>
                  ))}
                  <label className="inline-flex items-center gap-2 px-3 min-h-[48px] rounded-md border border-neutral-200 bg-surface text-xs font-medium text-neutral-700 cursor-pointer">
                    <input
                      type="color"
                      value={doc.fgColor}
                      onChange={(e) => commitDoc({ ...doc, fgColor: e.target.value })}
                      className="w-6 h-6 border-0 bg-transparent cursor-pointer"
                      aria-label="Custom brand color"
                    />
                    <span>Custom</span>
                  </label>
                </div>
              </div>
            </div>
          </Disclosure>
        </div>
      </section>

      {/* RIGHT COLUMN — Live Best-Practice Stress Tests & Clean SVG Export */}
      <aside className="space-y-5 min-w-0 lg:sticky lg:top-20" aria-label="Logo Stress Tests and Export">
        {/* Stress Tests Card */}
        <section className="bg-surface border border-neutral-200 rounded-lg shadow-elevation-1 p-5 space-y-5">
          <div>
            <h2 className="text-base font-bold text-neutral-900 leading-tight tracking-tight">
              Live Stress Tests
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              Silhouette, 16px favicon, squircle icon &amp; reduction checks
            </p>
          </div>

          {/* 1. Silhouette Test */}
          <div className="space-y-2">
            <span className="block text-xs font-medium text-neutral-600">1. Silhouette Test (B&amp;W)</span>
            <div className="grid grid-cols-2 gap-3">
              <div className="aspect-square rounded-md border border-neutral-200 bg-white p-4 flex items-center justify-center">
                <svg viewBox="0 0 1000 1000" className="w-full h-full max-w-[96px] max-h-[96px]" aria-label="Black on white silhouette">
                  {compiled.pathD && <path d={compiled.pathD} fill="#000000" fillRule="evenodd" />}
                </svg>
              </div>
              <div className="aspect-square rounded-md border border-neutral-800 bg-neutral-900 p-4 flex items-center justify-center">
                <svg viewBox="0 0 1000 1000" className="w-full h-full max-w-[96px] max-h-[96px]" aria-label="White on ink silhouette">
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
                <span className="text-xs font-medium text-neutral-800 truncate max-w-[130px]">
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
                  className="w-16 h-16 rounded-squircle shadow-elevation-2 p-2.5 flex items-center justify-center shrink-0"
                  style={{ backgroundColor: doc.fgColor }}
                >
                  <svg viewBox="0 0 1000 1000" className="w-full h-full" aria-label="Brand color squircle app icon">
                    {compiled.pathD && <path d={compiled.pathD} fill={brandIconFg} fillRule="evenodd" />}
                  </svg>
                </div>
                <span className="text-xs text-neutral-500">Brand</span>
              </div>
              <div className="flex items-center gap-2.5">
                <div className="w-16 h-16 rounded-squircle bg-neutral-900 shadow-elevation-2 p-2.5 flex items-center justify-center shrink-0">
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
              <label htmlFor="logo-wordmark-input" className="text-xs font-medium text-neutral-600">
                4. Wordmark Lockup
              </label>
              <button
                type="button"
                disabled={!previewFontFamily}
                onClick={() => setUseFontGenFont((v) => !v)}
                className={`t-press px-2.5 min-h-[36px] rounded-sm border text-xs font-medium transition-colors disabled:opacity-45 ${
                  useFontGenFont && previewFontFamily
                    ? 'bg-neutral-900 text-neutral-50 border-neutral-900'
                    : 'bg-surface-subtle text-neutral-700 border-neutral-200 hover:bg-neutral-100'
                }`}
              >
                {useFontGenFont && previewFontFamily ? 'FontGen Font' : 'Editorial Sans'}
              </button>
            </div>
            <div className="p-4 rounded-md border border-neutral-200 bg-surface-subtle flex items-center gap-3.5 overflow-hidden">
              <svg viewBox="0 0 1000 1000" className="w-10 h-10 shrink-0" aria-hidden="true">
                {compiled.pathD && <path d={compiled.pathD} fill={doc.fgColor} fillRule="evenodd" />}
              </svg>
              <span
                className="text-2xl font-bold text-neutral-900 tracking-tight truncate"
                style={{
                  fontFamily:
                    useFontGenFont && previewFontFamily ? `'${previewFontFamily}', var(--font-base)` : 'var(--font-base)',
                }}
              >
                {wordmarkText || doc.name}
              </span>
            </div>
            <input
              id="logo-wordmark-input"
              type="text"
              value={wordmarkText}
              onChange={(e) => {
                setWordmarkEdited(true);
                setWordmarkText(e.target.value);
              }}
              placeholder="Brand name"
              className="w-full min-h-[48px] px-3 rounded-md border border-neutral-200 bg-surface text-sm text-neutral-900 focus:border-neutral-400"
            />
          </div>

          {/* 5. Reduction & Health Checks */}
          <div className="space-y-2 pt-1 border-t border-neutral-200">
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
        </section>

        {/* Clean SVG Export Card */}
        <section className="bg-surface border border-neutral-200 rounded-lg shadow-elevation-1 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-neutral-900 leading-tight tracking-tight">
              Clean SVG Export
            </h2>
            <div
              className="inline-flex items-center p-1 rounded-md bg-neutral-100 border border-neutral-200 gap-0.5"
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
                  className={`t-press px-2.5 min-h-[40px] rounded-sm text-xs font-medium transition-colors ${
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
            className="t-press w-full min-h-[48px] px-4 rounded-md bg-primary-600 hover:bg-primary-700 text-white text-sm font-medium inline-flex items-center justify-center gap-2 shadow-elevation-1 disabled:opacity-45 disabled:pointer-events-none"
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

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={!compiled.pathD}
              onClick={handleDownloadSvg}
              className="t-press min-h-[48px] px-3 rounded-md border border-neutral-300 bg-surface hover:bg-neutral-50 text-xs font-medium text-neutral-900 inline-flex items-center justify-center gap-1.5 disabled:opacity-45 disabled:pointer-events-none"
            >
              <DownloadIcon className="w-4 h-4 shrink-0" />
              <span>Download .svg</span>
            </button>
            <button
              type="button"
              disabled={!compiled.pathD}
              onClick={handleCopyFavicon}
              className="t-press min-h-[48px] px-3 rounded-md border border-neutral-300 bg-surface hover:bg-neutral-50 text-xs font-medium text-neutral-900 inline-flex items-center justify-center gap-1.5 disabled:opacity-45 disabled:pointer-events-none"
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

          <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-neutral-200">
            <button
              type="button"
              disabled={!compiled.pathD}
              onClick={handleSaveToLibrary}
              className="t-press min-h-[48px] px-3 rounded-md border border-neutral-300 bg-surface hover:bg-neutral-50 text-xs font-medium text-neutral-900 inline-flex items-center justify-center gap-1.5 disabled:opacity-45 disabled:pointer-events-none"
            >
              {savedToLib ? (
                <>
                  <CheckIcon className="w-4 h-4 text-emerald-700 t-success-check shrink-0" />
                  <span>Saved!</span>
                </>
              ) : (
                <>
                  <SaveIcon className="w-4 h-4 shrink-0" />
                  <span>Save to Library</span>
                </>
              )}
            </button>
            <button
              type="button"
              disabled={!compiled.pathD || !onOpenBrandKit}
              onClick={handleOpenBrandKit}
              className="t-press min-h-[48px] px-3 rounded-md bg-neutral-900 hover:bg-neutral-800 text-neutral-50 text-xs font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-45 disabled:pointer-events-none"
            >
              <BrandKitIcon className="w-4 h-4 shrink-0" />
              <span>Open in Brand Kit</span>
            </button>
          </div>
        </section>
      </aside>
      </div>
    </div>
  );
}
