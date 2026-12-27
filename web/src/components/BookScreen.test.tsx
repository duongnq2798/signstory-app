import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Book, Page } from '@/lib/book/types';
import { BookScreen } from './BookScreen';
import { NextStep } from './StepBar';

const book: Book = {
  id: 'b1', title: 'MOCKED: The Red Kite', source: 'live', status: 'draft', createdAt: 1, videoId: 'v1',
  recordingMime: 'video/webm', durationMs: 30_000, models: { final: 'iris.5.view' },
};
const page: Page = {
  id: 'p1', bookId: 'b1', order: 0, startMs: 0, endMs: 2_500, irisText: 'The kite was red.',
  approvedText: 'The kite was red.', approved: false, segmentIds: [],
};
const ready = { state: { kind: 'ready', book, pages: [page], videoUrl: 'blob:mocked' }, change: vi.fn(), saving: false, saveError: null as string | null, retrySave: vi.fn() };
let editor: Record<string, unknown> = ready;

vi.mock('next/navigation', () => ({ useParams: () => ({ id: 'b1' }) }));
vi.mock('@/lib/book/useBookEditor', () => ({ useBookEditor: () => editor }));
beforeEach(() => { editor = ready; });

const show = (props: Partial<Parameters<typeof BookScreen>[0]> = {}) =>
  renderToStaticMarkup(<BookScreen here="check" title="Check the English" lead="A lead." {...props}>{() => <p>The words</p>}</BookScreen>);
const order = (html: string, ...words: string[]) => words.map((w) => html.indexOf(w));
const text = (html: string) => html.replace(/<[^>]+>/g, '');

describe('MOCKED: BookScreen', () => {
  it('shows the steps, the heading, the picture, the words and then the way on', () => {
    const at = order(show({ next: (c) => <NextStep bookId={c.book.id} to="review" left="1 page has no answer yet." /> }),
      'aria-label="Steps"', 'Check the English</h1>', '</video>', 'The words', '1 page has no answer yet.', 'Next: teacher review');
    expect(at.every((i) => i > -1)).toBe(true);
    expect(at).toEqual([...at].sort((a, b) => a - b));
  });
  it('shows no empty row when there is no way on', () => {
    expect(show()).not.toContain('data-next');
  });
  it('keeps the way on clear of the line under the picture', () => {
    const next = () => <p>On</p>;
    const row = (html: string) => /data-next="true" class="([^"]*)"/.exec(html)?.[1];
    expect(row(show({ next, stageNote: () => 'A note.' }))).toContain('beside:pl-[50%]');
    expect(row(show({ next }))).not.toContain('pl-');
  });
  it('stands on the desk of the person whose turn it is', () => {
    const desk = (here: Parameters<typeof BookScreen>[0]['here']) => /data-desk="(\w+)"/.exec(show({ here }))?.[1];
    expect((['check', 'review', 'write', 'share', 'read'] as const).map(desk)).toEqual(['student', 'teacher', 'student', 'family', 'student']);
  });
  it('leads home from the mark, and says the title of the book and that it is saved', () => {
    const html = show();
    expect(html).toMatch(/<a [^>]*aria-label="SignStory"[^>]*href="\/"/);
    expect(text(html)).toContain('MOCKED: The Red Kite');
    expect(html).toMatch(/<p class="text-soft">Saved on this device\./);
  });
  it('has one main heading: the screen, or the book itself', () => {
    for (const html of [show(), show({ here: 'read', title: undefined })]) expect([...html.matchAll(/<h1/g)]).toHaveLength(1);
    expect(show({ here: 'read', title: undefined })).toMatch(/<h1[^>]*>MOCKED: The Red Kite<\/h1>/);
  });
  it('gives a failed save the room it needs', () => {
    editor = { ...ready, saveError: 'We could not save your last change.' };
    const html = show();
    expect(html).toMatch(/role="alert"/);
    expect(html).toContain('Try saving again');
    expect(html).not.toContain('Saved on this device.');
  });
  it.each([
    ['loading', 'Opening your book…'], ['error', 'We could not open your saved books on this device.'], ['missing', 'This book is not on this device.'],
  ])('says so while the book is %s, with a way home', (kind, words) => {
    editor = { ...ready, state: { kind } };
    expect(text(show())).toBe(kind === 'loading' ? words : `SignStory${words}Your books`);
    expect(show()).toMatch(/<a [^>]*href="\/"/);
  });
});
