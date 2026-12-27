import { describe, it, expect, vi } from 'vitest';
import { cancelTranslation, createTranslation, getTranslation, mapTranslation } from './batch';
import { SignSpeakError } from './errors';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('createTranslation', () => {
  it('MOCKED: sends the fixed body and returns the id', async () => {
    const fetchImpl = vi.fn(async () => json(202, { id: 'tr_1', status: 'queued' }));
    const out = await createTranslation({
      apiKey: 'k', apiBase: 'https://api.test/v1', url: 'https://h/tmp/x.mp4',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(out).toEqual({ id: 'tr_1' });
    const [u, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(u).toBe('https://api.test/v1/sign/translations');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer k');
    expect(JSON.parse(init.body as string)).toEqual({
      model: 'iris.5.gaze', input: { url: 'https://h/tmp/x.mp4' }, response_format: 'json', metadata: { path: 'batch' },
    });
  });
  it('MOCKED: throws SignSpeakError on a non-OK answer', async () => {
    const fetchImpl = vi.fn(async () => json(402, { error: { code: 'insufficient_credits' } }));
    const err = await createTranslation({
      apiKey: 'k', apiBase: 'https://api.test/v1', url: 'u', fetchImpl: fetchImpl as unknown as typeof fetch,
    }).catch((e) => e);
    expect(err).toBeInstanceOf(SignSpeakError);
    expect(err.status).toBe(402);
    expect(err.code).toBe('insufficient_credits');
  });
  it('MOCKED: throws bad_response when the id is missing', async () => {
    const fetchImpl = vi.fn(async () => json(202, { status: 'queued' }));
    const err = await createTranslation({
      apiKey: 'k', apiBase: 'https://api.test/v1', url: 'u', fetchImpl: fetchImpl as unknown as typeof fetch,
    }).catch((e) => e);
    expect(err).toBeInstanceOf(SignSpeakError);
    expect(err.code).toBe('bad_response');
  });
  it('MOCKED: lets a timeout rejection propagate unchanged', async () => {
    const fetchImpl = vi.fn(async (_u: unknown, init?: RequestInit) => {
      await new Promise((_r, rej) => init?.signal?.addEventListener('abort', () => rej(init.signal!.reason)));
      return json(200, {});
    });
    const err = await createTranslation({
      apiKey: 'k', apiBase: 'https://api.test/v1', url: 'u', timeoutMs: 5,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    }).catch((e) => e);
    expect(err.name).toBe('TimeoutError');
  });
});

describe('getTranslation', () => {
  it('MOCKED: GETs the encoded id path and maps the body', async () => {
    const fetchImpl = vi.fn(async () => json(200, { status: 'in_progress' }));
    const out = await getTranslation({
      apiKey: 'k', apiBase: 'https://api.test/v1', id: 'a/b', fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(out).toEqual({ status: 'pending' });
    const [u, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(u).toBe('https://api.test/v1/sign/translations/a%2Fb');
    expect(init.method).toBe('GET');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer k');
  });
  it('MOCKED: throws SignSpeakError on a non-OK answer', async () => {
    const fetchImpl = vi.fn(async () => json(404, { error: { code: 'not_found' } }));
    const err = await getTranslation({
      apiKey: 'k', apiBase: 'https://api.test/v1', id: 'x', fetchImpl: fetchImpl as unknown as typeof fetch,
    }).catch((e) => e);
    expect(err).toBeInstanceOf(SignSpeakError);
    expect(err.status).toBe(404);
  });
});

describe('cancelTranslation', () => {
  const opts = { apiKey: 'k', apiBase: 'https://api.test/v1' };

  it('MOCKED: POSTs to the cancel path of the job, without a body', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => json(200, { id: 'a/b', status: 'canceled' }));
    expect(await cancelTranslation({ ...opts, id: 'a/b', fetchImpl })).toBeUndefined();
    const [u, init] = fetchImpl.mock.calls[0];
    expect(u).toBe('https://api.test/v1/sign/translations/a%2Fb/cancel');
    expect(init).toMatchObject({ method: 'POST', headers: { Authorization: 'Bearer k' } });
    expect(init?.body).toBeUndefined();
  });
  it('MOCKED: throws SignSpeakError on a non-OK answer', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => json(409, { error: { code: 'not_cancelable' } }));
    const err = await cancelTranslation({ ...opts, id: 'x', fetchImpl }).catch((e) => e);
    expect(err).toBeInstanceOf(SignSpeakError);
    expect(err).toMatchObject({ status: 409, code: 'not_cancelable' });
  });
  it('MOCKED: gives up after the timeout', async () => {
    const fetchImpl = vi.fn<typeof fetch>((_u, init) =>
      new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(init.signal?.reason))));
    await expect(cancelTranslation({ ...opts, id: 'x', timeoutMs: 5, fetchImpl })).rejects.toMatchObject({ name: 'TimeoutError' });
  });
});

describe('mapTranslation', () => {
  it('MOCKED: maps pending statuses', () => {
    expect(mapTranslation({ status: 'queued' })).toEqual({ status: 'pending' });
    expect(mapTranslation({ status: 'in_progress' })).toEqual({ status: 'pending' });
  });
  it('MOCKED: maps failed, canceled and bad input', () => {
    expect(mapTranslation({ status: 'failed', error: { code: 'unsupported_media' } }))
      .toEqual({ status: 'failed', code: 'unsupported_media' });
    expect(mapTranslation({ status: 'failed' })).toEqual({ status: 'failed', code: 'failed' });
    expect(mapTranslation({ status: 'canceled' })).toEqual({ status: 'failed', code: 'canceled' });
    expect(mapTranslation({ status: 'weird' })).toEqual({ status: 'failed', code: 'bad_response' });
    expect(mapTranslation('x')).toEqual({ status: 'failed', code: 'bad_response' });
    expect(mapTranslation(null)).toEqual({ status: 'failed', code: 'bad_response' });
  });
  it('MOCKED: converts completed segments and drops malformed ones', () => {
    expect(mapTranslation({
      status: 'completed',
      segments: [{ id: 'seg_1', start: 1.2, end: 2.5, text: 'Hi' }, { id: 2 }, 'junk'],
    })).toEqual({
      status: 'completed',
      segments: [{ id: 'seg_1', startMs: 1200, endMs: 2500, text: 'Hi', status: 'final' }],
    });
  });
  it('MOCKED: forces final status', () => {
    const r = mapTranslation({ status: 'completed', segments: [{ id: 's', start: 0, end: 1, text: 'a', status: 'tentative' }] });
    expect(r).toMatchObject({ segments: [{ status: 'final' }] });
  });
  it('MOCKED: maps empty', () => {
    expect(mapTranslation({ status: 'completed', segments: [] })).toEqual({ status: 'completed', segments: [] });
    expect(mapTranslation({ status: 'completed' })).toEqual({ status: 'completed', segments: [] });
  });
  it('MOCKED: drops blank text segments', () => {
    expect(mapTranslation({
      status: 'completed',
      segments: [{ id: 'a', start: 0, end: 1, text: '' }, { id: 'b', start: 1, end: 2, text: '  \n ' }],
    })).toEqual({ status: 'completed', segments: [] });
  });
});
