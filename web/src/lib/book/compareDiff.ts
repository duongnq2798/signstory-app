export type Token = { text: string; kind: 'shared' | 'onlyHere' };

export const MAX_COMPARE_WORDS = 200;

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).slice(0, MAX_COMPARE_WORDS);

/** Lowercase, curly apostrophes made straight, punctuation at either end removed. */
export function normalizeWord(w: string): string {
  return w.toLowerCase().replace(/[’‘]/g, "'").replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
}

/** Which words also stand in the other sentence. A word that stands there once is found once, the earliest first. */
function shared(keys: string[], other: string[]): boolean[] {
  const left = new Map<string, number>();
  for (const key of other) left.set(key, (left.get(key) ?? 0) + 1);
  return keys.map((key) => {
    const n = left.get(key) ?? 0;
    if (key === '' || n === 0) return false;
    left.set(key, n - 1);
    return true;
  });
}

/**
 * Words in both sentences are 'shared', wherever they stand: another word order is no difference to point at, and a student
 * may well write in the order of ASL. The rest are 'onlyHere'. This is for a soft highlight only: it never produces a score.
 */
export function diffWords(mine: string, approved: string): { mine: Token[]; approved: Token[] } {
  const a = words(mine);
  const b = words(approved);
  const ka = a.map(normalizeWord);
  const kb = b.map(normalizeWord);
  const tokens = (list: string[], found: boolean[]) => list.map((text, k): Token => ({ text, kind: found[k] ? 'shared' : 'onlyHere' }));
  return { mine: tokens(a, shared(ka, kb)), approved: tokens(b, shared(kb, ka)) };
}
