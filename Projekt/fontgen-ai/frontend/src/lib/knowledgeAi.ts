import { ApiProvider, DEFAULT_MODELS, callLLM } from './llm';
import { KnowledgeDoc, KnowledgeIndex } from './knowledge';

export interface KnowledgeAiAccess {
  apiKey: string;
  provider: ApiProvider;
  model: string;
}

export interface KnowledgeAiMatch {
  docId: string;
  sectionId?: string;
  label: string;
}

export interface KnowledgeAiResult {
  answer: string;
  primary: KnowledgeAiMatch | null;
  related: KnowledgeAiMatch[];
}

function buildCatalog(index: KnowledgeIndex): string {
  const lines: string[] = [];
  for (const cat of index.categories) {
    lines.push(`[Category: ${cat.label} | dir: ${cat.dir}]`);
    for (const doc of cat.docs) {
      const summary = doc.summary ? ` | summary: ${doc.summary.slice(0, 140)}` : '';
      lines.push(`- docId="${doc.id}" | title="${doc.title}"${summary}`);
      if (doc.sections.length > 0) {
        const secs = doc.sections.map((s) => `${s.id} ("${s.title}")`).join('; ');
        lines.push(`  sections: ${secs}`);
      }
    }
  }
  return lines.join('\n');
}

function extractJsonObject(raw: string): unknown {
  let cleaned = raw.trim();
  // Strip markdown code fences if present
  const fenceMatch = cleaned.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw new Error('AI response did not contain valid JSON.');
  }
}

export async function askKnowledgeAi(
  index: KnowledgeIndex,
  question: string,
  ai: KnowledgeAiAccess
): Promise<KnowledgeAiResult> {
  const catalog = buildCatalog(index);
  const prompt = [
    'You are the Knowledge Map Navigator for a Brand & Web Strategy-to-Execution Framework repository.',
    'Given the user question and the repository catalog below, answer concisely and point to the exact guide and H2 section where the topic is covered.',
    '',
    'RULES:',
    '1. Respond with STRICT JSON ONLY (no markdown, no prose outside the JSON object).',
    '2. Schema: { "answer": string, "primary": { "docId": string, "sectionId"?: string, "label": string } | null, "related": [{ "docId": string, "sectionId"?: string, "label": string }] }',
    '3. Write "answer" in the SAME LANGUAGE as the user question (German if asked in German, English if asked in English) in 1 to 3 crisp, actionable sentences.',
    '4. Use ONLY exact docId and sectionId values from the catalog below. Never invent IDs.',
    '5. Set "primary" to the single best matching guide/section (or null if completely unrelated).',
    '6. Include up to 3 relevant chapters in "related".',
    '7. Keep each "label" concise (e.g. "Guide Title · Section Title").',
    '',
    'CATALOG:',
    catalog,
    '',
    `USER QUESTION: ${question.trim()}`,
  ].join('\n');

  const model = ai.model.trim() || DEFAULT_MODELS[ai.provider];
  const { text } = await callLLM(ai.provider, ai.apiKey, model, prompt);

  let parsed: any;
  try {
    parsed = extractJsonObject(text);
  } catch {
    throw new Error('AI returned an unexpected response format. Please try again.');
  }

  // Build lookup map for strict validation
  const docMap = new Map<string, { doc: KnowledgeDoc; sectionTitles: Map<string, string> }>();
  for (const cat of index.categories) {
    for (const doc of cat.docs) {
      const sectionTitles = new Map<string, string>();
      for (const sec of doc.sections) {
        sectionTitles.set(sec.id, sec.title);
      }
      docMap.set(doc.id, { doc, sectionTitles });
    }
  }

  const validateMatch = (raw: unknown): KnowledgeAiMatch | null => {
    if (!raw || typeof raw !== 'object') return null;
    const obj = raw as Record<string, unknown>;
    const docId = typeof obj.docId === 'string' ? obj.docId.trim() : '';
    if (!docId) return null;
    const entry = docMap.get(docId);
    if (!entry) return null;

    const rawSectionId = typeof obj.sectionId === 'string' ? obj.sectionId.trim() : '';
    const sectionId = rawSectionId && entry.sectionTitles.has(rawSectionId) ? rawSectionId : undefined;
    const sectionTitle = sectionId ? entry.sectionTitles.get(sectionId) : undefined;
    const rawLabel = typeof obj.label === 'string' ? obj.label.trim() : '';
    const label = rawLabel || (sectionTitle ? `${entry.doc.title} · ${sectionTitle}` : entry.doc.title);

    return sectionId ? { docId, sectionId, label } : { docId, label };
  };

  const primary = validateMatch(parsed?.primary);
  const seen = new Set<string>();
  if (primary) {
    seen.add(`${primary.docId}::${primary.sectionId ?? ''}`);
  }

  const related: KnowledgeAiMatch[] = [];
  if (Array.isArray(parsed?.related)) {
    for (const item of parsed.related) {
      const valid = validateMatch(item);
      if (!valid) continue;
      const key = `${valid.docId}::${valid.sectionId ?? ''}`;
      if (seen.has(key)) continue;
      seen.add(key);
      related.push(valid);
      if (related.length >= 3) break;
    }
  }

  const answer =
    typeof parsed?.answer === 'string' && parsed.answer.trim()
      ? parsed.answer.trim()
      : 'Here are the closest matching chapters in the repository knowledge map.';

  return { answer, primary, related };
}
