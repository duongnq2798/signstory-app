import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('@vercel/blob', async (importOriginal) => ({
  BlobNotFoundError: (await importOriginal<typeof import('@vercel/blob')>()).BlobNotFoundError,
  put: vi.fn(), head: vi.fn(), list: vi.fn(), del: vi.fn(),
}));
import { BlobNotFoundError, del, head, list, put } from '@vercel/blob';
import { BLOB_TIMEOUT_MS } from '../server/blobUrls';
import { hashToken, type SharedBook, type ShareMeta } from './shareCore';
import { checkShare, deleteShare, readMeta, readShare, writeShare } from './shareStore';

const ID = 'A'.repeat(22);
const NOW = 1_000_000;
const TOKEN = 'tok-123';
const meta: ShareMeta = { createdAt: NOW - 10, expiresAt: NOW + 10_000, revokeHash: hashToken(TOKEN) };
const book: SharedBook = { title: 'T', pages: [{ text: 'hi', startMs: 0, endMs: 5 }], videoMime: 'video/mp4' };
const U = (name: string) => `https://s.public.blob.vercel-storage.com/shares/${ID}/${name}`;
const P = (name: string) => `shares/${ID}/${name}`;

const headMock = vi.mocked(head);
const listMock = vi.mocked(list);
const putMock = vi.mocked(put);
const delMock = vi.mocked(del);
const fetchMock = vi.fn();

function serve(files: Record<string, unknown | Response>) {
  fetchMock.mockImplementation(async (url: string) => {
    const f = files[url];
    if (f instanceof Response) return f;
    if (f === undefined) return new Response('', { status: 404 });
    return new Response(JSON.stringify(f), { status: 200 });
  });
}
/** The store holds exactly these files of the share; head() on any other pathname says it does not exist. */
const stored = (...names: string[]) =>
  headMock.mockImplementation((async (pathname: string) => {
    const name = names.find((n) => P(n) === pathname);
    if (!name) throw new BlobNotFoundError();
    return { url: U(name), pathname };
  }) as never);
const headed = () => headMock.mock.calls.map((c) => c[0]);

beforeEach(() => {
  process.env.BLOB_READ_WRITE_TOKEN = 'vercel_blob_rw_s_secret';
  headMock.mockReset();
  listMock.mockReset();
  putMock.mockReset();
  delMock.mockReset();
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

describe('MOCKED: shareStore', () => {
  it('writeShare puts book.json before meta.json with exact options', async () => {
    putMock.mockResolvedValue({} as never);
    await writeShare(ID, meta, book);
    expect(putMock).toHaveBeenCalledTimes(2);
    expect(putMock.mock.calls[0][0]).toBe(`shares/${ID}/book.json`);
    expect(putMock.mock.calls[1][0]).toBe(`shares/${ID}/meta.json`);
    for (const c of putMock.mock.calls) {
      expect(c[2]).toMatchObject({ access: 'public', addRandomSuffix: false, contentType: 'application/json', token: 'vercel_blob_rw_s_secret' });
    }
    expect(JSON.parse(putMock.mock.calls[1][1] as string)).toEqual(meta);
  });

  it('readShare returns null for a bad id without any Blob call', async () => {
    expect(await readShare('short', NOW)).toBeNull();
    expect(await readShare('../../x', NOW)).toBeNull();
    expect(headMock).not.toHaveBeenCalled();
  });

  it('readShare returns null for a missing meta after a single head and no fetch', async () => {
    stored('book.json', 'video');
    expect(await readShare(ID, NOW)).toBeNull();
    expect(headed()).toEqual([P('meta.json')]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('readShare returns null for an expired share without reading the book or the video', async () => {
    stored('meta.json', 'book.json', 'video');
    serve({ [U('meta.json')]: meta, [U('book.json')]: book });
    expect(await readShare(ID, meta.expiresAt)).toBeNull();
    expect(headed()).toEqual([P('meta.json')]);
  });

  it('readShare returns null when book.json is missing', async () => {
    stored('meta.json', 'video');
    serve({ [U('meta.json')]: meta });
    expect(await readShare(ID, NOW)).toBeNull();
  });

  it('readShare returns null for unparsable JSON', async () => {
    stored('meta.json', 'book.json');
    serve({ [U('meta.json')]: meta, [U('book.json')]: new Response('{nope', { status: 200 }) });
    expect(await readShare(ID, NOW)).toBeNull();
  });

  it('readShare returns null for an invalid meta or invalid book', async () => {
    stored('meta.json', 'book.json');
    serve({ [U('meta.json')]: { ...meta, revokeHash: 'XYZ' }, [U('book.json')]: book });
    expect(await readShare(ID, NOW)).toBeNull();
    serve({ [U('meta.json')]: meta, [U('book.json')]: { ...book, pages: [] } });
    expect(await readShare(ID, NOW)).toBeNull();
    serve({ [U('meta.json')]: { ...meta, expiresAt: 'x' }, [U('book.json')]: book });
    expect(await readShare(ID, NOW)).toBeNull();
  });

  it('readShare returns videoUrl null when there is no video blob', async () => {
    stored('meta.json', 'book.json');
    serve({ [U('meta.json')]: meta, [U('book.json')]: book });
    const r = await readShare(ID, NOW);
    expect(r?.videoUrl).toBeNull();
    expect(r?.book).toEqual(book);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ cache: 'no-store' });
    expect(fetchMock.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
  });

  it('readShare returns the video url when present, with one head per fixed pathname and never a list', async () => {
    stored('meta.json', 'book.json', 'video');
    serve({ [U('meta.json')]: meta, [U('book.json')]: book });
    expect((await readShare(ID, NOW))?.videoUrl).toBe(U('video'));
    expect(headed().sort()).toEqual([P('book.json'), P('meta.json'), P('video')]);
    for (const c of headMock.mock.calls) expect(c[1]).toMatchObject({ token: 'vercel_blob_rw_s_secret' });
    expect(listMock).not.toHaveBeenCalled();
  });

  it.each(['meta.json', 'book.json', 'video'])('readShare throws when head fails on %s for any reason but not-found', async (broken) => {
    serve({ [U('meta.json')]: meta, [U('book.json')]: book });
    headMock.mockImplementation((async (pathname: string) => {
      if (pathname === P(broken)) throw new Error('down');
      return { url: `https://s.public.blob.vercel-storage.com/${pathname}`, pathname };
    }) as never);
    await expect(readShare(ID, NOW)).rejects.toThrow('down');
  });

  it('readShare throws when a fetch is non-OK or errors', async () => {
    stored('meta.json', 'book.json');
    serve({ [U('meta.json')]: new Response('', { status: 500 }), [U('book.json')]: book });
    await expect(readShare(ID, NOW)).rejects.toThrow();
    fetchMock.mockRejectedValue(new TypeError('network'));
    await expect(readShare(ID, NOW)).rejects.toThrow();
  });

  it('readMeta ignores expiry and returns null when missing', async () => {
    stored('meta.json');
    serve({ [U('meta.json')]: meta });
    expect(await readMeta(ID)).toEqual(meta);
    stored('book.json');
    expect(await readMeta(ID)).toBeNull();
    expect(await readMeta('bad')).toBeNull();
    expect(headed()).toEqual([P('meta.json'), P('meta.json')]);
  });

  it('readMeta throws when head fails, so the sweep keeps the share', async () => {
    headMock.mockRejectedValue(new Error('down'));
    await expect(readMeta(ID)).rejects.toThrow('down');
  });

  it('checkShare returns videoMime for the right token and null otherwise', async () => {
    stored('meta.json', 'book.json');
    serve({ [U('meta.json')]: meta, [U('book.json')]: book });
    expect(await checkShare(ID, TOKEN, NOW)).toEqual({ videoMime: 'video/mp4' });
    expect(await checkShare(ID, 'wrong', NOW)).toBeNull();
    expect(await checkShare(ID, TOKEN, meta.expiresAt)).toBeNull();
    headMock.mockRejectedValue(new Error('down'));
    await expect(checkShare(ID, TOKEN, NOW)).rejects.toThrow('down');
  });

  it('deleteShare deletes the three fixed pathnames with the token, without listing or looking first', async () => {
    delMock.mockResolvedValue(undefined);
    await deleteShare(ID);
    expect(delMock).toHaveBeenCalledTimes(1);
    expect(delMock.mock.calls[0][0]).toEqual([P('meta.json'), P('book.json'), P('video')]);
    expect(delMock.mock.calls[0][1]).toMatchObject({ token: 'vercel_blob_rw_s_secret' });
    expect(listMock).not.toHaveBeenCalled();
    expect(headMock).not.toHaveBeenCalled();
  });

  it('deleteShare does nothing for a bad id', async () => {
    await deleteShare('bad');
    expect(delMock).not.toHaveBeenCalled();
  });

  it('every put, head and del gets its own fresh AbortSignal.timeout(BLOB_TIMEOUT_MS)', async () => {
    const spy = vi.spyOn(AbortSignal, 'timeout');
    try {
      putMock.mockResolvedValue({} as never);
      delMock.mockResolvedValue(undefined);
      stored('meta.json', 'book.json', 'video');
      serve({ [U('meta.json')]: meta, [U('book.json')]: book });
      await writeShare(ID, meta, book);
      await readShare(ID, NOW);
      await deleteShare(ID);
      const sigs = [...putMock.mock.calls.map((c) => c[2]), ...headMock.mock.calls.map((c) => c[1]), ...delMock.mock.calls.map((c) => c[1])].map(
        (o) => (o as { abortSignal?: unknown }).abortSignal,
      );
      expect(sigs).toHaveLength(6); // 2 puts, 3 heads, 1 del
      for (const s of sigs) expect(s).toBeInstanceOf(AbortSignal);
      expect(new Set(sigs).size).toBe(6);
      for (const c of spy.mock.calls) expect(c[0]).toBe(BLOB_TIMEOUT_MS);
    } finally {
      spy.mockRestore();
    }
  });

  it('a head TimeoutError makes readShare throw, not return null', async () => {
    headMock.mockRejectedValue(new DOMException('t', 'TimeoutError'));
    await expect(readShare(ID, NOW)).rejects.toThrow();
  });
});
