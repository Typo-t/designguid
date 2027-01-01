import ClipperLib from 'clipper-lib';

/**
 * Construction geometry for the Logo Studio: guide circles and guide lines, and the "pen" that fills the regions
 * (faces) they cut the canvas into, like Live Paint: click a lens, a crescent or a ring and it becomes part of the logo.
 *
 * A filled region is stored as a condition per guide (inside/outside a circle, left/right of a line) plus a seed point,
 * so it follows the guides when they are moved or resized.
 */

/** Must equal SCALE in logoEngine.ts (Clipper works on integers). */
export const CLIP_SCALE = 10;
export type Sym = 'none' | 'vertical' | 'horizontal' | 'quad';
const SYMS: Sym[] = ['none', 'vertical', 'horizontal', 'quad'];
const asSym = (v: unknown): Sym | undefined => (typeof v === 'string' && (SYMS as string[]).includes(v) ? (v as Sym) : undefined);
const SIZE = 1000;
const FAR = 3000;
const round1 = (v: number) => Math.round(v * 10) / 10;

type CPoint = { X: number; Y: number };
export type CPath = CPoint[];

export interface GuideCircle {
  id: string;
  cx: number;
  cy: number;
  r: number;
  /** Stacking position in the layer list (see LogoFill.after); has no effect on the result. */
  after?: string | null;
  hidden?: boolean;
  groupId?: string;
  /** Live mirror of this guide (overrides the document symmetry when not 'none'). */
  symmetry?: Sym;
}

export interface GuideLine {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  after?: string | null;
  hidden?: boolean;
  groupId?: string;
  symmetry?: Sym;
}

export interface LogoGuides {
  circles: GuideCircle[];
  lines: GuideLine[];
}

/** circle: side = inside; line: side = left of the direction from (x1,y1) to (x2,y2) */
export interface FillCondition {
  id: string;
  side: boolean;
}

export interface LogoFill {
  id: string;
  op: 'add' | 'cut';
  cond: FillCondition[];
  seed: [number, number];
  /** Stacking: the fill is applied right after the shape with this id; null = before all shapes; undefined = after all shapes. */
  after?: string | null;
  groupId?: string;
  /** Live mirror of this fill (overrides the document symmetry when not 'none'). */
  symmetry?: Sym;
}

export const MAX_GUIDES = 60;
export const MAX_FILLS = 200;

export const emptyGuides = (): LogoGuides => ({ circles: [], lines: [] });
export const guideCount = (g?: LogoGuides) => (g ? g.circles.length + g.lines.length : 0);

const num = (v: unknown, fallback = 0) => (typeof v === 'number' && isFinite(v) ? v : fallback);

/** Validates untrusted guides (from storage or import). */
export function sanitizeGuides(raw: unknown): LogoGuides | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as { circles?: unknown; lines?: unknown };
  const circles: GuideCircle[] = [];
  const lines: GuideLine[] = [];
  if (Array.isArray(r.circles)) {
    for (const c of r.circles.slice(0, MAX_GUIDES)) {
      if (!c || typeof c !== 'object') continue;
      const o = c as Record<string, unknown>;
      if (typeof o.id !== 'string') continue;
      const gc: GuideCircle = { id: o.id.slice(0, 40), cx: num(o.cx), cy: num(o.cy), r: Math.max(1, Math.min(5000, num(o.r, 1))) };
      if (o.after === null) gc.after = null;
      else if (typeof o.after === 'string') gc.after = o.after.slice(0, 60);
      if (o.hidden === true) gc.hidden = true;
      if (typeof o.groupId === 'string') gc.groupId = o.groupId.slice(0, 60);
      if (asSym(o.symmetry)) gc.symmetry = asSym(o.symmetry);
      circles.push(gc);
    }
  }
  if (Array.isArray(r.lines)) {
    for (const l of r.lines.slice(0, MAX_GUIDES)) {
      if (!l || typeof l !== 'object') continue;
      const o = l as Record<string, unknown>;
      if (typeof o.id !== 'string') continue;
      const gl: GuideLine = { id: o.id.slice(0, 40), x1: num(o.x1), y1: num(o.y1), x2: num(o.x2), y2: num(o.y2) };
      if (o.after === null) gl.after = null;
      else if (typeof o.after === 'string') gl.after = o.after.slice(0, 60);
      if (o.hidden === true) gl.hidden = true;
      if (typeof o.groupId === 'string') gl.groupId = o.groupId.slice(0, 60);
      if (asSym(o.symmetry)) gl.symmetry = asSym(o.symmetry);
      lines.push(gl);
    }
  }
  return circles.length || lines.length ? { circles, lines } : undefined;
}

export function sanitizeFills(raw: unknown): LogoFill[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: LogoFill[] = [];
  for (const f of raw.slice(0, MAX_FILLS)) {
    if (!f || typeof f !== 'object') continue;
    const o = f as Record<string, unknown>;
    if (typeof o.id !== 'string' || !Array.isArray(o.cond) || !Array.isArray(o.seed)) continue;
    const cond: FillCondition[] = [];
    for (const c of o.cond.slice(0, MAX_GUIDES * 2)) {
      if (c && typeof c === 'object' && typeof (c as FillCondition).id === 'string') cond.push({ id: (c as FillCondition).id, side: Boolean((c as FillCondition).side) });
    }
    const fill: LogoFill = { id: o.id.slice(0, 40), op: o.op === 'cut' ? 'cut' : 'add', cond, seed: [num(o.seed[0]), num(o.seed[1])] };
    if (o.after === null) fill.after = null;
    else if (typeof o.after === 'string') fill.after = o.after.slice(0, 60);
    if (typeof o.groupId === 'string') fill.groupId = o.groupId.slice(0, 60);
    if (asSym(o.symmetry)) fill.symmetry = asSym(o.symmetry);
    out.push(fill);
  }
  return out.length ? out : undefined;
}

// ── polygons ────────────────────────────────────────────────────────────────────────────────────────────────────────

const toPath = (pts: [number, number][]): CPath => pts.map(([x, y]) => ({ X: Math.round(x * CLIP_SCALE), Y: Math.round(y * CLIP_SCALE) }));

const rectPath = (): CPath => toPath([[0, 0], [SIZE, 0], [SIZE, SIZE], [0, SIZE]]);

function circlePath(c: GuideCircle): CPath {
  const n = Math.max(64, Math.min(720, Math.ceil(c.r * 0.9)));
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push([c.cx + Math.cos(a) * c.r, c.cy + Math.sin(a) * c.r]);
  }
  return toPath(pts);
}

function halfPlanePath(l: GuideLine, left: boolean): CPath | null {
  const dx = l.x2 - l.x1, dy = l.y2 - l.y1;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return null;
  const ux = dx / len, uy = dy / len;
  const sign = left ? 1 : -1;
  const nx = -uy * sign, ny = ux * sign;
  const a: [number, number] = [l.x1 - ux * FAR, l.y1 - uy * FAR];
  const b: [number, number] = [l.x1 + ux * FAR, l.y1 + uy * FAR];
  return toPath([a, b, [b[0] + nx * FAR, b[1] + ny * FAR], [a[0] + nx * FAR, a[1] + ny * FAR]]);
}

function clip(type: number, subject: CPath[], clipPaths: CPath[]): CPath[] {
  const c = new ClipperLib.Clipper();
  c.AddPaths(subject, ClipperLib.PolyType.ptSubject, true);
  c.AddPaths(clipPaths, ClipperLib.PolyType.ptClip, true);
  const out = new ClipperLib.Paths();
  c.Execute(type, out, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero);
  return out as CPath[];
}

// ── regions (faces) ─────────────────────────────────────────────────────────────────────────────────────────────────

/** Which side of every guide a point is on. */
export function conditionsAt(guides: LogoGuides, x: number, y: number): FillCondition[] {
  const out: FillCondition[] = [];
  for (const c of guides.circles) out.push({ id: c.id, side: Math.hypot(x - c.cx, y - c.cy) < c.r });
  for (const l of guides.lines) out.push({ id: l.id, side: (l.x2 - l.x1) * (y - l.y1) - (l.y2 - l.y1) * (x - l.x1) > 0 });
  return out;
}

export const conditionKey = (cond: FillCondition[]) =>
  cond.map(c => `${c.id}${c.side ? '+' : '-'}`).sort().join('|');

const regionCache = new Map<string, CPath[]>();

/**
 * The region described by the conditions, as clipper paths (outer contour first, then its holes): the canvas, cut down by
 * every guide. Only the connected piece that contains the seed is returned (or the largest one when the guides moved).
 */
export function regionPaths(guides: LogoGuides | undefined, cond: FillCondition[], seed: [number, number]): CPath[] {
  if (!guides) return [];
  const circles = new Map(guides.circles.map(c => [c.id, c]));
  const lines = new Map(guides.lines.map(l => [l.id, l]));
  const sig = cond.filter(c => circles.has(c.id) || lines.has(c.id));
  const cacheKey =
    JSON.stringify([guides.circles.map(c => [c.id, c.cx, c.cy, c.r]), guides.lines.map(l => [l.id, l.x1, l.y1, l.x2, l.y2])]) +
    '#' + conditionKey(sig) + '#' + Math.round(seed[0]) + ',' + Math.round(seed[1]);
  const hit = regionCache.get(cacheKey);
  if (hit) return hit;

  let area: CPath[] = [rectPath()];
  for (const c of sig) {
    if (area.length === 0) break;
    const circle = circles.get(c.id);
    if (circle) {
      area = clip(c.side ? ClipperLib.ClipType.ctIntersection : ClipperLib.ClipType.ctDifference, area, [circlePath(circle)]);
      continue;
    }
    const half = halfPlanePath(lines.get(c.id) as GuideLine, c.side);
    if (half) area = clip(ClipperLib.ClipType.ctIntersection, area, [half]);
  }

  let result: CPath[] = [];
  if (area.length > 0) {
    const tree = new ClipperLib.PolyTree();
    const cl = new ClipperLib.Clipper();
    cl.AddPaths(area, ClipperLib.PolyType.ptSubject, true);
    cl.Execute(ClipperLib.ClipType.ctUnion, tree, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero);
    const pt = { X: Math.round(seed[0] * CLIP_SCALE), Y: Math.round(seed[1] * CLIP_SCALE) };
    const outers = tree.Childs() as any[];
    const areaOf = (p: CPath) => Math.abs(ClipperLib.Clipper.Area(p));
    let pick: any = null;
    for (const o of outers) {
      if (ClipperLib.Clipper.PointInPolygon(pt, o.Contour()) === 0) continue;
      const inHole = (o.Childs() as any[]).some(h => ClipperLib.Clipper.PointInPolygon(pt, h.Contour()) !== 0);
      if (!inHole) { pick = o; break; }
    }
    if (!pick) for (const o of outers) if (!pick || areaOf(o.Contour()) > areaOf(pick.Contour())) pick = o;
    if (pick) result = [pick.Contour() as CPath, ...(pick.Childs() as any[]).map(h => h.Contour() as CPath)];
  }

  if (regionCache.size > 300) regionCache.clear();
  regionCache.set(cacheKey, result);
  return result;
}

export const fillPaths = (guides: LogoGuides | undefined, fill: LogoFill): CPath[] => regionPaths(guides, fill.cond, fill.seed);

export function mirrorPaths(paths: CPath[], axis: 'x' | 'y'): CPath[] {
  const M = SIZE * CLIP_SCALE;
  return paths.map(p => [...p.map(pt => (axis === 'x' ? { X: M - pt.X, Y: pt.Y } : { X: pt.X, Y: M - pt.Y }))].reverse());
}

/** SVG path data (viewBox units) for clipper paths. */
export function pathsToD(paths: CPath[]): string {
  const f = (v: number) => String(Math.round(v) / CLIP_SCALE);
  return paths
    .filter(p => p.length >= 3)
    .map(p => `M${f(p[0].X)} ${f(p[0].Y)}` + p.slice(1).map(q => ` L${f(q.X)} ${f(q.Y)}`).join('') + ' Z')
    .join(' ');
}

/** Even-odd point test against compiled SVG path data (M/L/Z polygons as produced by pathsToD / compileLogo). */
export function pointInPathD(d: string, x: number, y: number): boolean {
  let inside = false;
  for (const ring of d.split('M').slice(1)) {
    const nums = (ring.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
    const pts: [number, number][] = [];
    for (let i = 0; i + 1 < nums.length; i += 2) pts.push([nums[i], nums[i + 1]]);
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

/**
 * The fills that cover the point (x, y): same condition AND the same connected piece.
 * A condition can describe several disconnected pieces; only the piece a fill was made in (its seed) counts.
 */
export function fillsAt(guides: LogoGuides | undefined, fills: LogoFill[] | undefined, x: number, y: number): LogoFill[] {
  if (!guides || !fills || fills.length === 0) return [];
  const condNow = conditionsAt(guides, x, y);
  const keyNow = conditionKey(condNow);
  const areaOfPaths = (paths: CPath[]) => Math.abs(paths.reduce((sum, p) => sum + ClipperLib.Clipper.Area(p), 0));
  let faceArea: number | null = null;
  return fills.filter((f) => {
    if (!pointInPathD(pathsToD(regionPaths(guides, f.cond, f.seed)), x, y)) return false;
    if (conditionKey(f.cond) === keyNow) return true;
    // a fill made before more guides existed: it is this face when the newer guides do not split its region
    const ids = new Set(f.cond.map((c) => c.id));
    if (conditionKey(condNow.filter((c) => ids.has(c.id))) !== conditionKey(f.cond)) return false;
    if (faceArea === null) faceArea = areaOfPaths(regionPaths(guides, condNow, [x, y]));
    return Math.abs(areaOfPaths(regionPaths(guides, f.cond, f.seed)) - faceArea) <= 2 * CLIP_SCALE * CLIP_SCALE;
  });
}

/** Identity of the piece under the pointer (used to paint every piece once per stroke). */
export function faceKeyAt(guides: LogoGuides, x: number, y: number): string {
  const cond = conditionsAt(guides, x, y);
  return conditionKey(cond) + '@' + pathsToD(regionPaths(guides, cond, [x, y])).slice(0, 48);
}

// ── symmetry ────────────────────────────────────────────────────────────────────────────────────────────────────────


/** Mirrored copies of the guides for the document symmetry (display + snapping; fills are mirrored separately in the compiler). */
export function mirroredGuides(g: LogoGuides | undefined, sym: Sym): LogoGuides {
  const out: LogoGuides = { circles: [], lines: [] };
  if (!g) return out;
  const variantsOf = (mode: Sym): [boolean, boolean][] =>
    mode === 'vertical' ? [[true, false]] : mode === 'horizontal' ? [[false, true]] : mode === 'quad' ? [[true, false], [false, true], [true, true]] : [];
  const effective = (own?: Sym): Sym => (own && own !== 'none' ? own : sym);
  for (const c of g.circles) {
    if (c.hidden) continue;
    for (const [mx, my] of variantsOf(effective(c.symmetry))) {
      out.circles.push({ id: `${c.id}~${mx ? 'x' : ''}${my ? 'y' : ''}`, cx: round1(mx ? SIZE - c.cx : c.cx), cy: round1(my ? SIZE - c.cy : c.cy), r: c.r });
    }
  }
  for (const l of g.lines) {
    if (l.hidden) continue;
    for (const [mx, my] of variantsOf(effective(l.symmetry))) {
      const fx = (x: number) => round1(mx ? SIZE - x : x);
      const fy = (y: number) => round1(my ? SIZE - y : y);
      out.lines.push({ id: `${l.id}~${mx ? 'x' : ''}${my ? 'y' : ''}`, x1: fx(l.x1), y1: fy(l.y1), x2: fx(l.x2), y2: fy(l.y2) });
    }
  }
  return out;
}

/** Guides plus their mirrored copies. */
export function withMirroredGuides(g: LogoGuides | undefined, sym: Sym): LogoGuides | undefined {
  if (!g) return g;
  const m = mirroredGuides(g, sym);
  return { circles: [...g.circles, ...m.circles], lines: [...g.lines, ...m.lines] };
}

/**
 * Painting on a mirrored half: with a symmetry on, a click in a half that holds none of the original guides is folded back into the
 * half that does (the fill is mirrored anyway). Guides on both halves: the point is used as it is.
 */
export function foldPointForSymmetry(g: LogoGuides | undefined, sym: Sym, x: number, y: number): [number, number] {
  if (!g || sym === 'none') return [x, y];
  const pts: [number, number][] = [...g.circles.map((c): [number, number] => [c.cx, c.cy]), ...g.lines.flatMap((l): [number, number][] => [[l.x1, l.y1], [l.x2, l.y2]])];
  const mid = SIZE / 2;
  let fx = x, fy = y;
  if (sym === 'vertical' || sym === 'quad') {
    const right = pts.some(([px]) => px > mid + 1), left = pts.some(([px]) => px < mid - 1);
    if (x > mid && left && !right) fx = SIZE - x;
    else if (x < mid && right && !left) fx = SIZE - x;
  }
  if (sym === 'horizontal' || sym === 'quad') {
    const bottom = pts.some(([, py]) => py > mid + 1), top = pts.some(([, py]) => py < mid - 1);
    if (y > mid && top && !bottom) fy = SIZE - y;
    else if (y < mid && bottom && !top) fy = SIZE - y;
  }
  return [fx, fy];
}

// ── snapping ────────────────────────────────────────────────────────────────────────────────────────────────────────

type P = [number, number];

function circleCircle(a: GuideCircle, b: GuideCircle): P[] {
  const dx = b.cx - a.cx, dy = b.cy - a.cy;
  const d = Math.hypot(dx, dy);
  if (d < 1e-6 || d > a.r + b.r + 0.5 || d < Math.abs(a.r - b.r) - 0.5) return [];
  const x = (a.r * a.r - b.r * b.r + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, a.r * a.r - x * x));
  const mx = a.cx + (dx * x) / d, my = a.cy + (dy * x) / d;
  if (h < 0.3) return [[mx, my]];
  return [[mx + (-dy * h) / d, my + (dx * h) / d], [mx - (-dy * h) / d, my - (dx * h) / d]];
}

function circleLine(c: GuideCircle, l: GuideLine): P[] {
  const dx = l.x2 - l.x1, dy = l.y2 - l.y1;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return [];
  const ux = dx / len, uy = dy / len;
  const t = (c.cx - l.x1) * ux + (c.cy - l.y1) * uy;
  const px = l.x1 + ux * t, py = l.y1 + uy * t;
  const dist = Math.hypot(c.cx - px, c.cy - py);
  if (dist > c.r + 0.5) return [];
  const h = Math.sqrt(Math.max(0, c.r * c.r - dist * dist));
  if (h < 0.3) return [[px, py]];
  return [[px + ux * h, py + uy * h], [px - ux * h, py - uy * h]];
}

function lineLine(a: GuideLine, b: GuideLine): P[] {
  const d1x = a.x2 - a.x1, d1y = a.y2 - a.y1, d2x = b.x2 - b.x1, d2y = b.y2 - b.y1;
  const den = d1x * d2y - d1y * d2x;
  if (Math.abs(den) < 1e-9) return [];
  const t = ((b.x1 - a.x1) * d2y - (b.y1 - a.y1) * d2x) / den;
  return [[a.x1 + d1x * t, a.y1 + d1y * t]];
}

/** Centres, the four quadrant points of each circle, and all intersections and tangent points. */
export function guideSnapPoints(g: LogoGuides | undefined): P[] {
  if (!g) return [];
  const pts: P[] = [];
  for (const c of g.circles) pts.push([c.cx, c.cy], [c.cx + c.r, c.cy], [c.cx - c.r, c.cy], [c.cx, c.cy + c.r], [c.cx, c.cy - c.r]);
  for (let i = 0; i < g.circles.length; i++) {
    for (let j = i + 1; j < g.circles.length; j++) pts.push(...circleCircle(g.circles[i], g.circles[j]));
    for (const l of g.lines) pts.push(...circleLine(g.circles[i], l));
  }
  for (let i = 0; i < g.lines.length; i++) for (let j = i + 1; j < g.lines.length; j++) pts.push(...lineLine(g.lines[i], g.lines[j]));
  return pts.filter(([x, y]) => x > -50 && x < SIZE + 50 && y > -50 && y < SIZE + 50);
}

export function snapToGuides(x: number, y: number, g: LogoGuides | undefined, tol = 16): P | null {
  let best: P | null = null;
  let bestD = tol;
  for (const p of guideSnapPoints(g)) {
    const d = Math.hypot(p[0] - x, p[1] - y);
    if (d < bestD) { best = p; bestD = d; }
  }
  return best;
}

/** Radius for a new circle at (cx, cy): snaps to tangency with other circles, equal radii and guide points. */
export function snapRadius(cx: number, cy: number, r: number, g: LogoGuides | undefined, tol = 12): number {
  if (!g) return r;
  const candidates: number[] = [];
  for (const c of g.circles) {
    const d = Math.hypot(cx - c.cx, cy - c.cy);
    candidates.push(c.r, d + c.r, Math.abs(d - c.r));
    if (d > c.r) candidates.push(d - c.r);
  }
  for (const [px, py] of guideSnapPoints(g)) candidates.push(Math.hypot(cx - px, cy - py));
  let best = r, bestD = tol;
  for (const cand of candidates) {
    if (cand < 2) continue;
    const d = Math.abs(cand - r);
    if (d < bestD) { best = cand; bestD = d; }
  }
  return best;
}

// ── generators and export ───────────────────────────────────────────────────────────────────────────────────────────

/**
 * A spiral from circles: every circle is `ratio` times the previous one and touches it from the inside; the touching point
 * turns by 90° each step (ratio 0.618 gives the golden spiral of the Fibonacci arcs).
 */
export function spiralCircles(cx: number, cy: number, r0: number, ratio: number, count: number, startDeg: number, makeId: () => string): GuideCircle[] {
  const out: GuideCircle[] = [];
  let x = cx, y = cy, r = r0;
  for (let i = 0; i < count; i++) {
    if (i > 0) {
      const next = r * ratio;
      const a = ((startDeg + (i - 1) * 90) * Math.PI) / 180;
      x += (r - next) * Math.cos(a);
      y += (r - next) * Math.sin(a);
      r = next;
    }
    if (r < 2) break;
    out.push({ id: makeId(), cx: Math.round(x * 10) / 10, cy: Math.round(y * 10) / 10, r: Math.round(r * 10) / 10 });
  }
  return out;
}

/** The logo with its construction geometry on top, as in a brand construction sheet. */
export function exportConstructionSvg(guides: LogoGuides | undefined, pathD: string, fg: string, bg: string, title: string): string {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const lineEnds = (l: GuideLine) => {
    const dx = l.x2 - l.x1, dy = l.y2 - l.y1, len = Math.hypot(dx, dy) || 1;
    const ux = dx / len, uy = dy / len;
    return [l.x1 - ux * FAR, l.y1 - uy * FAR, l.x1 + ux * FAR, l.y1 + uy * FAR].map(v => Math.round(v * 10) / 10);
  };
  const stroke = 'stroke="#18181b" stroke-width="1.5" fill="none"';
  const g = guides
    ? [
        ...guides.circles.map(c => `<circle cx="${c.cx}" cy="${c.cy}" r="${c.r}" ${stroke}/>`),
        ...guides.lines.map(l => { const [a, b, c2, d] = lineEnds(l); return `<line x1="${a}" y1="${b}" x2="${c2}" y2="${d}" ${stroke}/>`; }),
        ...guides.circles.map(c => `<circle cx="${c.cx}" cy="${c.cy}" r="3" fill="#18181b"/>`)
      ].join('\n  ')
    : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${SIZE}" role="img" aria-label="${esc(title)} construction">
  <rect width="${SIZE}" height="${SIZE}" fill="${esc(bg)}"/>
  <path d="${pathD}" fill="${esc(fg)}" fill-rule="evenodd"/>
  ${g}
</svg>`;
}
