import ClipperLib from 'clipper-lib';
import { LogoFill, LogoGuides, fillPaths, mirrorPaths } from './logoConstruction';

export const VIEWBOX_SIZE = 1000;
export const CENTER = 500;

export type LogoGridType = 'square' | 'iso' | 'golden' | 'free';
export type SymmetryMode = 'none' | 'vertical' | 'horizontal' | 'quad';
export type LogoShapeKind = 'circle' | 'rect' | 'polygon' | 'line';
export type LogoOperation = 'add' | 'cut' | 'intersect';

export interface LogoShape {
  id: string;
  kind: LogoShapeKind;
  op: LogoOperation;
  x: number;
  y: number;
  w: number;
  h: number;
  radius?: number;
  sides?: number;
  rotation?: number;
  strokeWidth?: number;
  points?: [number, number][];
  visible?: boolean;
  name?: string;
  groupId?: string;
  groupName?: string;
  symmetry?: SymmetryMode;
}

export interface LogoTraceImage {
  dataUrl: string;
  name: string;
  opacity: number;
  scale: number;
  x: number;
  y: number;
  rotation: number;
  locked: boolean;
}

export interface LogoDoc {
  name: string;
  grid: LogoGridType;
  gridSteps: number;
  symmetry: SymmetryMode;
  fgColor: string;
  bgColor: string;
  shapes: LogoShape[];
  /** construction circles and lines (not exported, see logoConstruction.ts) */
  guides?: LogoGuides;
  /** regions between the guides filled with the pen, applied after the shapes */
  fills?: LogoFill[];
}

export interface LogoHealthCheck {
  label: string;
  passed: boolean;
  detail: string;
}

export interface CompiledLogo {
  pathD: string;
  polygonCount: number;
  bounds: { minX: number; minY: number; maxX: number; maxY: number } | null;
  checks: LogoHealthCheck[];
}

type CPoint = { X: number; Y: number };
type CPath = CPoint[];

const SCALE = 10;
const PHI = 1.618033988749895;
const DEG_TO_RAD = Math.PI / 180;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function fmtNum(v: number): string {
  const r = round1(v);
  return Object.is(r, -0) ? '0' : String(r);
}

// ============================================================================
// Magnetic Grid Snapping & Grid Geometry
// ============================================================================

export function getGridPoints(grid: LogoGridType, steps: number): [number, number][] {
  const safeSteps = Math.max(2, Math.round(steps));
  const pts: [number, number][] = [];

  // 'free': no grid at all
  if (grid === 'free') return pts;

  if (grid === 'square') {
    const step = VIEWBOX_SIZE / safeSteps;
    for (let iy = 0; iy <= safeSteps; iy++) {
      const y = round1(iy * step);
      for (let ix = 0; ix <= safeSteps; ix++) {
        pts.push([round1(ix * step), y]);
      }
    }
    return pts;
  }

  if (grid === 'iso') {
    // 30° / 60° isometric triangular lattice centered at (500, 500) inside [40..960]
    const dy = VIEWBOX_SIZE / safeSteps;
    const dx = dy * (Math.sqrt(3) / 2);
    const minBound = 40;
    const maxBound = VIEWBOX_SIZE - 40;
    const maxCols = Math.ceil((CENTER - minBound) / dx) + 1;
    const maxRows = Math.ceil((CENTER - minBound) / dy) + 1;

    for (let col = -maxCols; col <= maxCols; col++) {
      const x = CENTER + col * dx;
      if (x < minBound - 0.5 || x > maxBound + 0.5) continue;
      const yOffset = Math.abs(col) % 2 === 1 ? dy / 2 : 0;
      for (let row = -maxRows; row <= maxRows; row++) {
        const y = CENTER + row * dy + yOffset;
        if (y < minBound - 0.5 || y > maxBound + 0.5) continue;
        pts.push([round1(x), round1(y)]);
      }
    }
    return pts;
  }

  // 'golden': center (500, 500) + concentric golden-ratio circles (r = 420 / 1.618^k, k = 0..4)
  // intersected with 16 radial angles (22.5° steps)
  pts.push([CENTER, CENTER]);
  const radialSteps = 16;
  for (let k = 0; k <= 4; k++) {
    const r = 420 / Math.pow(PHI, k);
    for (let i = 0; i < radialSteps; i++) {
      const angle = (i * 22.5 - 90) * DEG_TO_RAD;
      pts.push([round1(CENTER + Math.cos(angle) * r), round1(CENTER + Math.sin(angle) * r)]);
    }
  }
  return pts;
}

export function snapToGrid(
  x: number,
  y: number,
  grid: LogoGridType,
  steps: number
): [number, number] {
  const safeSteps = Math.max(2, Math.round(steps));

  // 'free': the pointer position is used as it is (only rounded)
  if (grid === 'free') return [round1(clamp(x, 0, VIEWBOX_SIZE)), round1(clamp(y, 0, VIEWBOX_SIZE))];

  if (grid === 'square') {
    const step = VIEWBOX_SIZE / safeSteps;
    const sx = clamp(Math.round(x / step) * step, 0, VIEWBOX_SIZE);
    const sy = clamp(Math.round(y / step) * step, 0, VIEWBOX_SIZE);
    return [round1(sx), round1(sy)];
  }

  const pts = getGridPoints(grid, safeSteps);
  let bestX = clamp(x, 0, VIEWBOX_SIZE);
  let bestY = clamp(y, 0, VIEWBOX_SIZE);
  let bestDistSq = Infinity;

  for (let i = 0; i < pts.length; i++) {
    const dx = pts[i][0] - x;
    const dy = pts[i][1] - y;
    const dSq = dx * dx + dy * dy;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestX = pts[i][0];
      bestY = pts[i][1];
    }
  }
  return [bestX, bestY];
}

// ============================================================================
// Symmetry Expansion
// ============================================================================

function normalizeAngle(deg: number): number {
  const m = ((deg % 360) + 360) % 360;
  return m === 0 ? 0 : m;
}

function isRotationEquivalent(shape: LogoShape, rotA: number, rotB: number): boolean {
  let period = 360;
  if (shape.kind === 'circle') {
    if (Math.abs(shape.w - shape.h) <= 1) return true;
    period = 180;
  } else if (shape.kind === 'rect') {
    period = Math.abs(shape.w - shape.h) <= 1 ? 90 : 180;
  } else if (shape.kind === 'polygon') {
    const sides = Math.max(3, Math.min(8, Math.round(shape.sides ?? 6)));
    period = 360 / sides;
  }
  const diff = Math.abs(normalizeAngle(rotA - rotB)) % period;
  return diff < 0.5 || Math.abs(diff - period) < 0.5;
}

function arePointListsSame(a: [number, number][], b: [number, number][]): boolean {
  if (a.length !== b.length) return false;
  let sameForward = true;
  let sameReverse = true;
  for (let i = 0; i < a.length; i++) {
    const rev = a.length - 1 - i;
    if (Math.hypot(a[i][0] - b[i][0], a[i][1] - b[i][1]) > 1) sameForward = false;
    if (Math.hypot(a[i][0] - b[rev][0], a[i][1] - b[rev][1]) > 1) sameReverse = false;
  }
  return sameForward || sameReverse;
}

function isDuplicateShape(a: LogoShape, b: LogoShape): boolean {
  if (a.kind !== b.kind || a.op !== b.op) return false;
  if (a.kind === 'line') {
    const pa = a.points ?? [];
    const pb = b.points ?? [];
    return arePointListsSame(pa, pb);
  }
  if (Math.abs(a.x - b.x) > 1 || Math.abs(a.y - b.y) > 1) return false;
  return isRotationEquivalent(a, a.rotation ?? 0, b.rotation ?? 0);
}

function mirrorShape(shape: LogoShape, mirrorX: boolean, mirrorY: boolean, suffix: string): LogoShape {
  const rot = shape.rotation ?? 0;
  let nextRot = rot;
  if (mirrorX && mirrorY) {
    nextRot = rot + 180;
  } else if (mirrorX) {
    nextRot = -rot;
  } else if (mirrorY) {
    nextRot = 180 - rot;
  }

  const nextX = mirrorX ? 2 * CENTER - shape.x : shape.x;
  const nextY = mirrorY ? 2 * CENTER - shape.y : shape.y;

  let nextPoints: [number, number][] | undefined;
  if (shape.points) {
    nextPoints = shape.points.map(([px, py]) => [
      mirrorX ? 2 * CENTER - px : px,
      mirrorY ? 2 * CENTER - py : py,
    ]);
  }

  return {
    ...shape,
    id: `${shape.id}__${suffix}`,
    x: round1(nextX),
    y: round1(nextY),
    rotation: round1(nextRot),
    ...(nextPoints ? { points: nextPoints } : {}),
  };
}

export function expandSymmetry(shapes: LogoShape[], symmetry: SymmetryMode): LogoShape[] {
  if (symmetry === 'none' || shapes.length === 0) return shapes;

  const out: LogoShape[] = [];

  for (const shape of shapes) {
    const group: LogoShape[] = [shape];

    const tryAdd = (candidate: LogoShape) => {
      if (!group.some(existing => isDuplicateShape(existing, candidate))) {
        group.push(candidate);
      }
    };

    if (symmetry === 'vertical' || symmetry === 'quad') {
      tryAdd(mirrorShape(shape, true, false, 'sym_v'));
    }
    if (symmetry === 'horizontal' || symmetry === 'quad') {
      tryAdd(mirrorShape(shape, false, true, 'sym_h'));
    }
    if (symmetry === 'quad') {
      tryAdd(mirrorShape(shape, true, true, 'sym_vh'));
    }

    out.push(...group);
  }

  return out;
}

export function mirrorShapesAcrossCanvas(
  shapes: LogoShape[],
  axis: 'x' | 'y',
  makeId: (kind: LogoShapeKind) => string
): LogoShape[] {
  if (shapes.length === 0) return [];

  const mirroredGroupIds = new Map<string, string>();

  return shapes.map(s => {
    const nextId = makeId(s.kind);
    const rot = s.rotation ?? 0;
    const nextRot =
      s.kind === 'line'
        ? round1(normalizeAngle(-rot))
        : round1(normalizeAngle(axis === 'x' ? -rot : 180 - rot));
    const nextX = axis === 'x' ? round1(VIEWBOX_SIZE - s.x) : s.x;
    const nextY = axis === 'y' ? round1(VIEWBOX_SIZE - s.y) : s.y;

    let nextPoints: [number, number][] | undefined;
    if (s.points) {
      nextPoints = s.points.map(([px, py]): [number, number] => [
        axis === 'x' ? round1(VIEWBOX_SIZE - px) : px,
        axis === 'y' ? round1(VIEWBOX_SIZE - py) : py,
      ]);
    }

    let nextGroupId: string | undefined;
    if (s.groupId) {
      nextGroupId = mirroredGroupIds.get(s.groupId);
      if (!nextGroupId) {
        nextGroupId = `${s.groupId}-m-${nextId}`;
        mirroredGroupIds.set(s.groupId, nextGroupId);
      }
    }

    return {
      ...s,
      id: nextId,
      ...(s.groupId ? { groupId: nextGroupId } : {}),
      x: nextX,
      y: nextY,
      rotation: nextRot,
      ...(nextPoints ? { points: nextPoints } : {}),
    };
  });
}

export function flipShapesInPlace(shapes: LogoShape[], axis: 'x' | 'y'): LogoShape[] {
  if (shapes.length === 0) return [];

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const s of shapes) {
    if (s.kind === 'line' && s.points && s.points.length > 0) {
      const rot = s.rotation ?? 0;
      for (const [px, py] of s.points) {
        const [rx, ry] = rot ? rotatePt(px, py, s.x, s.y, rot) : [px, py];
        if (rx < minX) minX = rx;
        if (ry < minY) minY = ry;
        if (rx > maxX) maxX = rx;
        if (ry > maxY) maxY = ry;
      }
    } else {
      const hw = Math.max(0, s.w) / 2;
      const hh = Math.max(0, s.h) / 2;
      if (s.x - hw < minX) minX = s.x - hw;
      if (s.y - hh < minY) minY = s.y - hh;
      if (s.x + hw > maxX) maxX = s.x + hw;
      if (s.y + hh > maxY) maxY = s.y + hh;
    }
  }

  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;

  return shapes.map(s => {
    const rot = s.rotation ?? 0;
    const nextRot =
      s.kind === 'line'
        ? round1(normalizeAngle(-rot))
        : round1(normalizeAngle(axis === 'x' ? -rot : 180 - rot));
    const nextX = axis === 'x' ? round1(2 * cx - s.x) : s.x;
    const nextY = axis === 'y' ? round1(2 * cy - s.y) : s.y;

    let nextPoints: [number, number][] | undefined;
    if (s.points) {
      nextPoints = s.points.map(([px, py]): [number, number] => [
        axis === 'x' ? round1(2 * cx - px) : px,
        axis === 'y' ? round1(2 * cy - py) : py,
      ]);
    }

    return {
      ...s,
      x: nextX,
      y: nextY,
      rotation: nextRot,
      ...(nextPoints ? { points: nextPoints } : {}),
    };
  });
}

// ============================================================================
// Shape-to-Polygon Converters & Boolean Vector Composer
// ============================================================================

function rotatePt(px: number, py: number, cx: number, cy: number, deg: number): [number, number] {
  if (!deg) return [px, py];
  const rad = deg * DEG_TO_RAD;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = px - cx;
  const dy = py - cy;
  return [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos];
}

function toClipperPath(pts: [number, number][]): CPath {
  return pts.map(([x, y]) => ({
    X: Math.round(x * SCALE),
    Y: Math.round(y * SCALE),
  }));
}

function ensurePositiveOrientation(path: CPath): CPath {
  return ClipperLib.Clipper.Orientation(path) ? path : [...path].reverse();
}

function booleanDiff(outer: CPath, inner: CPath): CPath[] {
  const clipper = new ClipperLib.Clipper();
  clipper.AddPath(ensurePositiveOrientation(outer), ClipperLib.PolyType.ptSubject, true);
  clipper.AddPath(ensurePositiveOrientation(inner), ClipperLib.PolyType.ptClip, true);
  const solution = new ClipperLib.Paths();
  clipper.Execute(
    ClipperLib.ClipType.ctDifference,
    solution,
    ClipperLib.PolyFillType.pftNonZero,
    ClipperLib.PolyFillType.pftNonZero
  );
  return solution as CPath[];
}

function ellipsePoints(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  rotation: number,
  segments = 64
): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const px = cx + Math.cos(a) * rx;
    const py = cy + Math.sin(a) * ry;
    pts.push(rotatePt(px, py, cx, cy, rotation));
  }
  return pts;
}

function roundedRectPoints(
  cx: number,
  cy: number,
  w: number,
  h: number,
  radiusPx: number,
  rotation: number
): [number, number][] {
  const hw = w / 2;
  const hh = h / 2;
  const r = clamp(radiusPx, 0, Math.min(hw, hh));

  if (r <= 0.1) {
    const corners: [number, number][] = [
      [cx - hw, cy - hh],
      [cx + hw, cy - hh],
      [cx + hw, cy + hh],
      [cx - hw, cy + hh],
    ];
    return corners.map(([px, py]) => rotatePt(px, py, cx, cy, rotation));
  }

  const steps = 10;
  const pts: [number, number][] = [];
  const corners: { ccx: number; ccy: number; start: number; end: number }[] = [
    { ccx: cx + hw - r, ccy: cy - hh + r, start: -Math.PI / 2, end: 0 },
    { ccx: cx + hw - r, ccy: cy + hh - r, start: 0, end: Math.PI / 2 },
    { ccx: cx - hw + r, ccy: cy + hh - r, start: Math.PI / 2, end: Math.PI },
    { ccx: cx - hw + r, ccy: cy - hh + r, start: Math.PI, end: (Math.PI * 3) / 2 },
  ];

  for (const c of corners) {
    for (let i = 0; i <= steps; i++) {
      const a = c.start + ((c.end - c.start) * i) / steps;
      const px = c.ccx + Math.cos(a) * r;
      const py = c.ccy + Math.sin(a) * r;
      pts.push(rotatePt(px, py, cx, cy, rotation));
    }
  }
  return pts;
}

function regularPolygonPoints(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  sides: number,
  rotation: number
): [number, number][] {
  const n = Math.max(3, Math.min(8, Math.round(sides)));
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (i / n) * Math.PI * 2;
    const px = cx + Math.cos(a) * rx;
    const py = cy + Math.sin(a) * ry;
    pts.push(rotatePt(px, py, cx, cy, rotation));
  }
  return pts;
}

function shapeToClipperPaths(shape: LogoShape): CPath[] {
  const rot = shape.rotation ?? 0;
  const sw = shape.strokeWidth ?? 0;

  if (shape.kind === 'circle') {
    const rx = Math.max(1, shape.w / 2);
    const ry = Math.max(1, shape.h / 2);
    const outer = ensurePositiveOrientation(toClipperPath(ellipsePoints(shape.x, shape.y, rx, ry, rot, 64)));
    if (sw > 0 && sw < Math.min(rx, ry)) {
      const inner = ensurePositiveOrientation(
        toClipperPath(ellipsePoints(shape.x, shape.y, rx - sw, ry - sw, rot, 64))
      );
      return booleanDiff(outer, inner);
    }
    return [outer];
  }

  if (shape.kind === 'rect') {
    const w = Math.max(1, shape.w);
    const h = Math.max(1, shape.h);
    const rPct = clamp(shape.radius ?? 0, 0, 50);
    const rPx = Math.min(w, h) * (rPct / 100);
    const outer = ensurePositiveOrientation(
      toClipperPath(roundedRectPoints(shape.x, shape.y, w, h, rPx, rot))
    );
    if (sw > 0 && sw < Math.min(w, h) / 2) {
      const innerW = w - sw * 2;
      const innerH = h - sw * 2;
      const innerR = Math.max(0, rPx - sw);
      const inner = ensurePositiveOrientation(
        toClipperPath(roundedRectPoints(shape.x, shape.y, innerW, innerH, innerR, rot))
      );
      return booleanDiff(outer, inner);
    }
    return [outer];
  }

  if (shape.kind === 'polygon') {
    const rx = Math.max(1, shape.w / 2);
    const ry = Math.max(1, shape.h / 2);
    const sides = shape.sides ?? 6;
    const outer = ensurePositiveOrientation(
      toClipperPath(regularPolygonPoints(shape.x, shape.y, rx, ry, sides, rot))
    );
    if (sw > 0 && sw < Math.min(rx, ry)) {
      const co = new ClipperLib.ClipperOffset(2, 0.25 * SCALE);
      co.AddPath(outer, ClipperLib.JoinType.jtMiter, ClipperLib.EndType.etClosedPolygon);
      const innerPaths = new ClipperLib.Paths();
      co.Execute(innerPaths, -sw * SCALE);
      if (innerPaths.length > 0) {
        const clipper = new ClipperLib.Clipper();
        clipper.AddPath(outer, ClipperLib.PolyType.ptSubject, true);
        clipper.AddPaths(innerPaths, ClipperLib.PolyType.ptClip, true);
        const sol = new ClipperLib.Paths();
        clipper.Execute(
          ClipperLib.ClipType.ctDifference,
          sol,
          ClipperLib.PolyFillType.pftNonZero,
          ClipperLib.PolyFillType.pftNonZero
        );
        return sol as CPath[];
      }
    }
    return [outer];
  }

  if (shape.kind === 'line') {
    const rawPts = shape.points;
    if (!rawPts || rawPts.length < 2) return [];
    const lineSw = Math.max(1, shape.strokeWidth ?? 56);
    const transformed = rot
      ? rawPts.map(([px, py]) => rotatePt(px, py, shape.x, shape.y, rot))
      : rawPts;
    const co = new ClipperLib.ClipperOffset(2, 0.25 * SCALE);
    co.AddPath(
      toClipperPath(transformed),
      ClipperLib.JoinType.jtRound,
      ClipperLib.EndType.etOpenRound
    );
    const offsetPaths = new ClipperLib.Paths();
    co.Execute(offsetPaths, (lineSw / 2) * SCALE);
    return offsetPaths as CPath[];
  }

  return [];
}

function pathsToSvgD(paths: CPath[]): string {
  const parts: string[] = [];
  for (const path of paths) {
    if (path.length < 3) continue;
    let d = `M${fmtNum(path[0].X / SCALE)} ${fmtNum(path[0].Y / SCALE)}`;
    for (let i = 1; i < path.length; i++) {
      d += ` L${fmtNum(path[i].X / SCALE)} ${fmtNum(path[i].Y / SCALE)}`;
    }
    d += ' Z';
    parts.push(d);
  }
  return parts.join(' ');
}

function computeBounds(
  paths: CPath[]
): { minX: number; minY: number; maxX: number; maxY: number } | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let hasPoint = false;

  for (const path of paths) {
    for (const pt of path) {
      const x = pt.X / SCALE;
      const y = pt.Y / SCALE;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      hasPoint = true;
    }
  }

  if (!hasPoint) return null;
  return {
    minX: round1(minX),
    minY: round1(minY),
    maxX: round1(maxX),
    maxY: round1(maxY),
  };
}

function buildHealthChecks(
  expandedShapes: LogoShape[],
  polygonCount: number,
  bounds: { minX: number; minY: number; maxX: number; maxY: number } | null,
  pathD: string
): LogoHealthCheck[] {
  // 1. Silhouette clarity
  const silhouettePassed = polygonCount >= 1 && polygonCount <= 12;
  const silhouetteDetail =
    polygonCount === 0
      ? 'No compiled geometry yet'
      : silhouettePassed
        ? `${polygonCount} clean contour${polygonCount === 1 ? '' : 's'} (target 1–12)`
        : `${polygonCount} contours — simplify to ≤12 for instant recognition`;

  // 2. Balanced scale
  let fillPct = 0;
  let scalePassed = false;
  if (bounds) {
    const bw = bounds.maxX - bounds.minX;
    const bh = bounds.maxY - bounds.minY;
    fillPct = Math.round((Math.max(bw, bh) / VIEWBOX_SIZE) * 100);
    scalePassed = fillPct >= 35 && fillPct <= 92;
  }
  const scaleDetail = !bounds
    ? 'Add shapes to measure canvas fill'
    : scalePassed
      ? `Fills ${fillPct}% of canvas (ideal 35%–92%)`
      : `Fills ${fillPct}% of canvas (aim for 35%–92%)`;

  // 3. 16px Favicon legibility
  let minFeature = Infinity;
  for (const s of expandedShapes) {
    if (s.kind === 'line') {
      minFeature = Math.min(minFeature, s.strokeWidth ?? 56);
    } else {
      minFeature = Math.min(minFeature, s.w, s.h);
      if (s.strokeWidth && s.strokeWidth > 0) {
        minFeature = Math.min(minFeature, s.strokeWidth);
      }
    }
  }
  const faviconPassed = expandedShapes.length > 0 && minFeature >= 28;
  const faviconDetail =
    expandedShapes.length === 0
      ? 'Add shapes to check 16px legibility'
      : faviconPassed
        ? `Smallest stroke/feature is ${Math.round(minFeature)}u (≥28u)`
        : `Feature at ${Math.round(minFeature)}u (<28u) may vanish at 16px`;

  // 4. Clean inline SVG
  const svgPassed = pathD.length > 0;
  const svgDetail = svgPassed
    ? `Single merged vector path (${pathD.length} chars)`
    : 'Empty path — add at least one positive shape';

  return [
    { label: 'Silhouette clarity', passed: silhouettePassed, detail: silhouetteDetail },
    { label: 'Balanced scale', passed: scalePassed, detail: scaleDetail },
    { label: '16px Favicon legibility', passed: faviconPassed, detail: faviconDetail },
    { label: 'Clean inline SVG', passed: svgPassed, detail: svgDetail },
  ];
}

/** Flips the whole logo (shapes, guides, fills) on the canvas centre line. A mirrored line reverses its handedness, so line conditions swap sides. */
export function flipLogoDoc(doc: LogoDoc, axis: 'x' | 'y'): LogoDoc {
  const fx = (x: number) => (axis === 'x' ? VIEWBOX_SIZE - x : x);
  const fy = (y: number) => (axis === 'y' ? VIEWBOX_SIZE - y : y);
  const r1 = (v: number) => Math.round(v * 10) / 10;
  const lineIds = new Set((doc.guides?.lines ?? []).map((l) => l.id));
  return {
    ...doc,
    shapes: doc.shapes.map((sh) => ({
      ...sh,
      x: r1(fx(sh.x)),
      y: r1(fy(sh.y)),
      ...(sh.rotation !== undefined ? { rotation: r1(sh.kind === 'line' || axis === 'x' ? -(sh.rotation ?? 0) : 180 - (sh.rotation ?? 0)) } : axis === 'y' && sh.kind !== 'line' ? { rotation: 180 } : {}),
      ...(sh.points ? { points: sh.points.map(([px, py]): [number, number] => [r1(fx(px)), r1(fy(py))]) } : {}),
    })),
    ...(doc.guides
      ? {
          guides: {
            circles: doc.guides.circles.map((c) => ({ ...c, cx: r1(fx(c.cx)), cy: r1(fy(c.cy)) })),
            lines: doc.guides.lines.map((l) => ({ ...l, x1: r1(fx(l.x1)), y1: r1(fy(l.y1)), x2: r1(fx(l.x2)), y2: r1(fy(l.y2)) })),
          },
        }
      : {}),
    ...(doc.fills
      ? {
          fills: doc.fills.map((f) => ({
            ...f,
            seed: [r1(fx(f.seed[0])), r1(fy(f.seed[1]))] as [number, number],
            cond: f.cond.map((c) => (lineIds.has(c.id) ? { ...c, side: !c.side } : c)),
          })),
        }
      : {}),
  };
}

export function compileLogo(doc: LogoDoc): CompiledLogo {
  const visibleExpanded: LogoShape[] = [];
  let accum: CPath[] = [];

  const processShape = (shape: LogoShape) => {
    if (shape.visible === false) return;

    const sym: SymmetryMode =
      shape.symmetry && shape.symmetry !== 'none' ? shape.symmetry : doc.symmetry;
    const layerShapes = expandSymmetry([shape], sym);
    visibleExpanded.push(...layerShapes);

    const layerPaths: CPath[] = [];
    for (const ls of layerShapes) {
      layerPaths.push(...shapeToClipperPaths(ls));
    }
    if (layerPaths.length === 0) return;

    if (shape.op === 'add') {
      const clipper = new ClipperLib.Clipper();
      if (accum.length === 0) {
        clipper.AddPaths(layerPaths, ClipperLib.PolyType.ptSubject, true);
      } else {
        clipper.AddPaths(accum, ClipperLib.PolyType.ptSubject, true);
        clipper.AddPaths(layerPaths, ClipperLib.PolyType.ptClip, true);
      }
      const next = new ClipperLib.Paths();
      clipper.Execute(
        ClipperLib.ClipType.ctUnion,
        next,
        ClipperLib.PolyFillType.pftNonZero,
        ClipperLib.PolyFillType.pftNonZero
      );
      accum = next as CPath[];
    } else if (shape.op === 'cut') {
      if (accum.length > 0) {
        const clipper = new ClipperLib.Clipper();
        clipper.AddPaths(accum, ClipperLib.PolyType.ptSubject, true);
        clipper.AddPaths(layerPaths, ClipperLib.PolyType.ptClip, true);
        const next = new ClipperLib.Paths();
        clipper.Execute(
          ClipperLib.ClipType.ctDifference,
          next,
          ClipperLib.PolyFillType.pftNonZero,
          ClipperLib.PolyFillType.pftNonZero
        );
        accum = next as CPath[];
      }
    } else if (shape.op === 'intersect') {
      if (accum.length > 0) {
        const clipper = new ClipperLib.Clipper();
        clipper.AddPaths(accum, ClipperLib.PolyType.ptSubject, true);
        clipper.AddPaths(layerPaths, ClipperLib.PolyType.ptClip, true);
        const next = new ClipperLib.Paths();
        clipper.Execute(
          ClipperLib.ClipType.ctIntersection,
          next,
          ClipperLib.PolyFillType.pftNonZero,
          ClipperLib.PolyFillType.pftNonZero
        );
        accum = next as CPath[];
      }
    }
    };

  // Pen fills: regions between the construction guides (mirrored by the document symmetry); stacked with the shapes via fill.after
  const applyFill = (fill: NonNullable<LogoDoc['fills']>[number]) => {
    let layer: CPath[] = fillPaths(doc.guides, fill) as CPath[];
    if (layer.length === 0) return;
    const sym: SymmetryMode = fill.symmetry && fill.symmetry !== 'none' ? fill.symmetry : doc.symmetry;
    if (sym === 'vertical' || sym === 'quad') layer = [...layer, ...(mirrorPaths(layer, 'x') as CPath[])];
    if (sym === 'horizontal' || sym === 'quad') layer = [...layer, ...(mirrorPaths(layer, 'y') as CPath[])];
    const clipper = new ClipperLib.Clipper();
    if (fill.op === 'add') {
      if (accum.length === 0) clipper.AddPaths(layer, ClipperLib.PolyType.ptSubject, true);
      else {
        clipper.AddPaths(accum, ClipperLib.PolyType.ptSubject, true);
        clipper.AddPaths(layer, ClipperLib.PolyType.ptClip, true);
      }
    } else {
      if (accum.length === 0) return;
      clipper.AddPaths(accum, ClipperLib.PolyType.ptSubject, true);
      clipper.AddPaths(layer, ClipperLib.PolyType.ptClip, true);
    }
    const next = new ClipperLib.Paths();
    clipper.Execute(
      fill.op === 'add' ? ClipperLib.ClipType.ctUnion : ClipperLib.ClipType.ctDifference,
      next,
      ClipperLib.PolyFillType.pftNonZero,
      ClipperLib.PolyFillType.pftNonZero
    );
    accum = next as CPath[];
    };

  const fills = doc.fills ?? [];
  const shapeIds = new Set(doc.shapes.map((sh) => sh.id));
  // legacy Add fills (no anchor) sit below every layer, so layers above them (e.g. a Cut circle) can cut them; legacy Cut fills stay on top
  const atStart = (f: (typeof fills)[number]) => f.after === null || (f.after === undefined && f.op === 'add');
  for (const f of fills) if (atStart(f)) applyFill(f);
  for (const shape of doc.shapes) {
    processShape(shape);
    for (const f of fills) if (f.after === shape.id) applyFill(f);
  }
  // legacy fills (no anchor) and fills whose anchor layer is gone are applied last
  for (const f of fills) if ((f.after === undefined && f.op === 'cut') || (typeof f.after === 'string' && !shapeIds.has(f.after))) applyFill(f);

  if (accum.length === 0) {
    return {
      pathD: '',
      polygonCount: 0,
      bounds: null,
      checks: buildHealthChecks(visibleExpanded, 0, null, ''),
    };
  }

  const cleaned: CPath[] = (ClipperLib.Clipper.CleanPolygons(accum, 0.2 * SCALE) as CPath[]).filter(
    p => p.length >= 3
  );

  const pathD = pathsToSvgD(cleaned);
  const polygonCount = cleaned.length;
  const bounds = computeBounds(cleaned);
  const checks = buildHealthChecks(visibleExpanded, polygonCount, bounds, pathD);

  return { pathD, polygonCount, bounds, checks };
}

// ============================================================================
// Clean SVG & Favicon Exporters
// ============================================================================

function escapeXmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function exportCleanSvg(
  doc: LogoDoc,
  compiled: CompiledLogo,
  variant: 'brand' | 'black' | 'white' = 'brand'
): string {
  const fill =
    variant === 'black' ? '#000000' : variant === 'white' ? '#ffffff' : doc.fgColor;
  const ariaLabel = escapeXmlAttr(doc.name.trim() || 'Logo');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VIEWBOX_SIZE} ${VIEWBOX_SIZE}" role="img" aria-label="${ariaLabel}"><path d="${compiled.pathD}" fill="${escapeXmlAttr(fill)}" fill-rule="evenodd"/></svg>`;
}

export function exportFaviconSnippet(doc: LogoDoc, compiled: CompiledLogo): string {
  const svg = exportCleanSvg(doc, compiled, 'brand');
  return `<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,${encodeURIComponent(svg)}" />`;
}

// ============================================================================
// 4 Starter Templates
// ============================================================================

export const LOGO_TEMPLATES: {
  id: string;
  label: string;
  description: string;
  doc: LogoDoc;
}[] = [
  {
    id: 'golden-emblem',
    label: 'Golden Emblem',
    description: 'Golden-ratio ring with a clean diagonal cutout and centered focal dot.',
    doc: {
      name: 'Golden Emblem',
      grid: 'golden',
      gridSteps: 12,
      symmetry: 'none',
      fgColor: '#111827',
      bgColor: '#ffffff',
      shapes: [
        {
          id: 'ge-ring',
          kind: 'circle',
          op: 'add',
          x: 500,
          y: 500,
          w: 680,
          h: 680,
          strokeWidth: 96,
        },
        {
          id: 'ge-cut',
          kind: 'rect',
          op: 'cut',
          x: 685,
          y: 315,
          w: 280,
          h: 92,
          rotation: -45,
        },
        {
          id: 'ge-dot',
          kind: 'circle',
          op: 'add',
          x: 500,
          y: 500,
          w: 196,
          h: 196,
        },
      ],
    },
  },
  {
    id: 'iso-cube',
    label: 'Iso Cube',
    description: 'Geometric hexagon split by a negative-space Y-cutout into an isometric cube.',
    doc: {
      name: 'Iso Cube',
      grid: 'iso',
      gridSteps: 12,
      symmetry: 'none',
      fgColor: '#111827',
      bgColor: '#ffffff',
      shapes: [
        {
          id: 'ic-hex',
          kind: 'polygon',
          op: 'add',
          x: 500,
          y: 500,
          w: 720,
          h: 720,
          sides: 6,
          rotation: 0,
        },
        {
          id: 'ic-cut-down',
          kind: 'line',
          op: 'cut',
          x: 500,
          y: 500,
          w: 0,
          h: 0,
          strokeWidth: 44,
          points: [
            [500, 500],
            [500, 880],
          ],
        },
        {
          id: 'ic-cut-left',
          kind: 'line',
          op: 'cut',
          x: 500,
          y: 500,
          w: 0,
          h: 0,
          strokeWidth: 44,
          points: [
            [500, 500],
            [170, 310],
          ],
        },
        {
          id: 'ic-cut-right',
          kind: 'line',
          op: 'cut',
          x: 500,
          y: 500,
          w: 0,
          h: 0,
          strokeWidth: 44,
          points: [
            [500, 500],
            [830, 310],
          ],
        },
      ],
    },
  },
  {
    id: 'squircle-mark',
    label: 'Squircle Mark',
    description: '28% rounded squircle badge with a bold geometric negative-space monogram cutout.',
    doc: {
      name: 'Squircle Mark',
      grid: 'square',
      gridSteps: 12,
      symmetry: 'none',
      fgColor: '#111827',
      bgColor: '#ffffff',
      shapes: [
        {
          id: 'sm-badge',
          kind: 'rect',
          op: 'add',
          x: 500,
          y: 500,
          w: 700,
          h: 700,
          radius: 28,
        },
        {
          id: 'sm-chevron',
          kind: 'line',
          op: 'cut',
          x: 500,
          y: 500,
          w: 0,
          h: 0,
          strokeWidth: 72,
          points: [
            [330, 690],
            [500, 310],
            [670, 690],
          ],
        },
        {
          id: 'sm-bar',
          kind: 'line',
          op: 'cut',
          x: 500,
          y: 500,
          w: 0,
          h: 0,
          strokeWidth: 64,
          points: [
            [415, 560],
            [585, 560],
          ],
        },
      ],
    },
  },
  {
    id: 'blank',
    label: 'Blank Canvas',
    description: 'Clean 12×12 square grid ready for from-scratch drawing or image tracing.',
    doc: {
      name: 'Untitled Mark',
      grid: 'square',
      gridSteps: 12,
      symmetry: 'none',
      fgColor: '#111827',
      bgColor: '#ffffff',
      shapes: [],
    },
  },
];
