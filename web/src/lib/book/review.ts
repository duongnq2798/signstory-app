import { MAX_NICKNAME_CHARS } from '../config';
import type { ChangeError } from './editor';
import { changePage } from './pages';
import type { Book, BookStatus, Page } from './types';

export const MAX_TITLE_CHARS = 80;
export const MAX_SENTENCE_CHARS = 600;

/** A rule that can say no. The error is shown as it stands in CHANGE_ERROR_COPY. */
export type PagesResult = { ok: true; pages: Page[] } | { ok: false; error: ChangeError };

const squash = (s: string) => s.trim().replace(/\s+/g, ' ');

/** The same words: spaces and line breaks do not count. */
export const sameText = (a: string, b: string) => squash(a) === squash(b);

const join = (between: string) => (...parts: (string | undefined)[]) => parts.map((s) => s?.trim()).filter(Boolean).join(between);

/** Joined with a space. Empty parts are left out. */
export const joinText = join(' ');

/** Joined with every part on a line of its own. Empty parts are left out. */
export const joinLines = join('\n');

/** Whole words only: "he" is not in "the frog". */
const contains = (text: string, part: string) => ` ${squash(text)} `.includes(` ${squash(part)} `);

/** What the student wrote in several places, as one text in the given order. Words that already stand there are not repeated. */
export function collectWriting(...texts: (string | undefined)[]): string {
  return texts.reduce<string>((all, text = '') => {
    if (contains(all, text)) return all;
    return contains(text, all) ? text.trim() : joinText(all, text);
  }, '');
}

/** A merged page can be longer than the cap. It keeps its length when it is edited, but does not grow. */
export const capText = (text: string, current = '') => text.slice(0, Math.max(MAX_SENTENCE_CHARS, current.length));

/** A book is approved only when it has pages and every page is approved. */
export function statusOf(pages: Page[]): BookStatus {
  return pages.length > 0 && pages.every((p) => p.approved) ? 'approved' : 'draft';
}

/** Does the English differ from the AI draft? Whitespace-only changes do not count. */
export function isEdited(page: Page): boolean {
  return !sameText(page.approvedText, page.irisText);
}

export function approvedCount(pages: Page[]): number {
  return pages.filter((p) => p.approved).length;
}

/** Any change to the English withdraws approval: the teacher approves what they last saw. */
export function editText(pages: Page[], index: number, text: string): Page[] {
  return changePage(pages, index, (p) => {
    const next = capText(text, p.approvedText);
    return next === p.approvedText ? {} : { approvedText: next, approved: false, ...typedWords(p, next) };
  });
}

/** The student's own words, typed in by somebody else, stay the student's. All of them are a yes, as when they are taken with one press. */
function typedWords(p: Page, text: string): Partial<Page> {
  const lines = linesOf(p.authorWords);
  if (!madeOf(text, lines)) return {};
  return !p.authorPart && sameText(text, lines.join(' '))
    ? { authorUsed: text, authorCheck: 'yes', authorSaw: text } : { authorUsed: text };
}

/** Approving tidies whitespace and clears the unconfirmed flag: the teacher has checked this page. */
export function approvePage(pages: Page[], index: number): Page[] {
  return changePage(pages, index, (p) => ({ approvedText: squash(p.approvedText), approved: true, unconfirmed: undefined }));
}

/** The page is told in ASL alone, or shows its English again. The teacher approves it anew. */
export function setAslOnly(pages: Page[], index: number, on: boolean): Page[] {
  return changePage(pages, index, (p) => (!!p.aslOnly === on ? {} : { aslOnly: on || undefined, approved: false }));
}

/** The writing box. It is the student's own, so it never touches the English or its approval. */
export function saveMyEnglish(pages: Page[], index: number, text: string): Page[] {
  return changePage(pages, index, (p) => ({ myEnglish: capText(text, p.myEnglish).trim() || undefined }));
}

/** Puts what is in the writing box into the book, in place of the pencil line. */
export function inkPage(pages: Page[], index: number): PagesResult {
  if (pages[index] && !pages[index].myEnglish) return { ok: false, error: 'empty_writing' };
  return { ok: true, pages: changePage(pages, index, (p) => ({ inkText: p.myEnglish })) };
}

/** Back to pencil. The writing box keeps the ink, and what the student wrote after it. */
export function uninkPage(pages: Page[], index: number): Page[] {
  return changePage(pages, index, (p) => (p.inkText ? { inkText: undefined, myEnglish: collectWriting(p.inkText, p.myEnglish) } : {}));
}

/** What the student wrote, line by line. After a merge, the words of each page have a line of their own. */
const linesOf = (words = '') => words.split('\n').map(squash).filter(Boolean);

/** Is the text made of these lines and of nothing else, in their order? Lines may be missing. */
function madeOf(text: string, lines: string[]): boolean {
  let rests = [`${squash(text)} `]; // what can be left of the text after the lines so far
  for (const line of lines) {
    const after = rests.filter((rest) => rest.startsWith(`${line} `)).map((rest) => rest.slice(line.length + 1));
    rests = [...new Set([...rests, ...after])];
  }
  return rests.includes('');
}

/** The English, when nobody but the student wrote a part of it: only words that went into it, or only words in their box. */
export const usedWords = (p: Page) =>
  [p.authorUsed, p.authorWords].some((words) => madeOf(p.approvedText, linesOf(words))) ? p.approvedText : undefined;

/** Did the student write anything on this page that is still there? It can stand in the English alone, while their boxes are empty. */
export function hasWriting(p: Page): boolean {
  return !!(p.inkText || p.myEnglish || p.authorWords) || linesOf(p.authorUsed).some((line) => contains(p.approvedText, line));
}

/** Did a person do something here that a new translation would throw away? Then the app asks first. */
export function hasWork(p: Page): boolean {
  return p.approved || isEdited(p) || !!(p.authorCheck || p.aslOnly || p.byHand);
}

export type TitleResult = { ok: true; title: string } | { ok: false; reason: 'empty' };

export function cleanTitle(raw: string): TitleResult {
  const title = squash(raw).slice(0, MAX_TITLE_CHARS).trim();
  return title ? { ok: true, title } : { ok: false, reason: 'empty' };
}

/** An empty name removes it. A sample book never has one. */
export function withNickname(book: Book, raw: string): Book {
  const name = squash(raw).slice(0, MAX_NICKNAME_CHARS).trim();
  if (book.sample || name === (book.authorNickname ?? '')) return book;
  const next: Book = { ...book, authorNickname: name };
  if (!name) delete next.authorNickname;
  return next;
}

export function defaultTitle(d: Date): string {
  return `Story – ${d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`;
}

/** A book title from an uploaded file name: no extension, tidied; falls back to the dated default. */
export function titleFromFileName(name: string, now: Date): string {
  const r = cleanTitle(name.replace(/\.[^./\\]*$/, '').replace(/[_]+/g, ' '));
  return r.ok ? r.title : defaultTitle(now);
}
