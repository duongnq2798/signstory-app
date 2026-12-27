import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('@/lib/signspeak/batch', () => ({ getTranslation: vi.fn(), cancelTranslation: vi.fn() }));
vi.mock('@vercel/blob', () => ({ del: vi.fn() }));
import { del } from '@vercel/blob';
import { cancelTranslation, getTranslation } from '@/lib/signspeak/batch';
import { SignSpeakError } from '@/lib/signspeak/errors';
import { foreignRequests, sameOriginRequest } from '@/test/requests';
import { DELETE, GET } from './route';

const get = vi.mocked(getTranslation);
const cancel = vi.mocked(cancelTranslation);
const BLOB = 'https://abc123.public.blob.vercel-storage.com/tmp/clip-xyz.mp4';
const BAD_IDS = ['', 'a b', 'a.b', 'x'.repeat(101)];
const segments = [{ id: 'a', startMs: 0, endMs: 1000, text: 'hi' }] as never;
let nextIp = 0;
const urlOf = (id: string) => `http://localhost/api/translate/${id}`;
/** Each call comes from its own address unless one is given, so only the limiter tests meet the limit. */
const from = (method: string, ip = `10.5.0.${nextIp++}`) => ({ method, headers: { 'x-forwarded-for': ip } });
const context = (id: string) => ({ params: Promise.resolve({ id }) });
const poll = (id: string, { query = '', ip }: { query?: string; ip?: string } = {}) =>
  GET(new Request(urlOf(id) + query, from('GET', ip)), context(id));
const stop = (id: string, ip?: string) => DELETE(sameOriginRequest(urlOf(id), from('DELETE', ip)), context(id));

let log: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.stubEnv('SIGN_SPEAK_API_KEY', 's8k_sk_test');
  vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'vercel_blob_rw_abc123_s');
  get.mockReset();
  cancel.mockReset();
  cancel.mockResolvedValue(undefined);
  log = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  log.mockRestore();
  vi.unstubAllEnvs();
});

describe('MOCKED: GET /api/translate/[id]', () => {
  it.each([
    [{ status: 'pending' as const }],
    [{ status: 'completed' as const, segments }],
    [{ status: 'failed' as const, code: 'x' }],
  ])('passes %j on, with no-store', async (result) => {
    get.mockResolvedValue(result);
    const res = await poll('job_1');
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(await res.json()).toEqual(result);
  });

  it('takes no address of a video any more: a poll never deletes anything', async () => {
    get.mockResolvedValue({ status: 'completed', segments });
    expect((await poll('job_1', { query: `?blob=${encodeURIComponent(BLOB)}` })).status).toBe(200);
    expect(del).not.toHaveBeenCalled();
  });

  it('reads the job with the batch key, or with the one key there is', async () => {
    get.mockResolvedValue({ status: 'pending' });
    await poll('job_1');
    vi.stubEnv('SIGN_SPEAK_BATCH_API_KEY', 's8k_sk_batch');
    await poll('job_1');
    expect(get.mock.calls.map(([o]) => [o.apiKey, o.id])).toEqual([['s8k_sk_test', 'job_1'], ['s8k_sk_batch', 'job_1']]);
  });

  it.each(BAD_IDS)('rejects bad id %j', async (id) => {
    const res = await poll(id);
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe('bad_request');
    expect(get).not.toHaveBeenCalled();
  });

  it('answers 503 translate_failed without the key and asks nothing upstream', async () => {
    vi.stubEnv('SIGN_SPEAK_API_KEY', undefined);
    const res = await poll('job_1');
    expect(res.status).toBe(503);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect((await res.json()).error.code).toBe('translate_failed');
    expect(get).not.toHaveBeenCalled();
    expect(log.mock.calls).toEqual([['[translate/[id]] config missing', 'SIGN_SPEAK_API_KEY']]);
  });

  it('maps upstream errors', async () => {
    get.mockRejectedValue(new SignSpeakError(429, 'rate_limited', 'x'));
    const res = await poll('job_1');
    expect(res.status).toBe(429);
    expect((await res.json()).error.code).toBe('busy');
  });

  it('4,000 polls an hour from one address work, the next one is rate_limited', async () => {
    get.mockResolvedValue({ status: 'pending' });
    const seen = new Set<number>();
    for (let i = 0; i < 4_000; i++) seen.add((await poll('job_1', { ip: '10.5.9.9' })).status);
    expect([...seen]).toEqual([200]);
    const blocked = await poll('job_1', { ip: '10.5.9.9' });
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get('Retry-After'))).toBeGreaterThan(0);
    expect((await blocked.json()).error.code).toBe('rate_limited');
    expect(get).toHaveBeenCalledTimes(4_000);
  });
});

describe('MOCKED: DELETE /api/translate/[id]', () => {
  it('cancels the job with the batch key and answers 204, without asking for a consent', async () => {
    vi.stubEnv('SIGN_SPEAK_BATCH_API_KEY', 's8k_sk_batch');
    const res = await stop('job_1');
    expect(res.status).toBe(204);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(await res.text()).toBe('');
    expect(cancel.mock.calls).toEqual([[{ apiKey: 's8k_sk_batch', apiBase: 'https://api.sign-speak.com/v1', id: 'job_1' }]]);
  });

  it.each([
    ['has already ended', new SignSpeakError(409, 'not_cancelable', 'x')],
    ['is unknown', new SignSpeakError(404, 'not_found', 'x')],
  ])('204 for a job that %s: there is nothing left to cancel', async (_name, error) => {
    cancel.mockRejectedValue(error);
    expect((await stop('job_1')).status).toBe(204);
    expect(log).not.toHaveBeenCalled();
  });

  it.each([
    [new SignSpeakError(409, 'something_else', 'x'), 502, 'translate_failed'],
    [new SignSpeakError(429, 'rate_limited', 'x'), 429, 'busy'],
    [new SignSpeakError(500, 'internal_error', 'x'), 502, 'translate_failed'],
    [new DOMException('t', 'TimeoutError'), 504, 'translate_timeout'],
  ])('maps %o to %i %s', async (error, status, code) => {
    cancel.mockRejectedValue(error);
    const res = await stop('job_1');
    expect(res.status).toBe(status);
    expect((await res.json()).error.code).toBe(code);
  });

  it('403 forbidden_origin for a foreign Origin and for none, and cancels nothing', async () => {
    for (const r of foreignRequests(urlOf('job_1'), from('DELETE'))) {
      const res = await DELETE(r, context('job_1'));
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: { code: 'forbidden_origin', message: 'Forbidden.' } });
    }
    expect(cancel).not.toHaveBeenCalled();
  });

  it.each(BAD_IDS)('rejects bad id %j', async (id) => {
    const res = await stop(id);
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe('bad_request');
    expect(cancel).not.toHaveBeenCalled();
  });

  it('has the same hourly limit, but its own count: used-up polls do not keep a job running', async () => {
    const ip = '10.5.9.8';
    get.mockResolvedValue({ status: 'pending' });
    for (let i = 0; i < 4_000; i++) await poll('job_1', { ip });
    expect((await poll('job_1', { ip })).status).toBe(429);
    const seen = new Set<number>();
    for (let i = 0; i < 4_000; i++) seen.add((await stop('job_1', ip)).status);
    expect([...seen]).toEqual([204]);
    const blocked = await stop('job_1', ip);
    expect(blocked.status).toBe(429);
    expect((await blocked.json()).error.code).toBe('rate_limited');
    expect(cancel).toHaveBeenCalledTimes(4_000);
  });
});
