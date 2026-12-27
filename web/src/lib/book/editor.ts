import { addPage, assemble, deletePage, mergeWithNext, splitPage, type Cut, type HandMadePage } from './assembler';
import { ASK_AGAIN, approvalBlock, saveAuthorWords, takeAuthorWords } from './check';
import { addReading, answerReadings, pickReading } from './readings';
import {
  approvePage, cleanTitle, editText, hasWriting, inkPage, saveMyEnglish, setAslOnly, statusOf, uninkPage, withNickname,
} from './review';
import { MODELS } from '../config';
import { draftsToPages, freshId, patchPage } from './pages';
import type { Book, DraftPage, Page, Reading, Segment, ShareInfo, StudentAnswer } from './types';

export type BookChange =
  | { type: 'text'; index: number; text: string }
  | { type: 'answer'; index: number; answer: StudentAnswer }
  | { type: 'pick'; index: number; reading: Reading }
  | { type: 'authorWords'; index: number; text: string }
  | { type: 'useAuthorWords'; index: number }
  | { type: 'approve'; index: number }
  | { type: 'aslOnly'; index: number; on: boolean }
  | ({ type: 'addPage' } & HandMadePage)
  | { type: 'ink'; index: number }
  | { type: 'unink'; index: number }
  | { type: 'nickname'; name: string }
  | { type: 'merge'; index: number }
  | ({ type: 'split' } & Cut)
  | { type: 'delete'; index: number }
  | { type: 'title'; title: string }
  | { type: 'myEnglish'; index: number; text: string }
  /** The whole video is being translated because the book asked for it (`wantsBatch`). It asks only once. */
  | { type: 'batchStarted' }
  /** The second reading has started. The book asks for it only once (`wantsSecond`), too. */
  | { type: 'secondStarted' }
  | { type: 'secondReading'; segments: Segment[] }
  | { type: 'retranslate'; drafts: DraftPage[] }
  | { type: 'share'; share: ShareInfo }
  | { type: 'unshare' };

export type ChangeError =
  | 'empty_sentence' | 'empty_title' | 'student_says_no' | 'ask_student' | 'empty_writing' | 'bad_range' | 'has_writing';

export const CHANGE_ERROR_COPY: Record<ChangeError, string> = {
  empty_sentence: 'Write the English for this page first, or mark it as told in ASL.',
  empty_title: 'Write a title first.',
  student_says_no: "The student says this is not what they signed. Change the English, or use the student's words.",
  ask_student: 'The English has changed. Ask the student to check it again.',
  empty_writing: 'Write a few words first.',
  bad_range: 'The end must come after the start.',
  has_writing: "This book already has the student's own writing. Add a page instead.",
};

export type ChangeResult = { ok: true; book: Book; pages: Page[]; changed: boolean } | { ok: false; error: ChangeError };

/** The one place a book changes. The status is always recomputed from the pages. `newId` is for a change that is made a second time. */
export function applyChange(book: Book, pages: Page[], change: BookChange, newId = freshId): ChangeResult {
  let next = pages;
  let title = book.title;
  let models = book.models;
  let share = book.share;
  let { wantsBatch, wantsSecond, secondReading } = book;
  switch (change.type) {
    case 'text': next = editText(pages, change.index, change.text); break;
    case 'answer': next = answerReadings(pages, change.index, change.answer); break;
    case 'pick': next = pickReading(pages, change.index, change.reading); break;
    case 'authorWords': next = saveAuthorWords(pages, change.index, change.text); break;
    case 'useAuthorWords': next = takeAuthorWords(pages, change.index); break;
    case 'approve': {
      const error = pages[change.index] && approvalBlock(pages[change.index]);
      if (error) return { ok: false, error };
      next = approvePage(pages, change.index);
      break;
    }
    case 'aslOnly': next = setAslOnly(pages, change.index, change.on); break;
    case 'addPage': {
      const r = addPage(book, pages, change, newId);
      if (!r.ok) return r;
      next = r.pages;
      break;
    }
    case 'ink': {
      const r = inkPage(pages, change.index);
      if (!r.ok) return r;
      next = r.pages;
      break;
    }
    case 'unink': next = uninkPage(pages, change.index); break;
    case 'nickname': {
      const named = withNickname(book, change.name);
      return { ok: true, book: named, pages, changed: named !== book };
    }
    case 'merge': next = mergeWithNext(pages, change.index, secondReading); break;
    case 'split': {
      const r = splitPage(book, pages, change, newId);
      if (!r.ok) return r;
      next = r.pages;
      break;
    }
    case 'delete': next = deletePage(pages, change.index); break;
    case 'title': {
      const r = cleanTitle(change.title);
      if (!r.ok) return { ok: false, error: 'empty_title' };
      title = r.title;
      break;
    }
    case 'myEnglish': next = saveMyEnglish(pages, change.index, change.text); break;
    case 'batchStarted': wantsBatch = undefined; break;
    case 'secondStarted': wantsSecond = undefined; break;
    case 'secondReading':
      wantsSecond = undefined;
      if (secondReading || models.final === MODELS.batch) break; // it came before, or the pages are that reading already
      if (pages.length === 0) {
        return applyChange(book, pages, { type: 'retranslate', drafts: assemble(change.segments, { offsetMs: 0, durationMs: book.durationMs }) }, newId);
      }
      secondReading = change.segments;
      next = addReading(pages, change.segments);
      break;
    case 'retranslate':
      wantsBatch = undefined;
      wantsSecond = undefined;
      // Finding nothing must not wipe the sentences the book already has: they can hold a teacher's work.
      if (change.drafts.length === 0 && pages.length > 0) break;
      if (pages.some(hasWriting)) return { ok: false, error: 'has_writing' };
      next = draftsToPages(book.id, change.drafts, newId);
      if (pages.some((p) => p.authorCheck)) next = next.map((p) => patchPage(p, ASK_AGAIN));
      models = { final: MODELS.batch };
      secondReading = undefined; // the pages are that reading now
      break;
    case 'share':
      // The family has a link that works already, made in another tab. Only the book knows how to stop that one.
      if (!share || share.id === change.share.id || share.expiresAt <= Date.now()) share = change.share;
      break;
    case 'unshare': share = undefined; break;
  }
  const status = statusOf(next);
  const changed = next !== pages || title !== book.title || status !== book.status || models !== book.models
    || share !== book.share || wantsBatch !== book.wantsBatch || wantsSecond !== book.wantsSecond || secondReading !== book.secondReading;
  if (!changed) return { ok: true, book, pages: next, changed };
  const nextBook: Book = { ...book, title, status, models };
  if (share) nextBook.share = share;
  else delete nextBook.share;
  if (!wantsBatch) delete nextBook.wantsBatch;
  if (!wantsSecond) delete nextBook.wantsSecond;
  if (secondReading) nextBook.secondReading = secondReading;
  else delete nextBook.secondReading;
  return { ok: true, book: nextBook, pages: next, changed };
}
