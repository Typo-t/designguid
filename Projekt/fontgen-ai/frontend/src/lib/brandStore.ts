import { compileLogo, exportCleanSvg, type LogoDoc, VIEWBOX_SIZE } from './logoEngine';
import { type FontParams } from './engine/params';
import { renderFont } from './generate';
import { fileSlug } from './library';
import { zip as makeZip, type ZipEntry } from './zip';

// ============================================================================
// Data Types
// ============================================================================

export interface SavedLogo {
  id: string;
  name: string;
  createdAt: string;
  doc: LogoDoc;
}

export interface BrandColors {
  primary: string;
  accent: string;
  surface: string;
  ink: string;
}

export interface SavedBrandKit {
  id: string;
  name: string;
  tagline: string;
  createdAt: string;
  logoId: string | null;
  logoDoc: LogoDoc;
  fontName: string;
  fontParams: FontParams;
  colors: BrandColors;
}

// ============================================================================
// Editorial Palette Presets
// ============================================================================

export const DEFAULT_BRAND_COLORS: BrandColors = {
  primary: '#a13114',
  accent: '#0f766e',
  surface: '#f8f6f2',
  ink: '#18181b',
};

export const BRAND_PALETTE_PRESETS: { id: string; label: string; colors: BrandColors }[] = [
  {
    id: 'editorial-terracotta',
    label: 'Editorial Terracotta',
    colors: {
      primary: '#a13114',
      accent: '#0f766e',
      surface: '#f8f6f2',
      ink: '#18181b',
    },
  },
  {
    id: 'swiss-cobalt',
    label: 'Swiss Cobalt',
    colors: {
      primary: '#1d4ed8',
      accent: '#b45309',
      surface: '#f8fafc',
      ink: '#0f172a',
    },
  },
  {
    id: 'forest-studio',
    label: 'Forest Studio',
    colors: {
      primary: '#14532d',
      accent: '#9a3412',
      surface: '#f6f7f4',
      ink: '#141715',
    },
  },
  {
    id: 'obsidian-amber',
    label: 'Obsidian Amber',
    colors: {
      primary: '#d97706',
      accent: '#38bdf8',
      surface: '#111318',
      ink: '#f4f4f5',
    },
  },
  {
    id: 'monochrome-ink',
    label: 'Monochrome Ink',
    colors: {
      primary: '#18181b',
      accent: '#4f46e5',
      surface: '#ffffff',
      ink: '#09090b',
    },
  },
];

// ============================================================================
// LocalStorage Persistence
// ============================================================================

const LOGOS_STORAGE_KEY = 'brandhub_logos_v1';
const KITS_STORAGE_KEY = 'brandhub_kits_v1';

function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function readStorage<T>(key: string): T[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function writeStorage<T>(key: string, items: T[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(items));
  } catch {
    // Ignore storage quota or private-mode errors safely.
  }
}

export function loadSavedLogos(): SavedLogo[] {
  return readStorage<SavedLogo>(LOGOS_STORAGE_KEY);
}

export function saveLogoToLibrary(doc: LogoDoc, existingId?: string): SavedLogo {
  const logos = loadSavedLogos();
  const clonedDoc = deepClone(doc);
  const name = clonedDoc.name.trim() || 'Untitled Logo';
  const now = new Date().toISOString();

  const existingIdx = existingId ? logos.findIndex(item => item.id === existingId) : -1;
  if (existingIdx >= 0) {
    const updated: SavedLogo = {
      ...logos[existingIdx],
      name,
      doc: clonedDoc,
    };
    const next = [...logos];
    next[existingIdx] = updated;
    writeStorage(LOGOS_STORAGE_KEY, next);
    return updated;
  }

  const created: SavedLogo = {
    id: existingId || generateId('logo'),
    name,
    createdAt: now,
    doc: clonedDoc,
  };
  writeStorage(LOGOS_STORAGE_KEY, [created, ...logos]);
  return created;
}

export function deleteSavedLogo(id: string): SavedLogo[] {
  const next = loadSavedLogos().filter(item => item.id !== id);
  writeStorage(LOGOS_STORAGE_KEY, next);
  return next;
}

export function loadSavedBrandKits(): SavedBrandKit[] {
  return readStorage<SavedBrandKit>(KITS_STORAGE_KEY);
}

export function saveBrandKit(
  kit: Omit<SavedBrandKit, 'id' | 'createdAt'>,
  existingId?: string
): SavedBrandKit {
  const kits = loadSavedBrandKits();
  const cloned = deepClone(kit);
  const name = cloned.name.trim() || 'Untitled Brand';
  const now = new Date().toISOString();

  const existingIdx = existingId ? kits.findIndex(item => item.id === existingId) : -1;
  if (existingIdx >= 0) {
    const updated: SavedBrandKit = {
      ...kits[existingIdx],
      ...cloned,
      name,
    };
    const next = [...kits];
    next[existingIdx] = updated;
    writeStorage(KITS_STORAGE_KEY, next);
    return updated;
  }

  const created: SavedBrandKit = {
    ...cloned,
    id: existingId || generateId('kit'),
    name,
    createdAt: now,
  };
  writeStorage(KITS_STORAGE_KEY, [created, ...kits]);
  return created;
}

export function deleteSavedBrandKit(id: string): SavedBrandKit[] {
  const next = loadSavedBrandKits().filter(item => item.id !== id);
  writeStorage(KITS_STORAGE_KEY, next);
  return next;
}

// ============================================================================
// WCAG 2.1 Contrast Utility
// ============================================================================

function parseHexRgb(hex: string): [number, number, number] | null {
  if (typeof hex !== 'string') return null;
  const clean = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return [r, g, b];
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return [r, g, b];
  }
  return null;
}

function linearizeChannel(channel255: number): number {
  const c = channel255 / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function relativeLuminance(rgb: [number, number, number]): number {
  const r = linearizeChannel(rgb[0]);
  const g = linearizeChannel(rgb[1]);
  const b = linearizeChannel(rgb[2]);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(hexA: string, hexB: string): number {
  const rgbA = parseHexRgb(hexA);
  const rgbB = parseHexRgb(hexB);
  if (!rgbA || !rgbB) return 1;
  const lA = relativeLuminance(rgbA);
  const lB = relativeLuminance(rgbB);
  const lighter = Math.max(lA, lB);
  const darker = Math.min(lA, lB);
  return Math.round(((lighter + 0.05) / (darker + 0.05)) * 100) / 100;
}

// ============================================================================
// SVG Lockup & CSS Token Generators
// ============================================================================

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function buildLockupSvg(opts: {
  pathD: string;
  brandName: string;
  tagline?: string;
  layout: 'horizontal' | 'stacked' | 'icon';
  fgColor: string;
  bgColor?: string;
  markColor?: string;
  fontFamily?: string;
}): string {
  const brandName = (opts.brandName || 'Brand').trim();
  const tagline = (opts.tagline || '').trim();
  const fg = escapeXml(opts.fgColor || '#18181b');
  const markFill = escapeXml(opts.markColor || opts.fgColor || '#18181b');
  const bg = opts.bgColor ? escapeXml(opts.bgColor) : '';
  const fontStack = escapeXml(
    opts.fontFamily
      ? `'${opts.fontFamily.replace(/'/g, '')}', system-ui, -apple-system, sans-serif`
      : 'system-ui, -apple-system, sans-serif'
  );
  const label = escapeXml(tagline ? `${brandName} — ${tagline}` : brandName);

  if (opts.layout === 'icon') {
    const size = 512;
    const squircleR = Math.round(size * 0.28);
    const markScale = 352 / VIEWBOX_SIZE;
    const markOffset = Math.round((size - VIEWBOX_SIZE * markScale) / 2);
    const bgRect = bg
      ? `<rect width="${size}" height="${size}" rx="${squircleR}" ry="${squircleR}" fill="${bg}"/>`
      : '';
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" role="img" aria-label="${label}">${bgRect}<g transform="translate(${markOffset} ${markOffset}) scale(${markScale})"><path d="${opts.pathD}" fill="${markFill}" fill-rule="evenodd"/></g></svg>`;
  }

  if (opts.layout === 'stacked') {
    const estNameW = brandName.length * 36;
    const estTagW = tagline.length * 14;
    const width = Math.max(560, Math.ceil(Math.max(estNameW, estTagW) + 128));
    const height = tagline ? 480 : 424;
    const cx = Math.round(width / 2);
    const markSize = 216;
    const markScale = markSize / VIEWBOX_SIZE;
    const markX = Math.round((width - markSize) / 2);
    const markY = 56;
    const bgRect = bg ? `<rect width="${width}" height="${height}" fill="${bg}"/>` : '';
    const nameY = markY + markSize + 76;
    const taglineEl = tagline
      ? `<text x="${cx}" y="${nameY + 48}" text-anchor="middle" fill="${fg}" opacity="0.72" font-family="${fontStack}" font-size="22" font-weight="500" letter-spacing="0.06em">${escapeXml(tagline)}</text>`
      : '';
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="${label}">${bgRect}<g transform="translate(${markX} ${markY}) scale(${markScale})"><path d="${opts.pathD}" fill="${markFill}" fill-rule="evenodd"/></g><text x="${cx}" y="${nameY}" text-anchor="middle" fill="${fg}" font-family="${fontStack}" font-size="56" font-weight="700" letter-spacing="-0.02em">${escapeXml(brandName)}</text>${taglineEl}</svg>`;
  }

  // 'horizontal'
  const height = 256;
  const markSize = 152;
  const markScale = markSize / VIEWBOX_SIZE;
  const markX = 52;
  const markY = Math.round((height - markSize) / 2);
  const textX = markX + markSize + 40;
  const estNameW = brandName.length * 42;
  const estTagW = tagline.length * 14;
  const width = Math.max(760, Math.ceil(textX + Math.max(estNameW, estTagW) + 64));
  const bgRect = bg ? `<rect width="${width}" height="${height}" fill="${bg}"/>` : '';
  const nameY = tagline ? 124 : 148;
  const taglineEl = tagline
    ? `<text x="${textX}" y="170" fill="${fg}" opacity="0.72" font-family="${fontStack}" font-size="22" font-weight="500" letter-spacing="0.05em">${escapeXml(tagline)}</text>`
    : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="${label}">${bgRect}<g transform="translate(${markX} ${markY}) scale(${markScale})"><path d="${opts.pathD}" fill="${markFill}" fill-rule="evenodd"/></g><text x="${textX}" y="${nameY}" fill="${fg}" font-family="${fontStack}" font-size="64" font-weight="700" letter-spacing="-0.025em">${escapeXml(brandName)}</text>${taglineEl}</svg>`;
}

function rgbToHsl(r255: number, g255: number, b255: number): [number, number, number] {
  const r = r255 / 255;
  const g = g255 / 255;
  const b = b255 / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      default:
        h = (r - g) / d + 4;
        break;
    }
    h *= 60;
  }

  return [Math.round(h), Math.round(s * 100), Math.round(l * 100)];
}

export function buildBrandTokensCss(kit: {
  name: string;
  fontName: string;
  colors: BrandColors;
}): string {
  const brandName = (kit.name || 'Brand').trim();
  const fontFamily = (kit.fontName || brandName).trim().replace(/['"]/g, '');
  const primaryRgb = parseHexRgb(kit.colors.primary) ?? [161, 49, 20];
  const [h, s] = rgbToHsl(primaryRgb[0], primaryRgb[1], primaryRgb[2]);

  return `/* ==========================================================================
 * ${brandName} — Design Tokens
 * Aligned with GUIDES/KERN/design-tokens-mini.md (8pt Grid, Fluid Scale, Motion)
 * ========================================================================== */

:root {
  /* Brand Semantic Colors */
  --color-primary: ${kit.colors.primary};
  --color-accent: ${kit.colors.accent};
  --color-surface: ${kit.colors.surface};
  --color-ink: ${kit.colors.ink};

  /* Primary Scale (300 = Base hue from --color-primary) */
  --color-primary-100: hsl(${h}, ${s}%, 95%);
  --color-primary-200: hsl(${h}, ${s}%, 85%);
  --color-primary-300: ${kit.colors.primary};
  --color-primary-400: hsl(${h}, ${s}%, 45%);
  --color-primary-500: hsl(${h}, ${s}%, 30%);
  --color-primary-600: hsl(${h}, ${s}%, 20%);
  --color-primary-700: hsl(${h}, ${s}%, 10%);

  /* Neutral Scale */
  --color-neutral-100: hsl(0, 0%, 97%);
  --color-neutral-200: hsl(0, 0%, 90%);
  --color-neutral-300: hsl(0, 0%, 70%);
  --color-neutral-400: hsl(0, 0%, 50%);
  --color-neutral-500: hsl(0, 0%, 30%);
  --color-neutral-600: hsl(0, 0%, 15%);
  --color-neutral-700: hsl(0, 0%, 5%);

  /* Typography */
  --font-display: '${fontFamily}', system-ui, -apple-system, sans-serif;
  --font-base: '${fontFamily}', system-ui, -apple-system, sans-serif;
  --text-xs: 0.75rem;
  --text-sm: 0.875rem;
  --text-md: 1rem;
  --text-lg: 1.25rem;
  --text-xl: 1.5rem;
  --text-2xl: clamp(1.5rem, 2.5vw, 2rem);
  --text-3xl: clamp(2rem, 3.8vw, 2.5rem);
  --text-4xl: clamp(2.5rem, 5.5vw, 3.5rem);
  --leading-tight: 1.2;
  --leading-body: 1.6;
  --weight-regular: 400;
  --weight-medium: 500;
  --weight-bold: 700;

  /* Spacing (8pt Grid) */
  --space-100: 4px;
  --space-200: 8px;
  --space-300: 16px;
  --space-400: 24px;
  --space-500: 32px;
  --space-600: 48px;
  --space-700: 64px;
  --space-800: 96px;

  /* Fluid Section Spacing & Content Frame */
  --space-section-sm: clamp(2.5rem, 6vw, 4rem);
  --space-section: clamp(4rem, 9vw, 7.5rem);
  --space-section-lg: clamp(6rem, 12vw, 11rem);
  --content-max: 72rem;
  --measure: 65ch;
  --gutter-inline: clamp(1rem, 4vw, 2.5rem);

  /* Radii (Concentricity: R_inner = max(0px, R_outer - Padding - Border)) */
  --radius-squircle: 28%;
  --radius-squircle-sm: 20%;
  --radius-pill: 999px;
  --radius-sm: 4px;
  --radius-md: 8px;
  --radius-lg: 16px;

  /* Breakpoints & Overlays */
  --bp-mobile: 768px;
  --bp-tablet: 1024px;
  --bp-desktop: 1280px;
  --overlay-gutter: var(--gutter-inline);
  --menu-max-inline: 22rem;
  --sheet-max-block: 85svh;

  /* Motion (transitions.dev Free Tier — asymmetric: Open > Close) */
  --ease-smooth-out: cubic-bezier(0.22, 1, 0.36, 1);
  --ease-spring: cubic-bezier(0.34, 1.56, 0.64, 1);
  --dur-fast: 150ms;
  --dur-base: 250ms;
  --dur-slow: 400ms;
  --resize-dur: 300ms;
  --dropdown-open-dur: 200ms;
  --dropdown-close-dur: 150ms;
  --modal-open-dur: 250ms;
  --modal-close-dur: 150ms;
  --modal-scale: 0.96;
  --digit-dur: 500ms;
  --digit-stagger: 40ms;
  --digit-blur: 4px;
  --shake-dur: 400ms;
}

@media (prefers-reduced-motion: reduce) {
  :root {
    --dur-fast: 0ms;
    --dur-base: 0ms;
    --dur-slow: 0ms;
    --resize-dur: 0ms;
    --dropdown-open-dur: 0ms;
    --dropdown-close-dur: 0ms;
    --modal-open-dur: 0ms;
    --modal-close-dur: 0ms;
    --digit-dur: 0ms;
    --shake-dur: 0ms;
  }
}
`;
}

// ============================================================================
// Brand Kit ZIP Exporter
// ============================================================================

export async function buildBrandKitZip(kit: {
  name: string;
  tagline: string;
  logoDoc: LogoDoc;
  fontName: string;
  fontParams: FontParams;
  colors: BrandColors;
}): Promise<Blob> {
  const enc = new TextEncoder();
  const brandName = kit.name.trim() || kit.logoDoc.name.trim() || 'Brand';
  const fontName = kit.fontName.trim() || brandName;
  const slug = fileSlug(fontName).toLowerCase();

  const compiled = compileLogo(kit.logoDoc);
  const brandLogoDoc: LogoDoc = {
    ...kit.logoDoc,
    name: brandName,
    fgColor: kit.colors.primary,
    bgColor: kit.colors.surface,
  };

  const entries: ZipEntry[] = [
    {
      name: 'logo-mark-brand.svg',
      data: enc.encode(exportCleanSvg(brandLogoDoc, compiled, 'brand')),
    },
    {
      name: 'logo-mark-black.svg',
      data: enc.encode(exportCleanSvg(brandLogoDoc, compiled, 'black')),
    },
    {
      name: 'logo-mark-white.svg',
      data: enc.encode(exportCleanSvg(brandLogoDoc, compiled, 'white')),
    },
    {
      name: 'lockup-horizontal.svg',
      data: enc.encode(
        buildLockupSvg({
          pathD: compiled.pathD,
          brandName,
          tagline: kit.tagline,
          layout: 'horizontal',
          fgColor: kit.colors.ink,
          bgColor: kit.colors.surface,
          markColor: kit.colors.primary,
          fontFamily: fontName,
        })
      ),
    },
    {
      name: 'lockup-stacked.svg',
      data: enc.encode(
        buildLockupSvg({
          pathD: compiled.pathD,
          brandName,
          tagline: kit.tagline,
          layout: 'stacked',
          fgColor: kit.colors.ink,
          bgColor: kit.colors.surface,
          markColor: kit.colors.primary,
          fontFamily: fontName,
        })
      ),
    },
    {
      name: 'tokens.css',
      data: enc.encode(
        buildBrandTokensCss({
          name: brandName,
          fontName,
          colors: kit.colors,
        })
      ),
    },
    {
      name: 'brand-kit.json',
      data: enc.encode(
        JSON.stringify(
          {
            name: brandName,
            tagline: kit.tagline,
            exportedAt: new Date().toISOString(),
            colors: kit.colors,
            contrast: {
              inkOnSurface: contrastRatio(kit.colors.ink, kit.colors.surface),
              primaryOnSurface: contrastRatio(kit.colors.primary, kit.colors.surface),
              accentOnSurface: contrastRatio(kit.colors.accent, kit.colors.surface),
            },
            fontName,
            fontParams: kit.fontParams,
            logoDoc: brandLogoDoc,
          },
          null,
          2
        )
      ),
    },
  ];

  try {
    const rendered = renderFont(kit.fontParams, fontName, 'regular');
    if (rendered.buffer && rendered.buffer.byteLength > 0) {
      entries.push({
        name: `fonts/${slug}-regular.otf`,
        data: new Uint8Array(rendered.buffer),
      });
    }
  } catch {
    // Font rendering failed; still export the remaining Brand Kit assets cleanly.
  }

  return makeZip(entries);
}
