import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Book, Page } from '@/lib/book/types';
import { shareState } from '@/lib/share/shareState';
import { SharePanel } from './SharePanel';

const book: Book = {
  id: 'b', title: 'The lost dog', source: 'live', status: 'approved', createdAt: 0, videoId: 'v',
  recordingMime: 'video/mp4', durationMs: 3000, models: { final: 'iris.5.view' },
};
const page = (i: number, more: Partial<Page> = {}): Page => ({
  id: `p${i}`, bookId: 'b', order: i, startMs: i * 1000, endMs: i * 1000 + 900, irisText: `Draft ${i}.`, approvedText: `Draft ${i}.`,
  approved: true, segmentIds: [], ...more,
});
const PAGES = [page(0, { inkText: 'My dog ran off.' }), page(1)];
const DAY = 86_400_000;
const link = (over: object = {}) => ({ id: 'A'.repeat(22), url: 'https://x.example/s/abc', expiresAt: Date.now() + 7 * DAY, revokeToken: 'secret-token', ...over });

const html = (over: Partial<Book> = {}, pages = PAGES, videoUrl: string | null = 'blob:x') => {
  const b = { ...book, ...over };
  return renderToStaticMarkup(<SharePanel state={shareState(b, pages)} book={b} pages={pages} videoUrl={videoUrl} change={() => null} reread={async () => ({ book: b, pages })} />);
};
const said = (markup: string) => markup.replace(/<[^>]+>/g, '|').replace(/&#x27;/g, "'").replace(/\|+/g, '|');

describe('MOCKED: SharePanel', () => {
  it('shows every ink sentence, asks for three ticks, and none is set', () => {
    const out = said(html());
    for (const text of ["The student's own sentences", 'My dog ran off.', 'This is my story and I want to share it.',
      "I have read the student's own sentences. (Teacher)", 'If the student is under 18, a parent or guardian agrees.', 'Share with family']) expect(out).toContain(`|${text}|`);
    expect(out).not.toContain('Draft 1.');
    expect(html()).not.toContain('checked=""');
    expect(html().match(/type="checkbox"/g)).toHaveLength(3);
  });

  it('asks nobody to read sentences that are not there', () => {
    const out = html({}, [page(0)]);
    expect(out.match(/type="checkbox"/g)).toHaveLength(2);
    expect(said(out)).not.toContain('own sentences');
  });

  it('says why a book cannot be shared yet, and leads to the step that is missing', () => {
    const draft = html({ status: 'draft' }, [page(0), page(1, { approved: false })]);
    expect(said(draft)).toContain('|1 page is not approved yet.|');
    expect(draft).toContain('href="/book/b/review"');
    const empty = html({ status: 'draft' }, []);
    expect(empty).toContain('href="/book/b/check"');
    for (const out of [draft, empty, html({}, PAGES, null)]) expect(out).not.toMatch(/checkbox|Share with family<\/button>/);
  });

  it('shows the link, its last day, a code for a phone, and never the token that ends it', () => {
    const out = html({ share: link() });
    expect(out).toContain('href="https://x.example/s/abc"');
    expect(out).toContain('aria-label="QR code of the family link"');
    for (const text of ['Copy link', 'Stop sharing', 'The link shows the book as it was when you shared it. Later edits do not change it.']) expect(said(out)).toContain(`|${text}|`);
    expect(out).not.toMatch(/secret-token|checkbox|The book has changed/);
  });

  it('says that the book has changed, also when it is a draft again', () => {
    const { shown } = shareState(book, PAGES);
    const CHANGED = 'The book has changed since you shared it. Stop sharing, then share it again.';
    expect(html({ share: link({ book: shown }) })).not.toContain(CHANGED);
    expect(html({ share: link({ book: shown }) }, [page(0, { inkText: 'My dog ran away.' }), page(1)])).toContain(CHANGED);
    expect(html({ share: link({ book: shown }), status: 'draft' }, [page(0, { approvedText: 'New.', approved: false }), page(1)])).toContain(CHANGED);
  });

  it('offers to share again when the last link has ended', () => {
    const out = html({ share: link({ expiresAt: Date.now() - DAY }) });
    expect(out.match(/type="checkbox"/g)).toHaveLength(3);
    expect(out).not.toContain('Copy link');
  });
});
