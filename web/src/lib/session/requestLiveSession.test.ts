import { afterEach, describe, expect, it, vi } from 'vitest';
import { giveConsent, hasConsent, withdrawConsent } from '../consent';
import { LiveSessionError, requestLiveSession } from './requestLiveSession';

const ok = { clientSecret: 's8k_cs_x', expiresAt: 1, iceServers: [] };
const res = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const noSleep = async () => {};

describe('MOCKED: requestLiveSession', () => {
  it('returns the minted secret on success', async () => {
    const f = vi.fn<typeof fetch>(async () => res(200, ok));
    expect(await requestLiveSession({ fetchImpl: f, sleep: noSleep })).toEqual(ok);
    expect(f).toHaveBeenCalledTimes(1);
    expect(f.mock.calls[0][0]).toBe('/api/realtime/session');
  });
  it('retries once after a 502', async () => {
    const f = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(res(502, { error: { code: 'mint_failed', message: 'x' } }))
      .mockResolvedValueOnce(res(200, ok));
    expect(await requestLiveSession({ fetchImpl: f, sleep: noSleep })).toEqual(ok);
    expect(f).toHaveBeenCalledTimes(2);
  });
  it('does not retry when credits are exhausted', async () => {
    const f = vi.fn<typeof fetch>(async () => res(402, { error: { code: 'credits_exhausted', message: 'Translation is off right now.' } }));
    const err = await requestLiveSession({ fetchImpl: f, sleep: noSleep }).catch((e) => e);
    expect(err).toBeInstanceOf(LiveSessionError);
    expect(err).toMatchObject({ code: 'credits_exhausted', status: 402, message: 'Translation is off right now.' });
    expect(f).toHaveBeenCalledTimes(1);
  });
  it('asks for nothing more once the person has moved on', async () => {
    const left = new AbortController();
    const f = vi.fn<typeof fetch>(async () => { left.abort(); return res(502, { error: { code: 'mint_failed', message: 'x' } }); });
    await expect(requestLiveSession({ fetchImpl: f, sleep: noSleep, signal: left.signal })).rejects.toMatchObject({ code: 'mint_failed' });
    expect(f).toHaveBeenCalledTimes(1);
  });
  it('gives up after two network failures', async () => {
    const f = vi.fn<typeof fetch>(async () => { throw new TypeError('Failed to fetch'); });
    await expect(requestLiveSession({ fetchImpl: f, sleep: noSleep })).rejects.toMatchObject({ code: 'network', status: null });
    expect(f).toHaveBeenCalledTimes(2);
  });
});

describe('MOCKED: requestLiveSession and the terms', () => {
  afterEach(withdrawConsent);

  it('sends the consent of this tab along', async () => {
    const f = vi.fn<typeof fetch>(async () => res(200, ok));
    await requestLiveSession({ fetchImpl: f, sleep: noSleep });
    giveConsent('self');
    await requestLiveSession({ fetchImpl: f, sleep: noSleep });
    expect(f.mock.calls.map(([, init]) => init?.headers)).toEqual([{}, { 'x-signstory-consent': '2024-04-09' }]);
  });
  it('withdraws the consent when the server asks for it, and does not try again', async () => {
    giveConsent('self');
    const f = vi.fn<typeof fetch>(async () => res(403, { error: { code: 'consent_required', message: 'Please accept the terms first.' } }));
    await expect(requestLiveSession({ fetchImpl: f, sleep: noSleep })).rejects.toMatchObject({ code: 'consent_required', status: 403 });
    expect(f).toHaveBeenCalledTimes(1);
    expect(hasConsent('self')).toBe(false);
  });
  it('keeps the consent after any other refusal', async () => {
    giveConsent('self');
    const f = vi.fn<typeof fetch>(async () => res(403, { error: { code: 'forbidden_origin', message: 'Forbidden.' } }));
    await expect(requestLiveSession({ fetchImpl: f, sleep: noSleep })).rejects.toMatchObject({ code: 'forbidden_origin' });
    expect(hasConsent('self')).toBe(true);
  });
});

describe('MOCKED: requestLiveSession hardening', () => {
  it('does not retry a 401', async () => {
    const f = vi.fn<typeof fetch>(async () => res(401, { error: { code: 'unauthorized', message: 'no' } }));
    await expect(requestLiveSession({ fetchImpl: f, sleep: noSleep })).rejects.toMatchObject({ status: 401 });
    expect(f).toHaveBeenCalledTimes(1);
  });
  it('does not retry a 503', async () => {
    const f = vi.fn<typeof fetch>(async () => res(503, { error: { code: 'busy', message: 'busy' } }));
    await expect(requestLiveSession({ fetchImpl: f, sleep: noSleep })).rejects.toMatchObject({ status: 503 });
    expect(f).toHaveBeenCalledTimes(1);
  });
  it('rejects a malformed 200 body without retrying', async () => {
    const f = vi.fn<typeof fetch>(async () => res(200, { clientSecret: 5 }));
    await expect(requestLiveSession({ fetchImpl: f, sleep: noSleep })).rejects.toMatchObject({ code: 'mint_failed', status: 200 });
    expect(f).toHaveBeenCalledTimes(1);
  });
  it('waits longer than the server mint timeout (12 s vs 10 s)', async () => {
    const spy = vi.spyOn(AbortSignal, 'timeout');
    const f = vi.fn<typeof fetch>(async () => res(200, ok));
    await requestLiveSession({ fetchImpl: f, sleep: noSleep });
    expect(spy).toHaveBeenCalledWith(12_000);
    spy.mockRestore();
  });
});
