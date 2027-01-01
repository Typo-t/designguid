import type { LogoDoc } from './logoEngine';

/**
 * One stack for everything in the layer list: shapes, guide circles, guide lines and fills.
 * Guides and fills carry a stacking anchor (`after` = the shape they sit right above); these helpers turn the doc into one linear list
 * (bottom -> top), move entries in it (drag and drop) and write the result back.
 */

export type StackKind = 'shape' | 'circle' | 'line' | 'fill';
export interface StackToken {
  id: string;
  kind: StackKind;
}

function slotOf(shapes: LogoDoc['shapes'], after: string | null | undefined, op?: 'add' | 'cut'): number {
  const n = shapes.length;
  if (after === null) return -1;
  if (after === undefined) return op === 'add' ? -1 : n - 1;
  const idx = shapes.findIndex((s) => s.id === after);
  return idx >= 0 ? idx : n - 1;
}

/** Bottom -> top. Inside one slot the list shows guide circles, guide lines, then fills (top to bottom). */
export function buildStack(doc: LogoDoc): StackToken[] {
  const n = doc.shapes.length;
  const at = (slot: number): StackToken[] => {
    const top2bottom: StackToken[] = [
      ...(doc.guides?.circles ?? []).filter((c) => slotOf(doc.shapes, c.after) === slot).map((c) => ({ id: c.id, kind: 'circle' as const })),
      ...(doc.guides?.lines ?? []).filter((l) => slotOf(doc.shapes, l.after) === slot).map((l) => ({ id: l.id, kind: 'line' as const })),
      ...(doc.fills ?? []).filter((f) => slotOf(doc.shapes, f.after, f.op) === slot).map((f) => ({ id: f.id, kind: 'fill' as const })),
    ];
    return top2bottom.reverse();
  };
  const out: StackToken[] = [...at(-1)];
  for (let k = 0; k < n; k++) {
    out.push({ id: doc.shapes[k].id, kind: 'shape' }, ...at(k));
  }
  return out;
}

/**
 * Moves the tokens `moving` (kept in their current relative order) next to `targetId`:
 * `above` puts them on top of the target (later in the bottom -> top list), otherwise right below it.
 */
export function moveTokens(stack: StackToken[], moving: string[], targetId: string, above: boolean): StackToken[] {
  const set = new Set(moving);
  if (set.has(targetId)) return stack;
  const picked = stack.filter((t) => set.has(t.id));
  const rest = stack.filter((t) => !set.has(t.id));
  const ti = rest.findIndex((t) => t.id === targetId);
  if (ti < 0) return stack;
  const at = above ? ti + 1 : ti;
  return [...rest.slice(0, at), ...picked, ...rest.slice(at)];
}

/** Writes a stack back into the doc: shape order, and the anchor of every guide / fill (nearest shape below it). */
export function applyStack(doc: LogoDoc, stack: StackToken[]): LogoDoc {
  const shapeById = new Map(doc.shapes.map((s) => [s.id, s]));
  const shapes = stack.filter((t) => t.kind === 'shape').map((t) => shapeById.get(t.id)).filter((s): s is NonNullable<typeof s> => Boolean(s));
  const anchor = new Map<string, string | null>();
  let last: string | null = null;
  for (const t of stack) {
    if (t.kind === 'shape') last = t.id;
    else anchor.set(t.id, last);
  }
  const order = (kind: StackKind) => stack.filter((t) => t.kind === kind).map((t) => t.id);
  const sortBy = <T extends { id: string }>(items: T[], ids: string[]): T[] => {
    const byId = new Map(items.map((i) => [i.id, i]));
    const sorted = ids.map((id) => byId.get(id)).filter((i): i is T => Boolean(i));
    for (const i of items) if (!ids.includes(i.id)) sorted.push(i);
    return sorted;
  };
  const withAnchor = <T extends { id: string }>(it: T): T => (anchor.has(it.id) ? { ...it, after: anchor.get(it.id) } : it);
  return {
    ...doc,
    shapes,
    ...(doc.guides
      ? {
          guides: {
            circles: sortBy(doc.guides.circles, order('circle')).map(withAnchor),
            lines: sortBy(doc.guides.lines, order('line')).map(withAnchor),
          },
        }
      : {}),
    ...(doc.fills ? { fills: sortBy(doc.fills, order('fill')).map(withAnchor) } : {}),
  };
}
