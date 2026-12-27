import { handleUpload } from '@vercel/blob/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Book, Page } from '../book/types';
import { PROGRESS_START_MS, UPLOAD_TIMEOUT_MS } from '../config';
import { giveConsent, hasConsent, withdrawConsent } from '../consent';
import { share } from '../share/shareClient';
import { defaultUpload, translateFile } from './batchClient';

// The real Blob SDK runs here; only fetch is faked. We ask our server for a client token, and the SDK sends the file with it.
const TOKEN = 'POST /api/blob/upload';
const PUT = expect.stringMatching(/^PUT https:\/\/vercel\.com\/api\/blob\//);
const BLOB = 'https://store.public.blob.vercel-storage.com/tmp/a.webm';
const video = new Blob(['v'], { type: 'video/webm' });
const link = { id: 'a'.repeat(22), url: 'https://x/s/a', expiresAt: 123, revokeToken: 'tok' };
const book: Book = {
  id: 'b', title: 'Story', source: 'live', status: 'approved', createdAt: 1, videoId: 'v',
  recordingMime: 'video/webm', durationMs: 9000, models: { final: 'iris.5.view' },
};
const page: Page = {
  id: 'p', bookId: 'b', order: 0, startMs: 0, endMs: 900,
  irisText: 'One.', approvedText: 'One.', approved: true, segmentIds: ['s'],
};

let calls: Array<{ request: string; init: RequestInit; aborted: boolean }>;
let answerToken: (res: Response) => void;
/** How the store takes the file. The default says yes at once; null keeps the request open. */
let answerPut: () => Response | null;
const requests = () => calls.map((c) => c.request);
const token = () => Response.json({ clientToken: 'vercel_blob_client_store_mocked' });

/** There is no window here: the SDK would take it for a browser and refuse to make a token. So the test leaves the page itself. */
let leavePage: () => void = () => {};
const translate = (signal?: AbortSignal) =>
  translateFile(video, { signal, onPageHide: (cb) => { leavePage = cb; return () => {}; } });
/** Both must end the upload in the same moment: a page that is kept for the Back button runs nothing later. */
const WAYS_OUT = [
  ['Stop', (stop: AbortController) => stop.abort()],
  ['leaving the page', () => leavePage()],
] as const;

/** The 10-minute upload deadline, cut to a moment. Every other timeout stays as it is. */
const shortenDeadline = () => {
  const real = AbortSignal.timeout.bind(AbortSignal);
  vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => real(ms === UPLOAD_TIMEOUT_MS ? 20 : ms));
};

beforeEach(() => {
  calls = [];
  answerPut = () => Response.json({ url: BLOB });
  // The token request stalls until the test answers it. Every request obeys its signal, if it was given one.
  vi.stubGlobal('fetch', (input: string | URL, init: RequestInit) =>
    new Promise<Response>((resolve, reject) => {
      const request = `${init.method} ${input}`;
      const { signal } = init;
      calls.push({ request, init, aborted: !!signal?.aborted });
      if (signal?.aborted) return reject(signal.reason);
      signal?.addEventListener('abort', () => reject(signal.reason));
      if (request === TOKEN) { answerToken = resolve; return; }
      const answer = request === 'POST /api/share' ? Response.json(link) : answerPut();
      if (answer) resolve(answer);
    }));
});
afterEach(() => {
  withdrawConsent();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('MOCKED: the token request stalls', () => {
  it.each(WAYS_OUT)('%s ends a translation as aborted', async (_name, end) => {
    const stop = new AbortController();
    const run = translate(stop.signal);
    expect(requests()).toEqual([TOKEN]);
    end(stop);
    expect(calls[0].init.signal?.aborted).toBe(true);
    await expect(run).rejects.toMatchObject({ code: 'aborted' });
    expect(requests()).toEqual([TOKEN]);
  });

  it('the deadline ends a translation as upload_failed, with no second attempt', async () => {
    shortenDeadline();
    await expect(translate()).rejects.toMatchObject({ code: 'upload_failed' });
    expect(requests()).toEqual([TOKEN]);
  });

  it('the deadline ends a share as upload_failed and revokes the link it had made', async () => {
    shortenDeadline();
    await expect(share({ book, pages: [page], video }, { onPageHide: () => () => {} })).rejects.toMatchObject({ code: 'upload_failed' });
    expect(requests()).toEqual(['POST /api/share', TOKEN, `DELETE /api/share/${link.id}`]);
  });

  it('a token that arrives after Stop uploads nothing', async () => {
    const stop = new AbortController();
    const run = defaultUpload('tmp/a.webm', video, { contentType: 'video/webm', abortSignal: stop.signal });
    stop.abort();
    await expect(run).rejects.toBe(stop.signal.reason);
    answerToken(token());
    await new Promise((done) => setTimeout(done));
    expect(requests()).toEqual([TOKEN]);
  });
});

it('MOCKED: a signal that is already aborted ends it at once', async () => {
  const run = defaultUpload('tmp/a.webm', video, { contentType: 'video/webm', abortSignal: AbortSignal.abort('gone') });
  await expect(run).rejects.toBe('gone');
  expect(calls).toMatchObject([{ request: TOKEN, aborted: true }]); // fetch refuses it before anything is sent
});

describe('MOCKED: the token request is answered', () => {
  it('resolves with the address of the file', async () => {
    const run = defaultUpload('tmp/a.webm', video, { contentType: 'video/webm', abortSignal: new AbortController().signal });
    answerToken(token());
    await expect(run).resolves.toEqual({ url: BLOB });
    expect(calls).toMatchObject([{ request: TOKEN, aborted: false }, { request: PUT, aborted: false }]);
  });

  it("asks for the token the way the SDK's server half reads it, with the consent of this tab", async () => {
    giveConsent('video');
    const path = `shares/${link.id}/video`;
    const run = defaultUpload(path, video, { contentType: 'video/webm', clientPayload: '{"revokeToken":"tok"}' });
    expect(calls[0].init.headers).toEqual({ 'content-type': 'application/json', 'x-signstory-consent': '2024-04-09' });
    const onBeforeGenerateToken = vi.fn(async () => ({}));
    const answer = await handleUpload({
      token: 'vercel_blob_rw_store_mocked', request: new Request('http://localhost/'), body: JSON.parse(String(calls[0].init.body)), onBeforeGenerateToken,
    });
    expect(onBeforeGenerateToken).toHaveBeenCalledWith(path, '{"revokeToken":"tok"}', false);
    answerToken(Response.json(answer)); // and its browser half takes the token
    await expect(run).resolves.toEqual({ url: BLOB });
  });

  it('a token refused for the terms withdraws the consent, and is not asked for again', async () => {
    giveConsent('video');
    const run = translate();
    answerToken(Response.json({ error: { code: 'consent_required', message: 'm' } }, { status: 403 }));
    await expect(run).rejects.toMatchObject({ code: 'consent_required', message: 'Please accept the terms first.' });
    expect(requests()).toEqual([TOKEN]);
    expect(hasConsent('video')).toBe(false);
  });

  it('a token refused because translation is off is not asked for again', async () => {
    const run = translate();
    answerToken(Response.json({ error: { code: 'translation_off', message: 'm' } }, { status: 503 }));
    await expect(run).rejects.toMatchObject({ code: 'translation_off', message: 'Translation is off right now.' });
    expect(requests()).toEqual([TOKEN]);
  });

  describe.each(WAYS_OUT)('%s ends a translation, with no other request,', (_name, end) => {
    it.each([
      ['while the file is being sent', () => null],
      ['while the SDK waits to send it again', () => Response.json({ error: { code: 'service_unavailable' } }, { status: 503 })],
    ])('%s', async (_when, answer) => {
      answerPut = answer;
      const stop = new AbortController();
      const run = translate(stop.signal);
      answerToken(token());
      await vi.waitFor(() => expect(requests()).toEqual([TOKEN, PUT]));
      await new Promise((done) => setTimeout(done, 20)); // let the answer, if there is one, reach the SDK
      end(stop);
      expect(calls[1].init.signal?.aborted).toBe(true);
      await expect(run).rejects.toMatchObject({ code: 'aborted' });
      expect(requests()).toEqual([TOKEN, PUT]);
    });
  });

  it('a refused token is tried twice, then ends as upload_failed', async () => {
    const run = translate();
    answerToken(Response.json({}, { status: 429 }));
    await vi.waitFor(() => expect(requests()).toEqual([TOKEN, TOKEN]));
    answerToken(Response.json({}, { status: 429 }));
    await expect(run).rejects.toMatchObject({ code: 'upload_failed' });
    expect(requests()).toEqual([TOKEN, TOKEN]);
  });
});

describe('MOCKED: an upload that is counted', () => {
  const PIECE = 64 * 1024;
  const file = new Blob([new Uint8Array(5 * PIECE)], { type: 'video/webm' });
  type Put = { streamed: boolean; got: number; signal: AbortSignal };
  let puts: Put[];
  /** How the store takes the file, with the request before it answers. */
  let store: (put: Put, body: ReadableStream<Uint8Array> | Blob) => Promise<Response>;
  const refused = () => Promise.reject(new TypeError('Failed to fetch'));
  const never = (signal: AbortSignal) => new Promise<never>((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
  const take = async (put: Put, body: ReadableStream<Uint8Array> | Blob, pieces = Infinity) => {
    const reader = (body as ReadableStream<Uint8Array>).getReader();
    for (let n = 0; n < pieces; n++) {
      const { value, done } = await reader.read();
      if (done) break;
      put.got += value.byteLength;
      await new Promise((r) => setImmediate(r));
    }
  };
  const ok = async () => Response.json({ url: BLOB });

  beforeEach(() => {
    puts = [];
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    vi.stubGlobal('fetch', async (input: string | URL, init: RequestInit) => {
      if (String(input) === '/api/blob/upload') return token();
      const put: Put = { streamed: init.body instanceof ReadableStream, got: 0, signal: init.signal! };
      puts.push(put);
      return store(put, init.body as Blob);
    });
  });
  afterEach(() => vi.useRealTimers());

  const upload = (abortSignal?: AbortSignal) => {
    const seen: number[] = [];
    const run = defaultUpload('tmp/a.webm', file, {
      contentType: 'video/webm', abortSignal, onProgress: ({ loaded, total }) => { if (loaded) seen.push(loaded / total); },
    });
    run.catch(() => {});
    return { run, seen };
  };
  const begun = () => vi.waitFor(() => expect(puts).toHaveLength(1));

  it('sends a stream and passes the bytes on', async () => {
    store = async (put, body) => { await take(put, body); return ok(); };
    const { run, seen } = upload();
    await vi.advanceTimersByTimeAsync(0);
    await expect(run).resolves.toEqual({ url: BLOB });
    expect(puts).toMatchObject([{ streamed: true, got: file.size }]);
    await vi.advanceTimersByTimeAsync(100); // the SDK tells the last one late
    expect(seen.at(-1)).toBe(1);
  });
  it('counts what was taken from it, and not 2 MB at once', async () => {
    store = async (put, body) => { await take(put, body, 2); return never(put.signal); };
    const stop = new AbortController();
    const { run, seen } = upload(stop.signal);
    await vi.waitFor(() => expect(puts[0]?.got).toBe(2 * PIECE));
    await vi.advanceTimersByTimeAsync(200);
    expect(seen.at(-1)).toBeLessThanOrEqual(0.6);
    stop.abort();
    await expect(run).rejects.toThrow();
  });
  it('without a byte after four seconds it sends the plain file, once', async () => {
    store = (put) => (put.streamed ? never(put.signal) : ok());
    const { run, seen } = upload();
    await begun();
    await vi.advanceTimersByTimeAsync(PROGRESS_START_MS - 100);
    expect(puts).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(200);
    await expect(run).resolves.toEqual({ url: BLOB });
    expect(puts).toMatchObject([{ streamed: true, signal: { aborted: true } }, { streamed: false }]);
    expect(seen).toEqual([]);
  });
  it('a stream that fails before its first byte is not tried again', async () => {
    store = (put) => (put.streamed ? refused() : ok());
    const { run } = upload();
    await begun();
    await vi.advanceTimersByTimeAsync(2_100); // the SDK waits one to two seconds
    await expect(run).resolves.toEqual({ url: BLOB });
    expect(puts.at(-1)).toMatchObject({ streamed: false });
    expect(puts.filter((p) => !p.streamed)).toHaveLength(1);
  });
  it('a failure after the first byte is repeated as a stream, with its number', async () => {
    store = async (put, body) => {
      await take(put, body, puts.length === 1 ? 3 : Infinity);
      return puts.length === 1 ? refused() : ok();
    };
    const { run } = upload();
    await vi.waitFor(() => expect(puts[0]?.got).toBe(3 * PIECE));
    await vi.advanceTimersByTimeAsync(PROGRESS_START_MS + 100);
    await expect(run).resolves.toEqual({ url: BLOB });
    expect(puts).toMatchObject([{ streamed: true }, { streamed: true, got: file.size }]);
  });
  it.each([['the stream', 0], ['the plain file', PROGRESS_START_MS + 100]])('Stop during %s ends it, and nothing else is sent', async (_name, after) => {
    store = (put) => never(put.signal);
    const stop = new AbortController();
    const { run } = upload(stop.signal);
    await begun();
    await vi.advanceTimersByTimeAsync(after);
    const before = puts.length;
    expect(before).toBe(after ? 2 : 1);
    stop.abort();
    await expect(run).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(PROGRESS_START_MS * 2);
    expect(puts).toHaveLength(before);
    expect(puts.at(-1)!.signal.aborted).toBe(true);
  });
  it('without onProgress it sends the plain file, as before', async () => {
    store = ok;
    await expect(defaultUpload('tmp/a.webm', file, { contentType: 'video/webm' })).resolves.toEqual({ url: BLOB });
    expect(puts).toMatchObject([{ streamed: false }]);
  });
});
