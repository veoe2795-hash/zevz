export interface CachedTtsEntry {
  audioBase64: string;
  mimeType: string;
  voice: string;
  expiresAt: number;
}

const DEFAULT_MAX_ENTRIES = 48;
const DEFAULT_TTL_MS = 30 * 60 * 1000;
const MAX_CACHEABLE_CHARS = 180;

/**
 * Bounded in-memory LRU cache for short repeated spoken acknowledgments
 * (e.g., greetings, wake acks, complex-task acks) so they return in ~1ms.
 */
export class TtsPhraseCache {
  private readonly store = new Map<string, CachedTtsEntry>();
  private readonly maxEntries: number;
  private readonly ttlMs: number;

  constructor(maxEntries = DEFAULT_MAX_ENTRIES, ttlMs = DEFAULT_TTL_MS) {
    this.maxEntries = maxEntries;
    this.ttlMs = ttlMs;
  }

  static buildKey(parts: {
    text: string;
    language: string;
    voice: string;
    style: string;
    emotion: string;
    speechRate: number;
  }): string {
    const rateBucket = Math.round(parts.speechRate * 10) / 10;
    return [
      parts.language,
      parts.voice,
      parts.style,
      parts.emotion,
      rateBucket,
      parts.text.trim().toLowerCase(),
    ].join('|');
  }

  get(key: string, now = Date.now()): CachedTtsEntry | null {
    const hit = this.store.get(key);
    if (!hit) return null;
    if (hit.expiresAt <= now) {
      this.store.delete(key);
      return null;
    }
    // Refresh recency for LRU eviction
    this.store.delete(key);
    this.store.set(key, hit);
    return hit;
  }

  set(
    key: string,
    text: string,
    value: Omit<CachedTtsEntry, 'expiresAt'>,
    now = Date.now()
  ): boolean {
    if (!text.trim() || text.length > MAX_CACHEABLE_CHARS) return false;
    if (this.store.has(key)) this.store.delete(key);
    while (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey === undefined) break;
      this.store.delete(oldestKey);
    }
    this.store.set(key, {
      ...value,
      expiresAt: now + this.ttlMs,
    });
    return true;
  }

  get size(): number {
    return this.store.size;
  }

  clear(): void {
    this.store.clear();
  }
}

export const sharedTtsCache = new TtsPhraseCache();

/**
 * Splits a longer spoken reply on sentence boundaries (including Hindi danda)
 * so sentence 1 synthesizes and starts playing immediately while later chunks prefetch.
 */
export function splitIntoSpeechChunks(text: string, maxChunkChars = 140): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  if (cleaned.length <= maxChunkChars) return [cleaned];

  const rawSentences = cleaned.match(/[^।.!?]+[।.!?]*/g) || [cleaned];
  const chunks: string[] = [];
  let current = '';

  for (const part of rawSentences) {
    const s = part.trim();
    if (!s) continue;
    if (!current) {
      current = s;
    } else if (current.length + 1 + s.length <= maxChunkChars) {
      current = `${current} ${s}`;
    } else {
      chunks.push(current);
      current = s;
    }
  }
  if (current) chunks.push(current);

  // Cap at 4 queued chunks per utterance to keep synthesis crisp and bounded
  if (chunks.length > 4) {
    const head = chunks.slice(0, 3);
    head.push(chunks.slice(3).join(' ').slice(0, 420));
    return head;
  }
  return chunks;
}
