import type { FontParams } from './engine/params';
import type { StyleKey } from './engine/variants';
import type { LogoDoc } from './logoEngine';
import type { BrandColors } from './brandStore';

const FONT_DRAFT_KEY = 'brandhub_draft_font_v1';
const LOGO_DRAFT_KEY = 'brandhub_draft_logo_v1';
const BRAND_DRAFT_KEY = 'brandhub_draft_brand_v1';

export interface FontDraft {
  familyName: string;
  params: FontParams;
  style: StyleKey;
  updatedAt: number;
}

export interface LogoDraft {
  doc: LogoDoc;
  savedId?: string | null;
  updatedAt: number;
}

export interface BrandDraft {
  name: string;
  tagline: string;
  colors: BrandColors;
  logoDoc: LogoDoc;
  logoSource: string;
  fontName: string;
  fontParams: FontParams;
  fontSource: string;
  savedId?: string | null;
  updatedAt: number;
}

function readDraft<T>(key: string): T | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed as T;
  } catch {
    return null;
  }
}

function writeDraft<T>(key: string, value: T): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Safely ignore storage quota or private-mode errors.
  }
}

function removeDraft(key: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Safely ignore storage access errors.
  }
}

export function loadFontDraft(): FontDraft | null {
  const draft = readDraft<FontDraft>(FONT_DRAFT_KEY);
  if (!draft || typeof draft.familyName !== 'string' || !draft.params || typeof draft.updatedAt !== 'number') {
    return null;
  }
  return draft;
}

export function saveFontDraft(draft: Omit<FontDraft, 'updatedAt'>): void {
  writeDraft<FontDraft>(FONT_DRAFT_KEY, {
    ...draft,
    updatedAt: Date.now(),
  });
}

export function clearFontDraft(): void {
  removeDraft(FONT_DRAFT_KEY);
}

export function loadLogoDraft(): LogoDraft | null {
  const draft = readDraft<LogoDraft>(LOGO_DRAFT_KEY);
  if (!draft || !draft.doc || !Array.isArray(draft.doc.shapes) || typeof draft.updatedAt !== 'number') {
    return null;
  }
  return draft;
}

export function saveLogoDraft(draft: Omit<LogoDraft, 'updatedAt'>): void {
  writeDraft<LogoDraft>(LOGO_DRAFT_KEY, {
    ...draft,
    updatedAt: Date.now(),
  });
}

export function clearLogoDraft(): void {
  removeDraft(LOGO_DRAFT_KEY);
}

export function loadBrandDraft(): BrandDraft | null {
  const draft = readDraft<BrandDraft>(BRAND_DRAFT_KEY);
  if (!draft || typeof draft.name !== 'string' || !draft.colors || !draft.logoDoc || !draft.fontParams || typeof draft.updatedAt !== 'number') {
    return null;
  }
  return draft;
}

export function saveBrandDraft(draft: Omit<BrandDraft, 'updatedAt'>): void {
  writeDraft<BrandDraft>(BRAND_DRAFT_KEY, {
    ...draft,
    updatedAt: Date.now(),
  });
}

export function clearBrandDraft(): void {
  removeDraft(BRAND_DRAFT_KEY);
}

/**
 * Returns true when the event target is an editable form control or contentEditable element,
 * so global keyboard shortcuts never hijack typing.
 */
export function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || typeof HTMLElement === 'undefined') return false;
  if (!(target instanceof HTMLElement)) return false;

  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
    return true;
  }

  if (target.isContentEditable) {
    return true;
  }

  const contentEditable = target.getAttribute('contenteditable');
  if (contentEditable === '' || contentEditable === 'true') {
    return true;
  }

  return target.closest('[contenteditable="true"], [contenteditable=""]') !== null;
}
