import { afterEach, describe, expect, it, vi } from 'vitest';
import * as recordedMp4 from '../capture/recordedMp4';
import { POLL_TIMEOUT_MS, UPLOAD_TIMEOUT_MS } from '../config';
import { giveConsent, hasConsent, withdrawConsent } from '../consent';
import { BatchError, BATCH_ERROR_COPY, translateFile, type BatchDeps } from './batchClient';

const BLOB = 'https://store.public.blob.vercel-storage.com/tmp/abc-x.mp4';
const file = new Blob(['x'], { type: 'video/mp4' });
const segs = [
  { id: 'a', startMs: 0, endMs: 1000, text: 'hello' },
  { id: 'b', startMs: 1000, endMs: 2000, text: 'world' },
];

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const START = 'POST /api/translate';
const POLL = 'GET /api/translate/job%2F1';
const CANCEL = 'DELETE /api/translate/job%2F1';
const DELETE_COPY = 'DELETE /api/blob/tmp';
/** What a fake fetch was asked for, in order. */
const sent = (f: unknown) =>
  (f as { mock: { calls: Array<[string, RequestInit]> } }).mock.calls.map(([url, init]) => `${init.method} ${url}`);

/** `polls` answers the polls. A cancel and a delete are always answered with 204. */
function setup(polls: Array<Response | Error>, over: Partial<BatchDeps> = {}) {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  let i = 0;
  const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    calls.push({ url: u, init });
    if (init?.method === 'POST') return json(200, { id: 'job/1' });
    if (init?.method === 'DELETE') return new Response(null, { status: 204 });
    const next = polls[Math.min(i++, polls.length - 1)];
    if (next instanceof Error) throw next;
    return next.clone();
  }) as unknown as typeof fetch;
  const sleeps: number[] = [];
  let t = 0;
  const deps: BatchDeps = {
    uploadImpl: vi.fn(async () => ({ url: BLOB })),
    fetchImpl,
    sleep: async (ms) => {
      sleeps.push(ms);
      t += ms;
    },
    now: () => t,
    onPageHide: () => () => {},
    ...over,
  };
  return { deps, calls, sleeps, fetchImpl };
}

/** A page that the test can close, and that counts who still listens. */
const page = () => {
  const listeners = new Set<() => void>();
  return {
    listeners,
    close: () => { for (const cb of [...listeners]) cb(); },
    onPageHide: (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; },
  };
};

const pending = () => json(200, { status: 'pending' });

describe('translateFile', () => {
  it('MOCKED: calls upload, POST, then reports phases in order', async () => {
    const phases: string[] = [];
    const { deps, calls } = setup([json(200, { status: 'completed', segments: segs })], {
      onPhase: (p) => phases.push(p),
    });
    await translateFile(file, deps);
    expect(deps.uploadImpl).toHaveBeenCalledTimes(1);
    const [path, , opts] = (deps.uploadImpl as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(path).toMatch(/^tmp\/[A-Za-z0-9-]+\.(mp4|mov|webm)$/);
    expect(opts.contentType).toBe('video/mp4');
    expect(calls[0].url).toBe('/api/translate');
    expect(calls[0].init?.method).toBe('POST');
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ blobUrl: BLOB });
    expect(phases).toEqual(['uploading', 'translating']);
  });

  it('MOCKED: a type with parameters is normalised and an unknown type refused before upload', async () => {
    const { deps } = setup([json(200, { status: 'completed', segments: [] })]);
    await translateFile(new Blob(['x'], { type: 'Video/WebM; codecs=vp8' }), deps);
    const opts = (deps.uploadImpl as ReturnType<typeof vi.fn>).mock.calls[0][2];
    expect(opts.contentType).toBe('video/webm');
    const s2 = setup([pending()]);
    await expect(translateFile(new Blob(['x'], { type: '' }), s2.deps)).rejects.toMatchObject({
      code: 'unsupported_media',
    });
    expect(s2.deps.uploadImpl).not.toHaveBeenCalled();
    expect(s2.fetchImpl).not.toHaveBeenCalled();
  });

  it('MOCKED: a rejecting upload is tried twice then upload_failed', async () => {
    const uploadImpl = vi.fn(async () => {
      throw new Error('boom');
    });
    const { deps, fetchImpl } = setup([pending()], { uploadImpl });
    await expect(translateFile(file, deps)).rejects.toMatchObject({ code: 'upload_failed' });
    expect(uploadImpl).toHaveBeenCalledTimes(2);
    expect(new Set(uploadImpl.mock.calls.map((call: unknown[]) => call[0])).size).toBe(2); // the first name can be taken already
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('MOCKED: 402 credits_exhausted from translate never polls', async () => {
    const { deps, fetchImpl } = setup([pending()]);
    (deps.fetchImpl as unknown) = vi.fn(async () =>
      json(402, { error: { code: 'credits_exhausted', message: 'secret server text' } }),
    );
    await expect(translateFile(file, deps)).rejects.toMatchObject({ code: 'credits_exhausted', message: 'Translation is off right now.' });
    expect(sent(deps.fetchImpl)).toEqual([START, DELETE_COPY]);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('MOCKED: maps translate error codes', async () => {
    const cases: Array<[number, string, string]> = [
      [429, 'busy', 'busy'],
      [429, 'rate_limited', 'rate_limited'],
      [400, 'unsupported_media', 'unsupported_media'],
      [504, 'translate_timeout', 'timeout'],
      [502, 'translate_failed', 'failed'],
      [503, 'translation_off', 'translation_off'],
      [400, 'bad_request', 'failed'],
    ];
    for (const [status, code, want] of cases) {
      const { deps } = setup([pending()]);
      (deps.fetchImpl as unknown) = vi.fn(async () => json(status, { error: { code, message: 'm' } }));
      await expect(translateFile(file, deps)).rejects.toMatchObject({ code: want });
    }
  });

  it('MOCKED: forbidden_origin maps to failed', async () => {
    const { deps } = setup([pending()]);
    (deps.fetchImpl as unknown) = vi.fn(async () => json(403, { error: { code: 'forbidden_origin', message: 'Forbidden.' } }));
    await expect(translateFile(file, deps)).rejects.toMatchObject({ code: 'failed', message: BATCH_ERROR_COPY.failed });
    expect(sent(deps.fetchImpl)).toEqual([START, DELETE_COPY]);
  });

  describe('MOCKED: the terms', () => {
    afterEach(withdrawConsent);

    it('sends the consent of this tab with the translate request', async () => {
      giveConsent('video');
      const { deps, calls } = setup([json(200, { status: 'completed', segments: segs })]);
      await translateFile(file, deps);
      expect(calls[0].init?.headers).toEqual({ 'content-type': 'application/json', 'x-signstory-consent': '2024-04-09' });
    });

    it('withdraws it when the translate route asks for it, and says so', async () => {
      giveConsent('self');
      const { deps } = setup([pending()]);
      (deps.fetchImpl as unknown) = vi.fn(async () => json(403, { error: { code: 'consent_required', message: 'm' } }));
      await expect(translateFile(file, deps)).rejects.toMatchObject({ code: 'consent_required', message: 'Please accept the terms first.' });
      expect(sent(deps.fetchImpl)).toEqual([START, DELETE_COPY]);
      expect(hasConsent('self')).toBe(false);
    });

    it('does not send the video a second time when the upload was refused for them', async () => {
      const uploadImpl = vi.fn(async () => { throw new BatchError('consent_required'); });
      const { deps, fetchImpl } = setup([pending()], { uploadImpl });
      await expect(translateFile(file, deps)).rejects.toMatchObject({ code: 'consent_required' });
      expect(uploadImpl).toHaveBeenCalledTimes(1);
      expect(fetchImpl).not.toHaveBeenCalled();
    });

    it('keeps it after any other refusal', async () => {
      giveConsent('self');
      const { deps } = setup([pending()]);
      (deps.fetchImpl as unknown) = vi.fn(async () => json(429, { error: { code: 'busy', message: 'm' } }));
      await expect(translateFile(file, deps)).rejects.toMatchObject({ code: 'busy' });
      expect(hasConsent('self')).toBe(true);
    });
  });

  it('MOCKED: a video is not sent a second time when translation is switched off', async () => {
    const uploadImpl = vi.fn(async () => { throw new BatchError('translation_off'); });
    const { deps, fetchImpl } = setup([pending()], { uploadImpl });
    await expect(translateFile(file, deps)).rejects.toMatchObject({ code: 'translation_off', message: 'Translation is off right now.' });
    expect(uploadImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('MOCKED: a fetch rejection on translate is network', async () => {
    const { deps } = setup([pending()]);
    (deps.fetchImpl as unknown) = vi.fn(async () => {
      throw new TypeError('fail');
    });
    await expect(translateFile(file, deps)).rejects.toMatchObject({ code: 'network' });
  });

  it('MOCKED: poll schedule is 2000, 3000, 4500, 5000, 5000, with the id encoded and no address of the video', async () => {
    const { deps, sleeps, calls } = setup([
      pending(),
      pending(),
      pending(),
      pending(),
      json(200, { status: 'completed', segments: segs }),
    ]);
    await translateFile(file, deps);
    expect(sleeps).toEqual([2000, 3000, 4500, 5000, 5000]);
    expect(calls[1].url).toBe('/api/translate/job%2F1');
  });

  it('MOCKED: resolves with the segments of the completed poll', async () => {
    const { deps, fetchImpl } = setup([pending(), json(200, { status: 'completed', segments: segs })]);
    await expect(translateFile(file, deps)).resolves.toEqual(segs);
    expect(sent(fetchImpl)).toEqual([START, POLL, POLL, DELETE_COPY]);
  });

  it('MOCKED: sends a recording from the signing on, and gives the sentences the times of the whole recording', async () => {
    const part = new Blob(['part'], { type: 'video/mp4' });
    const cut = vi.spyOn(recordedMp4, 'signedPart').mockResolvedValue({ video: part, startMs: 9_000 });
    try {
      const a = setup([json(200, { status: 'completed', segments: segs })]);
      await expect(translateFile(file, { ...a.deps, fromMs: 9_700 })).resolves.toEqual([
        { id: 'a', startMs: 9_000, endMs: 10_000, text: 'hello' }, { id: 'b', startMs: 10_000, endMs: 11_000, text: 'world' },
      ]);
      expect(cut).toHaveBeenCalledWith(file, 9_700);
      expect(vi.mocked(a.deps.uploadImpl!).mock.calls[0][1]).toBe(part);

      const b = setup([json(200, { status: 'completed', segments: segs })]);
      await expect(translateFile(file, b.deps)).resolves.toEqual(segs); // a file that somebody chose goes out as it is
      expect(vi.mocked(b.deps.uploadImpl!).mock.calls[0][1]).toBe(file);
      expect(cut).toHaveBeenCalledOnce();
    } finally { cut.mockRestore(); }
  });

  it('MOCKED: failed result maps unsupported_media, others to failed', async () => {
    const a = setup([json(200, { status: 'failed', code: 'unsupported_media' })]);
    await expect(translateFile(file, a.deps)).rejects.toMatchObject({ code: 'unsupported_media' });
    const b = setup([json(200, { status: 'failed', code: 'whatever' })]);
    await expect(translateFile(file, b.deps)).rejects.toMatchObject({ code: 'failed' });
    // We cancel a job when its page is left. The page can come back from the browser's cache and poll again.
    const c = setup([json(200, { status: 'failed', code: 'canceled' })]);
    await expect(translateFile(file, c.deps)).rejects.toMatchObject({ code: 'aborted' });
  });

  it('MOCKED: three consecutive poll failures give network; a success resets', async () => {
    const a = setup([new Error('x'), json(503, {}), json(500, {})]);
    await expect(translateFile(file, a.deps)).rejects.toMatchObject({ code: 'network' });
    const b = setup([
      new Error('x'),
      json(502, {}),
      pending(),
      new Error('x'),
      json(429, {}),
      json(200, { status: 'completed', segments: segs }),
    ]);
    await expect(translateFile(file, b.deps)).resolves.toEqual(segs);
  });

  it('MOCKED: a terminal non-OK poll maps through the error table', async () => {
    const { deps } = setup([json(400, { error: { code: 'unsupported_media', message: 'm' } })]);
    await expect(translateFile(file, deps)).rejects.toMatchObject({ code: 'unsupported_media' });
    const c = setup([json(404, {})]);
    await expect(translateFile(file, c.deps)).rejects.toMatchObject({ code: 'failed' });
    const b = setup([json(402, { error: { code: 'credits_exhausted', message: 'm' } })]);
    await expect(translateFile(file, b.deps)).rejects.toMatchObject({ code: 'credits_exhausted' });
  });

  it('MOCKED: times out after POLL_TIMEOUT_MS from the translate POST', async () => {
    const { deps, sleeps } = setup([pending()]);
    await expect(translateFile(file, deps)).rejects.toMatchObject({ code: 'timeout' });
    expect(sleeps.reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(POLL_TIMEOUT_MS);
    expect(sleeps.length).toBeLessThan(100);
  });

  it('MOCKED: abort stops polling', async () => {
    const ac = new AbortController();
    const { deps, fetchImpl } = setup([pending()], {
      signal: ac.signal,
      sleep: async () => {
        ac.abort();
      },
    });
    await expect(translateFile(file, deps)).rejects.toMatchObject({ code: 'aborted' });
    expect(sent(fetchImpl)).not.toContain(POLL);
  });

  it('MOCKED: abort during a rejecting sleep and during upload is aborted, not upload_failed', async () => {
    const ac = new AbortController();
    const a = setup([pending()], {
      signal: ac.signal,
      sleep: async () => {
        ac.abort();
        throw new DOMException('aborted', 'AbortError');
      },
    });
    await expect(translateFile(file, a.deps)).rejects.toMatchObject({ code: 'aborted' });

    const ac2 = new AbortController();
    const uploadImpl = vi.fn(async (_p: string, _b: Blob, o: { abortSignal?: AbortSignal }) => {
      expect(o.abortSignal?.aborted).toBe(false);
      ac2.abort();
      expect(o.abortSignal?.aborted).toBe(true); // Stop reaches the upload
      throw new DOMException('aborted', 'AbortError');
    });
    const b = setup([pending()], { signal: ac2.signal, uploadImpl });
    await expect(translateFile(file, b.deps)).rejects.toMatchObject({ code: 'aborted' });
    expect(uploadImpl).toHaveBeenCalledTimes(1);
    expect(b.fetchImpl).not.toHaveBeenCalled();
  });

  describe('MOCKED: a stalled upload', () => {
    /** Never answers, and rejects when its signal aborts. That the real upload does so too is tested in defaultUpload.test.ts. */
    const stalled = () =>
      vi.fn((_p: string, _b: Blob, o: { abortSignal?: AbortSignal }) =>
        new Promise<{ url: string }>((_resolve, reject) => {
          o.abortSignal?.addEventListener('abort', () => reject(o.abortSignal?.reason));
        }));
    /** Puts the upload deadline under the test's control; every other timeout stays real. */
    const holdDeadline = () => {
      const deadline = new AbortController();
      const real = AbortSignal.timeout.bind(AbortSignal);
      vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => (ms === UPLOAD_TIMEOUT_MS ? deadline.signal : real(ms)));
      return () => deadline.abort(new DOMException('The operation timed out.', 'TimeoutError'));
    };
    afterEach(() => vi.restoreAllMocks());

    it.each([['with a Stop signal', new AbortController().signal], ['without one', undefined]])(
      'ends as upload_failed when the deadline passes, with no second attempt (%s)',
      async (_name, signal) => {
        const passDeadline = holdDeadline();
        const uploadImpl = stalled();
        const { deps, fetchImpl } = setup([pending()], { signal, uploadImpl });
        const run = translateFile(file, deps);
        expect(uploadImpl).toHaveBeenCalledTimes(1);
        passDeadline();
        await expect(run).rejects.toMatchObject({ code: 'upload_failed' });
        expect(uploadImpl).toHaveBeenCalledTimes(1);
        expect(fetchImpl).not.toHaveBeenCalled();
      },
    );

    it('ends as aborted when Stop is pressed first', async () => {
      holdDeadline();
      const stop = new AbortController();
      const uploadImpl = stalled();
      const { deps, fetchImpl } = setup([pending()], { signal: stop.signal, uploadImpl });
      const run = translateFile(file, deps);
      stop.abort();
      await expect(run).rejects.toMatchObject({ code: 'aborted' });
      expect(uploadImpl).toHaveBeenCalledTimes(1);
      expect(fetchImpl).not.toHaveBeenCalled();
    });

    it('ends in the same moment when the page is left, and says so to the person who comes back', async () => {
      const { close, listeners, onPageHide } = page();
      const uploadImpl = stalled();
      const { deps, fetchImpl } = setup([pending()], { onPageHide, uploadImpl });
      const run = translateFile(file, deps);
      close();
      // Not a moment later: a page that is kept for the Back button runs nothing more, but its upload would go on.
      expect(uploadImpl.mock.calls[0][2].abortSignal?.aborted).toBe(true);
      await expect(run).rejects.toMatchObject({ code: 'aborted' });
      expect(uploadImpl).toHaveBeenCalledTimes(1);
      expect(fetchImpl).not.toHaveBeenCalled();
      expect(listeners.size).toBe(0);
    });

    it('shares one deadline between both attempts', async () => {
      const spy = vi.spyOn(AbortSignal, 'timeout');
      const uploadImpl = vi.fn(async () => { throw new Error('boom'); });
      const { deps } = setup([pending()], { uploadImpl });
      await expect(translateFile(file, deps)).rejects.toMatchObject({ code: 'upload_failed' });
      const signals = (uploadImpl.mock.calls as unknown as Array<[string, Blob, { abortSignal: AbortSignal }]>).map((c) => c[2].abortSignal);
      expect(signals).toHaveLength(2);
      expect(signals[0]).toBeInstanceOf(AbortSignal);
      expect(signals[1]).toBe(signals[0]);
      expect(spy.mock.calls).toEqual([[UPLOAD_TIMEOUT_MS]]);
    });
  });

  describe('MOCKED: the temporary copy', () => {
    const done = () => json(200, { status: 'completed', segments: segs });
    /** Never ends by itself, like a job that takes its time. Stop ends it. */
    const longSleep = (_ms: number, signal?: AbortSignal) =>
      new Promise<void>((_resolve, reject) => signal?.addEventListener('abort', () => reject(new Error('stopped'))));
    /** A server that is slow to say which job it started. */
    const slowStart = () => {
      let answer: (res: Response) => void = () => {};
      const fetchImpl = vi.fn((_url: string, init: RequestInit) =>
        init.method === 'POST'
          ? new Promise<Response>((resolve) => { answer = resolve; })
          : Promise.resolve(new Response(null, { status: 204 })));
      return { fetchImpl, answer: () => answer(json(200, { id: 'job/1' })) };
    };
    afterEach(() => vi.unstubAllGlobals());

    it.each([
      ['a translation', done()],
      ['a failed translation', json(200, { status: 'failed', code: 'whatever' })],
    ])('is deleted once after %s, and nothing is cancelled', async (_name, last) => {
      const { deps, calls, fetchImpl } = setup([pending(), last]);
      await translateFile(file, deps).catch(() => {});
      expect(sent(fetchImpl)).toEqual([START, POLL, POLL, DELETE_COPY]);
      const { init } = calls[3];
      expect(init).toMatchObject({ keepalive: true, headers: { 'content-type': 'application/json' } });
      expect(JSON.parse(String(init?.body))).toEqual({ blobUrl: BLOB });
    });

    it('is deleted once when the job could not be started', async () => {
      const fetchImpl = vi.fn(async () => { throw new TypeError('fail'); });
      const { deps } = setup([], { fetchImpl });
      await expect(translateFile(file, deps)).rejects.toMatchObject({ code: 'network' });
      expect(sent(fetchImpl)).toEqual([START, DELETE_COPY]);
    });

    it.each([
      ['the connection is gone', [new Error('x')], 'network', 3],
      ['a poll is refused', [json(402, { error: { code: 'credits_exhausted' } })], 'credits_exhausted', 1],
      ['the polls of this address are used up', [json(429, { error: { code: 'rate_limited' } })], 'rate_limited', 3],
    ])('when %s, the job is cancelled first', async (_name, polls, code, count) => {
      const { deps, fetchImpl } = setup(polls);
      await expect(translateFile(file, deps)).rejects.toMatchObject({ code });
      expect(sent(fetchImpl)).toEqual([START, ...Array(count).fill(POLL), CANCEL, DELETE_COPY]);
    });

    it('a job that takes too long is cancelled first too', async () => {
      const { deps, fetchImpl } = setup([pending()]);
      await expect(translateFile(file, deps)).rejects.toMatchObject({ code: 'timeout' });
      expect(sent(fetchImpl).filter((r) => r !== POLL)).toEqual([START, CANCEL, DELETE_COPY]);
    });

    it('Stop while translating cancels the job, then deletes the copy, both past the end of the page', async () => {
      const stop = new AbortController();
      const { deps, calls, fetchImpl } = setup([pending()], { signal: stop.signal, sleep: longSleep });
      const run = translateFile(file, deps);
      await vi.waitFor(() => expect(sent(fetchImpl)).toEqual([START]));
      stop.abort();
      await expect(run).rejects.toMatchObject({ code: 'aborted' });
      expect(sent(fetchImpl)).toEqual([START, CANCEL, DELETE_COPY]);
      expect(calls.slice(1).map((c) => c.init?.keepalive)).toEqual([true, true]);
      expect(calls.slice(1).some((c) => c.init?.signal?.aborted)).toBe(false); // Stop does not stop them
    });

    it('Stop while the job is being started ends at once, and cancels the job as soon as its id is known', async () => {
      const stop = new AbortController();
      const { fetchImpl, answer } = slowStart();
      const { deps } = setup([], { signal: stop.signal, fetchImpl: fetchImpl as unknown as typeof fetch });
      const run = translateFile(file, deps);
      await vi.waitFor(() => expect(sent(fetchImpl)).toEqual([START]));
      stop.abort();
      await expect(run).rejects.toMatchObject({ code: 'aborted' });
      expect(sent(fetchImpl)).toEqual([START, DELETE_COPY]);
      answer();
      await vi.waitFor(() => expect(sent(fetchImpl)).toEqual([START, DELETE_COPY, CANCEL]));
    });

    it.each(['Stop comes', 'the page is left'])('is deleted when %s just as the upload ends, and no job is started', async (how) => {
      const stop = new AbortController();
      const { close, onPageHide } = page();
      const { deps, fetchImpl } = setup([], {
        signal: stop.signal,
        onPageHide,
        uploadImpl: async () => { if (how === 'Stop comes') stop.abort(); else close(); return { url: BLOB }; },
      });
      await expect(translateFile(file, deps)).rejects.toMatchObject({ code: 'aborted' });
      expect(sent(fetchImpl)).toEqual([DELETE_COPY]);
    });

    it('closing the page cancels the job and deletes the copy at once, and the end of the run sends nothing more', async () => {
      const { close, listeners, onPageHide } = page();
      const stop = new AbortController();
      const { deps, fetchImpl } = setup([pending()], { signal: stop.signal, onPageHide, sleep: longSleep });
      const run = translateFile(file, deps);
      await vi.waitFor(() => expect(sent(fetchImpl)).toEqual([START]));
      close();
      expect(sent(fetchImpl)).toEqual([START, CANCEL, DELETE_COPY]); // in the same moment: a closed page runs nothing later
      stop.abort();
      await expect(run).rejects.toMatchObject({ code: 'aborted' });
      expect(sent(fetchImpl)).toEqual([START, CANCEL, DELETE_COPY]);
      expect(listeners.size).toBe(0);
    });

    it('listens to the window by default, and stops listening when the run is over', async () => {
      const win = new EventTarget();
      vi.stubGlobal('window', win);
      const { deps, fetchImpl } = setup([done()], { onPageHide: undefined, sleep: async () => { win.dispatchEvent(new Event('pagehide')); } });
      await expect(translateFile(file, deps)).resolves.toEqual(segs);
      expect(sent(fetchImpl)).toEqual([START, CANCEL, DELETE_COPY, POLL]);
      win.dispatchEvent(new Event('pagehide'));
      expect(fetchImpl).toHaveBeenCalledTimes(4);
    });

    it.each([
      ['fails', new Error('boom'), 'upload_failed'],
      ['is refused', new BatchError('translation_off'), 'translation_off'],
    ])('is never deleted when the upload %s: there is no address', async (_name, error, code) => {
      const { listeners, onPageHide } = page();
      const { deps, fetchImpl } = setup([], { onPageHide, uploadImpl: async () => { throw error; } });
      await expect(translateFile(file, deps)).rejects.toMatchObject({ code });
      expect(fetchImpl).not.toHaveBeenCalled();
      expect(listeners.size).toBe(0);
    });

    it.each([
      ['is refused', async () => json(502, { error: { code: 'upload_failed' } })],
      ['fails', async () => { throw new TypeError('fail'); }],
      ['throws', () => { throw new Error('fail'); }],
      ['is never answered', () => new Promise<Response>(() => {})],
    ])('a delete that %s changes nothing about the result', async (_name, answer: () => Promise<Response>) => {
      const { deps, fetchImpl } = setup([done()]);
      const fetchWithout = vi.fn((url: string, init: RequestInit) => (init.method === 'DELETE' ? answer() : fetchImpl(url, init)));
      await expect(translateFile(file, { ...deps, fetchImpl: fetchWithout as unknown as typeof fetch })).resolves.toEqual(segs);
      expect(sent(fetchWithout)).toEqual([START, POLL, DELETE_COPY]);
    });
  });

  it('MOCKED: works in a browser without AbortSignal.any (Safari before 17.4)', async () => {
    const any = Object.getOwnPropertyDescriptor(AbortSignal, 'any');
    Object.defineProperty(AbortSignal, 'any', { value: undefined, configurable: true, writable: true });
    try {
      const { deps } = setup([pending(), json(200, { status: 'completed', segments: segs })], { signal: new AbortController().signal });
      await expect(translateFile(file, deps)).resolves.toEqual(segs);
    } finally {
      if (any) Object.defineProperty(AbortSignal, 'any', any);
    }
  });

  it('MOCKED: every error code has plain copy and BatchError carries its code', () => {
    expect(BATCH_ERROR_COPY.timeout).toBe('Translation took too long. Your video is still on this device.');
    // A refused upload token (a school that hit the hourly limit) ends here too, so do not blame the connection.
    expect(BATCH_ERROR_COPY.upload_failed).toBe('We could not upload this video. Please try again in a few minutes.');
    expect(new BatchError('busy').code).toBe('busy');
    expect(BATCH_ERROR_COPY.credits_exhausted).toBe('Translation is off right now.');
    expect(BATCH_ERROR_COPY.translation_off).toBe('Translation is off right now.');
    expect(Object.keys(BATCH_ERROR_COPY)).toHaveLength(11);
  });
});
