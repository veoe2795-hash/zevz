/**
 * Local Knowledge Library types, chunker, attribution tracking,
 * and lightweight keyword-relevance retriever.
 *
 * NOTE: Retrieving snippets injects relevant context into prompts at runtime.
 * It does NOT retrain the underlying Gemini model.
 */

export type KnowledgeSourceType = 'pdf' | 'txt' | 'md' | 'open_resource';

export interface KnowledgeChunk {
  id: string;
  docId: string;
  docTitle: string;
  text: string;
  index: number;
}

export interface KnowledgeDocument {
  id: string;
  title: string;
  sourceType: KnowledgeSourceType;
  sourceUrl: string;
  license: string;
  addedAt: string;
  enabled: boolean;
  attribution: string;
  charCount: number;
  chunks: KnowledgeChunk[];
}

export interface RetrievedSnippet {
  docId: string;
  docTitle: string;
  sourceUrl: string;
  license: string;
  text: string;
  score: number;
}

/**
 * Curated legally reusable open-source educational starter references
 * (metadata + concise licensed summary snippets pointing to official open sources).
 */
export const STARTER_OPEN_RESOURCES: KnowledgeDocument[] = [
  {
    id: 'open-python-docs',
    title: 'Python Official Tutorial Reference',
    sourceType: 'open_resource',
    sourceUrl: 'https://docs.python.org/3/tutorial/',
    license: 'PSF License v2 / CC0 examples',
    addedAt: '2025-01-01T00:00:00.000Z',
    enabled: true,
    attribution: 'Python Software Foundation Documentation (docs.python.org)',
    charCount: 318,
    chunks: [
      {
        id: 'open-python-docs-0',
        docId: 'open-python-docs',
        docTitle: 'Python Official Tutorial Reference',
        index: 0,
        text: 'Python 3 is a readable, beginner-friendly programming language. On Windows, check "Add python.exe to PATH" during installation and create isolated environments with "python -m venv .venv". Always prefer official documentation at docs.python.org for up-to-date syntax and library details.',
      },
    ],
  },
  {
    id: 'open-ncert-safety',
    title: 'Digital Safety & Privacy Basics',
    sourceType: 'open_resource',
    sourceUrl: 'https://www.cisa.gov/secure-our-world',
    license: 'Public Domain (US Gov Educational Resource)',
    addedAt: '2025-01-01T00:00:00.000Z',
    enabled: true,
    attribution: 'CISA Secure Our World Public Guidance (cisa.gov)',
    charCount: 342,
    chunks: [
      {
        id: 'open-ncert-safety-0',
        docId: 'open-ncert-safety',
        docTitle: 'Digital Safety & Privacy Basics',
        index: 0,
        text: 'Use strong unique passwords, enable multi-factor authentication (MFA) on email and Google accounts, never share OTP codes or passwords with any assistant or website, keep software updated, and review app permissions carefully before approving access to your microphone or files.',
      },
    ],
  },
];

const CHUNK_SIZE = 700;
const CHUNK_OVERLAP = 120;

export function chunkText(docId: string, docTitle: string, rawText: string): KnowledgeChunk[] {
  const cleaned = rawText.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  if (!cleaned) return [];

  const chunks: KnowledgeChunk[] = [];
  let start = 0;
  let idx = 0;
  while (start < cleaned.length && idx < 120) {
    let end = Math.min(cleaned.length, start + CHUNK_SIZE);
    if (end < cleaned.length) {
      const breakAt = cleaned.lastIndexOf(' ', end);
      if (breakAt > start + Math.floor(CHUNK_SIZE * 0.55)) {
        end = breakAt;
      }
    }
    const slice = cleaned.slice(start, end).trim();
    if (slice) {
      chunks.push({
        id: `${docId}-${idx}`,
        docId,
        docTitle,
        text: slice,
        index: idx,
      });
      idx += 1;
    }
    if (end >= cleaned.length) break;
    start = Math.max(start + 1, end - CHUNK_OVERLAP);
  }
  return chunks;
}

const STOPWORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'that',
  'this',
  'from',
  'what',
  'how',
  'are',
  'is',
  'in',
  'on',
  'to',
  'of',
  'a',
  'an',
  'mein',
  'hai',
  'kya',
  'kaise',
  'karo',
  'batao',
  'mujhe',
  'ke',
  'ki',
  'ka',
  'ko',
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .split(/\s+/)
    .filter((tok) => tok.length >= 2 && !STOPWORDS.has(tok));
}

export function retrieveRelevantSnippets(
  docs: KnowledgeDocument[],
  query: string,
  topK = 3
): RetrievedSnippet[] {
  const qTokens = tokenize(query);
  if (qTokens.length === 0) return [];
  const qSet = new Set(qTokens);

  const scored: RetrievedSnippet[] = [];
  for (const doc of docs) {
    if (!doc.enabled) continue;
    for (const chunk of doc.chunks) {
      const cTokens = tokenize(`${doc.title} ${chunk.text}`);
      if (cTokens.length === 0) continue;
      let hits = 0;
      for (const tok of cTokens) {
        if (qSet.has(tok)) hits += 1;
      }
      if (hits === 0) continue;
      const titleBoost = tokenize(doc.title).some((t) => qSet.has(t)) ? 1.5 : 0;
      const score = hits / Math.sqrt(cTokens.length) + titleBoost;
      scored.push({
        docId: doc.id,
        docTitle: doc.title,
        sourceUrl: doc.sourceUrl,
        license: doc.license,
        text: chunk.text,
        score: Math.round(score * 100) / 100,
      });
    }
  }

  return scored.sort((a, b) => b.score - a.score).slice(0, topK);
}

export function formatKnowledgeContext(snippets: RetrievedSnippet[]): string {
  if (snippets.length === 0) return '';
  const lines = snippets.map(
    (s, i) => `[Source ${i + 1}: ${s.docTitle} (${s.license})]\n${s.text}`
  );
  return `Reference Knowledge Library excerpts (cite title if used; do NOT claim model retraining):\n${lines.join('\n\n')}`;
}
