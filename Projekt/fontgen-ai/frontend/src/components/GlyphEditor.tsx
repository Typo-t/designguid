import { KeyboardEvent as ReactKeyboardEvent, PointerEvent, useEffect, useMemo, useRef, useState } from 'react';
import { buildGlyphs } from '../lib/engine/build';
import { V } from '../lib/engine/geometry';
import { buildDefs } from '../lib/engine/glyphs';
import { FontParams, computeMetrics } from '../lib/engine/params';
import { ApiProvider } from '../lib/llm';
import { adaptToStyle } from '../lib/styleTransfer';
import {
  Edits, MAX_EDIT_POINTS, MAX_PATH_OPS, MAX_TOTAL_PATH_OPS, MAX_WIDTH_PCT, MIN_WIDTH_PCT, OP_CUT, OP_JOIN, OP_MERGE, Paths, Widths,
  adjacencyOf, applyEdits, applyPathOp, applyPaths, autoSmoothOffsets, editedPointCount, nodeNormalAt, nodeRole, readOffsets, readWidths, slotsOf, writeOffsets, writeWidths
} from '../lib/engine/skeleton';
import { Disclosure } from './Disclosure';
import {
  AlertIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  LinkIcon,
  RedoIcon,
  ResetIcon,
  ScissorsIcon,
  SmoothCurveIcon,
  SparkIcon,
  UndoIcon,
} from './Icons';

const CHARS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'];
const GRID = 5;
const SNAP_RANGE = 10;
const HIT = 40;
const DOUBLE_TAP_MS = 350;
const DRAG_THRESHOLD = 6;

/** Constrains a vector to the nearest multiple of 45 degrees (exact integer components). */
const lock45 = (v: V): V => {
  const len = Math.hypot(v[0], v[1]);
  const a = Math.round(Math.atan2(v[1], v[0]) / (Math.PI / 4));
  const diag = a % 2 !== 0;
  const c = diag ? Math.round(len / Math.SQRT2) : Math.round(len);
  const dir: V = [Math.round(Math.cos((a * Math.PI) / 4)), Math.round(Math.sin((a * Math.PI) / 4))];
  return [dir[0] * c, dir[1] * c];
};

const sign = (n: number) => (n > 0 ? 1 : n < 0 ? -1 : 0);

export interface AiAccess {
  apiKey: string;
  provider: ApiProvider;
  model: string;
}

interface GlyphEditorProps {
  params: FontParams;
  onChange: (params: FontParams) => void;
  /** the user's own AI key, if connected */
  ai: AiAccess | null;
  onConnect: () => void;
}

const withEdit = (edits: Edits | undefined, ch: string, value: number[] | undefined): Edits | undefined => {
  const next: Edits = { ...(edits ?? {}) };
  if (value) next[ch] = value;
  else delete next[ch];
  return Object.keys(next).length ? next : undefined;
};

interface Snapshot {
  edits?: Edits;
  paths?: Paths;
  widths?: Widths;
}
const snapshotOf = (p: FontParams): Snapshot => ({ edits: p.edits, paths: p.paths, widths: p.widths });
const withSnapshot = (p: FontParams, s: Snapshot): FontParams => {
  const next: FontParams = { ...p, edits: s.edits, paths: s.paths, widths: s.widths };
  if (!next.edits) delete next.edits;
  if (!next.paths) delete next.paths;
  if (!next.widths) delete next.widths;
  return next;
};
const withPaths = (paths: Paths | undefined, ch: string, value: number[] | undefined): Paths | undefined => {
  const next: Paths = { ...(paths ?? {}) };
  if (value && value.length) next[ch] = value;
  else delete next[ch];
  return Object.keys(next).length ? next : undefined;
};
const withWidths = (widths: Widths | undefined, ch: string, value: number[] | undefined): Widths | undefined => {
  const next: Widths = { ...(widths ?? {}) };
  if (value) next[ch] = value;
  else delete next[ch];
  return Object.keys(next).length ? next : undefined;
};

const SVG_SURFACE = 'var(--bg-surface, #ffffff)';
const SVG_GUIDE = 'hsl(var(--color-neutral-400, 30 10% 62%))';
const SVG_BASELINE = 'hsl(var(--color-neutral-500, 28 8% 45%))';
const SVG_GUIDE_LABEL = 'hsl(var(--color-neutral-600, 26 8% 34%))';
const SVG_OUTLINE_FILL = 'hsl(var(--color-neutral-900, 240 6% 10%) / 0.14)';
const SVG_OUTLINE_STROKE = 'hsl(var(--color-neutral-500, 28 8% 45%))';
const SVG_SKELETON = 'hsl(var(--color-neutral-900, 240 6% 10%))';
const SVG_HANDLE_LINE = 'hsl(var(--color-neutral-400, 30 10% 62%))';
const OPEN_END = 'hsl(var(--color-primary-600, 14 76% 36%))';
const WIDTH_ACCENT = '#0d9488';

const btn =
  't-press inline-flex items-center justify-center gap-1.5 px-3 min-h-[48px] rounded-md text-sm font-medium bg-surface hover:bg-neutral-50 text-neutral-800 border border-neutral-300 disabled:bg-neutral-200 disabled:text-neutral-500 disabled:border-neutral-200 disabled:cursor-not-allowed transition-colors';

/**
 * Moves the skeleton points (centre lines) of one letter. The outline is drawn from them with the current
 * weight, contrast, serifs and so on, so every other setting keeps working on the edited letter.
 */
export function GlyphEditor({ params, onChange, ai, onConnect }: GlyphEditorProps) {
  const [ch, setCh] = useState('G');
  const [live, setLive] = useState<Map<number, V> | null>(null);
  const [liveWidths, setLiveWidths] = useState<Map<number, number> | null>(null);
  const [handleMode, setHandleMode] = useState<'smooth' | 'corner'>('smooth');
  const [focus, setFocus] = useState<number | null>(null);
  const [past, setPast] = useState<Snapshot[]>([]);
  const [future, setFuture] = useState<Snapshot[]>([]);
  const [sel, setSel] = useState<number | null>(null);
  const [joinFrom, setJoinFrom] = useState<number | null>(null);
  const [pathNote, setPathNote] = useState<string | null>(null);
  const [noteShake, setNoteShake] = useState(0);
  const [manual, setManual] = useState<Set<string>>(new Set());
  const [hint, setHint] = useState('');
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const latest = useRef(params);
  useEffect(() => { latest.current = params; }, [params]);
  const group = useRef<SVGGElement>(null);
  const drag = useRef<{ slot: number; grab: V; start: Map<number, V>; from: V; moved: boolean } | null>(null);
  const widthDrag = useRef<{ slot: number; pos: V; normal: V; baseHalf: number; start: Map<number, number>; latest: Map<number, number> | null } | null>(null);
  const sliderWidths = useRef<Map<number, number> | null>(null);
  const lastTap = useRef<{ slot: number; t: number } | null>(null);

  const selectChar = (nextCh: string) => {
    setCh(nextCh);
    setSel(null);
    setJoinFrom(null);
    setPathNote(null);
    setLive(null);
    setLiveWidths(null);
  };

  const m = useMemo(() => computeMetrics(params), [params.weight, params.width, params.xHeight, params.contrast]); // eslint-disable-line react-hooks/exhaustive-deps
  const defs = useMemo(() => buildDefs({ m, squareness: params.squareness }), [m, params.squareness]);
  const letterOps = params.paths?.[ch];
  const base = useMemo(() => applyPaths(defs[ch], letterOps), [defs, ch, letterOps]);
  const roles = useMemo(() => slotsOf(base).map((_, i) => nodeRole(base, i)), [base]);
  const slots = useMemo(() => slotsOf(base), [base]);
  const adjacency = useMemo(() => adjacencyOf(base), [base]);
  const offsets = live ?? readOffsets(base, params.edits?.[ch]);
  const widthsMap = liveWidths ?? readWidths(base, params.widths?.[ch]);

  const stored = live ? writeOffsets(base, live) : params.edits?.[ch];
  const storedWidths = liveWidths ? writeWidths(base, liveWidths) : params.widths?.[ch];
  const edited = useMemo(() => applyEdits(base, stored), [base, stored]);

  // Outline preview in skeleton space (upright, proportional) so a dragged point stays under the pointer
  const outline = useMemo(() => {
    const p: FontParams = {
      ...params,
      slant: 0,
      mono: false,
      edits: withEdit(params.edits, ch, stored),
      widths: withWidths(params.widths, ch, storedWidths),
    };
    const g = buildGlyphs(p, ch).glyphs[0];
    if (!g) return '';
    const X = (v: number) => Math.round((v - g.shift) * 10) / 10;
    let d = '';
    for (const c of g.contours) {
      d += `M${X(c.sx)} ${c.sy}`;
      for (const s of c.segs) d += s.t === 'L' ? `L${X(s.x)} ${s.y}` : `C${X(s.x1)} ${s.y1} ${X(s.x2)} ${s.y2} ${X(s.x)} ${s.y}`;
      d += 'Z';
    }
    return d;
  }, [params, ch, stored, storedWidths]);

  const pos = (i: number): V => {
    const o = offsets.get(i);
    return [slots[i].x + (o ? o[0] : 0), slots[i].y + (o ? o[1] : 0)];
  };

  const totalPoints = editedPointCount(withEdit(params.edits, ch, stored));
  const commit = (value: number[] | undefined) => {
    const next = withEdit(params.edits, ch, value);
    if (JSON.stringify(next) === JSON.stringify(params.edits)) return;
    setPast((p) => [...p.slice(-100), snapshotOf(params)]);
    setFuture([]);
    setManual((set) => {
      const n = new Set(set);
      if (value) n.add(ch); else n.delete(ch);
      return n;
    });
    onChange({ ...params, edits: next });
  };
  const commitWidths = (value: number[] | undefined) => {
    const next = withWidths(params.widths, ch, value);
    if (JSON.stringify(next) === JSON.stringify(params.widths)) return;
    setPast((p) => [...p.slice(-100), snapshotOf(params)]);
    setFuture([]);
    onChange(withSnapshot(params, { edits: params.edits, paths: params.paths, widths: next }));
  };

  const adapt = async () => {
    if (!ai) { onConnect(); return; }
    const reference = [...new Set([ch, ...manual])].filter((c) => params.edits?.[c]);
    const targets = CHARS.filter((c) => !reference.includes(c));
    setBusy({ done: 0, total: targets.length });
    setMessage(null);
    try {
      const r = await adaptToStyle({ params, reference, targets, hint, ...ai, onProgress: (done, total) => setBusy({ done, total }) });
      const current = latest.current;
      const next: Edits = {};
      for (const c of reference) if (current.edits?.[c]) next[c] = current.edits[c];
      Object.assign(next, r.edits);
      setPast((p) => [...p.slice(-100), snapshotOf(current)]);
      setFuture([]);
      onChange({ ...current, edits: Object.keys(next).length ? next : undefined });
      setMessage({
        ok: true,
        text: `Adapted ${r.adapted} letters to the style of ${reference.join(', ')}.${r.failed ? ` ${r.failed} letters failed (${r.firstError}).` : ''} Use Undo to go back.`
      });
    } catch (e) {
      setMessage({ ok: false, text: `${e instanceof Error ? e.message : 'Adapting failed'}. Check your key, model and spending limit.` });
    } finally {
      setBusy(null);
    }
  };

  const toFont = (e: PointerEvent): V => {
    const g = group.current;
    const ctm = g?.getScreenCTM();
    if (!g || !ctm) return [0, 0];
    const pt = (g.ownerSVGElement as SVGSVGElement).createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const r = pt.matrixTransform(ctm.inverse());
    return [r.x, r.y];
  };

  const snap = (slot: number, x: number, y: number, free = false): V => {
    if (free) return [Math.round(x), Math.round(y)];
    let sx = Math.round(x / GRID) * GRID, sy = Math.round(y / GRID) * GRID;
    if (slots[slot].kind !== 'handle') {
      for (const line of [0, m.xh, m.cap, m.asc, -m.desc, m.b, m.cap - m.b, m.xh - m.b]) if (Math.abs(sy - line) <= SNAP_RANGE) sy = line;
    }
    return [sx, sy];
  };

  /** Sets a point to an absolute position; its handles travel with it (and opposite handles stay G1-smooth when coupled). */
  const moveTo = (start: Map<number, V>, slot: number, x: number, y: number, free = false, coupleHandles = false): Map<number, V> => {
    const next = new Map(start);
    const [bx, by] = [slots[slot].x, slots[slot].y];
    const [nx, ny] = snap(slot, x, y, free);
    const old = start.get(slot) ?? [0, 0];
    const o: V = [Math.max(-250, Math.min(250, nx - bx)), Math.max(-250, Math.min(250, ny - by))];
    const inc: V = [o[0] - old[0], o[1] - old[1]];
    next.set(slot, o);
    if (slots[slot].kind === 'node') {
      slots.forEach((s, i) => {
        if (s.kind === 'handle' && s.anchor === slot) {
          const h = start.get(i) ?? [0, 0];
          next.set(i, [Math.max(-250, Math.min(250, h[0] + inc[0])), Math.max(-250, Math.min(250, h[1] + inc[1]))]);
        }
      });
    } else if (slots[slot].kind === 'handle' && coupleHandles && slots[slot].anchor !== undefined) {
      const anchorSlot = slots[slot].anchor as number;
      const partnerSlot = slots.findIndex((s, i) => s.kind === 'handle' && s.anchor === anchorSlot && i !== slot);
      if (partnerSlot !== -1) {
        const ao = start.get(anchorSlot) ?? [0, 0];
        const ax = slots[anchorSlot].x + ao[0];
        const ay = slots[anchorSlot].y + ao[1];
        const v1x = bx + o[0] - ax;
        const v1y = by + o[1] - ay;
        const len1 = Math.hypot(v1x, v1y);
        const po = start.get(partnerSlot) ?? [0, 0];
        const len2 = Math.hypot(slots[partnerSlot].x + po[0] - ax, slots[partnerSlot].y + po[1] - ay);
        if (len1 > 1 && len2 > 0.5) {
          const h2x = ax - (v1x / len1) * len2;
          const h2y = ay - (v1y / len1) * len2;
          next.set(partnerSlot, [
            Math.max(-250, Math.min(250, Math.round(h2x - slots[partnerSlot].x))),
            Math.max(-250, Math.min(250, Math.round(h2y - slots[partnerSlot].y))),
          ]);
        }
      }
    }
    return editedPointCount(withEdit(params.edits, ch, writeOffsets(base, next))) > MAX_EDIT_POINTS ? start : next;
  };

  const widthInfo = useMemo(() => {
    if (sel === null || slots[sel]?.kind !== 'node') return null;
    const info = nodeNormalAt(base, offsets, sel);
    if (!info) return null;
    const pa = m.a * info.strokeScale.a;
    const pb = m.b * info.strokeScale.b;
    const [nx, ny] = info.normal;
    const baseHalf = Math.sqrt(pa * pa * nx * nx + pb * pb * ny * ny) || m.a;
    const w = widthsMap.get(sel) ?? 1;
    const curHalf = baseHalf * w;
    return {
      ...info,
      baseHalf,
      w,
      curHalf,
      pPlus: [info.pos[0] + nx * curHalf, info.pos[1] + ny * curHalf] as V,
      pMinus: [info.pos[0] - nx * curHalf, info.pos[1] - ny * curHalf] as V,
    };
  }, [sel, slots, base, offsets, m.a, m.b, widthsMap]);

  const downWidth = (e: PointerEvent<SVGElement>) => {
    if (sel === null || !widthInfo) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    widthDrag.current = {
      slot: sel,
      pos: widthInfo.pos,
      normal: widthInfo.normal,
      baseHalf: widthInfo.baseHalf,
      start: new Map(widthsMap),
      latest: null,
    };
  };

  const down = (slot: number) => (e: PointerEvent<SVGElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (joinFrom !== null) {
      if (slot !== joinFrom && roles[slot] === 'end') { joinWith(slot); return; }
      setJoinFrom(null);
    }
    if (slots[slot].kind === 'node') { setSel(slot); setPathNote(null); }
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = pos(slot);
    const f = toFont(e);
    drag.current = { slot, grab: [f[0] - p[0], f[1] - p[1]], start: new Map(offsets), from: f, moved: false };
  };
  const move = (e: PointerEvent<SVGElement>) => {
    const wd = widthDrag.current;
    if (wd) {
      const f = toFont(e);
      const proj = Math.abs((f[0] - wd.pos[0]) * wd.normal[0] + (f[1] - wd.pos[1]) * wd.normal[1]);
      const step = e.shiftKey ? 1 : 5;
      const pct = Math.max(MIN_WIDTH_PCT, Math.min(MAX_WIDTH_PCT, Math.round(((proj / wd.baseHalf) * 100) / step) * step));
      const next = new Map(wd.start);
      if (pct === 100) next.delete(wd.slot);
      else next.set(wd.slot, pct / 100);
      wd.latest = next;
      setLiveWidths(next);
      return;
    }
    const d = drag.current;
    if (!d) return;
    const f = toFont(e);
    if (!d.moved && Math.hypot(f[0] - d.from[0], f[1] - d.from[1]) < DRAG_THRESHOLD) return;
    d.moved = true;
    let tx = f[0] - d.grab[0], ty = f[1] - d.grab[1];
    let free = false;
    if (e.shiftKey) {
      // Shift: a handle turns around its node, a node moves away from where it started, in 45 degree steps
      const s = slots[d.slot];
      const origin: V = s.kind === 'handle'
        ? (() => { const a = d.start.get(s.anchor as number) ?? [0, 0]; return [slots[s.anchor as number].x + a[0], slots[s.anchor as number].y + a[1]] as V; })()
        : (() => { const o = d.start.get(d.slot) ?? [0, 0]; return [s.x + o[0], s.y + o[1]] as V; })();
      const v = lock45([tx - origin[0], ty - origin[1]]);
      tx = origin[0] + v[0];
      ty = origin[1] + v[1];
      free = true;
    }
    const coupleHandles = handleMode === 'smooth' && !e.altKey;
    setLive(moveTo(d.start, d.slot, tx, ty, free, coupleHandles));
  };
  const up = () => {
    const wd = widthDrag.current;
    if (wd) {
      widthDrag.current = null;
      if (wd.latest) commitWidths(writeWidths(base, wd.latest));
      setLiveWidths(null);
      return;
    }
    const d = drag.current;
    drag.current = null;
    if (d && d.moved && live) {
      commit(writeOffsets(base, live));
      lastTap.current = null;
    } else if (d) {
      // a click without dragging: two quick clicks on the same node make its line horizontal or vertical
      const now = Date.now(), last = lastTap.current;
      if (last && last.slot === d.slot && now - last.t < DOUBLE_TAP_MS) {
        lastTap.current = null;
        alignPoint(d.slot);
      } else lastTap.current = { slot: d.slot, t: now };
    }
    setLive(null);
  };

  /** Double click on a node: its curve handles (or, for a straight line, the line itself) become horizontal; once horizontal, vertical. */
  const alignPoint = (slot: number) => {
    if (slots[slot].kind !== 'node') return;
    const adj = adjacency.get(slot) ?? [];
    const handles = adj.map((a) => a.handle).filter((h): h is number => h !== undefined);
    const np = pos(slot);
    const next = new Map(offsets);
    const place = (i: number, target: V) => next.set(i, [Math.round(target[0] - slots[i].x), Math.round(target[1] - slots[i].y)]);
    const pickAxis = (vs: V[], through: V): 0 | 1 => {
      const nearest: 0 | 1 = Math.abs(through[0]) >= Math.abs(through[1]) ? 0 : 1;
      const aligned = vs.every((v) => Math.abs(v[1 - nearest]) < 0.6);
      return aligned ? ((1 - nearest) as 0 | 1) : nearest;
    };

    if (handles.length) {
      const vs: V[] = handles.map((h) => { const q = pos(h); return [q[0] - np[0], q[1] - np[1]]; });
      const through: V = vs.length === 2 ? [vs[0][0] - vs[1][0], vs[0][1] - vs[1][1]] : vs[0];
      const axis = pickAxis(vs, through);
      handles.forEach((h, i) => {
        const len = Math.hypot(vs[i][0], vs[i][1]);
        if (len < 0.5) return;
        const dir = vs.length === 2 ? (i === 0 ? 1 : -1) * (sign(through[axis]) || sign(vs[0][axis]) || 1) : sign(vs[i][axis]) || sign(vs[i][1 - axis]) || 1;
        place(h, [np[0] + (axis === 0 ? dir * len : 0), np[1] + (axis === 1 ? dir * len : 0)]);
      });
    } else if (adj.length) {
      const cands = adj.map((a) => { const o = pos(a.other); const v: V = [np[0] - o[0], np[1] - o[1]]; return { o, v, dev: Math.min(Math.abs(v[0]), Math.abs(v[1])) }; });
      const c = cands.sort((x, y) => x.dev - y.dev)[0];
      const axis = pickAxis([c.v], c.v);
      const len = Math.hypot(c.v[0], c.v[1]);
      if (len < 0.5) return;
      const dir = sign(c.v[axis]) || sign(c.v[1 - axis]) || 1;
      place(slot, [c.o[0] + (axis === 0 ? dir * len : 0), c.o[1] + (axis === 1 ? dir * len : 0)]);
    } else return;
    commit(writeOffsets(base, next));
  };

  const key = (slot: number) => (e: ReactKeyboardEvent<SVGElement>) => {
    const step = e.shiftKey ? 20 : GRID;
    const dx = e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0;
    const dy = e.key === 'ArrowUp' ? step : e.key === 'ArrowDown' ? -step : 0;
    if (!dx && !dy) return;
    e.preventDefault();
    const p = pos(slot);
    commit(writeOffsets(base, moveTo(offsets, slot, p[0] + dx, p[1] + dy, false, handleMode === 'smooth' && !e.altKey)));
  };

  const widthKey = (e: ReactKeyboardEvent<SVGElement>) => {
    if (sel === null || slots[sel]?.kind !== 'node') return;
    const delta = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? (e.shiftKey ? 1 : 5) : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -(e.shiftKey ? 1 : 5) : 0;
    if (!delta) return;
    e.preventDefault();
    const curPct = Math.round((widthsMap.get(sel) ?? 1) * 100);
    const nextPct = Math.max(MIN_WIDTH_PCT, Math.min(MAX_WIDTH_PCT, curPct + delta));
    const next = new Map(widthsMap);
    if (nextPct === 100) next.delete(sel);
    else next.set(sel, nextPct / 100);
    commitWidths(writeWidths(base, next));
  };

  const smoothLetter = () => {
    const next = autoSmoothOffsets(base, offsets);
    const encoded = writeOffsets(base, next);
    if (editedPointCount(withEdit(params.edits, ch, encoded)) > MAX_EDIT_POINTS) return;
    commit(encoded);
  };

  const smoothSelectedNode = () => {
    if (sel === null || slots[sel]?.kind !== 'node') return;
    const next = autoSmoothOffsets(base, offsets, sel);
    const encoded = writeOffsets(base, next);
    if (editedPointCount(withEdit(params.edits, ch, encoded)) > MAX_EDIT_POINTS) return;
    commit(encoded);
  };

  const updateSelectedWidthLive = (pct: number) => {
    if (sel === null || slots[sel]?.kind !== 'node') return;
    const clamped = Math.max(MIN_WIDTH_PCT, Math.min(MAX_WIDTH_PCT, Math.round(pct)));
    const next = new Map(widthsMap);
    if (clamped === 100) next.delete(sel);
    else next.set(sel, clamped / 100);
    sliderWidths.current = next;
    setLiveWidths(next);
  };

  const commitSliderWidth = () => {
    if (!sliderWidths.current) return;
    const next = sliderWidths.current;
    sliderWidths.current = null;
    commitWidths(writeWidths(base, next));
    setLiveWidths(null);
  };

  const resetSelectedWidth = () => {
    if (sel === null || slots[sel]?.kind !== 'node') return;
    const next = new Map(widthsMap);
    next.delete(sel);
    sliderWidths.current = null;
    setLiveWidths(null);
    commitWidths(writeWidths(base, next));
  };

  const undo = () => {
    if (!past.length) return;
    const prev = past[past.length - 1];
    setPast(past.slice(0, -1));
    setFuture([snapshotOf(params), ...future]);
    setSel(null);
    setJoinFrom(null);
    onChange(withSnapshot(params, prev));
  };
  const redo = () => {
    if (!future.length) return;
    const [next, ...rest] = future;
    setFuture(rest);
    setPast([...past, snapshotOf(params)]);
    setSel(null);
    setJoinFrom(null);
    onChange(withSnapshot(params, next));
  };
  // Ctrl/Cmd+Z undoes one step, Ctrl+Y or Ctrl+Shift+Z redoes (not while typing in a text field)
  const root = useRef<HTMLDivElement>(null);
  const undoRef = useRef(undo), redoRef = useRef(redo);
  undoRef.current = undo;
  redoRef.current = redo;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      // only while focus is inside the editor; elsewhere the studio's own undo (App) handles the shortcut
      if (!(e.target instanceof Node) || !root.current?.contains(e.target)) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); undoRef.current(); }
      else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); redoRef.current(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const resetLetter = () => {
    setPast((p) => [...p.slice(-100), snapshotOf(params)]);
    setFuture([]);
    setSel(null);
    setJoinFrom(null);
    setPathNote(null);
    setLiveWidths(null);
    onChange(withSnapshot(params, {
      edits: withEdit(params.edits, ch, undefined),
      paths: withPaths(params.paths, ch, undefined),
      widths: withWidths(params.widths, ch, undefined),
    }));
  };
  const resetAll = () => {
    setPast((p) => [...p.slice(-100), snapshotOf(params)]);
    setFuture([]);
    setSel(null);
    setJoinFrom(null);
    setPathNote(null);
    setLiveWidths(null);
    onChange(withSnapshot(params, {}));
  };

  /** Cut or join: changes the structure of the letter; offsets and widths already made are carried over to the new points. */
  const structural = (code: number, a: number, b = 0) => {
    const ops = params.paths?.[ch] ?? [];
    const total = Object.values(params.paths ?? {}).reduce((n, v) => n + v.length / 3, 0);
    if (ops.length / 3 >= MAX_PATH_OPS || total >= MAX_TOTAL_PATH_OPS) {
      setPathNote('The limit of cut and join steps for this letter is reached. Reset the letter to start over.');
      setNoteShake((n) => n + 1);
      return;
    }
    const r = applyPathOp(base, code, a, b);
    if (!r) {
      setPathNote(code === OP_CUT ? 'This point cannot be cut here (it is already an open end).' : 'These two points cannot be joined.');
      setNoteShake((n) => n + 1);
      return;
    }
    const old = readOffsets(base, params.edits?.[ch]);
    const carried = new Map<number, V>();
    const oldWidths = readWidths(base, params.widths?.[ch]);
    const carriedWidths = new Map<number, number>();
    r.map.forEach((from, i) => {
      const o = from >= 0 ? old.get(from) : undefined;
      if (o) carried.set(i, [o[0], o[1]]);
      const w = from >= 0 ? oldWidths.get(from) : undefined;
      if (w !== undefined) carriedWidths.set(i, w);
    });
    setPast((p) => [...p.slice(-100), snapshotOf(params)]);
    setFuture([]);
    setManual((set) => new Set(set).add(ch));
    setSel(null);
    setJoinFrom(null);
    setPathNote(null);
    setLiveWidths(null);
    onChange(withSnapshot(params, {
      edits: withEdit(params.edits, ch, writeOffsets(r.def, carried)),
      paths: withPaths(params.paths, ch, [...ops, code, a, b]),
      widths: withWidths(params.widths, ch, writeWidths(r.def, carriedWidths)),
    }));
  };

  const selRole = sel !== null ? roles[sel] : null;
  const canCut = selRole === 'inner' || selRole === 'ring';
  const canJoin = selRole === 'end';
  const hasCurves = useMemo(() => slots.some((s) => s.kind === 'handle'), [slots]);
  const selIsNode = sel !== null && slots[sel]?.kind === 'node';
  const selHasHandles = selIsNode && (adjacency.get(sel)?.some((a) => a.handle !== undefined) ?? false);
  const selWidthPct = selIsNode ? Math.round((widthsMap.get(sel) ?? 1) * 100) : 100;
  const joinWith = (target: number) => {
    if (joinFrom === null) return;
    const a = pos(joinFrom), b = pos(target);
    structural(Math.hypot(a[0] - b[0], a[1] - b[1]) < 2.5 ? OP_MERGE : OP_JOIN, joinFrom, target);
  };

  const step = (n: number) => selectChar(CHARS[(CHARS.indexOf(ch) + n + CHARS.length) % CHARS.length]);

  const pathOf = (s: { segs: { p: V[] }[]; closed?: boolean }) => {
    let d = '';
    s.segs.forEach((g, i) => {
      const [p0] = g.p;
      if (i === 0) d += `M${p0[0]} ${p0[1]}`;
      d += g.p.length === 2 ? `L${g.p[1][0]} ${g.p[1][1]}` : `C${g.p[1][0]} ${g.p[1][1]} ${g.p[2][0]} ${g.p[2][1]} ${g.p[3][0]} ${g.p[3][1]}`;
    });
    return d + (s.closed ? 'Z' : '');
  };

  const minX = -80, width = base.w + 160;
  const top = m.asc + 70, bottom = -m.desc - 70;
  const guides: [number, string][] = [[m.asc, 'asc'], [m.cap, 'cap'], [m.xh, 'x'], [0, '0'], [-m.desc, 'desc']];
  const editedChars = [...new Set([...Object.keys(params.edits ?? {}), ...Object.keys(params.paths ?? {}), ...Object.keys(params.widths ?? {})])];
  const hasLetterEdits = Boolean(params.edits?.[ch] || params.paths?.[ch] || params.widths?.[ch]);

  return (
    <div ref={root} className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-neutral-600" aria-label="Point legend">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-full border-2 border-neutral-900 bg-surface inline-block shrink-0" aria-hidden="true" />
          <span>On-curve node</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 border-2 border-neutral-900 bg-surface inline-block shrink-0" aria-hidden="true" />
          <span>Curve handle</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-full border-2 border-primary-600 bg-surface inline-block shrink-0" aria-hidden="true" />
          <span>Open end</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rotate-45 inline-block shrink-0" style={{ backgroundColor: WIDTH_ACCENT }} aria-hidden="true" />
          <span>Width handle</span>
        </span>
      </div>

      <Disclosure title="Controls & shortcuts" titleClassName="text-neutral-700">
        <ul className="text-xs text-neutral-600 space-y-1.5 list-disc list-inside leading-relaxed">
          <li>Drag points to reshape the skeleton; points snap to metric guides.</li>
          <li><strong>Smooth</strong> keeps opposite handles aligned (hold <kbd className="px-1 py-0.5 rounded-sm bg-neutral-100 border border-neutral-300 font-mono text-[11px] text-neutral-800">Alt</kbd> to break); use <strong>Corner</strong> for sharp angles.</li>
          <li>Hold <kbd className="px-1 py-0.5 rounded-sm bg-neutral-100 border border-neutral-300 font-mono text-[11px] text-neutral-800">Shift</kbd> while dragging for 45° steps or 1% width precision.</li>
          <li>Double-click a node to align its line or handles horizontally, then vertically.</li>
          <li>Select a node to drag its teal <strong>Width handles</strong>, smooth curves, or <strong>Cut / Join</strong> paths.</li>
          <li>Nudge focused points with Arrow keys; <kbd className="px-1 py-0.5 rounded-sm bg-neutral-100 border border-neutral-300 font-mono text-[11px] text-neutral-800">Ctrl/Cmd + Z</kbd> undoes.</li>
        </ul>
      </Disclosure>

      <div className="flex items-center gap-2">
        <button type="button" onClick={() => step(-1)} className={`${btn} min-w-[48px] px-0`} aria-label="Previous letter">
          <ArrowLeftIcon className="w-4 h-4" />
        </button>
        <select
          value={ch}
          onChange={(e) => selectChar(e.target.value)}
          aria-label="Letter to edit"
          className="flex-1 min-h-[48px] px-3 border border-neutral-300 rounded-md bg-surface text-neutral-900 text-base font-medium"
        >
          {CHARS.map((c) => (
            <option key={c} value={c}>{c}{params.edits?.[c] || params.paths?.[c] || params.widths?.[c] ? '  •  edited' : ''}</option>
          ))}
        </select>
        <button type="button" onClick={() => step(1)} className={`${btn} min-w-[48px] px-0`} aria-label="Next letter">
          <ArrowRightIcon className="w-4 h-4" />
        </button>
      </div>

      <svg
        viewBox={`${minX} ${-top} ${width} ${top - bottom}`}
        className="w-full max-h-[70svh] bg-surface border border-neutral-200 rounded-md shadow-elevation-1 select-none"
        role="group"
        aria-label={`Skeleton of the letter ${ch}`}
        onPointerDown={() => { setSel(null); setJoinFrom(null); }}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      >
        <g ref={group} transform="scale(1 -1)">
          {guides.map(([y, label]) => (
            <g key={label}>
              <line
                x1={minX}
                x2={minX + width}
                y1={y}
                y2={y}
                stroke={y === 0 ? SVG_BASELINE : SVG_GUIDE}
                strokeWidth={1.5}
                strokeDasharray={y === 0 ? undefined : '6 6'}
                vectorEffect="non-scaling-stroke"
              />
              <text x={minX + 6} y={-y - 6} transform="scale(1 -1)" fontSize={22} fill={SVG_GUIDE_LABEL}>
                {label}
              </text>
            </g>
          ))}
          <path d={outline} fill={SVG_OUTLINE_FILL} stroke={SVG_OUTLINE_STROKE} strokeWidth={1} vectorEffect="non-scaling-stroke" />
          {edited.skel.strokes.map((s, i) => (
            <path key={i} d={pathOf(s)} fill="none" stroke={SVG_SKELETON} strokeWidth={2} vectorEffect="non-scaling-stroke" />
          ))}
          {slots.map((s, i) => {
            if (s.kind !== 'handle') return null;
            const a = pos(s.anchor as number), h = pos(i);
            return <line key={`l${i}`} x1={a[0]} y1={a[1]} x2={h[0]} y2={h[1]} stroke={SVG_HANDLE_LINE} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />;
          })}
          {/* handles first, so a node on top of a nearby handle is the one you grab */}
          {slots.map((s, i) => ({ s, i })).sort((u, v) => (u.s.kind === 'node' ? 1 : 0) - (v.s.kind === 'node' ? 1 : 0)).map(({ s, i }) => {
            const [x, y] = pos(i);
            const moved = offsets.has(i);
            const label = `${s.kind === 'handle' ? 'Curve handle' : s.kind === 'dot' ? 'Dot' : 'Point'} ${i + 1}`;
            return (
              <g
                key={i}
                tabIndex={0}
                role="button"
                aria-label={label}
                onPointerDown={down(i)}
                onKeyDown={key(i)}
                onFocus={() => setFocus(i)}
                onBlur={() => setFocus((f) => (f === i ? null : f))}
                style={{ touchAction: 'none', cursor: 'grab', outline: 'none' }}
              >
                <circle cx={x} cy={y} r={HIT} fill="transparent" />
                <circle opacity={focus === i || sel === i ? 1 : 0} cx={x} cy={y} r={22} fill="none" stroke={OPEN_END} strokeWidth={sel === i ? 3 : 2} vectorEffect="non-scaling-stroke" />
                {joinFrom !== null && roles[i] === 'end' && i !== joinFrom && (
                  <circle cx={x} cy={y} r={28} fill="none" stroke={OPEN_END} strokeWidth={2.5} strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />
                )}
                {s.kind === 'handle' ? (
                  <rect x={x - 8} y={y - 8} width={16} height={16} fill={SVG_SURFACE} stroke={SVG_SKELETON} strokeWidth={2} vectorEffect="non-scaling-stroke" />
                ) : (
                  <circle cx={x} cy={y} r={11} fill={moved ? SVG_SKELETON : SVG_SURFACE} stroke={roles[i] === 'end' ? OPEN_END : SVG_SKELETON} strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
                )}
              </g>
            );
          })}
          {widthInfo && (
            <g aria-label="Node stroke width handles">
              <line
                x1={widthInfo.pMinus[0]}
                y1={widthInfo.pMinus[1]}
                x2={widthInfo.pPlus[0]}
                y2={widthInfo.pPlus[1]}
                stroke={WIDTH_ACCENT}
                strokeWidth={2}
                strokeDasharray="4 4"
                vectorEffect="non-scaling-stroke"
                pointerEvents="none"
              />
              {[widthInfo.pPlus, widthInfo.pMinus].map((pt, idx) => (
                <g
                  key={`wh-${idx}`}
                  tabIndex={0}
                  role="slider"
                  aria-label={`Stroke thickness handle ${idx + 1}`}
                  aria-valuemin={MIN_WIDTH_PCT}
                  aria-valuemax={MAX_WIDTH_PCT}
                  aria-valuenow={Math.round(widthInfo.w * 100)}
                  onPointerDown={downWidth}
                  onKeyDown={widthKey}
                  style={{ touchAction: 'none', cursor: 'ew-resize', outline: 'none' }}
                >
                  <circle cx={pt[0]} cy={pt[1]} r={HIT * 0.75} fill="transparent" />
                  <polygon
                    points={`${pt[0]},${pt[1] + 13} ${pt[0] + 13},${pt[1]} ${pt[0]},${pt[1] - 13} ${pt[0] - 13},${pt[1]}`}
                    fill={WIDTH_ACCENT}
                    stroke={SVG_SURFACE}
                    strokeWidth={2}
                    vectorEffect="non-scaling-stroke"
                  />
                </g>
              ))}
            </g>
          )}
        </g>
      </svg>

      <div className="flex flex-wrap items-center gap-2" aria-label="Curve and path tools">
        <div className="inline-flex rounded-md border border-neutral-300 bg-surface overflow-hidden" role="group" aria-label="Handle mode">
          <button
            type="button"
            onClick={() => setHandleMode('smooth')}
            aria-pressed={handleMode === 'smooth'}
            className={`t-press px-3 min-h-[48px] text-sm font-medium transition-colors ${
              handleMode === 'smooth'
                ? 'bg-neutral-900 text-neutral-50'
                : 'bg-surface text-neutral-800 hover:bg-neutral-50'
            }`}
            title="Keep opposite curve handles aligned for smooth transitions (hold Alt to break)"
          >
            Smooth
          </button>
          <button
            type="button"
            onClick={() => setHandleMode('corner')}
            aria-pressed={handleMode === 'corner'}
            className={`t-press px-3 min-h-[48px] text-sm font-medium border-l border-neutral-300 transition-colors ${
              handleMode === 'corner'
                ? 'bg-neutral-900 text-neutral-50'
                : 'bg-surface text-neutral-800 hover:bg-neutral-50'
            }`}
            title="Move curve handles independently to create sharp corners"
          >
            Corner
          </button>
        </div>
        <button
          type="button"
          onClick={smoothLetter}
          disabled={!hasCurves}
          className={btn}
          title="Auto-smooth all curve transitions on this letter"
        >
          <SmoothCurveIcon className="w-4 h-4 shrink-0" />
          <span>Smooth curves</span>
        </button>
        <button type="button" onClick={() => sel !== null && structural(OP_CUT, sel)} disabled={!canCut} className={btn} title="Split the line at the selected point">
          <ScissorsIcon className="w-4 h-4 shrink-0" />
          <span>Cut at point</span>
        </button>
        <button
          type="button"
          onClick={() => setJoinFrom(joinFrom === null ? sel : null)}
          disabled={!canJoin && joinFrom === null}
          aria-pressed={joinFrom !== null}
          className={
            joinFrom !== null
              ? 't-press inline-flex items-center justify-center gap-1.5 px-3 min-h-[48px] rounded-md text-sm font-medium bg-primary-50 text-primary-700 border border-primary-200 ring-2 ring-primary-600 transition-colors'
              : btn
          }
          title="Connect the selected open end with another open end"
        >
          <LinkIcon className="w-4 h-4 shrink-0" />
          <span>{joinFrom !== null ? 'Cancel join' : 'Join points'}</span>
        </button>
        <span className="text-xs text-neutral-600" role="status">
          {joinFrom !== null
            ? 'Click another open end (dashed ring) to connect it.'
            : sel === null
              ? 'Select a node to adjust thickness, cut, or join.'
              : canCut
                ? 'Node selected — adjust thickness or cut.'
                : canJoin
                  ? 'Open end selected — adjust thickness or join.'
                  : ''}
        </span>
      </div>

      {selIsNode && (
        <div className="flex flex-wrap items-center gap-3 rounded-md border border-neutral-200 bg-surface-subtle px-3 py-2.5">
          <label htmlFor="node-thickness-slider" className="text-xs font-medium text-neutral-700 shrink-0">
            Thickness
          </label>
          <input
            id="node-thickness-slider"
            type="range"
            min={MIN_WIDTH_PCT}
            max={MAX_WIDTH_PCT}
            step={5}
            value={selWidthPct}
            onChange={(e) => updateSelectedWidthLive(Number(e.target.value))}
            onPointerUp={commitSliderWidth}
            onKeyUp={commitSliderWidth}
            onBlur={commitSliderWidth}
            aria-label="Selected node stroke thickness"
            className="flex-1 min-w-[120px] accent-teal-600 cursor-pointer"
          />
          <span className="text-xs font-medium text-neutral-800 tabular-nums w-11 text-right shrink-0">
            {selWidthPct}%
          </span>
          {selWidthPct !== 100 && (
            <button type="button" onClick={resetSelectedWidth} className={btn} title="Reset node thickness to 100%">
              100%
            </button>
          )}
          {selHasHandles && (
            <button type="button" onClick={smoothSelectedNode} className={btn} title="Auto-smooth handles at the selected node">
              <SmoothCurveIcon className="w-4 h-4 shrink-0" />
              <span>Smooth node</span>
            </button>
          )}
        </div>
      )}

      {pathNote && (
        <div
          key={noteShake}
          className="t-shake flex items-start gap-2 text-xs text-red-800 bg-red-50 border border-red-200 rounded-md p-3"
          role="alert"
        >
          <AlertIcon className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
          <span>{pathNote}</span>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={undo} disabled={!past.length} className={btn}>
          <UndoIcon className="w-4 h-4 shrink-0" />
          <span>Undo</span>
        </button>
        <button type="button" onClick={redo} disabled={!future.length} className={btn}>
          <RedoIcon className="w-4 h-4 shrink-0" />
          <span>Redo</span>
        </button>
        <button type="button" onClick={resetLetter} disabled={!hasLetterEdits} className={btn}>
          <ResetIcon className="w-4 h-4 shrink-0" />
          <span>Reset “{ch}”</span>
        </button>
        {editedChars.length > 0 && (
          <button type="button" onClick={resetAll} className={btn}>
            <ResetIcon className="w-4 h-4 shrink-0" />
            <span>Reset all ({editedChars.length})</span>
          </button>
        )}
      </div>

      <div className="rounded-md border border-neutral-200 bg-surface-subtle p-4 space-y-3">
        <div>
          <p className="text-sm font-bold text-neutral-900">Adapt all letters with AI</p>
          <p className="text-xs text-neutral-600 mt-0.5">
            Carry your edits on “{ch}” across the rest of the alphabet. Hand-edited letters stay untouched.
          </p>
        </div>
        <input
          value={hint}
          maxLength={300}
          onChange={(e) => setHint(e.target.value)}
          placeholder="Optional: describe the look, e.g. hand-cut, square corners"
          aria-label="Describe the look"
          className="w-full min-h-[48px] px-3 py-2 border border-neutral-300 rounded-md bg-surface text-sm text-neutral-900 placeholder:text-neutral-500"
        />
        <button
          type="button"
          onClick={adapt}
          disabled={!!busy || (!!ai && !params.edits?.[ch])}
          className="t-press w-full inline-flex items-center justify-center gap-2 min-h-[48px] px-4 rounded-md text-sm font-medium bg-primary-600 hover:bg-primary-700 disabled:bg-neutral-200 disabled:text-neutral-500 disabled:cursor-not-allowed text-white transition-colors"
        >
          <SparkIcon className="w-4 h-4 shrink-0" />
          <span>
            {busy ? `Adapting… ${busy.done} of ${busy.total} letters` : !ai ? 'Connect AI to adapt all letters' : `Adapt all other letters to “${ch}”`}
          </span>
        </button>
        {ai && !params.edits?.[ch] && !busy && (
          <p className="text-xs text-neutral-500">Edit “{ch}” first, then this button becomes available.</p>
        )}
        {message && (
          <p
            className={`text-sm rounded-md p-3 border ${
              message.ok
                ? 't-panel-reveal text-emerald-900 bg-emerald-50 border-emerald-200'
                : 't-shake text-red-800 bg-red-50 border-red-200'
            }`}
            role={message.ok ? 'status' : 'alert'}
          >
            {message.text}
          </p>
        )}
      </div>

      <p className="text-xs text-neutral-500">
        Edited points: {totalPoints} of {MAX_EDIT_POINTS}.{' '}
        Bold and Italic follow your edits. Accented letters and mirrored twins (b/d, p/q) are separate shapes.
      </p>
    </div>
  );
}
