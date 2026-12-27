import { describe, expect, it } from 'vitest';
import { NEXT_LABEL, hrefOf, nextStep, stepsOf } from './steps';
import type { Book, Page } from './types';

const book = (more: Partial<Book> = {}): Book => ({
  id: 'b1', title: 'My Grandmother\'s Garden', source: 'live', status: 'draft', createdAt: 1, videoId: 'v1',
  recordingMime: 'video/webm', durationMs: 30_000, models: { final: 'iris.5.view' }, ...more,
});
const page = (order: number, more: Partial<Page> = {}): Page => ({
  id: `p${order}`, bookId: 'b1', order, startMs: order * 3_000, endMs: order * 3_000 + 2_500,
  irisText: `Sentence ${order}.`, approvedText: `Sentence ${order}.`, approved: false, segmentIds: [], ...more,
});
const yes = (order: number, more: Partial<Page> = {}) => page(order, { authorCheck: 'yes', authorSaw: `Sentence ${order}.`, ...more });
const step = (b: Book, pages: Page[], id: string) => stepsOf(b, pages).find((s) => s.id === id)!;

describe('stepsOf', () => {
  it('is always check, review, write, share, with whose turn it is', () => {
    expect(stepsOf(book(), []).map((s) => [s.label, s.turn])).toEqual([
      ['Check', "The student's turn"], ['Review', "The teacher's turn"], ['Write', "The student's turn"], ['Share', 'Together'],
    ]);
  });

  it('has nothing done and nothing left to count in a book without pages', () => {
    expect(stepsOf(book(), []).map((s) => [s.done, s.left])).toEqual([[false, null], [false, null], [false, null], [false, null]]);
    expect(nextStep(book(), [])).toBe('check');
  });

  it('counts pages without an answer, and pages that ask again', () => {
    expect(step(book(), [page(0), yes(1), page(2)], 'check')).toMatchObject({ done: false, left: '2 pages have no answer yet.' });
    expect(step(book(), [yes(0), yes(1, { approvedText: 'The teacher changed it.' })], 'check')).toMatchObject({ done: false, left: '1 page has no answer yet.' });
    expect(step(book(), [yes(0), page(1, { authorCheck: 'no', authorSaw: 'Sentence 1.' }), page(2, { authorCheck: 'unsure', authorSaw: 'Sentence 2.' })], 'check'))
      .toMatchObject({ done: true, left: null });
  });

  it('counts pages the teacher has not approved', () => {
    expect(step(book(), [page(0, { approved: true }), page(1)], 'review')).toMatchObject({ done: false, left: '1 page is not approved yet.' });
    expect(step(book({ status: 'approved' }), [page(0, { approved: true })], 'review')).toMatchObject({ done: true, left: null });
  });

  it('counts ink on pages with English only', () => {
    const pages = [page(0, { inkText: 'Mine.' }), page(1), page(2, { aslOnly: true })];
    expect(step(book(), pages, 'write')).toMatchObject({ done: false, left: '1 of 2 pages are in ink.' });
    expect(step(book(), [page(0, { inkText: 'Mine.' })], 'write')).toMatchObject({ done: true, left: '1 of 1 page is in ink.' });
    expect(step(book(), [page(0, { aslOnly: true })], 'write')).toMatchObject({ done: false, left: null });
  });

  it('is shared while the book holds a link', () => {
    const share = { id: 'x', url: 'https://example.test/s/x', expiresAt: 2, revokeToken: 't' };
    expect(step(book({ share }), [page(0)], 'share').done).toBe(true);
  });
});

describe('nextStep', () => {
  it('is the first one that is not done, and nothing at the end', () => {
    expect(nextStep(book(), [yes(0)])).toBe('review');
    const ready = [yes(0, { approved: true })];
    expect(nextStep(book({ status: 'approved' }), ready)).toBe('write');
    const inked = [yes(0, { approved: true, inkText: 'Mine.' })];
    expect(nextStep(book({ status: 'approved' }), inked)).toBe('share');
    const share = { id: 'x', url: 'https://example.test/s/x', expiresAt: 2, revokeToken: 't' };
    expect(nextStep(book({ status: 'approved', share }), inked)).toBeNull();
  });
});

describe('the way on', () => {
  it('has an address and a name for every screen', () => {
    expect((['check', 'review', 'write', 'share', 'read'] as const).map((s) => [hrefOf('b 1', s), NEXT_LABEL[s]])).toEqual([
      ['/book/b%201/check', 'Next: check the English'],
      ['/book/b%201/review', 'Next: teacher review'],
      ['/book/b%201/write', 'Next: write it in your own words'],
      ['/book/b%201/share', 'Next: share with family'],
      ['/book/b%201', 'Read the book'],
    ]);
  });
});
