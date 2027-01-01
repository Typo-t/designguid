/**
 * Gradient & texture generator for the Brand Kit.
 *
 * One spec describes a background (linear / radial / conic / mesh gradient), a texture overlay (grain, clouds, paper, halftone,
 * lines, grid, waves) and an optional animation. The same spec produces an animated SVG (SMIL), a static SVG, a PNG,
 * and CSS / HTML / React code. Everything is generated locally; no external assets.
 */

export type FxBg = 'linear' | 'radial' | 'conic' | 'mesh' | 'aurora' | 'lava' | 'waves' | 'ripples' | 'liquid' | 'bokeh';
export type FxTexture = 'none' | 'grain' | 'clouds' | 'paper' | 'halftone' | 'lines' | 'grid' | 'waves';
export type FxBlend = 'normal' | 'overlay' | 'soft-light' | 'multiply' | 'screen' | 'hard-light';
export type FxAnim = 'none' | 'flow' | 'spin' | 'pulse' | 'hue' | 'shimmer' | 'shine';

export interface FxStop {
  color: string;
  /** 0..100 */
  pos: number;
}

export interface FxSpec {
  name: string;
  bg: FxBg;
  stops: FxStop[];
  /** CSS angle: 0 = to top, 90 = to right */
  angle: number;
  /** centre in % for radial / conic */
  cx: number;
  cy: number;
  /** radial radius in % of the box */
  size: number;
  /** mesh: number of colour blobs */
  blobs: number;
  /** mesh: softness, 0..100 */
  blur: number;
  seed: number;
  texture: FxTexture;
  texColor: string;
  texIntensity: number;
  texScale: number;
  texContrast: number;
  texBlend: FxBlend;
  texAngle: number;
  texFade: boolean;
  anim: FxAnim;
  /** seconds for one loop */
  speed: number;
  reverse: boolean;
  width: number;
  height: number;
  radius: number;
  /** the brand logo placed on top of the background */
  logo: boolean;
  /** longest side of the logo in % of the shorter canvas side */
  logoSize: number;
  logoX: number;
  logoY: number;
  /** 'auto' picks white or dark for contrast, otherwise a hex colour */
  logoColor: string;
  logoOpacity: number;
  logoShadow: number;
}

/** The logo mark as an SVG path (from compileLogo) with its bounds. */
export interface FxLogo {
  d: string;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  /** brand colours to try first for an 'auto' logo colour (e.g. surface, ink) */
  candidates?: string[];
}

export const FX_BGS: { id: FxBg; label: string }[] = [
  { id: 'linear', label: 'Linear' },
  { id: 'radial', label: 'Radial' },
  { id: 'conic', label: 'Conic' },
  { id: 'mesh', label: 'Mesh' },
];
/** Animated scenes: the palette drives a whole moving composition. */
export const FX_SCENES: { id: FxBg; label: string; count: string }[] = [
  { id: 'aurora', label: 'Aurora', count: 'Ribbons' },
  { id: 'lava', label: 'Lava', count: 'Blobs' },
  { id: 'waves', label: 'Waves', count: 'Layers' },
  { id: 'ripples', label: 'Ripples', count: 'Rings' },
  { id: 'liquid', label: 'Liquid', count: 'Detail' },
  { id: 'bokeh', label: 'Bokeh', count: 'Lights' },
];
export const isScene = (b: FxBg): boolean => FX_SCENES.some((sc) => sc.id === b);
export const FX_TEXTURES: { id: FxTexture; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'grain', label: 'Grain' },
  { id: 'clouds', label: 'Clouds' },
  { id: 'paper', label: 'Paper' },
  { id: 'halftone', label: 'Halftone' },
  { id: 'lines', label: 'Lines' },
  { id: 'grid', label: 'Grid' },
  { id: 'waves', label: 'Waves' },
];
export const FX_BLENDS: FxBlend[] = ['normal', 'overlay', 'soft-light', 'multiply', 'screen', 'hard-light'];
export const FX_ANIMS: { id: FxAnim; label: string }[] = [
  { id: 'none', label: 'Static' },
  { id: 'flow', label: 'Flow' },
  { id: 'spin', label: 'Spin' },
  { id: 'pulse', label: 'Pulse' },
  { id: 'hue', label: 'Hue shift' },
  { id: 'shimmer', label: 'Shimmer' },
  { id: 'shine', label: 'Shine' },
];
export const FX_SIZES: { id: string; label: string; w: number; h: number }[] = [
  { id: 'wide', label: '16:9', w: 1920, h: 1080 },
  { id: 'square', label: '1:1', w: 1080, h: 1080 },
  { id: 'portrait', label: '4:5', w: 1080, h: 1350 },
  { id: 'story', label: '9:16', w: 1080, h: 1920 },
  { id: 'banner', label: '3:1', w: 1800, h: 600 },
];

export const DEFAULT_FX: FxSpec = {
  name: 'Aurora',
  bg: 'mesh',
  stops: [
    { color: '#0f172a', pos: 0 },
    { color: '#7c3aed', pos: 35 },
    { color: '#06b6d4', pos: 70 },
    { color: '#f472b6', pos: 100 },
  ],
  angle: 135,
  cx: 50,
  cy: 50,
  size: 75,
  blobs: 5,
  blur: 60,
  seed: 7,
  texture: 'grain',
  texColor: '#ffffff',
  texIntensity: 35,
  texScale: 30,
  texContrast: 50,
  texBlend: 'overlay',
  texAngle: 45,
  texFade: false,
  anim: 'flow',
  speed: 14,
  reverse: false,
  width: 1920,
  height: 1080,
  radius: 0,
  logo: true,
  logoSize: 34,
  logoX: 50,
  logoY: 50,
  logoColor: 'auto',
  logoOpacity: 100,
  logoShadow: 25,
};

// ── helpers ─────────────────────────────────────────────────────────────────────────────────────────────────────────

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const r2 = (v: number) => Math.round(v * 100) / 100;

export function isHex(v: unknown): v is string {
  return typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v);
}
const hex = (v: unknown, fallback: string) => (isHex(v) ? v.toLowerCase() : fallback);

function rgb(h: string): [number, number, number] {
  return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
}
function toHex(r: number, g: number, b: number): string {
  const c = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

function sortedStops(spec: FxSpec): FxStop[] {
  return [...spec.stops].sort((a, b) => a.pos - b.pos);
}

/** Colour of the gradient at position t (0..1). */
export function sampleStops(spec: FxSpec, t: number): string {
  const s = sortedStops(spec);
  const p = clamp(t, 0, 1) * 100;
  if (p <= s[0].pos) return s[0].color;
  for (let i = 1; i < s.length; i++) {
    if (p <= s[i].pos) {
      const a = s[i - 1], b = s[i];
      const f = (p - a.pos) / Math.max(0.0001, b.pos - a.pos);
      const ca = rgb(a.color), cb = rgb(b.color);
      return toHex(ca[0] + (cb[0] - ca[0]) * f, ca[1] + (cb[1] - ca[1]) * f, ca[2] + (cb[2] - ca[2]) * f);
    }
  }
  return s[s.length - 1].color;
}

function rng(seed: number): () => number {
  let a = (seed * 2654435761) >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Clean a spec from storage, a preset or a random generator. */
export function normalizeSpec(raw: unknown): FxSpec {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_FX;
  const inList = <T extends string>(v: unknown, list: readonly T[], fb: T): T => (typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : fb);
  const stops: FxStop[] = Array.isArray(o.stops)
    ? (o.stops as unknown[])
        .slice(0, 6)
        .map((s) => {
          const so = (s && typeof s === 'object' ? s : {}) as Record<string, unknown>;
          return { color: hex(so.color, '#888888'), pos: clamp(num(so.pos, 0), 0, 100) };
        })
    : [];
  return {
    name: typeof o.name === 'string' ? o.name.slice(0, 40) : d.name,
    bg: inList(o.bg, ['linear', 'radial', 'conic', 'mesh', 'aurora', 'lava', 'waves', 'ripples', 'liquid', 'bokeh'] as const, d.bg),
    stops: stops.length >= 2 ? stops : d.stops.map((s) => ({ ...s })),
    angle: clamp(num(o.angle, d.angle), 0, 360),
    cx: clamp(num(o.cx, d.cx), 0, 100),
    cy: clamp(num(o.cy, d.cy), 0, 100),
    size: clamp(num(o.size, d.size), 10, 200),
    blobs: clamp(Math.round(num(o.blobs, d.blobs)), 2, 8),
    blur: clamp(num(o.blur, d.blur), 0, 100),
    seed: clamp(Math.round(num(o.seed, d.seed)), 0, 9999),
    texture: inList(o.texture, ['none', 'grain', 'clouds', 'paper', 'halftone', 'lines', 'grid', 'waves'] as const, d.texture),
    texColor: hex(o.texColor, d.texColor),
    texIntensity: clamp(num(o.texIntensity, d.texIntensity), 0, 100),
    texScale: clamp(num(o.texScale, d.texScale), 1, 100),
    texContrast: clamp(num(o.texContrast, d.texContrast), 0, 100),
    texBlend: inList(o.texBlend, FX_BLENDS, d.texBlend),
    texAngle: clamp(num(o.texAngle, d.texAngle), 0, 360),
    texFade: o.texFade === true,
    anim: inList(o.anim, ['none', 'flow', 'spin', 'pulse', 'hue', 'shimmer', 'shine'] as const, d.anim),
    speed: clamp(num(o.speed, d.speed), 2, 60),
    reverse: o.reverse === true,
    width: clamp(Math.round(num(o.width, d.width)), 64, 4096),
    height: clamp(Math.round(num(o.height, d.height)), 64, 4096),
    radius: clamp(Math.round(num(o.radius, d.radius)), 0, 400),
    logo: o.logo === undefined ? d.logo : o.logo === true,
    logoSize: clamp(num(o.logoSize, d.logoSize), 4, 95),
    logoX: clamp(num(o.logoX, d.logoX), 0, 100),
    logoY: clamp(num(o.logoY, d.logoY), 0, 100),
    logoColor: o.logoColor === 'auto' ? 'auto' : hex(o.logoColor, d.logoColor),
    logoOpacity: clamp(num(o.logoOpacity, d.logoOpacity), 5, 100),
    logoShadow: clamp(num(o.logoShadow, d.logoShadow), 0, 100),
  };
}


// ── animated scenes ─────────────────────────────────────────────────────────────────────────────────────────────────

const SPLINE = 'calcMode="spline" keySplines=".45 0 .55 1;.45 0 .55 1"';

/** One animated scene as SVG defs + body. `animate` false gives a static frame of the same composition. */
function sceneMarkup(spec: FxSpec, animate: boolean): { defs: string[]; body: string } {
  const W = spec.width, H = spec.height, m = Math.min(W, H), diag = Math.hypot(W, H);
  const cols = sortedStops(spec);
  // scene shapes use the lighter colours; the darkest one is the backdrop
  const col = (i: number) => (cols.length > 1 ? cols[1 + (((i - 1) % (cols.length - 1)) + (cols.length - 1)) % (cols.length - 1)].color : cols[0].color);
  const rand = rng(spec.seed + 101);
  const sp = spec.speed;
  const sgn = spec.reverse ? -1 : 1;
  const defs: string[] = [];
  let body = '';
  const vertical = `<linearGradient id="fxg" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="${H}">${gradStops(spec, false, '')}</linearGradient>`;

  if (spec.bg === 'aurora') {
    const n = spec.blobs + 1;
    defs.push(vertical, `<filter id="fxa" x="-40%" y="-80%" width="180%" height="260%"><feGaussianBlur stdDeviation="${r2(m * (0.03 + spec.blur / 100 * 0.07))}"/></filter>`);
    const ribbons: string[] = [];
    for (let i = 0; i < n; i++) {
      const cx = W * (0.08 + 0.84 * (n === 1 ? 0.5 : i / (n - 1))) + (rand() - 0.5) * W * 0.1;
      const cy = H * (0.28 + rand() * 0.42);
      const rx = W * (0.2 + rand() * 0.2), ry = H * (0.04 + rand() * 0.07), rot = r2((rand() - 0.5) * 40);
      const dx = W * (0.08 + rand() * 0.1) * sgn, dy = H * (0.05 + rand() * 0.07);
      const d = r2(sp * (0.75 + rand() * 0.6));
      const move = animate
        ? `<animateTransform attributeName="transform" type="translate" values="0 0;${r2(dx)} ${r2(-dy)};${r2(-dx)} ${r2(dy * 0.6)};0 0" dur="${d}s" repeatCount="indefinite" calcMode="spline" keyTimes="0;.33;.66;1" keySplines=".4 0 .6 1;.4 0 .6 1;.4 0 .6 1"/>`
        : '';
      const fade = animate ? `<animate attributeName="fill-opacity" values=".35;.9;.35" dur="${r2(d * 0.8)}s" repeatCount="indefinite" ${SPLINE} keyTimes="0;.5;1"/>` : '';
      ribbons.push(`<g>${move}<ellipse cx="${r2(cx)}" cy="${r2(cy)}" rx="${r2(rx)}" ry="${r2(ry)}" transform="rotate(${rot} ${r2(cx)} ${r2(cy)})" fill="${col(i + 1)}" fill-opacity="0.75" style="mix-blend-mode:screen">${fade}</ellipse></g>`);
    }
    body = `<rect width="${W}" height="${H}" fill="url(#fxg)"/><g filter="url(#fxa)">${ribbons.join('')}</g>`;
  } else if (spec.bg === 'lava') {
    const n = spec.blobs + 3;
    defs.push(vertical, `<filter id="fxo" x="-10%" y="-10%" width="120%" height="120%" color-interpolation-filters="sRGB"><feGaussianBlur in="SourceGraphic" stdDeviation="${r2(m * (0.04 + spec.blur / 100 * 0.04))}" result="b"/><feColorMatrix in="b" type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 20 -8" result="g"/><feComposite in="SourceGraphic" in2="g" operator="atop"/></filter>`);
    const blobs: string[] = [];
    for (let i = 0; i < n; i++) {
      const r = m * (0.09 + rand() * 0.12);
      const cx = W * (0.12 + rand() * 0.76);
      const top = H * (0.1 + rand() * 0.15), bot = H * (0.82 + rand() * 0.1);
      const d = r2(sp * (0.7 + rand() * 0.9));
      const sway = W * (0.03 + rand() * 0.05) * sgn;
      const begin = r2(-rand() * d);
      const move = animate
        ? `<animate attributeName="cy" values="${r2(bot)};${r2(top)};${r2(bot)}" dur="${d}s" begin="${begin}s" repeatCount="indefinite" ${SPLINE} keyTimes="0;.5;1"/><animate attributeName="cx" values="${r2(cx - sway)};${r2(cx + sway)};${r2(cx - sway)}" dur="${r2(d * 1.3)}s" begin="${begin}s" repeatCount="indefinite" ${SPLINE} keyTimes="0;.5;1"/>`
        : '';
      blobs.push(`<circle cx="${r2(cx)}" cy="${r2(top + (bot - top) * rand())}" r="${r2(r)}" fill="${col(i + 1)}">${move}</circle>`);
    }
    // a bottom "pool" that the blobs merge into
    blobs.push(`<ellipse cx="${W / 2}" cy="${H * 1.02}" rx="${W * 0.7}" ry="${H * 0.13}" fill="${col(1)}"/>`);
    body = `<rect width="${W}" height="${H}" fill="url(#fxg)"/><g filter="url(#fxo)">${blobs.join('')}</g>`;
  } else if (spec.bg === 'waves') {
    const L = clamp(spec.blobs, 3, 7);
    const N = 36;
    const wave = (yBase: number, amp: number, wl: number, phase: number) => {
      let d = `M0 ${H}L0 ${r2(yBase + amp * Math.sin(phase))}`;
      for (let j = 1; j <= N; j++) {
        const x = (W * j) / N;
        d += `L${r2(x)} ${r2(yBase + amp * Math.sin((2 * Math.PI * x) / wl + phase))}`;
      }
      return `${d}L${W} ${H}Z`;
    };
    defs.push(vertical);
    const layers: string[] = [];
    for (let i = 0; i < L; i++) {
      const yBase = H * (0.36 + (0.56 * i) / L);
      const amp = H * (0.05 + 0.035 * (L - i) / L) * (0.8 + rand() * 0.5);
      const wl = (W / (1 + i * 0.32)) * (0.8 + rand() * 0.4);
      const ph0 = rand() * Math.PI * 2;
      const d = r2(sp * (0.45 + (L - i) * 0.1));
      const dir = (i % 2 ? -1 : 1) * sgn;
      const frames = [0, 1, 2, 3].map((k) => wave(yBase, amp, wl, ph0 + dir * (k * Math.PI * 2) / 3));
      const anim = animate ? `<animate attributeName="d" values="${frames.join(';')}" dur="${d}s" repeatCount="indefinite"/>` : '';
      layers.push(`<path d="${frames[0]}" fill="${col(i + 1)}" fill-opacity="${r2(0.5 + (0.45 * i) / L)}">${anim}</path>`);
    }
    body = `<rect width="${W}" height="${H}" fill="url(#fxg)"/>${layers.join('')}`;
  } else if (spec.bg === 'ripples') {
    const K = spec.blobs + 1;
    const cx = r2((W * spec.cx) / 100), cy = r2((H * spec.cy) / 100);
    const R = diag * 0.6;
    defs.push(`<radialGradient id="fxg" gradientUnits="userSpaceOnUse" cx="${cx}" cy="${cy}" r="${r2(diag * 0.75)}">${gradStops(spec, false, '')}</radialGradient>`);
    const rings: string[] = [];
    for (let k = 0; k < K; k++) {
      const c = col(k + 1);
      const sw = r2(m * 0.014);
      if (animate) {
        const begin = r2(-(sp * k) / K);
        const vals = spec.reverse ? `${r2(R)};0` : `0;${r2(R)}`;
        rings.push(`<circle cx="${cx}" cy="${cy}" r="0" fill="none" stroke="${c}" stroke-width="${sw}" stroke-opacity="0"><animate attributeName="r" values="${vals}" dur="${sp}s" begin="${begin}s" repeatCount="indefinite"/><animate attributeName="stroke-opacity" values="0;.85;0" keyTimes="0;.15;1" dur="${sp}s" begin="${begin}s" repeatCount="indefinite"/><animate attributeName="stroke-width" values="${sw};${r2(sw * 3)}" dur="${sp}s" begin="${begin}s" repeatCount="indefinite"/></circle>`);
      } else {
        rings.push(`<circle cx="${cx}" cy="${cy}" r="${r2((R * (k + 0.6)) / K)}" fill="none" stroke="${c}" stroke-width="${r2(sw * (1 + k / K * 2))}" stroke-opacity="${r2(0.85 - (0.7 * k) / K)}"/>`);
      }
    }
    body = `<rect width="${W}" height="${H}" fill="url(#fxg)"/>${rings.join('')}`;
  } else if (spec.bg === 'liquid') {
    // the palette is stretched into two bands and pushed around by an animated noise field
    const st = sortedStops(spec);
    const doubled = [...st.map((x) => ({ color: x.color, pos: x.pos / 2 })), ...[...st].reverse().map((x) => ({ color: x.color, pos: 50 + (100 - x.pos) / 2 }))];
    const a = (spec.angle * Math.PI) / 180;
    const dx = Math.sin(a), dy = -Math.cos(a);
    const L = (Math.abs(W * Math.sin(a)) + Math.abs(H * Math.cos(a))) * 1.3;
    defs.push(`<linearGradient id="fxg" gradientUnits="userSpaceOnUse" x1="${r2(W / 2 - (dx * L) / 2)}" y1="${r2(H / 2 - (dy * L) / 2)}" x2="${r2(W / 2 + (dx * L) / 2)}" y2="${r2(H / 2 + (dy * L) / 2)}">${doubled.map((x) => `<stop offset="${r2(x.pos / 100)}" stop-color="${x.color}"/>`).join('')}</linearGradient>`);
    const f1 = r2((0.0016 + (spec.blobs / 8) * 0.0026) * 10000) / 10000, f2 = r2(f1 * 1.7 * 10000) / 10000;
    const fa = `${f1} ${f2}`, fb = `${f2} ${f1}`;
    const turbAnim = animate ? `<animate attributeName="baseFrequency" values="${spec.reverse ? `${fb};${fa};${fb}` : `${fa};${fb};${fa}`}" dur="${sp}s" repeatCount="indefinite" ${SPLINE} keyTimes="0;.5;1"/>` : '';
    defs.push(`<filter id="fxw" x="-25%" y="-25%" width="150%" height="150%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency="${fa}" numOctaves="2" seed="${spec.seed}" result="n">${turbAnim}</feTurbulence><feDisplacementMap in="SourceGraphic" in2="n" scale="${r2(m * (0.4 + spec.blur / 100 * 0.5))}" xChannelSelector="R" yChannelSelector="G"/></filter>`);
    body = `<rect x="${r2(-W * 0.3)}" y="${r2(-H * 0.3)}" width="${r2(W * 1.6)}" height="${r2(H * 1.6)}" fill="url(#fxg)" filter="url(#fxw)"/>`;
  } else {
    // bokeh: soft lights drifting upward over the gradient
    const n = 16 + spec.blobs * 3;
    const a = (spec.angle * Math.PI) / 180;
    const dx = Math.sin(a), dy = -Math.cos(a);
    const L = Math.abs(W * Math.sin(a)) + Math.abs(H * Math.cos(a));
    defs.push(`<linearGradient id="fxg" gradientUnits="userSpaceOnUse" x1="${r2(W / 2 - (dx * L) / 2)}" y1="${r2(H / 2 - (dy * L) / 2)}" x2="${r2(W / 2 + (dx * L) / 2)}" y2="${r2(H / 2 + (dy * L) / 2)}">${gradStops(spec, false, '')}</linearGradient>`, `<filter id="fxk" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${r2(m * (0.002 + spec.blur / 100 * 0.008))}"/></filter>`);
    const dots: string[] = [];
    for (let i = 0; i < n; i++) {
      const t = rand();
      const r = m * (0.012 + t * t * 0.075);
      const cx = W * rand();
      const d = r2(sp * (0.7 + (1 - t) * 1.1));
      const begin = r2(-rand() * d);
      const sway = W * 0.02 * sgn;
      const c = col(1 + (i % Math.max(1, cols.length - 1)));
      const op = r2(0.16 + rand() * 0.5);
      const move = animate
        ? `<animate attributeName="cy" values="${r2(H + r)};${r2(-r)}" dur="${d}s" begin="${begin}s" repeatCount="indefinite"/><animate attributeName="cx" values="${r2(cx - sway)};${r2(cx + sway)};${r2(cx - sway)}" dur="${r2(d * 0.7)}s" begin="${begin}s" repeatCount="indefinite" ${SPLINE} keyTimes="0;.5;1"/>`
        : '';
      dots.push(`<circle cx="${r2(cx)}" cy="${r2(H * rand())}" r="${r2(r)}" fill="${c}" fill-opacity="${op}">${move}</circle>`);
    }
    body = `<rect width="${W}" height="${H}" fill="url(#fxg)"/><g filter="url(#fxk)" style="mix-blend-mode:screen">${dots.join('')}</g>`;
  }
  return { defs, body };
}

// ── logo placement ──────────────────────────────────────────────────────────────────────────────────────────────────

function luminance(h: string): number {
  const [r, g, b] = rgb(h).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const la = luminance(a), lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Lowest contrast of a colour against the gradient, sampled across the part of the canvas the logo usually covers. */
export function minContrastOnGradient(spec: FxSpec, color: string): number {
  let worst = Infinity;
  for (let i = 0; i <= 8; i++) worst = Math.min(worst, contrast(color, sampleStops(spec, 0.15 + (i / 8) * 0.7)));
  return worst;
}

/**
 * 'auto': the first brand colour (surface, ink) that reaches 3:1 on the gradient (large graphic, WCAG 1.4.11),
 * otherwise white or near-black, whichever contrasts more.
 */
export function resolveLogoColor(spec: FxSpec, logo?: FxLogo | null): string {
  if (spec.logoColor !== 'auto') return spec.logoColor;
  for (const c of logo?.candidates ?? []) if (isHex(c) && minContrastOnGradient(spec, c) >= 3) return c.toLowerCase();
  const w = minContrastOnGradient(spec, '#ffffff'), d = minContrastOnGradient(spec, '#111827');
  return w >= d ? '#ffffff' : '#111827';
}

function logoGeometry(spec: FxSpec, logo: FxLogo) {
  const bw = Math.max(1, logo.maxX - logo.minX), bh = Math.max(1, logo.maxY - logo.minY);
  const k = ((spec.logoSize / 100) * Math.min(spec.width, spec.height)) / Math.max(bw, bh);
  const cx = (spec.width * spec.logoX) / 100, cy = (spec.height * spec.logoY) / 100;
  const tx = cx - ((logo.minX + bw / 2) * k), ty = cy - ((logo.minY + bh / 2) * k);
  return { bw, bh, k, cx, cy, tx, ty, w: bw * k, h: bh * k };
}

const hasLogo = (spec: FxSpec, logo?: FxLogo | null): logo is FxLogo => Boolean(spec.logo && logo && logo.d);

// ── SVG ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

export interface SvgOptions {
  animated: boolean;
  logo?: FxLogo | null;
  /** rendered size in px (attributes only; the viewBox keeps the design size) */
  outWidth?: number;
}

function gradStops(spec: FxSpec, animate: boolean, dur: string): string {
  const s = sortedStops(spec);
  return s
    .map((st, i) => {
      const off = r2(st.pos / 100);
      let anim = '';
      if (animate && spec.anim === 'pulse' && i > 0) {
        const last = i === s.length - 1;
        const to = last ? r2(Math.max(0.35, off - 0.35)) : r2(clamp(off + (i % 2 ? 0.14 : -0.14), 0.02, 0.98));
        anim = `<animate attributeName="offset" values="${off};${to};${off}" dur="${dur}" repeatCount="indefinite" calcMode="spline" keyTimes="0;.5;1" keySplines=".45 0 .55 1;.45 0 .55 1"/>`;
      }
      return `<stop offset="${off}" stop-color="${st.color}">${anim}</stop>`;
    })
    .join('');
}

function texFilterColor(spec: FxSpec): string {
  const [r, g, b] = rgb(spec.texColor);
  return `${r2(r / 255)} ${r2(g / 255)} ${r2(b / 255)}`;
}

/** One cell of a pattern texture (halftone, lines, grid, waves), unrotated. */
function patternTile(spec: FxSpec): { s: number; tile: string } {
  const s = r2(6 + spec.texScale * 1.4);
  const ink = spec.texColor;
  const w = r2(0.6 + (spec.texContrast / 100) * (s * 0.22));
  let tile = '';
  if (spec.texture === 'halftone') {
    tile = `<circle cx="${s / 2}" cy="${s / 2}" r="${r2(s * (0.08 + (spec.texContrast / 100) * 0.3))}" fill="${ink}"/>`;
  } else if (spec.texture === 'lines') {
    tile = `<rect x="0" y="0" width="${s}" height="${w}" fill="${ink}"/>`;
  } else if (spec.texture === 'grid') {
    tile = `<path d="M${s} 0H0V${s}" fill="none" stroke="${ink}" stroke-width="${w}"/>`;
  } else {
    tile = `<path d="M0 ${s / 2}Q${s / 4} ${s * 0.1} ${s / 2} ${s / 2}T${s} ${s / 2}" fill="none" stroke="${ink}" stroke-width="${w}"/>`;
  }
  return { s, tile };
}

/** Builds the SVG markup. `animated` false removes all SMIL (static frame). */
export function buildSvg(spec: FxSpec, opts: SvgOptions): string {
  const W = spec.width, H = spec.height;
  const cxp = (W * spec.cx) / 100, cyp = (H * spec.cy) / 100;
  const diag = Math.hypot(W, H);
  const animate = opts.animated && spec.anim !== 'none';
  const dur = `${spec.speed}s`;
  const rev = spec.reverse;
  const defs: string[] = [];
  const body: string[] = [];
  const outW = opts.outWidth ?? W;
  const outH = Math.round((outW * H) / W);

  // ── background ──
  let bgInner = '';
  const a = (spec.angle * Math.PI) / 180;
  const dx = Math.sin(a), dy = -Math.cos(a);
  if (isScene(spec.bg)) {
    const sc = sceneMarkup(spec, animate);
    defs.push(...sc.defs);
    bgInner = sc.body;
  } else if (spec.bg === 'linear') {
    const L = Math.abs(W * Math.sin(a)) + Math.abs(H * Math.cos(a));
    const flow = animate && spec.anim === 'flow';
    const Lg = flow ? L * 0.6 : L;
    const x1 = r2(W / 2 - (dx * Lg) / 2), y1 = r2(H / 2 - (dy * Lg) / 2), x2 = r2(W / 2 + (dx * Lg) / 2), y2 = r2(H / 2 + (dy * Lg) / 2);
    let motion = '';
    if (flow) {
      const mx = r2(dx * 2 * Lg), my = r2(dy * 2 * Lg);
      motion = `<animateTransform attributeName="gradientTransform" type="translate" from="${rev ? `${mx} ${my}` : '0 0'}" to="${rev ? '0 0' : `${mx} ${my}`}" dur="${dur}" repeatCount="indefinite"/>`;
    } else if (animate && spec.anim === 'spin') {
      motion = `<animateTransform attributeName="gradientTransform" type="rotate" from="${rev ? 360 : 0} ${W / 2} ${H / 2}" to="${rev ? 0 : 360} ${W / 2} ${H / 2}" dur="${dur}" repeatCount="indefinite"/>`;
    }
    defs.push(`<linearGradient id="fxg" gradientUnits="userSpaceOnUse" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" spreadMethod="${flow ? 'reflect' : 'pad'}">${gradStops(spec, animate, dur)}${motion}</linearGradient>`);
    bgInner = `<rect width="${W}" height="${H}" fill="url(#fxg)"/>`;
  } else if (spec.bg === 'radial') {
    const r = r2((diag / 2) * (spec.size / 100));
    let motion = '';
    if (animate && (spec.anim === 'flow' || spec.anim === 'spin')) {
      const d = Math.min(W, H) * 0.18;
      const vx = rev ? `${cxp + d};${cxp - d};${cxp + d}` : `${cxp - d};${cxp + d};${cxp - d}`;
      const vy = rev ? `${cyp - d};${cyp + d};${cyp - d}` : `${cyp + d};${cyp - d};${cyp + d}`;
      motion = `<animate attributeName="cx" values="${vx}" dur="${dur}" repeatCount="indefinite" calcMode="spline" keyTimes="0;.5;1" keySplines=".45 0 .55 1;.45 0 .55 1"/><animate attributeName="cy" values="${vy}" dur="${r2(spec.speed * 1.37)}s" repeatCount="indefinite" calcMode="spline" keyTimes="0;.5;1" keySplines=".45 0 .55 1;.45 0 .55 1"/>`;
    }
    defs.push(`<radialGradient id="fxg" gradientUnits="userSpaceOnUse" cx="${r2(cxp)}" cy="${r2(cyp)}" r="${r}" fx="${r2(cxp)}" fy="${r2(cyp)}">${gradStops(spec, animate, dur)}${motion}</radialGradient>`);
    bgInner = `<rect width="${W}" height="${H}" fill="url(#fxg)"/>`;
  } else if (spec.bg === 'conic') {
    const N = 120;
    const R = diag;
    const start = ((spec.angle - 90) * Math.PI) / 180;
    const wedges: string[] = [];
    for (let i = 0; i < N; i++) {
      const t0 = i / N, t1 = (i + 1.6) / N; // slight overlap hides seams
      const a0 = start + t0 * Math.PI * 2, a1 = start + t1 * Math.PI * 2;
      const col = sampleStops(spec, (i + 0.5) / N);
      wedges.push(`<path d="M${r2(cxp)} ${r2(cyp)}L${r2(cxp + Math.cos(a0) * R)} ${r2(cyp + Math.sin(a0) * R)}L${r2(cxp + Math.cos(a1) * R)} ${r2(cyp + Math.sin(a1) * R)}Z" fill="${col}"/>`);
    }
    const spin = animate && (spec.anim === 'spin' || spec.anim === 'flow')
      ? `<animateTransform attributeName="transform" type="rotate" from="${rev ? 360 : 0} ${r2(cxp)} ${r2(cyp)}" to="${rev ? 0 : 360} ${r2(cxp)} ${r2(cyp)}" dur="${dur}" repeatCount="indefinite"/>`
      : '';
    bgInner = `<rect width="${W}" height="${H}" fill="${sampleStops(spec, 0)}"/><g>${wedges.join('')}${spin}</g>`;
  } else {
    // mesh: soft colour blobs on the first colour
    const rand = rng(spec.seed + 11);
    const blobs: string[] = [];
    const sd = r2((Math.min(W, H) * (0.02 + spec.blur / 100 * 0.16)));
    defs.push(`<filter id="fxb" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="${sd}"/></filter>`);
    const sorted = sortedStops(spec);
    for (let i = 0; i < spec.blobs; i++) {
      const col = sorted[(i + 1) % sorted.length].color;
      const ang = (i / spec.blobs) * Math.PI * 2 + rand() * 0.8;
      const rad = (0.12 + rand() * 0.28) * Math.min(W, H) * 1.3;
      const bx = W / 2 + Math.cos(ang) * W * (0.18 + rand() * 0.22);
      const by = H / 2 + Math.sin(ang) * H * (0.18 + rand() * 0.22);
      const d = Math.min(W, H) * (0.1 + rand() * 0.12);
      let motion = '';
      if (animate && (spec.anim === 'flow' || spec.anim === 'spin')) {
        const sx = rev ? -1 : 1;
        motion = `<animate attributeName="cx" values="${r2(bx)};${r2(bx + d * sx)};${r2(bx - d * sx)};${r2(bx)}" dur="${r2(spec.speed * (0.8 + i * 0.23))}s" repeatCount="indefinite" calcMode="spline" keyTimes="0;.33;.66;1" keySplines=".4 0 .6 1;.4 0 .6 1;.4 0 .6 1"/><animate attributeName="cy" values="${r2(by)};${r2(by - d)};${r2(by + d)};${r2(by)}" dur="${r2(spec.speed * (1.1 + i * 0.19))}s" repeatCount="indefinite" calcMode="spline" keyTimes="0;.33;.66;1" keySplines=".4 0 .6 1;.4 0 .6 1;.4 0 .6 1"/>`;
      } else if (animate && spec.anim === 'pulse') {
        motion = `<animate attributeName="r" values="${r2(rad)};${r2(rad * 1.35)};${r2(rad)}" dur="${r2(spec.speed * (0.8 + i * 0.2))}s" repeatCount="indefinite" calcMode="spline" keyTimes="0;.5;1" keySplines=".45 0 .55 1;.45 0 .55 1"/>`;
      }
      blobs.push(`<circle cx="${r2(bx)}" cy="${r2(by)}" r="${r2(rad)}" fill="${col}" fill-opacity="0.92">${motion}</circle>`);
    }
    const spin = animate && spec.anim === 'spin'
      ? `<animateTransform attributeName="transform" type="rotate" from="${rev ? 360 : 0} ${W / 2} ${H / 2}" to="${rev ? 0 : 360} ${W / 2} ${H / 2}" dur="${dur}" repeatCount="indefinite"/>`
      : '';
    bgInner = `<rect width="${W}" height="${H}" fill="${sorted[0].color}"/><g filter="url(#fxb)">${blobs.join('')}${spin}</g>`;
  }
  if (animate && spec.anim === 'hue') {
    defs.push(`<filter id="fxh" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feColorMatrix type="hueRotate" values="0"><animate attributeName="values" from="${rev ? 360 : 0}" to="${rev ? 0 : 360}" dur="${dur}" repeatCount="indefinite"/></feColorMatrix></filter>`);
    body.push(`<g filter="url(#fxh)">${bgInner}</g>`);
  } else {
    body.push(bgInner);
  }

  // ── shine sweep (any gradient) ──
  if (spec.anim === 'shine') {
    const bandW = r2(W * 0.45);
    defs.push(`<linearGradient id="fxsh" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".42"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>`);
    const sweep = opts.animated
      ? `<animateTransform attributeName="transform" type="translate" from="${spec.reverse ? `${r2(W + bandW)} 0` : `${-bandW} 0`}" to="${spec.reverse ? `${-bandW} 0` : `${r2(W + bandW)} 0`}" dur="${dur}" repeatCount="indefinite" calcMode="spline" keyTimes="0;1" keySplines=".45 0 .55 1"/>`
      : '';
    body.push(`<g transform="rotate(18 ${r2(W / 2)} ${r2(H / 2)})" style="mix-blend-mode:soft-light"><rect x="${opts.animated ? 0 : r2(W * 0.3)}" y="${r2(-H)}" width="${bandW}" height="${r2(H * 3)}" fill="url(#fxsh)">${sweep}</rect></g>`);
  }

  // ── texture ──
  if (spec.texture !== 'none' && spec.texIntensity > 0) {
    const op = r2(spec.texIntensity / 100);
    const blend = spec.texBlend === 'normal' ? '' : ` style="mix-blend-mode:${spec.texBlend}"`;
    const sc = spec.texScale, ct = spec.texContrast;
    const shimmer = animate && spec.anim === 'shimmer';
    let fill = '';
    let maskAttr = '';
    if (spec.texture === 'grain' || spec.texture === 'clouds' || spec.texture === 'paper') {
      let turb = '';
      const seedAnim = shimmer ? `<animate attributeName="seed" values="${Array.from({ length: 8 }, (_, i) => spec.seed + i * 3).join(';')}" dur="${r2(spec.speed / 4)}s" calcMode="discrete" repeatCount="indefinite"/>` : '';
      if (spec.texture === 'grain') {
        const f = r2(0.9 * (1 - sc / 110) + 0.05);
        const k = r2(1.5 + (ct / 100) * 7);
        turb = `<feTurbulence type="fractalNoise" baseFrequency="${f}" numOctaves="3" seed="${spec.seed}" stitchTiles="stitch">${seedAnim}</feTurbulence><feColorMatrix type="matrix" values="0 0 0 0 ${texFilterColor(spec).split(' ')[0]} 0 0 0 0 ${texFilterColor(spec).split(' ')[1]} 0 0 0 0 ${texFilterColor(spec).split(' ')[2]} ${k} 0 0 0 ${r2(0.5 - 0.5 * k)}"/>`;
      } else if (spec.texture === 'clouds') {
        const f = r2((0.02 * (1 - sc / 110) + 0.0015) * 10000) / 10000;
        const k = r2(1 + (ct / 100) * 4);
        turb = `<feTurbulence type="fractalNoise" baseFrequency="${f}" numOctaves="4" seed="${spec.seed}">${seedAnim}</feTurbulence><feColorMatrix type="matrix" values="0 0 0 0 ${texFilterColor(spec).split(' ')[0]} 0 0 0 0 ${texFilterColor(spec).split(' ')[1]} 0 0 0 0 ${texFilterColor(spec).split(' ')[2]} ${k} 0 0 0 ${r2(0.5 - 0.5 * k)}"/>`;
      } else {
        const f = r2(0.5 * (1 - sc / 110) + 0.03);
        turb = `<feTurbulence type="fractalNoise" baseFrequency="${f}" numOctaves="5" seed="${spec.seed}" result="n">${seedAnim}</feTurbulence><feDiffuseLighting in="n" lighting-color="${spec.texColor}" surfaceScale="${r2(0.6 + (ct / 100) * 3)}"><feDistantLight azimuth="45" elevation="58"/></feDiffuseLighting>`;
      }
      defs.push(`<filter id="fxt" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">${turb}</filter>`);
      fill = `<rect width="${W}" height="${H}" filter="url(#fxt)" opacity="${op}"${blend}/>`;
    } else {
      const { s, tile } = patternTile(spec);
      const move = shimmer ? `<animateTransform attributeName="patternTransform" type="translate" from="0 0" to="${spec.texture === 'lines' ? `0 ${s}` : `${s} ${s}`}" dur="${dur}" additive="sum" repeatCount="indefinite"/>` : '';
      defs.push(`<pattern id="fxp" width="${s}" height="${s}" patternUnits="userSpaceOnUse" patternTransform="rotate(${spec.texAngle})">${tile}${move}</pattern>`);
      if (spec.texFade) {
        const fa = (spec.texAngle * Math.PI) / 180;
        defs.push(`<linearGradient id="fxm" x1="${r2(0.5 - Math.sin(fa) / 2)}" y1="${r2(0.5 + Math.cos(fa) / 2)}" x2="${r2(0.5 + Math.sin(fa) / 2)}" y2="${r2(0.5 - Math.cos(fa) / 2)}"><stop offset="0" stop-color="#000"/><stop offset="1" stop-color="#fff"/></linearGradient><mask id="fxk"><rect width="${W}" height="${H}" fill="url(#fxm)"/></mask>`);
        maskAttr = ' mask="url(#fxk)"';
      }
      fill = `<rect width="${W}" height="${H}" fill="url(#fxp)" opacity="${op}"${maskAttr}${blend}/>`;
    }
    body.push(fill);
  }

  if (hasLogo(spec, opts.logo)) {
    const g = logoGeometry(spec, opts.logo);
    const color = resolveLogoColor(spec, opts.logo);
    const sh = spec.logoShadow;
    if (sh > 0) {
      const sd = r2(4 + (sh / 100) * Math.min(W, H) * 0.03);
      defs.push(`<filter id="fxs" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="${r2(sd * 0.5)}" stdDeviation="${sd}" flood-color="#000" flood-opacity="${r2(0.15 + (sh / 100) * 0.35)}"/></filter>`);
    }
    body.push(`<g${sh > 0 ? ' filter="url(#fxs)"' : ''} opacity="${r2(spec.logoOpacity / 100)}"><path transform="translate(${r2(g.tx)} ${r2(g.ty)}) scale(${r2(g.k * 1000) / 1000})" d="${opts.logo.d}" fill="${color}" fill-rule="evenodd"/></g>`);
  }

  const clip = spec.radius > 0 ? `<clipPath id="fxc"><rect width="${W}" height="${H}" rx="${spec.radius}" ry="${spec.radius}"/></clipPath>` : '';
  if (clip) defs.push(clip);
  const inner = body.join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" width="${outW}" height="${outH}" role="img" aria-label="${spec.name.replace(/[<>&"]/g, '')} gradient"><defs>${defs.join('')}</defs>${clip ? `<g clip-path="url(#fxc)">${inner}</g>` : inner}</svg>`;
}

export function svgDataUri(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** Renders the static frame to a PNG blob (scale multiplies the design size; the long edge is capped at 8192 px). */
export async function renderPng(spec: FxSpec, scale: number, logo?: FxLogo | null): Promise<Blob> {
  const cap = 8192 / Math.max(spec.width, spec.height);
  const k = Math.min(scale, cap);
  const w = Math.round(spec.width * k), h = Math.round(spec.height * k);
  const svg = buildSvg(spec, { animated: false, outWidth: w, logo });
  const img = new Image();
  img.decoding = 'async';
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Could not render the SVG'));
    img.src = svgDataUri(svg);
  });
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available');
  ctx.drawImage(img, 0, 0, w, h);
  return await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG export failed'))), 'image/png'));
}

// ── CSS / HTML / React ──────────────────────────────────────────────────────────────────────────────────────────────

function cssStops(spec: FxSpec, wrap = false): string {
  const s = sortedStops(spec).map((st) => `${st.color} ${r2(st.pos)}%`);
  if (wrap) s.push(`${sortedStops(spec)[0].color} 100%`);
  return s.join(', ');
}

function meshLayers(spec: FxSpec): { layers: string[]; positions: string[]; positionsB: string[]; base: string } {
  const rand = rng(spec.seed + 11);
  const sorted = sortedStops(spec);
  const layers: string[] = [];
  const positions: string[] = [];
  const positionsB: string[] = [];
  const spread = r2(40 + spec.blur * 0.3);
  for (let i = 0; i < spec.blobs; i++) {
    const col = sorted[(i + 1) % sorted.length].color;
    const ang = (i / spec.blobs) * Math.PI * 2 + rand() * 0.8;
    const x = clamp(50 + Math.cos(ang) * (18 + rand() * 24), 4, 96);
    const y = clamp(50 + Math.sin(ang) * (18 + rand() * 24), 4, 96);
    layers.push(`radial-gradient(circle at ${r2(x)}% ${r2(y)}%, ${col} 0, transparent ${spread}%)`);
    const px = r2(rand() * 100), py = r2(rand() * 100);
    positions.push(`${px}% ${py}%`);
    positionsB.push(`${r2(100 - px)}% ${r2(100 - py)}%`);
  }
  return { layers, positions, positionsB, base: sorted[0].color };
}

const isNoise = (t: FxTexture) => t === 'grain' || t === 'clouds' || t === 'paper';

/** Noise textures (grain, clouds, paper) as a seamless tile for a CSS background. */
function noiseTileUri(spec: FxSpec): { uri: string; size: number } {
  const size = spec.texture === 'grain' ? 512 : 900;
  const t: FxSpec = { ...spec, bg: 'linear', stops: [{ color: '#000000', pos: 0 }, { color: '#000000', pos: 100 }], texIntensity: 100, texBlend: 'normal', anim: 'none', radius: 0, width: size, height: size };
  const svg = buildSvg(t, { animated: false, outWidth: size }).replace(/<rect width="\d+" height="\d+" fill="url\(#fxg\)"\/>/, '');
  return { uri: svgDataUri(svg).replace(/"/g, '%22'), size };
}

function patternTileUri(spec: FxSpec): { uri: string; size: number } {
  const { s, tile } = patternTile(spec);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 ${s} ${s}">${tile}</svg>`;
  return { uri: svgDataUri(svg).replace(/"/g, '%22'), size: s };
}

export function buildCss(spec: FxSpec, selector = '.fx-bg', logo?: FxLogo | null): string {
  const sceneOn = isScene(spec.bg);
  // scenes animate inside their own SVG background; the CSS keyframes below are for the plain gradients
  const anim = sceneOn ? 'none' : spec.anim;
  const dir = spec.reverse ? 'alternate-reverse' : 'alternate';
  const dur = `${spec.speed}s`;
  const lines: string[] = [];
  const usesProp = (spec.bg === 'linear' || spec.bg === 'conic') && anim === 'spin';
  let background = '';
  let size = '';
  let position = '';
  if (sceneOn) {
    const sceneSvg = buildSvg({ ...spec, texture: 'none', logo: false, radius: 0 }, { animated: spec.anim !== 'none' });
    background = `url("${svgDataUri(sceneSvg).replace(/"/g, '%22')}") center / cover no-repeat`;
  } else if (spec.bg === 'linear') {
    background = `linear-gradient(${usesProp ? `calc(var(--fx-a) + ${spec.angle}deg)` : `${spec.angle}deg`}, ${cssStops(spec)})`;
  } else if (spec.bg === 'radial') {
    background = `radial-gradient(ellipse ${spec.size}% ${spec.size}% at ${spec.cx}% ${spec.cy}%, ${cssStops(spec)})`;
  } else if (spec.bg === 'conic') {
    background = `conic-gradient(from ${usesProp ? `calc(var(--fx-a) + ${spec.angle}deg)` : `${spec.angle}deg`} at ${spec.cx}% ${spec.cy}%, ${cssStops(spec, true)})`;
  } else {
    const m = meshLayers(spec);
    background = `${m.layers.join(',\n    ')},\n    ${m.base}`;
    if (anim === 'flow' || anim === 'spin') {
      size = `background-size: ${m.layers.map(() => '160% 160%').join(', ')}, 100% 100%;`;
      position = `background-position: ${m.positions.join(', ')}, 0 0;`;
    }
  }
  let shineLayers = 0;
  if (anim === 'shine') {
    shineLayers = (spec.bg === 'mesh' ? meshLayers(spec).layers.length + 1 : 1) + 1;
    background = `linear-gradient(108deg, transparent 38%, rgba(255, 255, 255, 0.38) 50%, transparent 62%),\n    ${background}`;
  }
  const flowsBg = anim === 'flow' || (anim === 'spin' && !usesProp && spec.bg !== 'mesh');
  lines.push(`${selector} {\n  position: relative;\n  overflow: hidden;\n  width: 100%;\n  aspect-ratio: ${spec.width} / ${spec.height};${spec.radius ? `\n  border-radius: ${spec.radius}px;` : ''}\n  background: ${background};`);
  if (spec.bg === 'mesh' && size) lines.push(`  ${size}\n  ${position}`);
  if (flowsBg && spec.bg !== 'mesh') lines.push('  background-size: 200% 200%;');
  if (anim === 'flow' || (anim === 'spin' && !usesProp)) {
    lines.push(`  animation: fx-flow ${dur} ease-in-out infinite ${dir};`);
  } else if (usesProp) {
    lines.push(`  animation: fx-spin ${dur} linear infinite ${spec.reverse ? 'reverse' : 'normal'};`);
  } else if (anim === 'pulse') {
    lines.push(`  background-position: 50% 50%;\n  animation: fx-pulse ${dur} ease-in-out infinite;`);
  } else if (anim === 'hue') {
    lines.push(`  animation: fx-hue ${dur} linear infinite ${spec.reverse ? 'reverse' : 'normal'};`);
  } else if (anim === 'shine') {
    lines.push(`  background-size: 250% 100%${', 100% 100%'.repeat(shineLayers - 1)};\n  background-repeat: no-repeat;\n  animation: fx-shine ${dur} cubic-bezier(0.45, 0, 0.55, 1) infinite ${spec.reverse ? 'reverse' : 'normal'};`);
  }
  lines.push('}');
  if (spec.texture !== 'none' && spec.texIntensity > 0) {
    const shim = anim === 'shimmer';
    const blend = spec.texBlend !== 'normal' ? `\n  mix-blend-mode: ${spec.texBlend};` : '';
    if (isNoise(spec.texture)) {
      const n = noiseTileUri(spec);
      lines.push(
        `${selector}::after {\n  content: "";\n  position: absolute;\n  inset: ${shim ? '-20%' : '0'};\n  background-image: url("${n.uri}");\n  background-size: ${n.size}px ${n.size}px;\n  opacity: ${r2(spec.texIntensity / 100)};${blend}\n  pointer-events: none;${shim ? `\n  animation: fx-shimmer ${r2(spec.speed / 3)}s steps(1) infinite;` : ''}\n}`
      );
    } else {
      const p = patternTileUri(spec);
      const fa = (spec.texAngle * Math.PI) / 180;
      const fade = spec.texFade
        ? `\n  -webkit-mask-image: linear-gradient(${spec.texAngle}deg, transparent, #000);\n  mask-image: linear-gradient(${spec.texAngle}deg, transparent, #000);`
        : '';
      void fa;
      lines.push(
        `${selector}::after {\n  content: "";\n  position: absolute;\n  inset: -50%;\n  transform: rotate(${spec.texAngle}deg);\n  background-image: url("${p.uri}");\n  background-size: ${p.size}px ${p.size}px;\n  opacity: ${r2(spec.texIntensity / 100)};${blend}${fade}\n  pointer-events: none;${shim ? `\n  animation: fx-pattern ${dur} linear infinite;` : ''}\n}`
      );
      if (shim) lines.push(`@keyframes fx-pattern {\n  to { background-position: ${p.size}px ${p.size}px; }\n}`);
    }
  }
  if (hasLogo(spec, logo)) {
    const g = logoGeometry(spec, logo);
    const color = resolveLogoColor(spec, logo);
    const wp = r2((g.w / spec.width) * 100), hp = r2((g.h / spec.height) * 100);
    const pad = 2;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${r2(logo.minX - pad)} ${r2(logo.minY - pad)} ${r2(g.bw + pad * 2)} ${r2(g.bh + pad * 2)}"><path d="${logo.d}" fill="${color}" fill-rule="evenodd"/></svg>`;
    const sh = spec.logoShadow;
    lines.push(
      `${selector}::before {\n  content: "";\n  position: absolute;\n  z-index: 1;\n  left: ${r2(spec.logoX - wp / 2)}%;\n  top: ${r2(spec.logoY - hp / 2)}%;\n  width: ${wp}%;\n  height: ${hp}%;\n  background: url("${svgDataUri(svg).replace(/"/g, '%22')}") center / contain no-repeat;\n  opacity: ${r2(spec.logoOpacity / 100)};${sh > 0 ? `\n  filter: drop-shadow(0 ${r2(2 + sh * 0.1)}px ${r2(4 + sh * 0.3)}px rgba(0, 0, 0, ${r2(0.15 + (sh / 100) * 0.35)}));` : ''}\n  pointer-events: none;\n}`
    );
  }
  lines.push(`${selector} > * {\n  position: relative;\n  z-index: 1;\n}`);
  // keyframes
  if (anim === 'flow' || (anim === 'spin' && !usesProp)) {
    if (spec.bg === 'mesh') {
      const m = meshLayers(spec);
      lines.push(`@keyframes fx-flow {\n  from { background-position: ${m.positions.join(', ')}, 0 0; }\n  to { background-position: ${m.positionsB.join(', ')}, 0 0; }\n}`);
    } else {
      lines.push('@keyframes fx-flow {\n  from { background-position: 0% 50%; }\n  to { background-position: 100% 50%; }\n}');
    }
  }
  if (usesProp) {
    lines.push('@property --fx-a {\n  syntax: "<angle>";\n  inherits: false;\n  initial-value: 0deg;\n}');
    lines.push('@keyframes fx-spin {\n  to { --fx-a: 360deg; }\n}');
  }
  if (anim === 'shine') lines.push(`@keyframes fx-shine {\n  from { background-position: 150% 0${', 0 0'.repeat(shineLayers - 1)}; }\n  to { background-position: -50% 0${', 0 0'.repeat(shineLayers - 1)}; }\n}`);
  if (anim === 'pulse') lines.push('@keyframes fx-pulse {\n  0%, 100% { background-size: 100% 100%; }\n  50% { background-size: 150% 150%; }\n}');
  if (anim === 'hue') lines.push('@keyframes fx-hue {\n  to { filter: hue-rotate(360deg); }\n}');
  if (anim === 'shimmer' && isNoise(spec.texture)) {
    lines.push('@keyframes fx-shimmer {\n  0% { transform: translate(0, 0); }\n  20% { transform: translate(-6%, 4%); }\n  40% { transform: translate(5%, -5%); }\n  60% { transform: translate(-4%, -3%); }\n  80% { transform: translate(6%, 6%); }\n  100% { transform: translate(0, 0); }\n}');
  }
  lines.push('@media (prefers-reduced-motion: reduce) {\n  ' + selector + ',\n  ' + selector + '::after {\n    animation: none;\n  }\n}');
  return lines.join('\n\n');
}

export function buildHtml(spec: FxSpec, logo?: FxLogo | null): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${spec.name.replace(/[<>&]/g, '')}</title>
<style>
body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #111; }
${buildCss(spec, '.fx-bg', logo)}
</style>
</head>
<body>
<div class="fx-bg"></div>
</body>
</html>
`;
}

export function buildReact(spec: FxSpec, logo?: FxLogo | null): string {
  const css = buildCss(spec, '.fx-bg', logo).replace(/`/g, '\\`').replace(/\$\{/g, '\\${');
  return `import type { ReactNode } from 'react';

const css = \`
${css}
\`;

/** ${spec.name}: gradient + texture background. Children render above the texture. */
export function FxBackground({ children, className = '' }: { children?: ReactNode; className?: string }) {
  return (
    <div className={\`fx-bg \${className}\`}>
      <style>{css}</style>
      {children}
    </div>
  );
}
`;
}

// ── brand colours ───────────────────────────────────────────────────────────────────────────────────────────────────

export interface FxBrand {
  primary: string;
  accent: string;
  surface: string;
  ink: string;
}

/** Recolours a spec with the brand palette: ink -> primary -> accent -> surface, sampled at each stop's position. */
export function applyBrand(spec: FxSpec, brand: FxBrand): FxSpec {
  const ramp: FxSpec = {
    ...spec,
    stops: [
      { color: brand.ink, pos: 0 },
      { color: brand.primary, pos: 38 },
      { color: brand.accent, pos: 72 },
      { color: brand.surface, pos: 100 },
    ],
  };
  return normalizeSpec({
    ...spec,
    stops: spec.stops.map((st) => ({ pos: st.pos, color: sampleStops(ramp, st.pos / 100) })),
    // the texture ink follows the palette too: multiply darkens with ink, everything else lightens with surface
    texColor: spec.texBlend === 'multiply' ? brand.ink : brand.surface,
  });
}

// ── presets & randomiser ────────────────────────────────────────────────────────────────────────────────────────────

const preset = (p: Partial<FxSpec> & { name: string }): FxSpec => normalizeSpec({ ...DEFAULT_FX, ...p });

export const FX_PRESETS: FxSpec[] = [
  DEFAULT_FX,
  preset({ name: 'Sunset grain', bg: 'linear', angle: 160, stops: [{ color: '#1e1b4b', pos: 0 }, { color: '#be185d', pos: 45 }, { color: '#fb923c', pos: 80 }, { color: '#fde68a', pos: 100 }], texture: 'grain', texIntensity: 45, texContrast: 65, texBlend: 'overlay', anim: 'flow', speed: 18 }),
  preset({ name: 'Acid mesh', bg: 'mesh', stops: [{ color: '#0a0a0a', pos: 0 }, { color: '#a3e635', pos: 40 }, { color: '#22d3ee', pos: 70 }, { color: '#f0abfc', pos: 100 }], blobs: 6, blur: 70, texture: 'grain', texIntensity: 30, anim: 'flow', speed: 10, seed: 21 }),
  preset({ name: 'Midnight conic', bg: 'conic', angle: 0, stops: [{ color: '#0b1020', pos: 0 }, { color: '#3b82f6', pos: 30 }, { color: '#a78bfa', pos: 60 }, { color: '#0b1020', pos: 100 }], texture: 'clouds', texColor: '#ffffff', texIntensity: 22, texBlend: 'soft-light', anim: 'spin', speed: 24 }),
  preset({ name: 'Paper warm', bg: 'radial', cx: 30, cy: 25, size: 90, stops: [{ color: '#fff7ed', pos: 0 }, { color: '#fed7aa', pos: 55 }, { color: '#fb923c', pos: 100 }], texture: 'paper', texColor: '#ffffff', texIntensity: 55, texBlend: 'multiply', texScale: 40, anim: 'pulse', speed: 12 }),
  preset({ name: 'Halftone pop', bg: 'linear', angle: 120, stops: [{ color: '#fef08a', pos: 0 }, { color: '#f97316', pos: 55 }, { color: '#db2777', pos: 100 }], texture: 'halftone', texColor: '#111827', texIntensity: 35, texScale: 22, texContrast: 70, texBlend: 'multiply', texFade: true, texAngle: 45, anim: 'shimmer', speed: 8 }),
  preset({ name: 'Ocean lines', bg: 'linear', angle: 200, stops: [{ color: '#082f49', pos: 0 }, { color: '#0e7490', pos: 50 }, { color: '#67e8f9', pos: 100 }], texture: 'waves', texColor: '#ffffff', texIntensity: 22, texScale: 28, texContrast: 35, texBlend: 'soft-light', texAngle: 0, anim: 'flow', speed: 16 }),
  preset({ name: 'Blueprint', bg: 'radial', cx: 50, cy: 40, size: 100, stops: [{ color: '#1d4ed8', pos: 0 }, { color: '#172554', pos: 100 }], texture: 'grid', texColor: '#bfdbfe', texIntensity: 40, texScale: 18, texContrast: 18, texBlend: 'normal', anim: 'none' }),
  preset({ name: 'Neon hue', bg: 'mesh', stops: [{ color: '#111827', pos: 0 }, { color: '#ec4899', pos: 35 }, { color: '#6366f1', pos: 70 }, { color: '#22d3ee', pos: 100 }], blobs: 4, blur: 55, texture: 'none', anim: 'hue', speed: 20, seed: 3 }),
];

FX_PRESETS.push(
  preset({ name: 'Aurora borealis', bg: 'aurora', stops: [{ color: '#04121f', pos: 0 }, { color: '#22d3a6', pos: 35 }, { color: '#3b82f6', pos: 70 }, { color: '#c084fc', pos: 100 }], blobs: 5, blur: 55, texture: 'grain', texIntensity: 28, anim: 'flow', speed: 16, seed: 5 }),
  preset({ name: 'Lava lamp', bg: 'lava', stops: [{ color: '#1a0b2e', pos: 0 }, { color: '#ff4d6d', pos: 40 }, { color: '#ff9e00', pos: 75 }, { color: '#ffe066', pos: 100 }], blobs: 5, blur: 50, texture: 'grain', texIntensity: 20, anim: 'flow', speed: 12, seed: 9 }),
  preset({ name: 'Deep waves', bg: 'waves', stops: [{ color: '#03045e', pos: 0 }, { color: '#0077b6', pos: 40 }, { color: '#00b4d8', pos: 75 }, { color: '#caf0f8', pos: 100 }], blobs: 5, texture: 'none', anim: 'flow', speed: 10, seed: 2 }),
  preset({ name: 'Sonar ripples', bg: 'ripples', cx: 50, cy: 50, stops: [{ color: '#021a14', pos: 0 }, { color: '#0d9488', pos: 55 }, { color: '#5eead4', pos: 100 }], blobs: 5, texture: 'grid', texColor: '#99f6e4', texIntensity: 14, texScale: 16, texContrast: 15, texBlend: 'screen', anim: 'flow', speed: 8, seed: 4 }),
  preset({ name: 'Marble liquid', bg: 'liquid', angle: 35, stops: [{ color: '#0f0a1e', pos: 0 }, { color: '#6d28d9', pos: 38 }, { color: '#ec4899', pos: 70 }, { color: '#fde68a', pos: 100 }], blobs: 4, blur: 45, texture: 'grain', texIntensity: 24, anim: 'flow', speed: 18, seed: 12 }),
  preset({ name: 'Bokeh night', bg: 'bokeh', angle: 200, stops: [{ color: '#050816', pos: 0 }, { color: '#1e3a8a', pos: 40 }, { color: '#f472b6', pos: 75 }, { color: '#fde68a', pos: 100 }], blobs: 6, blur: 40, texture: 'grain', texIntensity: 22, anim: 'flow', speed: 14, seed: 17 }),
  preset({ name: 'Chrome shine', bg: 'linear', angle: 160, stops: [{ color: '#111827', pos: 0 }, { color: '#4b5563', pos: 45 }, { color: '#e5e7eb', pos: 100 }], texture: 'lines', texColor: '#ffffff', texIntensity: 10, texScale: 6, texContrast: 20, texBlend: 'soft-light', texAngle: 0, anim: 'shine', speed: 6 }),
);

export function randomSpec(base: FxSpec, brandColors?: string[]): FxSpec {
  const rand = rng(Math.floor(Math.random() * 1e6));
  const hues = Array.from({ length: 4 }, () => Math.floor(rand() * 360));
  const hsl = (h: number, s: number, l: number) => {
    const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
    const f = (n: number) => {
      const k = (n + h / 30) % 12;
      return l / 100 - a * Math.max(-1, Math.min(k - 3, Math.min(9 - k, 1)));
    };
    return toHex(f(0) * 255, f(8) * 255, f(4) * 255);
  };
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(rand() * list.length)];
  const colors = brandColors && brandColors.length >= 2 && rand() > 0.5
    ? brandColors.slice(0, 4)
    : [hsl(hues[0], 70, 12 + rand() * 10), hsl(hues[1], 75, 45 + rand() * 10), hsl(hues[2], 80, 55 + rand() * 10), hsl(hues[3], 85, 70 + rand() * 12)];
  return normalizeSpec({
    ...base,
    name: 'Random',
    bg: pick(['linear', 'radial', 'conic', 'mesh', 'aurora', 'lava', 'waves', 'ripples', 'liquid', 'bokeh'] as const),
    stops: colors.map((c, i) => ({ color: c, pos: Math.round((i / (colors.length - 1)) * 100) })),
    angle: Math.floor(rand() * 360),
    cx: 30 + rand() * 40,
    cy: 30 + rand() * 40,
    seed: Math.floor(rand() * 9999),
    blobs: 3 + Math.floor(rand() * 4),
    blur: 40 + rand() * 40,
    texture: pick(['grain', 'grain', 'clouds', 'paper', 'halftone', 'lines', 'waves'] as const),
    texIntensity: 20 + rand() * 40,
    texScale: 10 + rand() * 50,
    texContrast: 30 + rand() * 50,
    texBlend: pick(['overlay', 'soft-light', 'multiply'] as const),
    texAngle: Math.floor(rand() * 180),
    anim: pick(['flow', 'flow', 'spin', 'pulse', 'hue', 'shimmer', 'shine'] as const),
    speed: 8 + rand() * 20,
  });
}
