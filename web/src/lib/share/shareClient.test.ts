import { describe, expect, it, vi } from 'vitest';
import type { Book, Page } from '../book/types';
import { applyChange, type ChangeResult } from '../book/editor';
import { MAX_SHARE_PAGES, MAX_SHARED_PAGE_CHARS } from '../config';
import { SHARE_ERROR_COPY, ShareError, buildSharePayload, revoke, share as shareInApp } from './shareClient';
import { validateSharedBook } from './shareCore';

/** There is no window here to listen to. */
const share: typeof shareInApp = (input, deps) => shareInApp(input, { onPageHide: () => () => {}, ...deps });

const book: Book = {
  id: 'b', title: 'Story', source: 'live', status: 'approved', createdAt: 1, videoId: 'v',
  recordingMime: 'Video/WebM;codecs=vp9', durationMs: 9000, models: { final: 'iris.5.view' },
};
const page = (i: number, over: Partial<Page> = {}): Page => ({
  id: `p${i}`, bookId: 'b', order: i, startMs: i * 1000, endMs: i * 1000 + 900,
  irisText: `IRIS${i}`, approvedText: `Edited ${i}.`, approved: true, segmentIds: [`seg_${i}`], myEnglish: 'mine', ...over,
});
const info = { id: 'a'.repeat(22), url: 'https://x/s/a', expiresAt: 123, revokeToken: 'tok' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe('buildSharePayload', () => {
  it('MOCKED: refuses draft', () => {
    expect(buildSharePayload({ ...book, status: 'draft' }, [page(0)])).toEqual({ ok: false, reason: 'not_approved' });
  });
  it('MOCKED: uses approvedText only', () => {
    const r = buildSharePayload(book, [page(0), page(1)]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const s = JSON.stringify(r.payload);
    expect(s).not.toMatch(/irisText|myEnglish|segmentIds|IRIS0/);
    expect(r.payload.pages[0]).toEqual({ text: 'Edited 0.', by: 'teacher', startMs: 0, endMs: 900 });
    expect(r.payload.videoMime).toBe('video/webm');
  });
  it('MOCKED: takes the name from the book, and leaves it out when there is none or the book is a sample', () => {
    const name = (b: Book) => {
      const r = buildSharePayload(b, [page(0)]);
      return r.ok ? r.payload.authorNickname : r.reason;
    };
    expect(name({ ...book, authorNickname: 'Maya' })).toBe('Maya');
    expect(name(book)).toBeUndefined();
    expect(name({ ...book, authorNickname: 'Maya', sample: true })).toBeUndefined();
  });
  it('MOCKED: says that a sample book is one, without a name, and the server keeps it', () => {
    const r = buildSharePayload({ ...book, sample: true, authorNickname: 'Mia' }, [page(0)]);
    expect(r).toMatchObject({ ok: true, payload: { sample: true } });
    expect(r.ok && 'authorNickname' in r.payload).toBe(false); // nobody signed it
    if (r.ok) expect(validateSharedBook(JSON.parse(JSON.stringify(r.payload)))).toMatchObject({ ok: true, book: { sample: true } });
    const own = buildSharePayload(book, [page(0)]);
    expect(own.ok && 'sample' in own.payload).toBe(false);
  });
  it('MOCKED: a merged page over 600 but within 2,000 characters shares fine', () => {
    const must = (r: ChangeResult) => {
      if (!r.ok) throw new Error(r.error);
      return r;
    };
    const long = (i: number) => page(i, { approvedText: `${'Word '.repeat(80).trim()} ${i}.` }); // about 400 characters each
    let r = must(applyChange(book, [long(0), long(1), long(2)], { type: 'merge', index: 0 }));
    r = must(applyChange(r.book, r.pages, { type: 'merge', index: 0 }));
    r = must(applyChange(r.book, r.pages, { type: 'approve', index: 0 }));
    expect(r.book.status).toBe('approved');
    expect(r.pages).toHaveLength(1);
    expect(r.pages[0].approvedText.length).toBeGreaterThan(600);
    expect(r.pages[0].approvedText.length).toBeLessThanOrEqual(MAX_SHARED_PAGE_CHARS);
    const built = buildSharePayload(r.book, r.pages);
    expect(built.ok).toBe(true);
    if (built.ok) expect(validateSharedBook(built.payload).ok).toBe(true); // the server accepts the same payload
  });
  it('MOCKED: names the first page that is too long, 1-based', () => {
    const sized = (i: number, chars: number) => page(i, { approvedText: 'a'.repeat(chars) });
    const pages = [page(0), sized(1, MAX_SHARED_PAGE_CHARS), sized(2, MAX_SHARED_PAGE_CHARS + 1), sized(3, MAX_SHARED_PAGE_CHARS + 5)];
    expect(buildSharePayload(book, pages)).toEqual({ ok: false, reason: 'page_too_long', page: 3 });
    expect(buildSharePayload(book, pages.slice(0, 2)).ok).toBe(true);
  });
  it('MOCKED: also names a page whose ink is too long, but not one whose long English is hidden', () => {
    const long = 'a'.repeat(MAX_SHARED_PAGE_CHARS + 1);
    expect(buildSharePayload(book, [page(0), page(1, { inkText: long })])).toEqual({ ok: false, reason: 'page_too_long', page: 2 });
    expect(buildSharePayload(book, [page(0), page(1, { approvedText: long, inkText: long, aslOnly: true })]).ok).toBe(true);
  });
  it('MOCKED: refuses more than MAX_SHARE_PAGES pages', () => {
    const many = (n: number) => Array.from({ length: n }, (_, i) => page(i));
    expect(buildSharePayload(book, many(MAX_SHARE_PAGES + 1))).toEqual({ ok: false, reason: 'too_many_pages' });
    expect(buildSharePayload(book, many(MAX_SHARE_PAGES)).ok).toBe(true);
  });
});

describe('share', () => {
  const video = new Blob(['v'], { type: 'video/webm;codecs=vp9' });
  it('MOCKED: posts, uploads to shares/<id>/video with base mime and returns info', async () => {
    const fetchImpl = vi.fn(async () => json(info));
    const uploadImpl = vi.fn(async () => ({ url: 'u' }));
    const r = await share({ book: { ...book, authorNickname: 'Maya' }, pages: [page(0)], video }, { fetchImpl: fetchImpl as never, uploadImpl });
    const posted = JSON.parse((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(r).toEqual({ ...info, book: posted }); // the book keeps what went online
    expect(posted.authorNickname).toBe('Maya');
    expect(posted.videoMime).toBe('video/webm');
    const [path, body, opts] = uploadImpl.mock.calls[0] as unknown as [string, Blob, { contentType: string; clientPayload: string }];
    expect(path).toBe(`shares/${info.id}/video`);
    expect(opts.contentType).toBe('video/webm');
    expect(opts.clientPayload).toBe(JSON.stringify({ revokeToken: 'tok' }));
    expect(body).toBeInstanceOf(Blob);
    expect(body.type).toBe('video/webm');
  });
  it('MOCKED: a page that is too long throws page_too_long with the page number, before any call', async () => {
    const fetchImpl = vi.fn();
    const uploadImpl = vi.fn();
    const pages = [page(0), page(1, { approvedText: 'a'.repeat(MAX_SHARED_PAGE_CHARS + 1) })];
    const err = await share({ book, pages, video }, { fetchImpl: fetchImpl as never, uploadImpl }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ShareError);
    expect(err).toMatchObject({ code: 'page_too_long', page: 2, message: 'Page 2 is too long to share. Shorten it in Teacher review.' });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(uploadImpl).not.toHaveBeenCalled();
  });
  it('MOCKED: too many pages throws too_many_pages before any call', async () => {
    const fetchImpl = vi.fn();
    const pages = Array.from({ length: MAX_SHARE_PAGES + 1 }, (_, i) => page(i));
    await expect(share({ book, pages, video }, { fetchImpl: fetchImpl as never }))
      .rejects.toMatchObject({ code: 'too_many_pages', message: 'This book has too many pages to share.' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
  it('MOCKED: not approved throws without any call', async () => {
    const fetchImpl = vi.fn();
    await expect(share({ book: { ...book, status: 'draft' }, pages: [page(0)], video }, { fetchImpl: fetchImpl as never }))
      .rejects.toMatchObject({ code: 'not_approved' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
  it('MOCKED: upload failure revokes and throws upload_failed', async () => {
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) =>
      init?.method === 'DELETE' ? json({ ok: true }) : json(info));
    const uploadImpl = vi.fn(async () => { throw new Error('boom'); });
    await expect(share({ book, pages: [page(0)], video }, { fetchImpl: fetchImpl as never, uploadImpl }))
      .rejects.toMatchObject({ code: 'upload_failed' });
    const del = fetchImpl.mock.calls.find((c) => c[1]?.method === 'DELETE')!;
    expect(del[0]).toBe(`/api/share/${info.id}`);
    expect(JSON.parse(del[1]!.body as string)).toEqual({ revokeToken: 'tok' });
  });
  it('MOCKED: upload failure still throws upload_failed when the revoke fails', async () => {
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'DELETE') throw new Error('down');
      return json(info);
    });
    await expect(share({ book, pages: [page(0)], video }, { fetchImpl: fetchImpl as never, uploadImpl: async () => { throw new Error('x'); } }))
      .rejects.toMatchObject({ code: 'upload_failed' });
  });
  it('MOCKED: POST 429 gives rate_limited, other non-2xx and malformed 2xx give create_failed, rejection gives network', async () => {
    const up = vi.fn();
    const run = (f: unknown) => share({ book, pages: [page(0)], video }, { fetchImpl: f as never, uploadImpl: up });
    await expect(run(async () => json({ error: { code: 'rate_limited' } }, 429))).rejects.toMatchObject({ code: 'rate_limited' });
    await expect(run(async () => json({}, 503))).rejects.toMatchObject({ code: 'create_failed' });
    await expect(run(async () => json({ id: 'x', url: 'u', expiresAt: 'soon', revokeToken: 't' }))).rejects.toMatchObject({ code: 'create_failed' });
    await expect(run(async () => { throw new Error('offline'); })).rejects.toMatchObject({ code: 'network' });
    expect(up).not.toHaveBeenCalled();
  });
  it('MOCKED: forbidden_origin maps to create_failed', async () => {
    const fetchImpl = vi.fn(async () => json({ error: { code: 'forbidden_origin', message: 'Forbidden.' } }, 403));
    const uploadImpl = vi.fn();
    await expect(share({ book, pages: [page(0)], video }, { fetchImpl: fetchImpl as never, uploadImpl }))
      .rejects.toMatchObject({ code: 'create_failed', message: SHARE_ERROR_COPY.create_failed });
    expect(uploadImpl).not.toHaveBeenCalled();
  });
});

describe('MOCKED: a share that is left halfway', () => {
  const video = new Blob(['v'], { type: 'video/webm' });
  const settle = () => new Promise((done) => setTimeout(done));
  /** A share with a store that answers when the test says so. */
  const begin = ({ link = Promise.resolve(json(info)) }: { link?: Promise<Response> } = {}) => {
    const stop = new AbortController();
    const requests: string[] = [];
    const onProgress = vi.fn();
    let leave = () => {};
    let listening = true;
    let uploaded = () => {};
    const uploadImpl = vi.fn((_path: string, _body: Blob, o: { abortSignal?: AbortSignal }) => new Promise<{ url: string }>((resolve, reject) => {
      uploaded = () => resolve({ url: 'u' });
      o.abortSignal!.addEventListener('abort', () => reject(o.abortSignal!.reason));
    }));
    const fetchImpl = vi.fn(async (url: string, init: RequestInit) => {
      requests.push(`${init.method} ${url}${init.keepalive ? ' keepalive' : ''}`);
      return init.method === 'DELETE' ? json({ ok: true }) : link;
    });
    const run = share({ book, pages: [page(0)], video }, {
      fetchImpl: fetchImpl as never, uploadImpl, signal: stop.signal, onProgress,
      onPageHide: (cb) => { leave = cb; return () => { listening = false; }; },
    });
    run.catch(() => {});
    return { run, requests, uploadImpl, onProgress, uploaded: () => uploaded(), listens: () => listening, ways: { leave: () => leave(), stop: () => stop.abort() } };
  };
  const REVOKE = `DELETE /api/share/${info.id} keepalive`;
  const WAYS = ['leave', 'stop'] as const;

  it('hands the progress of the upload on', async () => {
    const s = begin();
    await settle();
    expect(s.uploadImpl.mock.calls[0][2]).toMatchObject({ onProgress: s.onProgress });
    s.uploaded();
    await s.run;
  });
  it.each(WAYS)('%s during the upload takes the link back in the same moment, once', async (way) => {
    const s = begin();
    await settle();
    s.ways[way]();
    expect(s.requests).toEqual(['POST /api/share', REVOKE]); // before anything else can run: the page may be gone
    s.ways.leave();
    s.ways.stop();
    await expect(s.run).rejects.toMatchObject({ code: 'aborted', message: 'The upload was stopped, so no link was made.' });
    await settle();
    expect(s.requests).toEqual(['POST /api/share', REVOKE]);
    expect(s.uploadImpl.mock.calls[0][2].abortSignal!.aborted).toBe(true);
  });
  it.each(WAYS)('%s after the upload has ended takes nothing back', async (way) => {
    const s = begin();
    await settle();
    s.uploaded();
    await expect(s.run).resolves.toMatchObject(info);
    s.ways[way]();
    await settle();
    expect(s.requests).toEqual(['POST /api/share']);
    expect(s.listens()).toBe(false);
  });
  it('stop while the link is being made ends it at once, and takes back a link that still comes', async () => {
    let answer: (r: Response) => void = () => {};
    const s = begin({ link: new Promise((resolve) => { answer = resolve; }) });
    s.ways.stop();
    await expect(s.run).rejects.toMatchObject({ code: 'aborted' });
    expect(s.requests).toEqual(['POST /api/share']);
    answer(json(info));
    await settle();
    expect(s.requests).toEqual(['POST /api/share', REVOKE]);
    expect(s.uploadImpl).not.toHaveBeenCalled();
  });
  it('a share that was stopped before it began asks for nothing', async () => {
    const fetchImpl = vi.fn();
    await expect(share({ book, pages: [page(0)], video }, { fetchImpl, signal: AbortSignal.abort() })).rejects.toMatchObject({ code: 'aborted' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('revoke', () => {
  const run = (f: unknown) => revoke('id', 'tok', { fetchImpl: f as never });
  it('MOCKED: 200 revoked, 404 gone', async () => {
    await expect(run(async () => json({ ok: true }))).resolves.toBe('revoked');
    await expect(run(async () => json({}, 404))).resolves.toBe('gone');
  });
  it('MOCKED: 403, 503 and rejection give network', async () => {
    await expect(run(async () => json({}, 403))).rejects.toMatchObject({ code: 'network' });
    await expect(run(async () => json({}, 503))).rejects.toBeInstanceOf(ShareError);
    await expect(run(async () => { throw new Error('x'); })).rejects.toMatchObject({ code: 'network' });
  });
  it('MOCKED: 429 from the revoke limit gives revoke_limited, which says that the link still works', async () => {
    await expect(run(async () => json({ error: { code: 'rate_limited' } }, 429))).rejects.toMatchObject({
      code: 'revoke_limited',
      message: 'We could not stop sharing yet, so the link still works. Please try again later.',
    });
  });
  it('MOCKED: copy is exact', () => {
    expect(SHARE_ERROR_COPY.upload_failed).toBe('We could not upload the video, so no link was made. Please try again.');
    expect(SHARE_ERROR_COPY.too_many_pages).toBe('This book has too many pages to share.');
    expect(new ShareError('page_too_long', 4).message).toBe('Page 4 is too long to share. Shorten it in Teacher review.');
    expect(new ShareError('network').message).toBe(SHARE_ERROR_COPY.network);
  });
});
