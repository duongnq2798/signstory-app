import { checkedByStudent } from '../book/check';
import { pencilBy } from '../book/line';
import type { Book, Page } from '../book/types';
import { signedFrom } from '../capture/recordedMp4';

/**
 * What a reader gets, on this device and on the family page. It holds only what a page shows: never the raw AI text,
 * the student's answers or words, or the writing box.
 */
export type SharedPage = {
  startMs: number; endMs: number;
  text: string;                // the pencil line; '' on a page told in ASL
  by?: 'student' | 'teacher';  // who wrote that line; missing for the AI
  hand?: true;                 // added by a person
  ink?: string;                // the student's own sentence
  asl?: true;                  // told in ASL
};

export type SharedBook = {
  title: string; authorNickname?: string; pages: SharedPage[]; videoMime: string;
  /** Where the story begins in its video, when somebody waits in the picture before it. */
  fromMs?: number;
  /** The student said yes to the English of every page. */
  checkedByStudent?: true;
  sample?: true;
};

const baseMime = (mime: string) => mime.split(';')[0].trim().toLowerCase();

export function toSharedPage(p: Page): SharedPage {
  const page: SharedPage = { startMs: p.startMs, endMs: p.endMs, text: p.aslOnly ? '' : p.approvedText };
  if (p.byHand) page.hand = true;
  if (p.aslOnly) return { ...page, asl: true };
  const by = pencilBy(p);
  if (by !== 'iris') page.by = by;
  if (p.inkText) page.ink = p.inkText;
  return page;
}

export function toSharedBook(book: Book, pages: Page[]): SharedBook {
  const shared: SharedBook = { title: book.title, pages: pages.map(toSharedPage), videoMime: baseMime(book.recordingMime) };
  const fromMs = Math.min(signedFrom(book) ?? 0, ...pages.map((p) => p.startMs));
  if (fromMs > 0) shared.fromMs = fromMs;
  if (checkedByStudent(pages)) shared.checkedByStudent = true;
  if (book.sample) shared.sample = true;
  else if (book.authorNickname) shared.authorNickname = book.authorNickname;
  return shared;
}
