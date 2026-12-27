import { describe, expect, it, vi } from 'vitest';
import { mintClientSecret } from './mint';
import { SignSpeakError } from './errors';
import { BETA_HEADER, REALTIME_SESSION_CONFIG } from '@/lib/config';

const okBody = {
  id: 'cs_1', object: 'realtime.client_secret',
  client_secret: { value: 's8k_cs_abc', expires_at: 1797787699 },
  ice_servers: [{ urls: ['stun:stun.cloudflare.com:3478'] }],
  session: {},
};
const json = (status: number, body: unknown) =>
  vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));
const opts = { apiKey: 's8k_sk_test', apiBase: 'https://api.example/v1' };

describe('MOCKED: mintClientSecret', () => {
  it('posts the locked config with the beta header and the secret key', async () => {
    const f = json(201, okBody);
    await mintClientSecret({ ...opts, fetchImpl: f });
    const [url, init] = f.mock.calls[0];
    expect(url).toBe('https://api.example/v1/realtime/client_secrets');
    expect(init?.method).toBe('POST');
    const headers = init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer s8k_sk_test');
    expect(headers['Sign-Speak-Beta']).toBe(BETA_HEADER);
    expect(JSON.parse(String(init?.body))).toEqual({
      expires_after_seconds: 60, session: { ...REALTIME_SESSION_CONFIG, metadata: { path: 'live' } },
    });
  });

  it('returns only the client secret, expiry and ICE servers', async () => {
    const out = await mintClientSecret({ ...opts, fetchImpl: json(201, okBody) });
    expect(out).toEqual({ clientSecret: 's8k_cs_abc', expiresAt: 1797787699, iceServers: okBody.ice_servers });
  });

  it('maps an API error body to SignSpeakError', async () => {
    const f = json(402, { error: { type: 'invalid_request_error', code: 'insufficient_credits', message: 'No credits', param: null }, request_id: 'req_1' });
    const err = await mintClientSecret({ ...opts, fetchImpl: f }).catch((e) => e);
    expect(err).toBeInstanceOf(SignSpeakError);
    expect(err).toMatchObject({ status: 402, code: 'insufficient_credits', requestId: 'req_1' });
  });

  it('handles a non-JSON error body', async () => {
    const f = vi.fn<typeof fetch>(async () => new Response('oops', { status: 503 }));
    await expect(mintClientSecret({ ...opts, fetchImpl: f })).rejects.toMatchObject({ status: 503, code: 'upstream_error' });
  });
});
