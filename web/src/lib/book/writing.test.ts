import { describe, expect, it } from 'vitest';
import { applyChange, type BookChange } from './editor';
import type { Book, Page } from './types';
import { inkChanges, isFinished, pencilChanges, pressOf, startPage } from './writing';

const page = (i: number, more: Partial<Page> = {}): Page => ({
  id: `p${i}`, bookId: 'b', order: i, startMs: i * 1000, endMs: i * 1000 + 900,
  irisText: 'The frog jumped.', approvedText: 'The frog jumped.', approved: true, segmentIds: [], ...more,
});
const book: Book = {
  id: 'b', title: 'T', source: 'live', status: 'approved', createdAt: 1, videoId: 'v', recordingMime: 'video/webm', durationMs: 9000, models: { final: 'iris.5.view' },
};
const after = (p: Page, changes: BookChange[]) => changes.reduce((pages, change) => {
  const r = applyChange(book, pages, change);
  if (!r.ok) throw new Error(r.error);
  return r.pages;
}, [p])[0];
const INK = { inkText: 'It hopped off.', myEnglish: 'It hopped off.' };

describe('startPage', () => {
  it('goes on at the first page in pencil', () => {
    expect(startPage([page(0, INK), page(1, { aslOnly: true }), page(2)], '')).toBe(2);
  });
  it('opens the first page when everything is written, and when there is no page', () => {
    expect(startPage([page(0, INK), page(1, INK)], '')).toBe(0);
    expect(startPage([], '')).toBe(0);
  });
  it('follows the address, unless the book has no such page', () => {
    expect(startPage([page(0), page(1), page(2)], '#page-3')).toBe(2);
    for (const hash of ['#page-4', '#page-0', '#page-x', '#other']) expect(startPage([page(0), page(1), page(2)], hash)).toBe(0);
  });
});

describe('pressOf', () => {
  it('writes, then goes back, and updates once the words differ', () => {
    expect(pressOf(page(0), 'It hopped off.')).toBe('write');
    expect(pressOf(page(0, INK), ' It hopped  off. ')).toBe('back');
    expect(pressOf(page(0, INK), 'It hopped away.')).toBe('update');
    expect(pressOf(page(0, INK), '')).toBe('update');
  });
  it('writes on a page told in ASL, whose ink nobody sees', () => {
    expect(pressOf(page(0, { ...INK, aslOnly: true }), 'It hopped off.')).toBe('write');
  });
});

describe('isFinished', () => {
  it.each(['Hello.', 'We ran! ', 'Did it hop?', 'She said "go."', 'We ran.\nWe hid.'])('%j is a sentence', (text) => expect(isFinished(text)).toBe(true));
  it.each(['', '...', 'We ran', 'We ran. Then', '?'])('%j is not one yet', (text) => expect(isFinished(text)).toBe(false));
});

describe('ink and pencil', () => {
  it('leaves the checked English and its approval alone', () => {
    expect(after(page(0), inkChanges(page(0), 0, 'It hopped off. '))).toEqual(page(0, INK));
  });
  it('is refused without words', () => {
    expect(() => after(page(0), inkChanges(page(0), 0, '  '))).toThrow('empty_writing');
  });
  it('shows the ink on a page that was told in ASL, and the teacher looks at its English again', () => {
    const p = page(0, { aslOnly: true });
    expect(after(p, inkChanges(p, 0, 'It hopped off.'))).toEqual(page(0, { ...INK, approved: false }));
  });
  it('gives a page without English the words of the student', () => {
    const p = page(0, { aslOnly: true, irisText: '', approvedText: '', byHand: true });
    expect(after(p, inkChanges(p, 0, 'It hopped off.'))).toMatchObject({ ...INK, approvedText: 'It hopped off.', authorCheck: 'yes', approved: false });
  });
  it('goes back to pencil and keeps the box as it is', () => {
    const p = page(0, { ...INK, myEnglish: 'It hopped away.' });
    expect(after(p, pencilChanges(0, 'It hopped away.'))).toEqual(page(0, { myEnglish: 'It hopped away.' }));
  });
  it('gives the ink back to an empty box', () => {
    expect(after(page(0, { inkText: 'It hopped off.' }), pencilChanges(0, ' ')).myEnglish).toBe('It hopped off.');
  });
});
