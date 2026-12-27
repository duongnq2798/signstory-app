import type { SharedPage } from '../share/sharedBook';
import { displayLine, type Line } from './line';

/** What the cloth of a cover knows about one page: how long its clip is, how many words its line has, and who wrote it. */
export type Thread = { ms: number; words: number; voice: Line['kind'] };

/** Where a band or a thread lies, in percent of the cloth, with two decimals. */
export type Band = { from: number; to: number; voice: Line['kind'] };

export function threadsOf(pages: SharedPage[]): Thread[] {
  return pages.map((p) => {
    const line = displayLine(p);
    return {
      ms: Math.max(0, p.endMs - p.startMs),
      words: line.kind === 'asl' ? 0 : line.text.trim().split(/\s+/).length,
      voice: line.kind,
    };
  });
}

/** Lays the parts side by side. Together they take `share` percent, and the gaps are equal, with half a gap at both ends. */
function spread(parts: { size: number; voice: Line['kind'] }[], share: number): Band[] {
  const seen = parts.filter((p) => p.size > 0);
  const all = seen.reduce((sum, p) => sum + p.size, 0);
  const gap = (100 - share) / seen.length;
  let at = gap / 2;
  return seen.map(({ size, voice }) => {
    const from = Math.round(at * 100);
    at += (share * size) / all;
    const to = Math.max(from + 1, Math.round(at * 100)); // the shortest one can still be seen
    at += gap;
    return { from: from / 100, to: to / 100, voice };
  });
}

/** The cloth of a cover. Down: a band for each clip, as wide as it is long. Across: a thread for each line, as thick as it has words. */
export function weave(threads: Thread[]): { down: Band[]; across: Band[] } {
  const lines = threads.filter((t) => t.words > 0).length;
  return {
    down: spread(threads.map((t) => ({ size: t.ms, voice: t.voice })), 50),
    across: spread(threads.map((t) => ({ size: t.words, voice: t.voice })), Math.min(55, 16 + 5 * lines)),
  };
}

/** When a page starts to be woven, in ms. One after the other, closer together in a long book, so that no cover takes long. */
export const weaveStart = (page: number, pages: number) => Math.round(page * Math.min(110, 330 / Math.max(1, pages - 1)));

/** How long a cover weaves itself. The last thread comes 130 ms after its band and takes 260 ms: see globals.css. */
export const weaveMs = (threads: Thread[]) => (threads.length > 0 ? weaveStart(threads.length - 1, threads.length) + 390 : 0);
