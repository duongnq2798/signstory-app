import { describe, expect, it } from 'vitest';
import { MAX_NICKNAME_CHARS } from '../config';
import { saveAuthorWords, takeAuthorWords } from './check';
import type { Book, Page } from './types';
import {
  MAX_SENTENCE_CHARS, MAX_TITLE_CHARS, approvePage, approvedCount, cleanTitle, collectWriting, editText, hasWork, hasWriting, inkPage,
  isEdited, saveMyEnglish, setAslOnly, statusOf, uninkPage, withNickname,
} from './review';

const page = (i: number, over: Partial<Page> = {}): Page => ({
  id: `p${i}`, bookId: 'b', order: i, startMs: i * 1000, endMs: i * 1000 + 900,
  irisText: `Sentence ${i}.`, approvedText: `Sentence ${i}.`, approved: false, segmentIds: [`seg_${i}`], ...over,
});

describe('statusOf', () => {
  it('is draft with no pages, even though no page is unapproved', () => {
    expect(statusOf([])).toBe('draft');
  });
  it('is approved only when every page is approved', () => {
    expect(statusOf([page(0, { approved: true }), page(1)])).toBe('draft');
    expect(statusOf([page(0, { approved: true }), page(1, { approved: true })])).toBe('approved');
  });
});

describe('editText on an over-long merged page', () => {
  it('keeps the tail when one character is edited, and never grows past the current length', () => {
    const long = 'a'.repeat(MAX_SENTENCE_CHARS + 40);
    const p = [page(0, { approvedText: long })];
    const edited = editText(p, 0, long.slice(0, -1) + 'b');
    expect(edited[0].approvedText).toBe(long.slice(0, -1) + 'b');
    const grown = editText(p, 0, long + 'zzz');
    expect(grown[0].approvedText).toHaveLength(long.length);
  });
});

describe('isEdited and approvedCount', () => {
  it('says whether the English differs from the AI draft, ignoring whitespace-only changes', () => {
    expect(isEdited(page(0, { approvedText: '  Sentence   0. ' }))).toBe(false);
    expect(isEdited(page(1, { approvedText: 'Sentence one.' }))).toBe(true);
  });
  it('counts approved pages', () => {
    expect(approvedCount([page(0, { approved: true }), page(1)])).toBe(1);
  });
});

describe('editText', () => {
  it('editing withdraws approval and never touches irisText', () => {
    const before = [page(0, { approved: true }), page(1, { approved: true })];
    const after = editText(before, 1, 'Changed.');
    expect(after[1]).toMatchObject({ approvedText: 'Changed.', approved: false, irisText: 'Sentence 1.' });
    expect(after[0]).toBe(before[0]);
  });
  it('keeps the student practice text when the teacher edits', () => {
    const after = editText([page(0, { approved: true, myEnglish: 'Mine.' })], 0, 'New.');
    expect(after[0].myEnglish).toBe('Mine.');
  });
  it('returns the same array when nothing changes or the index is out of range', () => {
    const before = [page(0, { approved: true })];
    expect(editText(before, 0, 'Sentence 0.')).toBe(before);
    expect(editText(before, 5, 'x')).toBe(before);
  });
  it('caps the English at MAX_SENTENCE_CHARS', () => {
    const after = editText([page(0)], 0, 'a'.repeat(MAX_SENTENCE_CHARS + 50));
    expect(after[0].approvedText).toHaveLength(MAX_SENTENCE_CHARS);
  });
});

describe('approvePage', () => {
  it('approves, tidies whitespace and clears the unconfirmed flag', () => {
    const [approved] = approvePage([page(0, { approvedText: '  My   dog. ', unconfirmed: true })], 0);
    expect(approved).toMatchObject({ approved: true, approvedText: 'My dog.' });
    expect(approved).not.toHaveProperty('unconfirmed');
  });
  it('leaves pages alone for an out-of-range index', () => {
    const before = [page(0)];
    expect(approvePage(before, 3)).toBe(before);
  });
});

describe('saveMyEnglish', () => {
  it('saves trimmed text on any page, approved or not, and leaves the approval alone', () => {
    const pages = [page(0, { approved: true }), page(1)];
    expect(saveMyEnglish(pages, 0, '  We went to the store ')[0]).toMatchObject({ myEnglish: 'We went to the store', approved: true });
    expect(saveMyEnglish(pages, 1, 'x')[1]).toMatchObject({ myEnglish: 'x', approved: false });
  });
  it('removes the text when it is cleared', () => {
    const after = saveMyEnglish([page(0, { approved: true, myEnglish: 'Old.' })], 0, '   ');
    expect(after[0]).not.toHaveProperty('myEnglish');
  });
  it('caps the text, but a merged page keeps its length when one character is edited', () => {
    const save = (myEnglish: string | undefined, text: string) => saveMyEnglish([page(0, { myEnglish })], 0, text)[0].myEnglish;
    expect(save(undefined, 'a'.repeat(MAX_SENTENCE_CHARS + 50))).toHaveLength(MAX_SENTENCE_CHARS);
    const long = 'a'.repeat(MAX_SENTENCE_CHARS + 40);
    expect(save(long, long.slice(0, -1) + 'b')).toBe(long.slice(0, -1) + 'b');
    expect(save(long, long + 'zzz')).toHaveLength(long.length);
  });
});

describe('collectWriting', () => {
  it.each<[string, (string | undefined)[], string]>([
    ['keeps the order and leaves empty texts out', ['We ran.', undefined, ' ', ' She laughed. '], 'We ran. She laughed.'],
    ['says the same text once, spaces aside', ['We ran home.', 'We  ran\nhome.'], 'We ran home.'],
    ['keeps only the longer text when one goes on from the other', ['We ran', ' We ran home. '], 'We ran home.'],
    ['drops the start of a text that already stands there', ['We ran home.', 'We'], 'We ran home.'],
    ['does not take a part of a word for the word', ['The frog', 'he'], 'The frog he'],
    ['is empty without texts', [], ''],
  ])('%s', (_what, texts, all) => {
    expect(collectWriting(...texts)).toBe(all);
  });
});

describe('ink', () => {
  it('copies the writing box into the book and leaves the approval alone', () => {
    const r = inkPage([page(0, { approved: true, myEnglish: 'We went to the store' })], 0);
    expect(r).toMatchObject({ ok: true, pages: [{ inkText: 'We went to the store', myEnglish: 'We went to the store', approvedText: 'Sentence 0.', approved: true }] });
  });
  it('is refused while the writing box is empty', () => {
    expect(inkPage([page(0)], 0)).toEqual({ ok: false, error: 'empty_writing' });
    expect(inkPage([page(0, { inkText: 'Old.' })], 0)).toEqual({ ok: false, error: 'empty_writing' });
  });
  it('stays as it is while the student writes on in the box', () => {
    const [p] = saveMyEnglish([page(0, { inkText: 'We went to the store', myEnglish: 'We went to the store' })], 0, 'We ran to the store');
    expect(p).toMatchObject({ inkText: 'We went to the store', myEnglish: 'We ran to the store' });
  });
  it.each<[string, string | undefined, string]>([
    ['the same words', 'We went to the store', 'We went to the store'],
    ['nothing any more', undefined, 'We went to the store'],
    ['the start of a new sentence', 'She', 'We went to the store She'],
    ['the start of the same sentence', 'We', 'We went to the store'],
    ['more than the ink', 'We went to the store and ran', 'We went to the store and ran'],
  ])('goes back to pencil without losing a word when the writing box has %s', (_what, myEnglish, after) => {
    const [p] = uninkPage([page(0, { inkText: 'We went to the store', myEnglish })], 0);
    expect(p).not.toHaveProperty('inkText');
    expect(p.myEnglish).toBe(after);
  });
  it('is not there to take back on a page in pencil', () => {
    const pencil = [page(0, { myEnglish: 'We ran ' })];
    expect(uninkPage(pencil, 0)).toBe(pencil);
  });
});

describe('hasWriting', () => {
  it("is true for the student's ink, writing box and own words, and false for the work of others", () => {
    for (const mine of [{ inkText: 'x' }, { myEnglish: 'x' }, { authorWords: 'x' }]) expect(hasWriting(page(0, mine))).toBe(true);
    expect(hasWriting(page(0, { approved: true, approvedText: 'Reworded.', authorCheck: 'yes', authorSaw: 'Reworded.' }))).toBe(false);
    expect(hasWriting(page(0, { byHand: true, irisText: '', approvedText: '' }))).toBe(false);
  });
  it("is true while the English is the student's words, also after they emptied the box", () => {
    const used = saveAuthorWords(takeAuthorWords([page(0, { authorWords: 'The frog landed.' })], 0), 0, '');
    expect(used[0]).not.toHaveProperty('authorWords');
    expect(hasWriting(used[0])).toBe(true);
    expect(hasWriting(editText(used, 0, 'A frog landed.')[0])).toBe(false); // nothing on this page is theirs any more
  });
  it('is true while any line of theirs stands in the English, also beside the words of others', () => {
    const says = (approvedText: string) => hasWriting(page(0, { authorUsed: 'The frog landed.\nWe laughed.', approvedText }));
    expect(says('Look! The frog  landed. Everybody laughed.')).toBe(true);
    expect(says('A frog landed. We laughed.')).toBe(true);
    expect(says('A frog landed. Everybody laughed.')).toBe(false);
  });
});

describe('hasWork', () => {
  it.each<[string, Partial<Page>]>([
    ['approved', { approved: true }],
    ['reworded', { approvedText: 'Reworded.' }],
    ['answered by the student', { authorCheck: 'unsure', authorSaw: 'Sentence 0.' }],
    ['told in ASL', { aslOnly: true }],
    ['added by hand, still without words', { byHand: true, irisText: '', approvedText: '' }],
  ])('is true for a page that was %s', (_what, over) => {
    expect(hasWork(page(0, over))).toBe(true);
  });
  it('is false for a page as the AI left it', () => {
    expect(hasWork(page(0, { unconfirmed: true }))).toBe(false);
  });
});

describe('setAslOnly', () => {
  it('withdraws approval both ways and keeps the English', () => {
    const [on] = setAslOnly([page(0, { approved: true })], 0, true);
    expect(on).toMatchObject({ aslOnly: true, approved: false, approvedText: 'Sentence 0.' });
    const [off] = setAslOnly([{ ...on, approved: true }], 0, false);
    expect(off).not.toHaveProperty('aslOnly');
    expect(off).toMatchObject({ approved: false, approvedText: 'Sentence 0.' });
  });
  it('changes nothing when the page already is that way', () => {
    const pages = [page(0, { approved: true }), page(1, { approved: true, aslOnly: true })];
    expect(setAslOnly(pages, 0, false)).toBe(pages);
    expect(setAslOnly(pages, 1, true)).toBe(pages);
  });
});

describe('withNickname', () => {
  const book: Book = {
    id: 'b', title: 'T', source: 'live', status: 'draft', createdAt: 1, videoId: 'v',
    recordingMime: 'video/mp4', durationMs: 5000, models: { final: 'iris.5.view' },
  };
  it('tidies the name and cuts it at the cap', () => {
    expect(withNickname(book, '  Maya   Lee ').authorNickname).toBe('Maya Lee');
    expect(withNickname(book, 'x'.repeat(60)).authorNickname).toBe('x'.repeat(MAX_NICKNAME_CHARS));
  });
  it('removes the name when it is empty', () => {
    expect(withNickname({ ...book, authorNickname: 'Maya' }, '  ')).not.toHaveProperty('authorNickname');
  });
  it('returns the same book when nothing changes, and always for a sample book', () => {
    const named: Book = { ...book, authorNickname: 'Maya' };
    expect(withNickname(named, ' Maya ')).toBe(named);
    expect(withNickname(book, ' ')).toBe(book);
    const sample: Book = { ...book, sample: true };
    expect(withNickname(sample, 'Maya')).toBe(sample);
  });
});

describe('cleanTitle', () => {
  it('trims, collapses spaces and caps the length', () => {
    expect(cleanTitle('  The   lost dog ')).toEqual({ ok: true, title: 'The lost dog' });
    const long = cleanTitle('x'.repeat(MAX_TITLE_CHARS + 20));
    expect(long.ok && long.title.length).toBe(MAX_TITLE_CHARS);
  });
  it('refuses an empty title', () => {
    expect(cleanTitle('   ')).toEqual({ ok: false, reason: 'empty' });
  });
});
