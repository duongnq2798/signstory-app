import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('@/lib/signspeak/mint', () => ({ mintClientSecret: vi.fn() }));
import { mintClientSecret } from '@/lib/signspeak/mint';
import { SignSpeakError } from '@/lib/signspeak/errors';
import { agreedRequest, foreignRequests, sameOriginRequest } from '@/test/requests';
import { POST } from './route';

const mint = vi.mocked(mintClientSecret);
const ROUTE_URL = 'http://localhost/api/realtime/session';
const MINTED = { clientSecret: 's8k_cs_x', expiresAt: 1, iceServers: [] };
const from = (ip: string) => ({ method: 'POST', headers: { 'x-forwarded-for': ip } });
const req = (ip: string) => agreedRequest(ROUTE_URL, from(ip));

beforeEach(() => {
  process.env.SIGN_SPEAK_API_KEY = 's8k_sk_test';
  mint.mockReset();
});
afterEach(() => vi.unstubAllEnvs());

describe('MOCKED: POST /api/realtime/session', () => {
  it('returns the minted secret with no-store', async () => {
    mint.mockResolvedValue(MINTED);
    const res = await POST(req('10.0.0.1'));
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(await res.json()).toEqual(MINTED);
  });

  it.each([
    [new SignSpeakError(402, 'insufficient_credits', 'x'), 402, 'credits_exhausted'],
    [new SignSpeakError(429, 'quota_exceeded', 'x'), 402, 'credits_exhausted'],
    [new SignSpeakError(429, 'rate_limited', 'x'), 429, 'busy'],
    [new SignSpeakError(403, 'realtime_disabled', 'x'), 503, 'live_disabled'],
    [new SignSpeakError(500, 'internal_error', 'x'), 502, 'mint_failed'],
    [Object.assign(new Error('t'), { name: 'TimeoutError' }), 504, 'mint_timeout'],
  ])('maps %o to %i %s', async (error, status, code) => {
    mint.mockRejectedValue(error);
    const res = await POST(req(`10.0.1.${status}`));
    expect(res.status).toBe(status);
    expect((await res.json()).error.code).toBe(code);
  });

  it('says that translation is off when the credit is gone: nobody needs to know why', async () => {
    mint.mockRejectedValue(new SignSpeakError(402, 'insufficient_credits', 'x'));
    expect((await (await POST(req('10.0.1.1'))).json()).error.message).toBe('Translation is off right now.');
  });

  it('says that only live is off when whole videos are paid from another key', async () => {
    vi.stubEnv('SIGN_SPEAK_BATCH_API_KEY', 's8k_sk_batch');
    mint.mockRejectedValue(new SignSpeakError(402, 'insufficient_credits', 'x'));
    const res = await POST(req('10.0.1.3'));
    expect(res.status).toBe(503);
    expect((await res.json()).error.code).toBe('live_disabled');
  });

  it('tells the browser when whole videos are paid from another key, and nothing about the key', async () => {
    vi.stubEnv('SIGN_SPEAK_BATCH_API_KEY', 's8k_sk_batch');
    mint.mockResolvedValue(MINTED);
    expect(await (await POST(req('10.0.1.4'))).json()).toEqual({ ...MINTED, batchApart: true });
  });

  it('starts live translation with its own key, never with the batch key', async () => {
    vi.stubEnv('SIGN_SPEAK_BATCH_API_KEY', 's8k_sk_batch');
    mint.mockResolvedValue(MINTED);
    expect((await POST(req('10.0.1.2'))).status).toBe(200);
    expect(mint.mock.calls[0][0].apiKey).toBe('s8k_sk_test');
  });

  it('503 translation_off with TRANSLATION_OFF=1: mints nothing and uses up no start', async () => {
    vi.stubEnv('TRANSLATION_OFF', '1');
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    mint.mockResolvedValue(MINTED);
    for (let i = 0; i < 41; i++) {
      const res = await POST(req('10.0.5.1'));
      expect(res.status).toBe(503);
      expect(res.headers.get('Cache-Control')).toBe('no-store');
      expect(await res.json()).toEqual({ error: { code: 'translation_off', message: 'Translation is off right now.' } });
    }
    expect(mint).not.toHaveBeenCalled();
    expect(log.mock.calls[0]).toEqual(['[realtime/session] refused', { status: 503, code: 'translation_off' }]);
    log.mockRestore();
    vi.stubEnv('TRANSLATION_OFF', '0'); // read on each request
    expect((await POST(req('10.0.5.1'))).status).toBe(200);
  });

  it('answers 503 live_disabled without the key, mints nothing and logs only the variable name', async () => {
    delete process.env.SIGN_SPEAK_API_KEY;
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await POST(req('10.0.2.1'));
    expect(res.status).toBe(503);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(await res.json()).toEqual({ error: { code: 'live_disabled', message: 'Live translation is turned off right now.' } });
    expect(mint).not.toHaveBeenCalled();
    expect(log.mock.calls).toEqual([['[realtime/session] config missing', 'SIGN_SPEAK_API_KEY']]);
    log.mockRestore();
  });

  it('403 forbidden_origin for a foreign Origin and for none, and mints nothing', async () => {
    for (const r of foreignRequests(ROUTE_URL, from('10.0.3.1'))) {
      const res = await POST(r);
      expect(res.status).toBe(403);
      expect(res.headers.get('Cache-Control')).toBe('no-store');
      expect(await res.json()).toEqual({ error: { code: 'forbidden_origin', message: 'Forbidden.' } });
    }
    expect(mint).not.toHaveBeenCalled();
  });

  it('403 consent_required before the terms are accepted: mints nothing and uses up no start', async () => {
    mint.mockResolvedValue(MINTED);
    for (let i = 0; i < 41; i++) {
      const res = await POST(sameOriginRequest(ROUTE_URL, from('10.0.4.1')));
      expect(res.status).toBe(403);
      expect(res.headers.get('Cache-Control')).toBe('no-store');
      expect(await res.json()).toEqual({ error: { code: 'consent_required', message: 'Please accept the terms first.' } });
    }
    expect(mint).not.toHaveBeenCalled();
    expect((await POST(req('10.0.4.1'))).status).toBe(200);
  });

  it('40 starts an hour from one address work, the 41st is rate_limited', async () => {
    mint.mockResolvedValue(MINTED);
    for (let i = 0; i < 40; i++) expect((await POST(req('10.9.9.9'))).status).toBe(200);
    const blocked = await POST(req('10.9.9.9'));
    expect(blocked.status).toBe(429);
    expect((await blocked.json()).error.code).toBe('rate_limited');
    expect(Number(blocked.headers.get('Retry-After'))).toBeGreaterThan(0);
  });
});

describe('MOCKED: the hourly ceiling for everyone', () => {
  let log: ReturnType<typeof vi.spyOn>;
  beforeEach(() => { log = vi.spyOn(console, 'error').mockImplementation(() => {}); });
  afterEach(() => log.mockRestore());

  /** A fresh route with empty counters, and the mint mock that belongs to it. */
  async function load() {
    vi.resetModules();
    const freshMint = vi.mocked((await import('@/lib/signspeak/mint')).mintClientSecret);
    freshMint.mockReset();
    freshMint.mockResolvedValue(MINTED);
    return { POST: (await import('./route')).POST, mint: freshMint };
  }

  it('120 starts from 120 addresses work, the 121st is busy and mints nothing', async () => {
    const fresh = await load();
    for (let i = 0; i < 120; i++) expect((await fresh.POST(req(`10.20.0.${i}`))).status).toBe(200);
    expect(log).not.toHaveBeenCalled();
    const blocked = await fresh.POST(req('10.20.1.1'));
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get('Cache-Control')).toBe('no-store');
    expect(Number(blocked.headers.get('Retry-After'))).toBeGreaterThan(0);
    expect((await blocked.json()).error.code).toBe('busy');
    expect(fresh.mint).toHaveBeenCalledTimes(120);
    expect(log.mock.calls).toEqual([['[realtime/session] refused', { status: 429, code: 'global_limit' }]]);
  });

  it('does not count a request refused by the origin guard, for the terms or by the per-address limit', async () => {
    const fresh = await load();
    const codes = async (requests: Request[]) => {
      const seen = new Set<number>();
      for (const r of requests) seen.add((await fresh.POST(r)).status);
      return [...seen];
    };
    const many = (n: number, make: (i: number) => Request) => Array.from({ length: n }, (_, i) => make(i));
    expect(await codes(many(40, () => req('10.21.0.1')))).toEqual([200]);
    expect(await codes(many(100, () => req('10.21.0.1')))).toEqual([429]);
    expect(await codes(many(50, () => foreignRequests(ROUTE_URL, from('10.21.0.2'))).flat())).toEqual([403]);
    expect(await codes(many(130, (i) => sameOriginRequest(ROUTE_URL, from(`10.21.3.${i}`))))).toEqual([403]);
    expect(await codes(many(80, (i) => req(`10.21.1.${i}`)))).toEqual([200]); // 40 + 80 = the whole ceiling
    expect(await codes([req('10.21.2.1')])).toEqual([429]);
    expect(fresh.mint).toHaveBeenCalledTimes(120);
  });
});
