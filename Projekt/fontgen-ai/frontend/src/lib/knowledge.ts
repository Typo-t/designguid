export type KnowledgeAccent =
  | 'vermilion'
  | 'amber'
  | 'teal'
  | 'indigo'
  | 'emerald'
  | 'slate'
  | 'rose'
  | 'violet'
  | 'stone';

export interface KnowledgeSection {
  id: string;
  title: string;
  preview: string;
  content: string;
}

export interface KnowledgeDoc {
  id: string;
  path: string;
  filename: string;
  title: string;
  summary: string;
  wordCount: number;
  charCount: number;
  estimatedTokens: number;
  intro: string;
  sections: KnowledgeSection[];
  content: string;
}

export interface KnowledgeCategory {
  id: string;
  dir: string;
  label: string;
  description: string;
  accent: KnowledgeAccent;
  docs: KnowledgeDoc[];
}

export interface KnowledgeStats {
  categories: number;
  documents: number;
  sections: number;
  chars: number;
  estimatedTokens: number;
}

export interface KnowledgeIndex {
  version: number;
  generatedAt: string;
  stats: KnowledgeStats;
  categories: KnowledgeCategory[];
}

export async function fetchKnowledgeIndex(): Promise<KnowledgeIndex> {
  const res = await fetch('./knowledge/index.json', { cache: 'no-cache' });
  if (!res.ok) {
    throw new Error(`Knowledge index could not be loaded (${res.status})`);
  }
  return (await res.json()) as KnowledgeIndex;
}

export async function fetchFullKnowledgeContext(): Promise<string> {
  const res = await fetch('./knowledge/context.txt', { cache: 'no-cache' });
  if (!res.ok) {
    throw new Error(`Knowledge context could not be loaded (${res.status})`);
  }
  return res.text();
}

export function buildCategoryContext(cat: KnowledgeCategory): string {
  const header = `# ${cat.label} (${cat.dir})\n# ${cat.description}\n`;
  const body = cat.docs
    .map((doc) => `==== FILE: ${doc.path} ====\n\n${doc.content}`)
    .join('\n\n');
  return `${header}\n${body}\n`;
}

export function formatTokenCount(tokens: number): string {
  if (!Number.isFinite(tokens) || tokens <= 0) return '~0 tokens';
  if (tokens >= 1000) {
    const k = tokens / 1000;
    const formatted = k >= 10 ? Math.round(k).toString() : k.toFixed(1).replace(/\.0$/, '');
    return `~${formatted}k tokens`;
  }
  return `~${Math.round(tokens)} tokens`;
}
