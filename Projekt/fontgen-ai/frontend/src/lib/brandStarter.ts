import { PRESETS, DEFAULT_PARAMS, FontParams, Preset } from './engine/params';
import { BRAND_PALETTE_PRESETS, SavedBrandKit } from './brandStore';
import { LOGO_TEMPLATES, LogoDoc } from './logoEngine';

/**
 * Brand Starter: a name and up to two moods become a complete first brand (font, palette, logo mark, brand kit).
 * The mapping is deliberately simple and transparent: every mood adds points to the options that fit it, the highest score wins.
 */

export interface Mood {
  id: string;
  label: string;
  hint: string;
}

export const MOODS: Mood[] = [
  { id: 'modern', label: 'Modern', hint: 'clean, current' },
  { id: 'warm', label: 'Warm', hint: 'friendly, human' },
  { id: 'bold', label: 'Bold', hint: 'strong, loud' },
  { id: 'elegant', label: 'Elegant', hint: 'refined, premium' },
  { id: 'playful', label: 'Playful', hint: 'fun, curious' },
  { id: 'technical', label: 'Technical', hint: 'precise, smart' },
  { id: 'calm', label: 'Calm', hint: 'quiet, trustworthy' },
  { id: 'natural', label: 'Natural', hint: 'organic, grounded' },
];

type Scores = Record<string, Partial<Record<string, number>>>;

const FONT_SCORES: Scores = {
  sans: { modern: 2, technical: 1, calm: 1 },
  rounded: { playful: 2, warm: 1, calm: 1 },
  soft: { warm: 2, calm: 2, natural: 1 },
  wax: { playful: 2, natural: 1 },
  serif: { elegant: 2, warm: 1, natural: 1 },
  slab: { bold: 1, technical: 1, warm: 1 },
  didone: { elegant: 3 },
  brutalist: { bold: 3 },
  'brutalist-slab': { bold: 2 },
  'brutalist-mono': { technical: 3, bold: 1 },
};

const PALETTE_SCORES: Scores = {
  'editorial-terracotta': { warm: 3, elegant: 1, natural: 1, playful: 1 },
  'swiss-cobalt': { modern: 3, technical: 3, calm: 1 },
  'forest-studio': { natural: 3, calm: 3 },
  'obsidian-amber': { bold: 3, elegant: 2 },
  'monochrome-ink': { modern: 1, elegant: 2, technical: 1, bold: 1 },
};

const TEMPLATE_SCORES: Scores = {
  'golden-emblem': { elegant: 2, calm: 2, natural: 2, warm: 1 },
  'iso-cube': { technical: 3, modern: 2, bold: 2 },
  'squircle-mark': { playful: 2, modern: 2, warm: 1 },
};

function best<T extends { id: string }>(items: T[], scores: Scores, moods: string[]): T {
  let pick = items[0];
  let top = -1;
  for (const it of items) {
    const s = moods.reduce((sum, m) => sum + (scores[it.id]?.[m] ?? 0), 0);
    if (s > top) {
      top = s;
      pick = it;
    }
  }
  return pick;
}

export interface StarterPlan {
  name: string;
  moods: string[];
  preset: Preset;
  paletteLabel: string;
  templateLabel: string;
  kit: SavedBrandKit;
  logoDoc: LogoDoc;
}

/** Builds the whole first brand from a name and 1-2 moods. Nothing is saved until the user saves the kit. */
export function planBrand(rawName: string, moodIds: string[]): StarterPlan {
  const name = rawName.trim() || 'My Brand';
  const moods = moodIds.length > 0 ? moodIds : ['modern'];
  const preset = best(PRESETS, FONT_SCORES, moods);
  const palette = best(BRAND_PALETTE_PRESETS, PALETTE_SCORES, moods);
  const template = best(LOGO_TEMPLATES.filter((t) => t.id !== 'blank'), TEMPLATE_SCORES, moods);
  const logoDoc = JSON.parse(JSON.stringify(template.doc)) as LogoDoc;
  logoDoc.name = name;
  const fontParams: FontParams = { ...DEFAULT_PARAMS, ...preset.params };
  const kit: SavedBrandKit = {
    id: '',
    name,
    tagline: moods.length ? `${MOODS.find((m) => m.id === moods[0])?.label ?? 'Modern'} identity` : 'Design System & Visual Identity',
    createdAt: new Date().toISOString(),
    logoId: null,
    logoDoc,
    fontName: preset.label,
    fontParams,
    colors: { ...palette.colors },
  };
  return { name, moods, preset, paletteLabel: palette.label, templateLabel: template.label, kit, logoDoc };
}
