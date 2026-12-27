import { CLIP_PAD_MS } from '../config';
import { ASK_AGAIN, answerPage, studentCheck } from './check';
import { diffWords, type Token } from './compareDiff';
import { changePage, patchPage } from './pages';
import { joinText, sameText } from './review';
import type { Page, Reading, Segment, StudentAnswer } from './types';

const SHORT_FORMS: [RegExp, string][] = [
  [/^can(no|')t$/, 'can not'], [/^won't$/, 'will not'], [/n't$/, ' not'], [/^let's$/, 'let us'],
  [/'re$/, ' are'], [/'ll$/, ' will'], [/'ve$/, ' have'], [/'m$/, ' am'], [/'d$/, " 'd"], [/'s$/, " 's"],
  [/^tv$/, 't v'], [/^ok$/, 'okay'],
];
/** What a short form can stand for. The other sentence shows which one it is. The first one is for when it does not. */
const STANDS_FOR = new Map([["'s", ['is', 'has']], ["'d", ['would', 'had']]]);
const NUMBERS = 'zero one two three four five six seven eight nine ten eleven twelve'.split(' ');
/** Splits a text so that its words stand at the odd places, and what is between them at the even ones. */
const WORD = /([\p{L}\p{N}]+(?:['’‘-][\p{L}\p{N}]+)*)/u;

/** "I'll" are the words "i" and "will", and "ice-cream" is "ice" and "cream". */
function plainWords(word: string): string[] {
  const straight = word.toLowerCase().replace(/[’‘]/g, "'");
  const [short, long] = SHORT_FORMS.find(([form]) => form.test(straight)) ?? [];
  return (short && long ? straight.replace(short, long) : straight).split(/[ -]/)
    .map((w) => (STANDS_FOR.has(w) ? w : NUMBERS[Number(w)] ?? w.replaceAll("'", '')));
}

const allWords = (text: string) => text.split(WORD).filter((_, i) => i % 2 === 1).flatMap(plainWords);

/** The words of a text, as far as they count beside the other one: "it's been" is "it has been" where that stands there. */
function wordsBeside(text: string, other: string): string {
  const words = allWords(text);
  const there = ` ${allWords(other).join(' ')} `;
  return words.map((w, i) => {
    const long = STANDS_FOR.get(w);
    if (!long) return w;
    return long.find((l) => there.includes(` ${[words[i - 1], l, words[i + 1]].filter(Boolean).join(' ')} `)) ?? long[0];
  }).join(' ');
}

/** Capitals, punctuation, spaces, short forms and the way a number is written do not count. */
export const sameWords = (a: string, b: string) => wordsBeside(a, b) === wordsBeside(b, a);

type Time = { startMs: number; endMs: number };
/** REAL: live sentences without a rest between them are a third of a second apart. In half a second there is no room for another one. */
const meet = (a: Time, b: Time) => b.startMs - a.endMs < 500;
/** REAL: a live sentence begins up to 0.7 s before its signing. So where two of them meet, the second one takes over a little later. */
const takesOver = (a: Time, b: Time) => Math.round(b.startMs + Math.min(250, (b.startMs - a.startMs) / 3, (b.endMs - b.startMs) / 3));

/**
 * When the signing of each page happened. A clip is a little longer than that on both sides. A live sentence can end 2 seconds late,
 * but it is over when the next one takes over. A page that was added by hand is exactly as long as the person said, also inside another one.
 */
export function signedTimes(pages: Page[]): Time[] {
  const times = pages.map(({ startMs, endMs, byHand }) => {
    const pad = byHand ? 0 : CLIP_PAD_MS;
    return { startMs: startMs + pad, endMs: endMs - pad, byHand };
  });
  return times.map((t, i) => {
    const before = times.slice(0, i).findLast((earlier) => !earlier.byHand && earlier.startMs < t.startMs);
    const next = times.slice(i + 1).find((later) => !later.byHand && later.startMs > t.startMs);
    if (t.byHand) return { startMs: t.startMs, endMs: Math.min(t.endMs, next?.startMs ?? t.endMs) };
    return {
      startMs: before && meet(before, t) ? takesOver(before, t) : t.startMs,
      endMs: next && meet(t, next) ? takesOver(t, next) : t.endMs,
    };
  });
}

/**
 * Where every sentence of the second reading belongs: on the page with most of it, and on each page that it covers by half.
 * On no page, when it shares less than a third of its time with any.
 */
function place(pages: Page[], second: Segment[]) {
  const own = signedTimes(pages);
  return second.filter((s) => s.text.trim()).sort((a, b) => a.startMs - b.startMs).map((sentence) => {
    const { startMs } = sentence;
    const endMs = Math.max(sentence.endMs, startMs + 1);
    const shared = own.map((p) => Math.max(0, Math.min(p.endMs, endMs) - Math.max(p.startMs, startMs)));
    const covered = shared.flatMap((ms, i) => (ms > 0 && ms * 2 >= own[i].endMs - own[i].startMs ? [i] : []));
    const most = Math.max(0, ...shared);
    const found = covered.length > 1 || most * 3 >= endMs - startMs;
    return { sentence, on: found ? [...new Set([...covered, shared.lastIndexOf(most)])] : [] };
  });
}

/** What the second reading says on each page. Where one sentence covers two pages, the readings cut the story differently: neither gets one. */
export function readingPerPage(pages: Page[], second: Segment[]): (string | null)[] {
  const placed = place(pages, second);
  return pages.map((_, i) => {
    const here = placed.filter((s) => s.on.includes(i));
    return here.length > 0 && here.every((s) => s.on.length === 1) ? joinText(...here.map((s) => s.sentence.text)) : null;
  });
}

/** The sentences of the second reading that are on no page. */
export const extraSentences = (pages: Page[], second: Segment[]): Segment[] =>
  place(pages, second).filter((s) => s.on.length === 0).map((s) => s.sentence);

/** Which reading the English of a page is, as long as nobody wrote anything else there. */
export function shownReading(p: Pick<Page, 'approvedText' | 'irisText' | 'irisAgain'>): Reading | null {
  if (sameText(p.approvedText, p.irisText)) return 'first';
  return p.irisAgain && sameText(p.approvedText, p.irisAgain) ? 'second' : null;
}

/** The two sentences the student can pick from. On a page that was added without words the first one is ''. */
export function choiceOf(p: Page): { first: string; second: string } | null {
  return p.irisAgain && !p.aslOnly && shownReading(p) ? { first: p.irisText, second: p.irisAgain } : null;
}

/** Nobody has settled yet which of the two sentences this page is. */
export function mustPick(p: Page): boolean {
  return !!choiceOf(p) && !p.pick && !p.approved && !p.inkText && !p.authorWords && studentCheck(p) !== 'yes';
}

/** The sentence they signed: it becomes the English of the page, and that is their yes to it. The teacher approved other words. */
export function pickReading(pages: Page[], index: number, reading: Reading): Page[] {
  return changePage(pages, index, (p) => {
    const text = reading === 'first' ? p.irisText : p.irisAgain;
    if (!p.irisAgain || !text || p.aslOnly) return {};
    return { pick: reading, approvedText: text, approved: p.approved && sameText(text, p.approvedText), authorCheck: 'yes', authorSaw: text };
  });
}

/** With two sentences on the page, a no is a no to both. "I'm not sure" leaves the pick open. */
export function answerReadings(pages: Page[], index: number, answer: StudentAnswer): Page[] {
  return changePage(answerPage(pages, index, answer), index, (p) => (choiceOf(p) ? { pick: answer === 'no' ? 'neither' : undefined } : {}));
}

/**
 * Puts the second reading on the pages where it wrote something else. Words that a person had written there before stay theirs.
 * Where the student now has a choice, "Not quite" without words of their own asks again. So does "I'm not sure", as a page without an
 * answer: ASK_AGAIN would keep it from being approved, and "I'm not sure" never does that.
 */
export function addReading(pages: Page[], second: Segment[]): Page[] {
  const readings = readingPerPage(pages, second);
  return pages.map((p, i) => withReading(p, readings[i]));
}

export function withReading(p: Page, text: string | null): Page {
  if (!text || [p.irisText, p.approvedText, p.authorWords].some((words) => words && sameWords(words, text))) return p;
  const next: Page = { ...p, irisAgain: text };
  if (!mustPick(next)) return next;
  const said = studentCheck(next);
  if (said === 'unsure') return patchPage(next, { authorCheck: undefined, authorSaw: undefined });
  return said === 'no' ? patchPage(next, ASK_AGAIN) : next;
}

export type Part = { text: string; other: boolean };

function parts(text: string, tokens: Token[]): Part[] {
  const pieces = text.trim().split(WORD);
  let at = 0;
  const other = pieces.map((piece, i) => {
    if (i % 2 === 0) return false;
    const own = tokens.slice(at, at + plainWords(piece).length);
    at += own.length;
    return own.some((t) => t.kind === 'onlyHere');
  });
  return pieces.reduce<Part[]>((all, piece, i) => {
    const marked = other[i] || (other[i - 1] && other[i + 1]); // what stands between two marked words is marked too
    const last = all.at(-1);
    if (last?.other === !!marked) last.text += piece;
    else if (piece) all.push({ text: piece, other: !!marked });
    return all;
  }, []);
}

/** Marks the words of each sentence that the other one does not have. */
export function markOther(a: string, b: string): { first: Part[]; second: Part[] } {
  const { mine, approved } = diffWords(wordsBeside(a, b), wordsBeside(b, a));
  return { first: parts(a, mine), second: parts(b, approved) };
}

const HE_OR_SHE = new Set('he she him her his hers himself herself'.split(' '));

/** ASL points to somebody, and English has to choose "he" or "she". Two readings that differ in nothing else are both right about the signing. */
export function differInHeOrShe(a: string, b: string): boolean {
  const { mine, approved } = diffWords(wordsBeside(a, b), wordsBeside(b, a));
  return [mine, approved].every((tokens) => {
    const other = tokens.filter((t) => t.kind === 'onlyHere');
    return other.length > 0 && other.every((t) => HE_OR_SHE.has(t.text));
  });
}
