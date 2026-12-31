#!/usr/bin/env node
/**
 * Automated Repo Hygiene Check:
 * 1. AGENTS.md and CLAUDE.md are byte-for-byte identical (ignoring CRLF vs LF).
 * 2. guides-index.json is valid JSON and every referenced file exists.
 * 3. Relative markdown links inside GUIDES/, CHECKLISTS/, SKILLS/, TEMPLATES/ resolve to existing files.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const errors = [];

const normalize = (s) => s.replace(/\r\n/g, '\n');

// 1. Sync check: AGENTS.md === CLAUDE.md
const agentsPath = path.join(root, 'AGENTS.md');
const claudePath = path.join(root, 'CLAUDE.md');
if (!existsSync(agentsPath) || !existsSync(claudePath)) {
  errors.push('Missing AGENTS.md or CLAUDE.md');
} else if (normalize(readFileSync(agentsPath, 'utf8')) !== normalize(readFileSync(claudePath, 'utf8'))) {
  errors.push('AGENTS.md and CLAUDE.md are out of sync! Both files must be identical.');
}

// 2. guides-index.json validity & path resolution
const indexPath = path.join(root, 'guides-index.json');
try {
  const index = JSON.parse(readFileSync(indexPath, 'utf8'));
  const referenced = new Set();
  const collectPaths = (val) => {
    if (typeof val === 'string' && val.endsWith('.md')) {
      referenced.add(val);
    } else if (Array.isArray(val)) {
      val.forEach(collectPaths);
    } else if (val && typeof val === 'object') {
      Object.values(val).forEach(collectPaths);
    }
  };
  collectPaths(index);
  for (const rel of referenced) {
    if (!existsSync(path.join(root, rel))) {
      errors.push(`guides-index.json references missing file: ${rel}`);
    }
  }
} catch (err) {
  errors.push(`guides-index.json is invalid JSON: ${err.message}`);
}

// 3. Relative markdown link check across knowledge directories
const knowledgeDirs = ['GUIDES', 'CHECKLISTS', 'SKILLS', 'TEMPLATES'];
const mdFiles = [];
function walk(dir) {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) walk(full);
    else if (entry.endsWith('.md')) mdFiles.push(full);
  }
}
knowledgeDirs.forEach((d) => walk(path.join(root, d)));

const linkRe = /(?<!!)\[[^\]]+\]\(([^)]+)\)/g;
for (const file of mdFiles) {
  const raw = readFileSync(file, 'utf8');
  // Strip fenced code blocks so example markdown snippets aren't flagged
  const cleaned = raw.replace(/```[\s\S]*?```/g, '');
  let m;
  while ((m = linkRe.exec(cleaned)) !== null) {
    const target = m[1].trim().split('#')[0].split('?')[0];
    if (!target || /^(https?:|mailto:|tel:|data:|#)/i.test(target)) continue;
    const resolved = path.resolve(path.dirname(file), target);
    if (!existsSync(resolved)) {
      const relFile = path.relative(root, file).replace(/\\/g, '/');
      errors.push(`Broken markdown link in ${relFile}: (${m[1]})`);
    }
  }
}

if (errors.length > 0) {
  console.error(`Repo hygiene FAILED with ${errors.length} issue(s):`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}

console.log(`Repo hygiene OK: AGENTS.md === CLAUDE.md, guides-index.json valid, ${mdFiles.length} markdown files checked with 0 broken links.`);
