import { CLIP_SCALE, GuideCircle, GuideLine, LogoFill, fillPaths } from './logoConstruction';
import type { LogoDoc, LogoShape, LogoShapeKind } from './logoEngine';
import { mirrorShapesAcrossCanvas } from './logoEngine';

/**
 * Operations on a mixed selection of shapes, guides and fills: align, distribute, centre, flip, mirror copy, group.
 * Fills cannot move on their own (they follow their guides), so they only take part in flip / mirror copy / group.
 */

export interface Sel {
  shapes: string[];
  guides: string[];
  fills: string[];
}
export interface Box {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}
export type AlignMode = 'left' | 'centerH' | 'right' | 'top' | 'middleV' | 'bottom';

const SIZE = 1000;
const r1 = (v: number) => Math.round(v * 10) / 10;

export const selCount = (s: Sel) => s.shapes.length + s.guides.length + s.fills.length;

function shapeBox(s: LogoShape): Box {
  if (s.kind === 'line' && s.points && s.points.length > 0) {
    const xs = s.points.map((p) => p[0]), ys = s.points.map((p) => p[1]);
    return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
  }
  const hw = Math.max(0, s.w) / 2, hh = Math.max(0, s.h) / 2;
  return { minX: s.x - hw, minY: s.y - hh, maxX: s.x + hw, maxY: s.y + hh };
}
const circleBox = (c: GuideCircle): Box => ({ minX: c.cx - c.r, minY: c.cy - c.r, maxX: c.cx + c.r, maxY: c.cy + c.r });
const lineBox = (l: GuideLine): Box => ({ minX: Math.min(l.x1, l.x2), minY: Math.min(l.y1, l.y2), maxX: Math.max(l.x1, l.x2), maxY: Math.max(l.y1, l.y2) });

export function fillBox(doc: LogoDoc, f: LogoFill): Box | null {
  const paths = fillPaths(doc.guides, f);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const path of paths) for (const p of path) {
    const x = p.X / CLIP_SCALE, y = p.Y / CLIP_SCALE;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return Number.isFinite(minX) ? { minX, minY, maxX, maxY } : null;
}

export function unionBox(boxes: Box[]): Box | null {
  if (boxes.length === 0) return null;
  return {
    minX: Math.min(...boxes.map((b) => b.minX)),
    minY: Math.min(...boxes.map((b) => b.minY)),
    maxX: Math.max(...boxes.map((b) => b.maxX)),
    maxY: Math.max(...boxes.map((b) => b.maxY)),
  };
}

interface Item {
  kind: 'shape' | 'circle' | 'line';
  id: string;
  box: Box;
}

/** Movable items (shapes and guides) of a selection. */
export function movableItems(doc: LogoDoc, sel: Sel): Item[] {
  const out: Item[] = [];
  for (const s of doc.shapes) if (sel.shapes.includes(s.id) && s.visible !== false) out.push({ kind: 'shape', id: s.id, box: shapeBox(s) });
  for (const c of doc.guides?.circles ?? []) if (sel.guides.includes(c.id)) out.push({ kind: 'circle', id: c.id, box: circleBox(c) });
  for (const l of doc.guides?.lines ?? []) if (sel.guides.includes(l.id)) out.push({ kind: 'line', id: l.id, box: lineBox(l) });
  return out;
}

/** Bounds of the whole selection (fills included). */
export function selectionBox(doc: LogoDoc, sel: Sel): Box | null {
  const boxes = movableItems(doc, sel).map((i) => i.box);
  for (const f of doc.fills ?? []) if (sel.fills.includes(f.id)) {
    const b = fillBox(doc, f);
    if (b) boxes.push(b);
  }
  return unionBox(boxes);
}

/** Moves shapes and guides by their own delta; fills follow the delta of their first moved guide. */
export function moveItems(doc: LogoDoc, deltas: Map<string, [number, number]>): LogoDoc {
  if (deltas.size === 0) return doc;
  return {
    ...doc,
    shapes: doc.shapes.map((s) => {
      const d = deltas.get(s.id);
      if (!d) return s;
      return {
        ...s,
        x: r1(s.x + d[0]),
        y: r1(s.y + d[1]),
        ...(s.points ? { points: s.points.map(([px, py]): [number, number] => [r1(px + d[0]), r1(py + d[1])]) } : {}),
      };
    }),
    ...(doc.guides
      ? {
          guides: {
            circles: doc.guides.circles.map((c) => {
              const d = deltas.get(c.id);
              return d ? { ...c, cx: r1(c.cx + d[0]), cy: r1(c.cy + d[1]) } : c;
            }),
            lines: doc.guides.lines.map((l) => {
              const d = deltas.get(l.id);
              return d ? { ...l, x1: r1(l.x1 + d[0]), y1: r1(l.y1 + d[1]), x2: r1(l.x2 + d[0]), y2: r1(l.y2 + d[1]) } : l;
            }),
          },
        }
      : {}),
    ...(doc.fills
      ? {
          fills: doc.fills.map((f) => {
            const hit = f.cond.map((c) => deltas.get(c.id)).find((d) => d);
            return hit ? { ...f, seed: [r1(f.seed[0] + hit[0]), r1(f.seed[1] + hit[1])] as [number, number] } : f;
          }),
        }
      : {}),
  };
}

export function alignSelection(doc: LogoDoc, sel: Sel, mode: AlignMode): LogoDoc {
  const items = movableItems(doc, sel);
  if (items.length === 0) return doc;
  const ref: Box = items.length >= 2 ? (unionBox(items.map((i) => i.box)) as Box) : { minX: 0, minY: 0, maxX: SIZE, maxY: SIZE };
  const deltas = new Map<string, [number, number]>();
  for (const it of items) {
    const b = it.box;
    let dx = 0, dy = 0;
    if (mode === 'left') dx = ref.minX - b.minX;
    else if (mode === 'right') dx = ref.maxX - b.maxX;
    else if (mode === 'centerH') dx = (ref.minX + ref.maxX) / 2 - (b.minX + b.maxX) / 2;
    else if (mode === 'top') dy = ref.minY - b.minY;
    else if (mode === 'bottom') dy = ref.maxY - b.maxY;
    else dy = (ref.minY + ref.maxY) / 2 - (b.minY + b.maxY) / 2;
    if (dx !== 0 || dy !== 0) deltas.set(it.id, [dx, dy]);
  }
  return moveItems(doc, deltas);
}

export function distributeSelection(doc: LogoDoc, sel: Sel, axis: 'h' | 'v'): LogoDoc {
  const items = movableItems(doc, sel);
  if (items.length < 3) return doc;
  const lo = (b: Box) => (axis === 'h' ? b.minX : b.minY);
  const hi = (b: Box) => (axis === 'h' ? b.maxX : b.maxY);
  const sorted = [...items].sort((a, b) => lo(a.box) + hi(a.box) - (lo(b.box) + hi(b.box)));
  const span = hi(sorted[sorted.length - 1].box) - lo(sorted[0].box);
  const sizes = sorted.reduce((sum, i) => sum + (hi(i.box) - lo(i.box)), 0);
  const gap = (span - sizes) / (sorted.length - 1);
  const deltas = new Map<string, [number, number]>();
  let cursor = lo(sorted[0].box);
  for (const it of sorted) {
    const d = cursor - lo(it.box);
    if (Math.abs(d) > 0.05) deltas.set(it.id, axis === 'h' ? [d, 0] : [0, d]);
    cursor += hi(it.box) - lo(it.box) + gap;
  }
  return moveItems(doc, deltas);
}

/** Centres the selection on the canvas; with no selection the whole logo (`logoBox` = bounds of the compiled logo) moves. */
export function centerOnCanvas(doc: LogoDoc, sel: Sel | null, logoBox?: Box | null): LogoDoc {
  const whole = !sel || selCount(sel) === 0;
  const all: Sel = whole
    ? { shapes: doc.shapes.map((s) => s.id), guides: [...(doc.guides?.circles ?? []).map((c) => c.id), ...(doc.guides?.lines ?? []).map((l) => l.id)], fills: [] }
    : (sel as Sel);
  const items = movableItems(doc, all);
  const box = whole ? logoBox ?? unionBox(items.filter((i) => i.kind === 'shape').map((i) => i.box)) : unionBox(items.map((i) => i.box));
  if (!box || items.length === 0) return doc;
  const dx = SIZE / 2 - (box.minX + box.maxX) / 2, dy = SIZE / 2 - (box.minY + box.maxY) / 2;
  if (Math.abs(dx) < 0.05 && Math.abs(dy) < 0.05) return doc;
  return moveItems(doc, new Map(items.map((i) => [i.id, [dx, dy] as [number, number]])));
}

/** Scales shapes, guides and their fills proportionally around (ax, ay). */
export function scaleSelection(doc: LogoDoc, sel: Sel, ax: number, ay: number, f: number): LogoDoc {
  const sx = (x: number) => r1(ax + (x - ax) * f);
  const sy = (y: number) => r1(ay + (y - ay) * f);
  const gset = new Set(sel.guides);
  return {
    ...doc,
    shapes: doc.shapes.map((s) => {
      if (!sel.shapes.includes(s.id)) return s;
      return {
        ...s,
        x: sx(s.x),
        y: sy(s.y),
        w: r1(s.w * f),
        h: r1(s.h * f),
        ...(s.radius !== undefined ? { radius: r1(s.radius * f) } : {}),
        ...(s.strokeWidth !== undefined ? { strokeWidth: r1(s.strokeWidth * f) } : {}),
        ...(s.points ? { points: s.points.map(([px, py]): [number, number] => [sx(px), sy(py)]) } : {}),
      };
    }),
    ...(doc.guides
      ? {
          guides: {
            circles: doc.guides.circles.map((c) => (gset.has(c.id) ? { ...c, cx: sx(c.cx), cy: sy(c.cy), r: Math.max(1, r1(c.r * f)) } : c)),
            lines: doc.guides.lines.map((l) => (gset.has(l.id) ? { ...l, x1: sx(l.x1), y1: sy(l.y1), x2: sx(l.x2), y2: sy(l.y2) } : l)),
          },
        }
      : {}),
    ...(doc.fills
      ? { fills: doc.fills.map((fl) => (fl.cond.some((c) => gset.has(c.id)) ? { ...fl, seed: [sx(fl.seed[0]), sy(fl.seed[1])] as [number, number] } : fl)) }
      : {}),
  };
}

/** Fills whose every guide is part of the selection: they are transformed together with their guides. */
function ownedFills(doc: LogoDoc, sel: Sel): LogoFill[] {
  const g = new Set(sel.guides);
  // a fill is transformed with the selection when it is selected itself, or when all its guides are
  return (doc.fills ?? []).filter((f) => f.cond.some((c) => g.has(c.id)) && (sel.fills.includes(f.id) || f.cond.every((c) => g.has(c.id))));
}

function reflectShape(s: LogoShape, axis: 'x' | 'y', c: number): LogoShape {
  const fx = (x: number) => (axis === 'x' ? r1(2 * c - x) : x);
  const fy = (y: number) => (axis === 'y' ? r1(2 * c - y) : y);
  const rot = s.rotation ?? 0;
  const nextRot = s.kind === 'line' || axis === 'x' ? -rot : 180 - rot;
  return {
    ...s,
    x: fx(s.x),
    y: fy(s.y),
    ...(s.rotation !== undefined || (axis === 'y' && s.kind !== 'line') ? { rotation: r1(nextRot) } : {}),
    ...(s.points ? { points: s.points.map(([px, py]): [number, number] => [fx(px), fy(py)]) } : {}),
  };
}

/** Flips the selection in place around its own centre. */
export function flipSelection(doc: LogoDoc, sel: Sel, axis: 'x' | 'y'): LogoDoc {
  const items = movableItems(doc, sel);
  const box = unionBox(items.map((i) => i.box));
  if (!box) return doc;
  const c = axis === 'x' ? (box.minX + box.maxX) / 2 : (box.minY + box.maxY) / 2;
  const fx = (x: number) => (axis === 'x' ? r1(2 * c - x) : x);
  const fy = (y: number) => (axis === 'y' ? r1(2 * c - y) : y);
  const owned = new Set(ownedFills(doc, sel).map((f) => f.id));
  const lineIds = new Set((doc.guides?.lines ?? []).filter((l) => sel.guides.includes(l.id)).map((l) => l.id));
  return {
    ...doc,
    shapes: doc.shapes.map((s) => (sel.shapes.includes(s.id) ? reflectShape(s, axis, c) : s)),
    ...(doc.guides
      ? {
          guides: {
            circles: doc.guides.circles.map((g) => (sel.guides.includes(g.id) ? { ...g, cx: fx(g.cx), cy: fy(g.cy) } : g)),
            lines: doc.guides.lines.map((l) => (sel.guides.includes(l.id) ? { ...l, x1: fx(l.x1), y1: fy(l.y1), x2: fx(l.x2), y2: fy(l.y2) } : l)),
          },
        }
      : {}),
    ...(doc.fills
      ? {
          fills: doc.fills.map((f) =>
            owned.has(f.id)
              ? { ...f, seed: [fx(f.seed[0]), fy(f.seed[1])] as [number, number], cond: f.cond.map((k) => (lineIds.has(k.id) ? { ...k, side: !k.side } : k)) }
              : f
          ),
        }
      : {}),
  };
}

/** Adds a mirrored copy of the selection across the canvas centre line and selects it. */
export function mirrorCopySelection(
  doc: LogoDoc,
  sel: Sel,
  axis: 'x' | 'y',
  ids: { shape: (kind: LogoShapeKind) => string; guide: (prefix: string) => string }
): { doc: LogoDoc; sel: Sel } {
  const sh = mirrorShapesAcrossCanvas(doc.shapes.filter((s) => sel.shapes.includes(s.id)), axis, ids.shape);
  const idMap = new Map<string, string>();
  const fx = (x: number) => (axis === 'x' ? r1(SIZE - x) : x);
  const fy = (y: number) => (axis === 'y' ? r1(SIZE - y) : y);
  const circles = (doc.guides?.circles ?? []).filter((c) => sel.guides.includes(c.id)).map((c) => {
    const id = ids.guide('gc');
    idMap.set(c.id, id);
    const { after: _a, groupId: _g, ...rest } = c;
    return { ...rest, id, cx: fx(c.cx), cy: fy(c.cy) };
  });
  const lines = (doc.guides?.lines ?? []).filter((l) => sel.guides.includes(l.id)).map((l) => {
    const id = ids.guide('gl');
    idMap.set(l.id, id);
    const { after: _a, groupId: _g, ...rest } = l;
    return { ...rest, id, x1: fx(l.x1), y1: fy(l.y1), x2: fx(l.x2), y2: fy(l.y2) };
  });
  const lineOld = new Set((doc.guides?.lines ?? []).map((l) => l.id));
  const topId = sh.length > 0 ? sh[sh.length - 1].id : doc.shapes.length > 0 ? doc.shapes[doc.shapes.length - 1].id : null;
  const fills = ownedFills(doc, sel).map((f): LogoFill => ({
    id: ids.guide('fill'),
    op: f.op,
    // only the guides that were copied define the copied region
    cond: f.cond.filter((k) => idMap.has(k.id)).map((k) => ({ id: idMap.get(k.id) as string, side: lineOld.has(k.id) ? !k.side : k.side })),
    seed: [fx(f.seed[0]), fy(f.seed[1])],
    after: topId,
  }));
  const g = doc.guides;
  const next: LogoDoc = {
    ...doc,
    shapes: [...doc.shapes, ...sh],
    ...(g || circles.length || lines.length ? { guides: { circles: [...(g?.circles ?? []), ...circles], lines: [...(g?.lines ?? []), ...lines] } } : {}),
    ...(doc.fills || fills.length ? { fills: [...(doc.fills ?? []), ...fills] } : {}),
  };
  return { doc: next, sel: { shapes: sh.map((s) => s.id), guides: [...circles, ...lines].map((i) => i.id), fills: fills.map((f) => f.id) } };
}

/** Everything that belongs to the same group as any selected item (shapes, guides, fills). */
export function expandGroups(doc: LogoDoc, sel: Sel): Sel {
  const gids = new Set<string>();
  for (const s of doc.shapes) if (sel.shapes.includes(s.id) && s.groupId) gids.add(s.groupId);
  for (const c of doc.guides?.circles ?? []) if (sel.guides.includes(c.id) && c.groupId) gids.add(c.groupId);
  for (const l of doc.guides?.lines ?? []) if (sel.guides.includes(l.id) && l.groupId) gids.add(l.groupId);
  for (const f of doc.fills ?? []) if (sel.fills.includes(f.id) && f.groupId) gids.add(f.groupId);
  if (gids.size === 0) return sel;
  const uniq = (a: string[]) => [...new Set(a)];
  return {
    shapes: uniq([...sel.shapes, ...doc.shapes.filter((s) => s.groupId && gids.has(s.groupId)).map((s) => s.id)]),
    guides: uniq([
      ...sel.guides,
      ...(doc.guides?.circles ?? []).filter((c) => c.groupId && gids.has(c.groupId)).map((c) => c.id),
      ...(doc.guides?.lines ?? []).filter((l) => l.groupId && gids.has(l.groupId)).map((l) => l.id),
    ]),
    fills: uniq([...sel.fills, ...(doc.fills ?? []).filter((f) => f.groupId && gids.has(f.groupId)).map((f) => f.id)]),
  };
}

/** Puts every selected item into one group. Shapes keep the shape-group structure (contiguous block, group name). */
export function groupItems(doc: LogoDoc, sel: Sel, groupId: string, groupName: string): LogoDoc {
  const selShapes = new Set(sel.shapes);
  let top = -1;
  doc.shapes.forEach((s, i) => {
    if (selShapes.has(s.id) && i > top) top = i;
  });
  const before: LogoShape[] = [], grouped: LogoShape[] = [], after: LogoShape[] = [];
  doc.shapes.forEach((s, i) => {
    if (selShapes.has(s.id)) grouped.push({ ...s, groupId, groupName });
    else if (i < top) before.push(s);
    else after.push(s);
  });
  const gset = new Set(sel.guides), fset = new Set(sel.fills);
  return {
    ...doc,
    shapes: [...before, ...grouped, ...after],
    ...(doc.guides
      ? {
          guides: {
            circles: doc.guides.circles.map((c) => (gset.has(c.id) ? { ...c, groupId } : c)),
            lines: doc.guides.lines.map((l) => (gset.has(l.id) ? { ...l, groupId } : l)),
          },
        }
      : {}),
    ...(doc.fills ? { fills: doc.fills.map((f) => (fset.has(f.id) ? { ...f, groupId } : f)) } : {}),
  };
}

export function ungroupItems(doc: LogoDoc, sel: Sel): LogoDoc {
  const expanded = expandGroups(doc, sel);
  const gids = new Set<string>();
  for (const s of doc.shapes) if (expanded.shapes.includes(s.id) && s.groupId) gids.add(s.groupId);
  for (const c of doc.guides?.circles ?? []) if (expanded.guides.includes(c.id) && c.groupId) gids.add(c.groupId);
  for (const l of doc.guides?.lines ?? []) if (expanded.guides.includes(l.id) && l.groupId) gids.add(l.groupId);
  for (const f of doc.fills ?? []) if (expanded.fills.includes(f.id) && f.groupId) gids.add(f.groupId);
  if (gids.size === 0) return doc;
  const strip = <T extends { groupId?: string }>(it: T): T => {
    if (!it.groupId || !gids.has(it.groupId)) return it;
    const { groupId: _g, ...rest } = it as T & { groupId?: string; groupName?: string };
    delete (rest as { groupName?: string }).groupName;
    return rest as T;
  };
  return {
    ...doc,
    shapes: doc.shapes.map(strip),
    ...(doc.guides ? { guides: { circles: doc.guides.circles.map(strip), lines: doc.guides.lines.map(strip) } } : {}),
    ...(doc.fills ? { fills: doc.fills.map(strip) } : {}),
  };
}
