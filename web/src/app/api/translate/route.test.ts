import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('@/lib/signspeak/batch', () => ({ createTranslation: vi.fn() }));
import { createTranslation } from '@/lib/signspeak/batch';
import { LIMITS } from '@/lib/server/limits';
import { SignSpeakError } from '@/lib/signspeak/errors';
import { agreedRequest, foreignRequests, sameOriginRequest } from '@/test/requests';
import { POST } from './route';

const create = vi.mocked(createTranslation);
const TOKEN = 'vercel_blob_rw_abc123_s';
const URL_OK = 'https://abc123.public.blob.vercel-storage.com/tmp/clip-xyz.mp4';
const ROUTE_URL = 'http://localhost/api/translate';
const from = (ip: string, body: unknown) => ({
  method: 'POST',
  headers: { 'x-forwarded-for': ip },
  body: typeof body === 'string' ? body : JSON.stringify(body),
});
const req = (ip: string, body: unknown) => agreedRequest(ROUTE_URL, from(ip, body));

beforeEach(() => {
  process.env.SIGN_SPEAK_API_KEY = 's8k_sk_test';
  process.env.BLOB_READ_WRITE_TOKEN = TOKEN;
  create.mockReset();
});
afterEach(() => vi.unstubAllEnvs());

describe('MOCKED: POST /api/translate', () => {
  it('starts a job for a tmp URL', async () => {
    create.mockResolvedValue({ id: 'job_1' });
    const res = await POST(req('10.2.0.1', { blobUrl: URL_OK }));
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(await res.json()).toEqual({ id: 'job_1' });
    expect(create.mock.calls).toEqual([[{ apiKey: 's8k_sk_test', apiBase: 'https://api.sign-speak.com/v1', url: URL_OK }]]);
  });

  it('starts it with the batch key when there is one', async () => {
    vi.stubEnv('SIGN_SPEAK_BATCH_API_KEY', 's8k_sk_batch');
    create.mockResolvedValue({ id: 'job_1' });
    expect((await POST(req('10.2.0.7', { blobUrl: URL_OK }))).status).toBe(200);
    expect(create.mock.calls[0][0].apiKey).toBe('s8k_sk_batch');
  });

  it.each([
    ['non-tmp URL', { blobUrl: 'https://abc123.public.blob.vercel-storage.com/shares/a/video' }],
    ['foreign host', { blobUrl: 'https://evil.example.com/tmp/x.mp4' }],
    ['non-string', { blobUrl: 5 }],
    ['missing field', {}],
    ['not json', 'nope'],
  ])('rejects %s with 400 and no upstream call', async (_n, body) => {
    const res = await POST(req('10.2.0.2', body));
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe('bad_request');
    expect(create).not.toHaveBeenCalled();
  });

  it('returns 503 translate_failed with no upstream call when the blob token is missing or malformed', async () => {
    for (const t of [undefined, 'garbage']) {
      if (t === undefined) delete process.env.BLOB_READ_WRITE_TOKEN;
      else process.env.BLOB_READ_WRITE_TOKEN = t;
      const res = await POST(req('10.2.0.3', { blobUrl: URL_OK }));
      expect(res.status).toBe(503);
      expect((await res.json()).error.code).toBe('translate_failed');
    }
    expect(create).not.toHaveBeenCalled();
  });

  it.each([
    [new SignSpeakError(402, 'insufficient_credits', 'x'), 402, 'credits_exhausted'],
    [new SignSpeakError(429, 'quota_exceeded', 'x'), 402, 'credits_exhausted'],
    [new SignSpeakError(429, 'rate_limited', 'x'), 429, 'busy'],
    [new SignSpeakError(400, 'unsupported_media', 'x'), 400, 'unsupported_media'],
    [new SignSpeakError(500, 'internal_error', 'x'), 502, 'translate_failed'],
    [new Error('boom'), 502, 'translate_failed'],
    [new DOMException('t', 'TimeoutError'), 504, 'translate_timeout'],
  ])('maps %o to %i %s', async (error, status, code) => {
    create.mockRejectedValue(error);
    const res = await POST(req(`10.2.1.${status}${code.length}`, { blobUrl: URL_OK }));
    expect(res.status).toBe(status);
    expect((await res.json()).error.code).toBe(code);
  });

  it('answers 503 translate_failed without the key, starts no job and logs only the variable name', async () => {
    delete process.env.SIGN_SPEAK_API_KEY;
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await POST(req('10.2.0.4', { blobUrl: URL_OK }));
    expect(res.status).toBe(503);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect((await res.json()).error.code).toBe('translate_failed');
    expect(create).not.toHaveBeenCalled();
    expect(log.mock.calls).toEqual([['[translate] config missing', 'SIGN_SPEAK_API_KEY']]);
    log.mockRestore();
  });

  it('403 forbidden_origin for a foreign Origin and for none, before the body is read, and starts no job', async () => {
    for (const r of foreignRequests(ROUTE_URL, from('10.2.0.5', { blobUrl: URL_OK }))) {
      const res = await POST(r);
      expect(res.status).toBe(403);
      expect(res.headers.get('Cache-Control')).toBe('no-store');
      expect(await res.json()).toEqual({ error: { code: 'forbidden_origin', message: 'Forbidden.' } });
      expect(r.bodyUsed).toBe(false);
    }
    expect(create).not.toHaveBeenCalled();
  });

  it('foreign requests use up no call of the address that they come from', async () => {
    for (let i = 0; i <= LIMITS.translatePerIp; i++) {
      for (const r of foreignRequests(ROUTE_URL, from('10.2.0.9', { blobUrl: URL_OK }))) expect((await POST(r)).status).toBe(403);
    }
    create.mockResolvedValue({ id: 'j' });
    expect((await POST(req('10.2.0.9', { blobUrl: URL_OK }))).status).toBe(200);
  });

  it('403 consent_required before the terms are accepted: reads no body, starts no job and uses up no call', async () => {
    create.mockResolvedValue({ id: 'j' });
    for (let i = 0; i < 61; i++) {
      const r = sameOriginRequest(ROUTE_URL, from('10.2.0.6', { blobUrl: URL_OK }));
      const res = await POST(r);
      expect(res.status).toBe(403);
      expect(res.headers.get('Cache-Control')).toBe('no-store');
      expect(await res.json()).toEqual({ error: { code: 'consent_required', message: 'Please accept the terms first.' } });
      expect(r.bodyUsed).toBe(false);
    }
    expect(create).not.toHaveBeenCalled();
    expect((await POST(req('10.2.0.6', { blobUrl: URL_OK }))).status).toBe(200);
  });

  it('503 translation_off with TRANSLATION_OFF=1: starts no job and uses up no call', async () => {
    vi.stubEnv('TRANSLATION_OFF', '1');
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    create.mockResolvedValue({ id: 'j' });
    for (let i = 0; i < 61; i++) {
      const res = await POST(req('10.2.0.8', { blobUrl: URL_OK }));
      expect(res.status).toBe(503);
      expect(res.headers.get('Cache-Control')).toBe('no-store');
      expect(await res.json()).toEqual({ error: { code: 'translation_off', message: 'Translation is off right now.' } });
    }
    expect(create).not.toHaveBeenCalled();
    expect(log.mock.calls[0]).toEqual(['[translate] refused', { route: 'translate', status: 503, code: 'translation_off' }]);
    log.mockRestore();
    vi.stubEnv('TRANSLATION_OFF', '0'); // read on each request
    expect((await POST(req('10.2.0.8', { blobUrl: URL_OK }))).status).toBe(200);
  });

  it('rate-limits the 61st call from one IP, counting invalid bodies', async () => {
    create.mockResolvedValue({ id: 'j' });
    for (let i = 0; i < 59; i++) expect((await POST(req('10.2.9.9', { blobUrl: URL_OK }))).status).toBe(200);
    expect((await POST(req('10.2.9.9', {}))).status).toBe(400);
    const blocked = await POST(req('10.2.9.9', { blobUrl: URL_OK }));
    expect(blocked.status).toBe(429);
    expect((await blocked.json()).error.code).toBe('rate_limited');
  });
});

describe('MOCKED: the hourly ceiling for everyone', () => {
  let log: ReturnType<typeof vi.spyOn>;
  beforeEach(() => { log = vi.spyOn(console, 'error').mockImplementation(() => {}); });
  afterEach(() => log.mockRestore());

  it('120 jobs from 120 addresses work, the 121st is busy; refused requests do not count', async () => {
    vi.resetModules(); // a fresh route with empty counters, and the mock that belongs to it
    const freshCreate = vi.mocked((await import('@/lib/signspeak/batch')).createTranslation);
    freshCreate.mockReset();
    freshCreate.mockResolvedValue({ id: 'j' });
    const fresh = await import('./route');
    const ok = { blobUrl: URL_OK };

    for (const r of foreignRequests(ROUTE_URL, from('10.22.0.1', ok))) expect((await fresh.POST(r)).status).toBe(403);
    for (let i = 0; i < 60; i++) expect((await fresh.POST(req('10.22.0.2', {}))).status).toBe(400);
    for (let i = 0; i < 60; i++) expect((await fresh.POST(req('10.22.0.2', ok))).status).toBe(429);
    for (let i = 0; i < 120; i++) expect((await fresh.POST(req(`10.22.1.${i}`, ok))).status).toBe(200);
    expect(log).not.toHaveBeenCalled();

    const blocked = await fresh.POST(req('10.22.2.1', ok));
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get('Cache-Control')).toBe('no-store');
    expect(Number(blocked.headers.get('Retry-After'))).toBeGreaterThan(0);
    expect((await blocked.json()).error.code).toBe('busy');
    expect(freshCreate).toHaveBeenCalledTimes(120);
    expect(log.mock.calls).toEqual([['[translate] refused', { route: 'translate', status: 429, code: 'global_limit' }]]);
  });
});
