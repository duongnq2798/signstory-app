import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Book, Page } from '@/lib/book/types';
import { BookFrame } from './BookFrame';
import { BookScreen } from './BookScreen';

const book: Book = {
  id: 'b1', title: 'MOCKED: The Red Kite', source: 'live', status: 'draft', createdAt: 1, videoId: 'v1',
  recordingMime: 'video/webm', durationMs: 30_000, models: { final: 'iris.5.view' },
};
const page: Page = {
  id: 'p1', bookId: 'b1', order: 0, startMs: 0, endMs: 2_500, irisText: 'The kite was red.',
  approvedText: 'The kite was red.', approved: false, segmentIds: [],
};
const useBookEditor = vi.fn();
vi.mock('next/navigation', () => ({ useParams: () => ({ id: 'b1' }) }));
vi.mock('@/lib/book/useBookEditor', () => ({ useBookEditor: (id: string) => useBookEditor(id) }));

const editor = (state: object) => ({ state, change: vi.fn(), saving: false, saveError: null, retrySave: vi.fn() });
beforeEach(() => { useBookEditor.mockReset().mockReturnValue(editor({ kind: 'ready', book, pages: [page], videoUrl: 'blob:mocked' })); });

const count = (html: string, part: RegExp) => [...html.matchAll(part)].length;
const screen = <BookScreen here="review" title="Teacher review">{(c) => <p>{`${c.pages.length} page of ${c.book.title}`}</p>}</BookScreen>;

describe('MOCKED: BookFrame', () => {
  it('gives one editor to every screen in it, and is the only frame', () => {
    const html = renderToStaticMarkup(<BookFrame id="b1" here="review">{screen}{screen}</BookFrame>);
    expect(useBookEditor.mock.calls).toEqual([['b1']]);
    expect(count(html, /1 page of MOCKED: The Red Kite/g)).toBe(2);
    expect([count(html, /<main/g), count(html, /data-bar/g), count(html, /aria-label="Steps"/g)]).toEqual([1, 1, 1]);
  });
  it('lets a screen without a frame bring its own', () => {
    const html = renderToStaticMarkup(screen);
    expect(useBookEditor).toHaveBeenCalledTimes(1);
    expect([count(html, /<main/g), count(html, /aria-label="Steps"/g)]).toEqual([1, 1]);
  });
  it.each(['loading', 'missing', 'error'])('draws no screen while the book is %s, and says so once', (kind) => {
    useBookEditor.mockReturnValue(editor({ kind }));
    const html = renderToStaticMarkup(<BookFrame id="b1" here="review">{screen}</BookFrame>);
    expect(count(html, /<main/g)).toBe(1);
    expect(html).not.toMatch(/<h1|<video|Saved on this device/);
    expect(html.includes('data-desk="teacher"')).toBe(kind === 'loading'); // no book, no desk
  });
  it('has the desk and an empty bar at once, and the words for a slow book come later', () => {
    useBookEditor.mockReturnValue(editor({ kind: 'loading' }));
    const html = renderToStaticMarkup(<BookFrame id="b1" here="check">{screen}</BookFrame>);
    expect(html).toMatch(/data-desk="student"/);
    expect(html).toMatch(/<p role="status" data-late="true"[^>]*>Opening your book…<\/p>/);
  });
});
