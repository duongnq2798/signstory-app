import { describe, expect, it, vi } from 'vitest';
import type { Book, Page } from '../book/types';
import { share } from './shareClient';
import { shareState } from './shareState';

const book: Book = {
  id: 'b', title: 'The lost dog', authorNickname: 'Maya', source: 'live', status: 'approved', createdAt: 0, videoId: 'v',
  recordingMime: 'video/mp4;codecs=avc1', durationMs: 3000, models: { final: 'iris.5.view' },
};
const page = (i: number, more: Partial<Page> = {}): Page => ({
  id: `p${i}`, bookId: 'b', order: i, startMs: i * 1000, endMs: i * 1000 + 900, irisText: `Draft ${i}.`, approvedText: `Draft ${i}.`,
  approved: true, segmentIds: [], ...more,
});
const pages = [page(0, { inkText: 'My dog ran off.', myEnglish: 'not yet in the book', authorWords: 'my own note' }), page(1, { aslOnly: true })];

/** Shares through the real client, with a server and a store that only answer. */
async function sendIt() {
  const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ id: 'a'.repeat(22), url: 'https://x.example/s/a', expiresAt: 5_000, revokeToken: 't' })));
  const info = await share({ book, pages, video: new Blob(['v']) }, { fetchImpl: fetchImpl as never, uploadImpl: async () => ({ url: 'u' }), onPageHide: () => () => {} });
  const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
  return { info, body: init.body };
}

describe('MOCKED: shareState', () => {
  it('shows before sharing exactly what is sent, byte for byte, and nothing private', async () => {
    const { shown } = shareState(book, pages);
    const { body } = await sendIt();
    expect(JSON.stringify(shown)).toBe(body);
    expect(body).not.toMatch(/not yet in the book|my own note|irisText/);
  });

  it('keeps showing what was sent while the link works, and says when the book is another one now', async () => {
    const shared = { ...book, share: (await sendIt()).info };
    const before = shareState(shared, pages, 4_999);
    expect(before).toMatchObject({ kind: 'live', changed: false });
    for (const [b, p] of [
      [{ ...shared, title: 'Another title' }, pages],
      [shared, [page(0, { inkText: 'My dog ran away from me.' }), pages[1]]],
      [{ ...shared, status: 'draft' as const }, [page(0, { approvedText: 'New words.', approved: false, inkText: undefined }), pages[1]]],
    ] as [Book, Page[]][]) {
      expect(shareState(b, p, 4_999)).toMatchObject({ kind: 'live', changed: true, shown: before.shown });
    }
  });

  it('knows less about a link from before: a book that lost its approval has changed', () => {
    const share = { id: 'a', url: 'u', expiresAt: 5_000, revokeToken: 't' };
    expect(shareState({ ...book, share }, pages, 0)).toMatchObject({ kind: 'live', changed: false });
    expect(shareState({ ...book, share, status: 'draft' }, pages, 0)).toMatchObject({ kind: 'live', changed: true });
  });

  it('offers to share again after the last day, and waits for the teacher and for a first page', () => {
    const share = { id: 'a', url: 'u', expiresAt: 5_000, revokeToken: 't' };
    expect(shareState({ ...book, share }, pages, 5_000)).toMatchObject({ kind: 'ready', endedAt: 5_000 });
    expect(shareState({ ...book, status: 'draft' }, pages)).toMatchObject({ kind: 'unapproved' });
    expect(shareState({ ...book, status: 'draft' }, [])).toMatchObject({ kind: 'empty' });
  });
});
