import { describe, expect, it } from 'vitest';
import { alsoWrote, emptyReason, nextToAnswer, restIsRight } from './checking';
import type { Book, Page } from './types';

const A = 'We found him.';
const B = 'We found her.';
const page = (over: Partial<Page> = {}): Page => ({
  id: 'p', bookId: 'b', order: 0, startMs: 0, endMs: 900, irisText: A, approvedText: A, approved: false, segmentIds: [], ...over,
});
const said = (authorCheck: Page['authorCheck'], authorSaw = A) => ({ authorCheck, authorSaw });
const yes = page(said('yes'));

describe('nextToAnswer', () => {
  it('goes on to the next page without an answer, then back to one before it', () => {
    expect(nextToAnswer([page(), page(), page()])).toBe(0);
    expect(nextToAnswer([page(), page(), page()], 0)).toBe(1);
    expect(nextToAnswer([yes, page(), yes, page()], 1)).toBe(3);
    expect(nextToAnswer([page(), yes, page()], 2)).toBe(0);
  });
  it('does not come back to the page that was just answered', () => {
    expect(nextToAnswer([page()], 0)).toBe(-1);
    expect(nextToAnswer([yes, page(), yes], 1)).toBe(-1);
  });
  it('asks again where the English has changed, and accepts every answer', () => {
    expect(nextToAnswer([yes, page(said('yes', 'Other words.'))])).toBe(1);
    expect(nextToAnswer([yes, page(said('no')), page(said('unsure'))])).toBe(-1);
    expect(nextToAnswer([])).toBe(-1);
  });
});

describe('restIsRight', () => {
  it('speaks only for pages that nobody has said anything about', () => {
    const pages = [page(), yes, page(said('no')), page(said('unsure')), page(said('yes', 'Other words.')), page()];
    expect(restIsRight(pages)).toEqual([0, 5]);
  });
  it('leaves out a page to pick from, a page told in ASL and a page without words', () => {
    expect(restIsRight([page({ irisAgain: B }), page({ aslOnly: true }), page({ approvedText: ' ' })])).toEqual([]);
  });
});

describe('alsoWrote', () => {
  it('names the other sentence under a yes that came before it', () => {
    expect(alsoWrote(page({ ...said('yes'), irisAgain: B }))).toBe(B);
    expect(alsoWrote(page({ irisAgain: B }))).toBeNull();
    expect(alsoWrote(page({ ...said('yes'), irisAgain: B, pick: 'first' }))).toBeNull();
    expect(alsoWrote(yes)).toBeNull();
    expect(alsoWrote(page({ approvedText: 'My own words.', irisAgain: B }))).toBeNull();
  });
  it('says nothing on a page that had no first sentence', () => {
    expect(alsoWrote(page({ irisText: '', approvedText: B, irisAgain: B, ...said('yes', B) }))).toBeNull();
  });
});

describe('emptyReason', () => {
  const book = (over: Partial<Book>): Book => ({
    id: 'b', title: 't', source: 'live', status: 'draft', createdAt: 0, videoId: 'v', recordingMime: '', durationMs: 1, models: { final: 'iris.5.view' }, live: 'complete', ...over,
  });
  it('gives the reason that is true', () => {
    expect(emptyReason(book({}))).toBe('IRIS 5 found no sentences. This is still your story.');
    expect(emptyReason(book({ live: 'not_started' }))).toContain('did not start');
    expect(emptyReason(book({ live: 'partial' }))).toContain('did not finish');
    expect(emptyReason(book({ live: 'partial', models: { final: 'iris.5.gaze' } }))).toContain('found no sentences');
  });
  it('speaks of no translation in a book without AI', () => {
    expect(emptyReason(book({ live: 'not_started', noAi: true }))).toBe('This story has no English yet. Your video is saved.');
  });
});
