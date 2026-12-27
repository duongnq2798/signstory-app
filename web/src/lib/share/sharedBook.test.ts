import { describe, expect, it } from 'vitest';
import type { Book, Page } from '../book/types';
import { toSharedBook, toSharedPage } from './sharedBook';
import { validateSharedBook } from './shareCore';

const book: Book = {
  id: 'BOOK-ID', title: 'Frog', source: 'live', status: 'approved', createdAt: 1, videoId: 'VIDEO-ID',
  recordingMime: 'Video/WebM;codecs=vp9', durationMs: 9000, models: { final: 'iris.5.view' },
};
const page = (over: Partial<Page> = {}): Page => ({
  id: 'PAGE-ID', bookId: 'BOOK-ID', order: 0, startMs: 100, endMs: 900,
  irisText: 'A frog jumped.', approvedText: 'A frog jumped.', approved: true, segmentIds: ['seg_0'], ...over,
});
const plain = { startMs: 100, endMs: 900, text: 'A frog jumped.' };

describe('MOCKED: toSharedPage', () => {
  it('is the time and the pencil line, and says who wrote it when that is not the AI', () => {
    expect(toSharedPage(page())).toEqual(plain);
    expect(toSharedPage(page({ irisText: 'A frog jumps.' }))).toEqual({ ...plain, by: 'teacher' });
    expect(toSharedPage(page({ irisText: 'A frog jumps.', authorWords: 'A frog jumped.' }))).toEqual({ ...plain, by: 'student' });
  });
  it('keeps the pencil line under the ink', () => {
    expect(toSharedPage(page({ inkText: 'A tiny frog hopped.' }))).toEqual({ ...plain, ink: 'A tiny frog hopped.' });
  });
  it('marks a page added by hand', () => {
    expect(toSharedPage(page({ irisText: '', byHand: true }))).toEqual({ ...plain, by: 'teacher', hand: true });
  });
  it('carries no English and no ink from a page told in ASL', () => {
    expect(toSharedPage(page({ irisText: 'A frog jumps.', inkText: 'It landed on me!', aslOnly: true }))).toEqual({ startMs: 100, endMs: 900, text: '', asl: true });
    expect(toSharedPage(page({ irisText: '', byHand: true, aslOnly: true }))).toEqual({ startMs: 100, endMs: 900, text: '', hand: true, asl: true });
  });
});

describe('MOCKED: toSharedBook', () => {
  it('has the title, the pages, the plain video type and the saved name', () => {
    expect(toSharedBook(book, [page()])).toEqual({ title: 'Frog', videoMime: 'video/webm', pages: [plain] });
    expect(toSharedBook({ ...book, authorNickname: 'Maya' }, [page()]).authorNickname).toBe('Maya');
  });
  it('says that the student checked it only with a current yes on every page', () => {
    const yes = page({ authorCheck: 'yes', authorSaw: 'A frog jumped.' });
    expect(toSharedBook(book, [yes, yes]).checkedByStudent).toBe(true);
    expect(toSharedBook(book, [yes, page()])).not.toHaveProperty('checkedByStudent');
    expect(toSharedBook(book, [yes, { ...yes, approvedText: 'Two frogs.' }])).not.toHaveProperty('checkedByStudent');
  });
  it('says where the story begins, so that nobody watches the waiting before it', () => {
    const recorded = { ...book, timing: { offsetMs: 9_000, correctionMs: 250 } };
    expect(toSharedBook(recorded, [page({ startMs: 9_100, endMs: 9_900 })]).fromMs).toBe(8_250);
    expect(toSharedBook(recorded, [page({ startMs: 4_000, endMs: 9_900 })]).fromMs).toBe(4_000);
    expect(toSharedBook(book, [page()])).not.toHaveProperty('fromMs');
  });
  it('labels a sample book and never puts a name on it', () => {
    const sample = toSharedBook({ ...book, sample: true, authorNickname: 'Maya' }, [page()]);
    expect(sample.sample).toBe(true);
    expect(JSON.stringify(sample)).not.toContain('Maya');
    expect(toSharedBook(book, [page()])).not.toHaveProperty('sample');
  });
  it('has none of the private fields, neither their names nor their values', () => {
    const secret = page({
      irisText: 'RAW-AI-TEXT', approvedText: 'Shown pencil.', authorCheck: 'unsure', authorSaw: 'SAW-THIS',
      authorWords: 'WHAT-I-SIGNED', authorUsed: 'WENT-INTO-ENGLISH', myEnglish: 'WRITING-BOX', inkText: 'Shown ink.', segmentIds: ['seg_private'], unconfirmed: true,
      irisAgain: 'SECOND-SENTENCE', pick: 'neither',
    });
    const secondReading = [{ id: 'seg_again', startMs: 1, endMs: 2, text: 'SECOND-READING', status: 'final' as const }];
    const share = { id: 'SHARE-ID', url: 'https://x.example/s/a', expiresAt: 5, revokeToken: 'REVOKE-TOKEN' };
    const json = JSON.stringify(toSharedBook({ ...book, share, secondReading, wantsSecond: true }, [secret]));
    expect(json).toContain('Shown pencil.');
    expect(json).toContain('Shown ink.');
    for (const value of ['RAW-AI-TEXT', 'unsure', 'SAW-THIS', 'WHAT-I-SIGNED', 'WENT-INTO-ENGLISH', 'WRITING-BOX', 'seg_private', 'BOOK-ID', 'VIDEO-ID', 'PAGE-ID', 'SHARE-ID', 'REVOKE-TOKEN', 'SECOND-SENTENCE', 'SECOND-READING', 'neither']) {
      expect(json).not.toContain(value);
    }
    expect(json).not.toMatch(/iris(Text|Again)|pick|author(Check|Saw|Words|Used)|myEnglish|segmentIds|unconfirmed|revokeToken|[sS]econd/);
    const told = JSON.stringify(toSharedBook(book, [{ ...secret, aslOnly: true }]));
    expect(told).not.toMatch(/Shown pencil|Shown ink/);
  });
  it('passes the check of the server unchanged, with every field in use', () => {
    const pages = [
      page({ authorCheck: 'yes', authorSaw: 'A frog jumped.', inkText: 'It landed on me!' }),
      page({ irisText: 'A frog.', authorWords: 'A frog jumped.', authorCheck: 'yes', authorSaw: 'A frog jumped.' }),
      page({ irisText: '', byHand: true, authorCheck: 'yes', authorSaw: 'A frog jumped.' }),
      page({ aslOnly: true, authorCheck: 'yes', authorSaw: 'A frog jumped.' }),
    ];
    for (const b of [{ ...book, authorNickname: 'Maya' }, { ...book, sample: true as const }]) {
      const made = toSharedBook(b, pages);
      expect(made.checkedByStudent).toBe(true);
      expect(validateSharedBook(made)).toEqual({ ok: true, book: made });
    }
  });
});
