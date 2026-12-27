import { CLIP_PAD_MS, MIN_PAGE_MS } from '@/lib/config';
import { ASK_AGAIN, asEnglish, studentCheck } from './check';
import { freshId, patchPage } from './pages';
import { extraSentences, mustPick, readingPerPage, sameWords, shownReading, signedTimes, withReading } from './readings';
import { capText, collectWriting, hasWriting, joinLines, joinText, sameText, type PagesResult } from './review';
import { sentencesOf } from './sentences';
import type { Book, DraftPage, Page, Segment } from './types';

const OUTSIDE_CLIP_MS = 2000;
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

export function assemble(segments: Segment[], opts: { offsetMs: number; durationMs: number; padMs?: number }): DraftPage[] {
  const pad = opts.padMs ?? CLIP_PAD_MS;
  const { durationMs, offsetMs } = opts;
  return segments
    .filter((s) => s.text.trim().length > 0)
    .map((s) => ({ ...s, startMs: s.startMs + offsetMs, endMs: Math.max(s.endMs, s.startMs) + offsetMs }))
    .sort((a, b) => a.startMs - b.startMs)
    .map((s) => {
      const outside = s.startMs >= durationMs;
      const page: DraftPage = {
        startMs: outside ? Math.max(0, durationMs - OUTSIDE_CLIP_MS) : clamp(s.startMs - pad, 0, durationMs),
        endMs: outside ? durationMs : clamp(s.endMs + pad, 0, durationMs),
        irisText: s.text.trim(),
        segmentIds: [s.id],
      };
      if (outside || s.status !== 'final') page.unconfirmed = true;
      return page;
    });
}

function renumber(pages: Page[]): Page[] {
  return pages.map((p, i) => (p.order === i ? p : { ...p, order: i }));
}

/** Two yeses are a yes to the joined wording, and a no stays a no. Any other answer was about half of it, so ask again. */
function mergedCheck(a: Page, b: Page, wording: string): Partial<Page> {
  const checks = [studentCheck(a), studentCheck(b)];
  if (checks.every((c) => c === 'yes')) return { authorCheck: 'yes', authorSaw: wording };
  if (checks.includes('no')) return { authorCheck: 'no', authorSaw: wording };
  return checks.some(Boolean) ? ASK_AGAIN : {};
}

/**
 * Nothing the student wrote is lost. "What I signed" stays where it is, the words of each page on a line of its own: a teacher
 * can still use them, and the English is the student's again once nothing else stands in it. Ink stays only when both pages
 * have it, and moves to the writing box otherwise.
 */
function mergedWriting(a: Page, b: Page): Partial<Page> {
  const inkText = a.inkText && b.inkText ? joinText(a.inkText, b.inkText) : undefined;
  const box = (p: Page) => collectWriting(inkText && p.myEnglish ? undefined : p.inkText, p.myEnglish);
  return {
    inkText,
    myEnglish: joinText(box(a), box(b)) || undefined,
    authorWords: joinLines(a.authorWords, b.authorWords) || undefined,
    authorPart: a.authorPart || b.authorPart || !a.authorWords !== !b.authorWords || undefined,
    authorUsed: joinLines(a.authorUsed, b.authorUsed) || undefined,
  };
}

/**
 * Both readings of two pages, joined. When one half shows the first and the other half the second, what stands there is the AI's all
 * the same, so it becomes the first one. The student picks again only where a half was still open.
 */
function mergedReadings(a: Page, b: Page, wording: string): Partial<Page> {
  const halves = [a, b];
  const irisText = joinText(a.irisText, b.irisText);
  if (!halves.some((p) => p.irisAgain)) return { irisText };
  const irisAgain = joinText(...halves.map((p) => p.irisAgain ?? p.irisText));
  const byAi = halves.every(shownReading);
  const first = byAi && !sameText(wording, irisAgain) ? wording : irisText;
  if (sameWords(first, irisAgain)) return { irisText: byAi ? wording : first, irisAgain: undefined, pick: undefined };
  const open = halves.some((p) => mustPick(patchPage(p, { aslOnly: undefined }))); // hidden English comes back here
  const settled = halves.some((p) => studentCheck(p) === 'no') ? 'neither' : shownReading({ approvedText: wording, irisText: first, irisAgain });
  return { irisText: first, irisAgain, pick: open || !settled ? undefined : settled };
}

/** Two pieces that were cut from one page. */
const wereOne = (a: Page, b: Page) => a.endMs === b.startMs && a.segmentIds.some((id) => b.segmentIds.includes(id));

/**
 * Two halves of one page become that page again: a first draft that stood whole on both stands there once, and what `second` says
 * about the whole page, and could give to neither half, is back.
 */
export function mergeWithNext(pages: Page[], index: number, second?: Segment[]): Page[] {
  if (index < 0 || index >= pages.length - 1) return pages;
  const a = pages[index];
  const b = pages[index + 1];
  const approvedText = joinText(a.approvedText, b.approvedText);
  const again = wereOne(a, b);
  const whole = again && a.irisText !== '' && sameText(a.irisText, b.irisText) && !sameText(joinText(a.irisText, b.irisText), approvedText);
  const merged = patchPage(a, {
    startMs: Math.min(a.startMs, b.startMs),
    endMs: Math.max(a.endMs, b.endMs),
    approvedText,
    approved: false,
    segmentIds: [...new Set([...a.segmentIds, ...b.segmentIds])],
    unconfirmed: a.unconfirmed || b.unconfirmed || undefined,
    byHand: a.byHand && b.byHand,
    aslOnly: a.aslOnly && b.aslOnly,
    ...(whole ? { irisText: a.irisText, irisAgain: undefined, pick: undefined } : mergedReadings(a, b, approvedText)),
    ...mergedCheck(a, b, approvedText),
    ...mergedWriting(a, b),
  });
  const next = renumber([...pages.slice(0, index), merged, ...pages.slice(index + 2)]);
  if (!again || !second || merged.irisAgain) return next;
  return next.map((p, i) => (i === index ? withReading(p, readingPerPage(next, second)[i]) : p));
}

/** Can this page become two? The student's writing cannot be cut, and a page told in ASL shows no sentences. */
export const canSplit = (p: Page): boolean =>
  !p.aslOnly && !hasWriting(p) && p.endMs - p.startMs >= 2 * MIN_PAGE_MS && sentencesOf(p.approvedText).length > 1;

export type Cut = { index: number; atMs: number; after: number };

/**
 * One page becomes two at `atMs`, and the first `after` sentences of its English stay on the first one. The second reading is dealt out
 * again, except where the English is that reading already: there it is cut with the English, so it stays the AI's. A first reading
 * that cannot be cut the same way goes then: beside one sentence, the whole of it is nothing to pick from.
 */
export function splitPage(book: Book, pages: Page[], { index, atMs, after }: Cut, newId = freshId): PagesResult {
  const p = pages[index];
  if (!p) return { ok: true, pages };
  if (hasWriting(p)) return { ok: false, error: 'has_writing' };
  const at = Math.round(atMs);
  const count = sentencesOf(p.approvedText).length;
  if (!(at - p.startMs >= MIN_PAGE_MS && p.endMs - at >= MIN_PAGE_MS && after >= 1 && after < count)) return { ok: false, error: 'bad_range' };
  const isSecond = shownReading(p) === 'second';
  const half = (from: number, to: number, own: Partial<Page>) => {
    const cut = (text: string) => { const all = sentencesOf(text); return all.length === count ? joinText(...all.slice(from, to)) : text; };
    const approvedText = cut(p.approvedText);
    const irisText = cut(p.irisText);
    const same = isSecond && (sentencesOf(p.irisText).length !== count || sameWords(irisText, approvedText));
    return patchPage(p, {
      ...own, approvedText, approved: false, pick: undefined, ...(p.authorCheck && ASK_AGAIN),
      irisText: same ? approvedText : irisText, irisAgain: isSecond && !same ? approvedText : undefined,
    });
  };
  const halves = [half(0, after, { endMs: at }), half(after, count, { id: newId(), startMs: at })];
  const next = renumber([...pages.slice(0, index), ...halves, ...pages.slice(index + 1)]);
  if (isSecond || !book.secondReading) return { ok: true, pages: next };
  const readings = readingPerPage(next, book.secondReading);
  return { ok: true, pages: next.map((q, i) => (i === index || i === index + 1 ? withReading(q, readings[i]) : q)) };
}

export type HandMadePage = { startMs: number; endMs: number; by: 'student' | 'teacher'; words?: string };

/**
 * A page for signing that the AI missed. It goes after the last page that starts at or before it, and brings what the second reading
 * says there and on no other page. When the person wrote the same words, they are theirs.
 */
export function addPage(book: Book, pages: Page[], add: HandMadePage, newId = freshId): PagesResult {
  const startMs = clamp(add.startMs, 0, book.durationMs);
  const endMs = clamp(add.endMs, 0, book.durationMs);
  if (!(endMs > startMs)) return { ok: false, error: 'bad_range' };
  const words = capText(add.words ?? '').trim();
  const page: Page = {
    id: newId(), bookId: book.id, order: 0, startMs, endMs,
    irisText: '', approvedText: words, approved: false, segmentIds: [], byHand: true,
    ...(words && add.by === 'student' ? { authorWords: words, ...asEnglish(words) } : {}),
  };
  const [irisAgain] = readingPerPage([page], extraSentences(pages, book.secondReading ?? []));
  if (irisAgain && !sameWords(words, irisAgain)) page.irisAgain = irisAgain;
  const at = pages.reduce((after, p, i) => (p.startMs <= startMs ? i + 1 : after), 0);
  return { ok: true, pages: renumber([...pages.slice(0, at), page, ...pages.slice(at)]) };
}

/**
 * The live pages beside the deleted one keep the times that they had next to it. Otherwise a second reading that comes later puts the
 * deleted sentence on one of them.
 */
export function deletePage(pages: Page[], index: number): Page[] {
  if (index < 0 || index >= pages.length) return pages;
  const others = <T>(all: T[]) => all.filter((_, i) => i !== index);
  const left = others(pages);
  const beside = others(signedTimes(pages));
  return renumber(signedTimes(left).map((alone, i) => {
    const p = left[i];
    const startMs = p.startMs + beside[i].startMs - alone.startMs;
    const endMs = p.endMs + beside[i].endMs - alone.endMs;
    return p.byHand || (startMs === p.startMs && endMs === p.endMs) ? p : { ...p, startMs, endMs };
  }));
}
