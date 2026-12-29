import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const REPO_ROOT = path.resolve(process.cwd(), '../../..');
const OUT_DIR = path.resolve(process.cwd(), 'public/knowledge');

const EXCLUDED_DIRS = new Set([
  'Projekt',
  'Beispiele',
  'node_modules',
  'reports',
  'research_notes',
  '.git',
  '.github'
]);

const EXCLUDED_FILES = new Set(['MASTER_GUIDE.md']);

const ACCENTS = [
  'vermilion',
  'amber',
  'teal',
  'indigo',
  'emerald',
  'slate',
  'rose',
  'violet',
  'stone'
];

const KNOWN_GUIDE_SPECS = [
  {
    id: 'kern',
    dir: 'GUIDES/KERN',
    label: 'KERN',
    description: 'Tokens, rules, style & brief',
    accent: 'vermilion',
    recursive: true
  },
  {
    id: 'strategy',
    dir: 'GUIDES/01_STRATEGY',
    label: '01 Strategy',
    description: 'Customer, product, HR & stakeholders',
    accent: 'amber',
    recursive: true
  },
  {
    id: 'concept',
    dir: 'GUIDES/02_CONCEPT',
    label: '02 Concept',
    description: 'Design concept & synthesis',
    accent: 'teal',
    recursive: true
  },
  {
    id: 'execution',
    dir: 'GUIDES/03_EXECUTION',
    label: '03 Execution',
    description: 'Logo, typography, color, layout, motion & social',
    accent: 'indigo',
    recursive: false
  },
  {
    id: 'technical',
    dir: 'GUIDES/03_EXECUTION/technical',
    label: '03 Technical',
    description: 'SEO, GDPR/DSGVO, security, QA, forms & deploy',
    accent: 'emerald',
    recursive: true
  },
  {
    id: 'extended',
    dir: 'GUIDES/EXTENDED',
    label: 'Extended',
    description: 'Accessibility, analytics, API, build & stack',
    accent: 'slate',
    recursive: true
  }
];

const ROOT_KNOWLEDGE_SPECS = [
  {
    id: 'checklists',
    dir: 'CHECKLISTS',
    label: 'Checklists',
    description: 'Pre-deploy, navigation, assets & CD manual',
    accent: 'rose',
    recursive: true
  },
  {
    id: 'skills',
    dir: 'SKILLS',
    label: 'Skills',
    description: 'Agent skill quick references',
    accent: 'violet',
    recursive: true
  },
  {
    id: 'templates',
    dir: 'TEMPLATES',
    label: 'Templates',
    description: 'Landing page, portfolio & service plans',
    accent: 'stone',
    recursive: true
  }
];

const KNOWN_GUIDES_TOP_DIRS = new Set([
  'KERN',
  '01_STRATEGY',
  '02_CONCEPT',
  '03_EXECUTION',
  'EXTENDED'
]);

function toPosix(relPath) {
  return relPath.split(path.sep).join('/');
}

function slugify(value) {
  return (
    String(value)
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'section'
  );
}

function prettifyName(name) {
  const base = name.replace(/\.md$/i, '').replace(/\.checklist$/i, ' checklist');
  return base
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function stripMarkdown(text) {
  return String(text)
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/(^|\s)_([^_]+)_(?=\s|$|[.,;:!?])/g, '$1$2')
    .replace(/~~([^~]+)~~/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function truncateText(text, maxLen) {
  if (text.length <= maxLen) return text;
  const sliced = text.slice(0, maxLen - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  const cut = lastSpace > maxLen * 0.6 ? sliced.slice(0, lastSpace) : sliced;
  return `${cut.replace(/[,;:\-–—]+$/, '').trim()}…`;
}

function isHorizontalRule(line) {
  return /^(\s*[-*_]\s*){3,}$/.test(line);
}

function extractSummary(markdown, maxLen = 180) {
  const lines = markdown.split('\n');
  let inFence = false;
  let paragraphLines = [];

  const flushParagraph = () => {
    if (paragraphLines.length === 0) return null;
    const cleaned = stripMarkdown(paragraphLines.join(' '));
    paragraphLines = [];
    return cleaned || null;
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (/^(```|~~~)/.test(trimmed)) {
      const found = flushParagraph();
      if (found) return truncateText(found, maxLen);
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;

    if (!trimmed) {
      const found = flushParagraph();
      if (found) return truncateText(found, maxLen);
      continue;
    }

    // Skip headings, horizontal rules, blockquote metadata, HTML comments, and table lines
    if (
      /^#{1,6}\s+/.test(trimmed) ||
      isHorizontalRule(trimmed) ||
      trimmed.startsWith('>') ||
      trimmed.startsWith('<!--') ||
      trimmed.startsWith('|')
    ) {
      const found = flushParagraph();
      if (found) return truncateText(found, maxLen);
      continue;
    }

    // Clean leading list marker if the first non-heading content is a bullet item
    const contentLine = trimmed.replace(/^[-*+]\s+/, '').replace(/^\d+\.\s+/, '');
    paragraphLines.push(contentLine);
  }

  const fallback = flushParagraph();
  return fallback ? truncateText(fallback, maxLen) : '';
}

function extractPreview(markdown, maxLen = 160) {
  return extractSummary(markdown, maxLen);
}

function parseDocument(absPath, relPath) {
  const raw = readFileSync(absPath, 'utf8')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');

  const content = raw.trimEnd();
  const filename = path.basename(absPath);
  const lines = content.split('\n');

  let title = '';
  let titleLineIndex = -1;
  let inFence = false;

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (/^(```|~~~)/.test(trimmed)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const h1 = lines[i].match(/^#\s+(.+)$/);
    if (h1) {
      title = stripMarkdown(h1[1]);
      titleLineIndex = i;
      break;
    }
  }

  if (!title) {
    title = prettifyName(filename);
  }

  const summary = extractSummary(content, 180);

  // Split by ## headings outside fenced code blocks
  const introLines = [];
  const rawSections = [];
  let currentSection = null;
  inFence = false;

  for (let i = 0; i < lines.length; i++) {
    if (i === titleLineIndex) continue;
    const line = lines[i];
    const trimmed = line.trim();

    if (/^(```|~~~)/.test(trimmed)) {
      inFence = !inFence;
      if (currentSection) {
        currentSection.lines.push(line);
      } else {
        introLines.push(line);
      }
      continue;
    }

    if (!inFence) {
      const h2 = line.match(/^##\s+(.+)$/);
      if (h2) {
        if (currentSection) rawSections.push(currentSection);
        currentSection = {
          title: stripMarkdown(h2[1]),
          lines: []
        };
        continue;
      }
    }

    if (currentSection) {
      currentSection.lines.push(line);
    } else {
      introLines.push(line);
    }
  }

  if (currentSection) rawSections.push(currentSection);

  // Trim decorative leading/trailing horizontal rules from intro
  const cleanTrimmedBody = (arr) => {
    const joined = arr.join('\n').trim();
    return joined
      .replace(/^(?:[-*_]{3,}\s*\n)+/, '')
      .replace(/(?:\n\s*[-*_]{3,})+$/, '')
      .trim();
  };

  const intro = cleanTrimmedBody(introLines);

  const usedIds = new Map();
  const sections = rawSections.map((sec) => {
    const baseId = slugify(sec.title);
    const count = (usedIds.get(baseId) ?? 0) + 1;
    usedIds.set(baseId, count);
    const id = count === 1 ? baseId : `${baseId}-${count}`;
    const body = cleanTrimmedBody(sec.lines);
    return {
      id,
      title: sec.title,
      preview: extractPreview(body, 160),
      content: body
    };
  });

  const charCount = content.length;
  const wordCount = content.trim() ? content.trim().split(/\s+/).length : 0;
  const estimatedTokens = Math.ceil(charCount / 4);

  return {
    id: relPath,
    path: relPath,
    filename,
    title,
    summary,
    wordCount,
    charCount,
    estimatedTokens,
    intro,
    sections,
    content
  };
}

function collectMarkdownFiles(absDir, recursive) {
  if (!existsSync(absDir)) return [];
  const results = [];

  for (const entry of readdirSync(absDir, { withFileTypes: true })) {
    if (EXCLUDED_DIRS.has(entry.name)) continue;
    const fullPath = path.join(absDir, entry.name);

    if (entry.isDirectory()) {
      if (recursive) {
        results.push(...collectMarkdownFiles(fullPath, true));
      }
      continue;
    }

    if (entry.isFile() && entry.name.toLowerCase().endsWith('.md') && !EXCLUDED_FILES.has(entry.name)) {
      results.push(fullPath);
    }
  }

  return results;
}

function discoverCategorySpecs() {
  const specs = [...KNOWN_GUIDE_SPECS];

  // Auto-discover any future top-level subdirectories inside GUIDES/
  const guidesAbs = path.join(REPO_ROOT, 'GUIDES');
  if (existsSync(guidesAbs)) {
    const extraDirs = readdirSync(guidesAbs, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .filter((name) => !KNOWN_GUIDES_TOP_DIRS.has(name) && !EXCLUDED_DIRS.has(name))
      .sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));

    extraDirs.forEach((dirName, idx) => {
      specs.push({
        id: slugify(dirName),
        dir: `GUIDES/${dirName}`,
        label: prettifyName(dirName),
        description: `Guides in GUIDES/${dirName}`,
        accent: ACCENTS[(KNOWN_GUIDE_SPECS.length + idx) % ACCENTS.length],
        recursive: true
      });
    });
  }

  specs.push(...ROOT_KNOWLEDGE_SPECS);
  return specs;
}

function buildKnowledgeIndex() {
  const specs = discoverCategorySpecs();
  const categories = [];
  const contextBlocks = [];

  let totalDocs = 0;
  let totalSections = 0;
  let totalChars = 0;

  for (const spec of specs) {
    const absDir = path.join(REPO_ROOT, spec.dir);
    if (!existsSync(absDir) || !statSync(absDir).isDirectory()) continue;

    const files = collectMarkdownFiles(absDir, spec.recursive).sort((a, b) => {
      const relA = toPosix(path.relative(absDir, a));
      const relB = toPosix(path.relative(absDir, b));
      return relA.localeCompare(relB, 'en', { sensitivity: 'base' });
    });

    if (files.length === 0) continue;

    const docs = files.map((absFile) => {
      const relPath = toPosix(path.relative(REPO_ROOT, absFile));
      return parseDocument(absFile, relPath);
    });

    categories.push({
      id: spec.id,
      dir: spec.dir,
      label: spec.label,
      description: spec.description,
      accent: spec.accent,
      docs
    });

    for (const doc of docs) {
      totalDocs += 1;
      totalSections += doc.sections.length;
      totalChars += doc.charCount;
      contextBlocks.push(`==== FILE: ${doc.path} ====\n\n${doc.content}`);
    }
  }

  const estimatedTokens = Math.ceil(totalChars / 4);
  const generatedAt = new Date().toISOString();

  const index = {
    version: 1,
    generatedAt,
    stats: {
      categories: categories.length,
      documents: totalDocs,
      sections: totalSections,
      chars: totalChars,
      estimatedTokens
    },
    categories
  };

  const contextHeader = [
    '# BRAND & WEB STRATEGY-TO-EXECUTION KNOWLEDGE CONTEXT',
    `# Generated: ${generatedAt}`,
    `# Categories: ${categories.length} | Documents: ${totalDocs} | Sections: ${totalSections} | Est. Tokens: ~${estimatedTokens}`,
    ''
  ].join('\n');

  const contextText = `${contextHeader}\n${contextBlocks.join('\n\n')}\n`;

  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(path.join(OUT_DIR, 'index.json'), JSON.stringify(index), 'utf8');
  writeFileSync(path.join(OUT_DIR, 'context.txt'), contextText, 'utf8');

  console.log(
    `knowledge: indexed ${categories.length} categories, ${totalDocs} documents, ${totalSections} sections (~${estimatedTokens.toLocaleString('en-US')} tokens)`
  );
}

buildKnowledgeIndex();
