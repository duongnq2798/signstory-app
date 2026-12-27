import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('@vercel/blob/client', () => ({ handleUpload: vi.fn() }));
vi.mock('@/lib/share/shareStore', () => ({ checkShare: vi.fn() }));
import { checkShare } from '@/lib/share/shareStore';
import { handleUpload } from '@vercel/blob/client';
import { MAX_UPLOAD_BYTES, UPLOAD_MIME_TYPES } from '@/lib/config';
import { LIMITS } from '@/lib/server/limits';
import { agreedRequest, foreignRequests, sameOriginRequest } from '@/test/requests';
import { POST } from './route';

const handle = vi.mocked(handleUpload);
const tokenBody = (pathname: string) => ({ type: 'blob.generate-client-token', payload: { pathname, clientPayload: null, multipart: false } });
const ROUTE_URL = 'http://localhost/api/blob/upload';
const from = (ip: string, body: unknown) => ({ method: 'POST', headers: { 'x-forwarded-for': ip }, body: JSON.stringify(body) });
const req = (ip: string, body: unknown) => agreedRequest(ROUTE_URL, from(ip, body));
const withoutConsent = (ip: string, body: unknown) => sameOriginRequest(ROUTE_URL, from(ip, body));

type Opts = Parameters<typeof handleUpload>[0];
const spies: ReturnType<typeof vi.spyOn>[] = [];
afterEach(() => {
  for (const s of spies) {
    for (const c of s.mock.calls) for (const a of c) {
      if (typeof a === 'object' && a !== null) for (const k of Object.keys(a)) expect(['route', 'status', 'code', 'requestId']).toContain(k);
    }
    s.mockRestore();
  }
  spies.length = 0;
  vi.unstubAllEnvs();
});
beforeEach(() => {
  process.env.BLOB_READ_WRITE_TOKEN = 'vercel_blob_rw_abc123_secret';
  for (const m of ['log', 'info', 'warn', 'error'] as const) spies.push(vi.spyOn(console, m).mockImplementation(() => {}));
  handle.mockReset();
  vi.mocked(checkShare).mockReset();
  // Drive the captured callback like the SDK would.
  handle.mockImplementation(async (opts: Opts) => {
    const p = (opts.body as { payload: { pathname: string } }).payload;
    const cp = (opts.body as { payload: { clientPayload?: string | null } }).payload.clientPayload ?? null;
    const grant = await opts.onBeforeGenerateToken(p.pathname, cp, false);
    return { type: 'blob.generate-client-token', clientToken: JSON.stringify(grant) } as never;
  });
});

describe('MOCKED: POST /api/blob/upload', () => {
  it('passes the grant options into the token options', async () => {
    const res = await POST(req('10.1.0.1', tokenBody('tmp/clip.mp4')));
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(JSON.parse((await res.json()).clientToken)).toEqual({
      allowedContentTypes: [...UPLOAD_MIME_TYPES],
      maximumSizeInBytes: MAX_UPLOAD_BYTES,
      addRandomSuffix: false,
    });
  });

  it('turns a policy refusal into 400 bad_request with no-store', async () => {
    const res = await POST(req('10.1.0.2', tokenBody('other/x.mp4')));
    expect(res.status).toBe(400);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const body = await res.json();
    expect(body.error.code).toBe('bad_request');
    expect(typeof body.error.message).toBe('string');
  });

  it('rejects an unparseable body', async () => {
    const res = await POST(sameOriginRequest(ROUTE_URL, { method: 'POST', body: 'nope' }));
    expect(res.status).toBe(400);
    expect(handle).not.toHaveBeenCalled();
  });

  it('403 forbidden_origin for a token request with a foreign Origin or none', async () => {
    for (const r of foreignRequests(ROUTE_URL, from('10.1.0.8', tokenBody('tmp/clip.mp4')))) {
      const res = await POST(r);
      expect(res.status).toBe(403);
      expect(res.headers.get('Cache-Control')).toBe('no-store');
      expect(await res.json()).toEqual({ error: { code: 'forbidden_origin', message: 'Forbidden.' } });
    }
    expect(handle).not.toHaveBeenCalled();
  });

  it('foreign requests use up no call of the address that they come from', async () => {
    for (let i = 0; i <= LIMITS.uploadPerIp; i++) {
      for (const r of foreignRequests(ROUTE_URL, from('10.1.0.15', tokenBody('tmp/clip.mp4')))) expect((await POST(r)).status).toBe(403);
    }
    expect((await POST(req('10.1.0.15', tokenBody('tmp/clip.mp4')))).status).toBe(200);
  });

  it('403 consent_required for a video that is to be translated: no Blob call, and no request used up', async () => {
    for (let i = 0; i < 61; i++) {
      const res = await POST(withoutConsent('10.1.0.11', tokenBody('tmp/clip.mp4')));
      expect(res.status).toBe(403);
      expect(res.headers.get('Cache-Control')).toBe('no-store');
      expect(await res.json()).toEqual({ error: { code: 'consent_required', message: 'Please accept the terms first.' } });
    }
    expect(handle).not.toHaveBeenCalled();
    expect((await POST(req('10.1.0.11', tokenBody('tmp/clip.mp4')))).status).toBe(200);
  });

  it('asks for no consent for a family link: its video never reaches Sign-Speak', async () => {
    vi.mocked(checkShare).mockResolvedValue({ videoMime: 'video/mp4' });
    const body = { type: 'blob.generate-client-token', payload: { pathname: `shares/${'D'.repeat(22)}/video`, clientPayload: JSON.stringify({ revokeToken: 'tok' }), multipart: false } };
    expect((await POST(withoutConsent('10.1.0.12', body))).status).toBe(200);
  });

  it.each([
    ['no payload', {}],
    ['no path', { payload: {} }],
    ['a path that is not text', { payload: { pathname: { startsWith: 1 } } }],
  ])('400 bad_request for a token request with %s, with or without consent', async (_name, rest) => {
    const body = { type: 'blob.generate-client-token', ...rest };
    for (const make of [req, withoutConsent]) expect((await POST(make('10.1.0.13', body))).status).toBe(400);
  });

  it("lets Vercel's upload-completed callback through: it has no Origin", async () => {
    handle.mockResolvedValue({ type: 'blob.upload-completed', response: 'ok' });
    vi.stubEnv('UPLOAD_DISABLED', '1');
    const res = await POST(new Request(ROUTE_URL, from('10.1.0.9', { type: 'blob.upload-completed', payload: {} })));
    expect(res.status).toBe(200);
    expect(handle).toHaveBeenCalledTimes(1);
  });

  it('503 upload_failed for every token request with UPLOAD_DISABLED=1, and no Blob call', async () => {
    vi.stubEnv('UPLOAD_DISABLED', '1');
    for (const path of ['tmp/clip.mp4', `shares/${'D'.repeat(22)}/video`]) {
      const res = await POST(req('10.1.0.10', tokenBody(path)));
      expect(res.status).toBe(503);
      expect(res.headers.get('Cache-Control')).toBe('no-store');
      expect((await res.json()).error.code).toBe('upload_failed');
    }
    expect(handle).not.toHaveBeenCalled();
    expect(checkShare).not.toHaveBeenCalled();
    const line = { route: 'blob/upload', status: 503, code: 'upload_disabled', requestId: undefined };
    expect(vi.mocked(console.error).mock.calls.map((c) => c[1])).toEqual([line, line]);
    vi.stubEnv('UPLOAD_DISABLED', '0');
    expect((await POST(req('10.1.0.10', tokenBody('tmp/clip.mp4')))).status).toBe(200);
  });

  it('503 translation_off for a video that is to be translated with TRANSLATION_OFF=1: no Blob call, and no request used up', async () => {
    vi.stubEnv('TRANSLATION_OFF', '1');
    for (let i = 0; i < 61; i++) {
      const res = await POST(req('10.1.0.14', tokenBody('tmp/clip.mp4')));
      expect(res.status).toBe(503);
      expect(res.headers.get('Cache-Control')).toBe('no-store');
      expect(await res.json()).toEqual({ error: { code: 'translation_off', message: 'Translation is off right now.' } });
    }
    expect(handle).not.toHaveBeenCalled();
    expect(vi.mocked(console.error).mock.calls[0][1]).toEqual({ route: 'blob/upload', status: 503, code: 'translation_off', requestId: undefined });
    vi.stubEnv('TRANSLATION_OFF', '0'); // read on each request
    expect((await POST(req('10.1.0.14', tokenBody('tmp/clip.mp4')))).status).toBe(200);
  });

  it('a family link still gets its upload with TRANSLATION_OFF=1', async () => {
    vi.stubEnv('TRANSLATION_OFF', '1');
    vi.mocked(checkShare).mockResolvedValue({ videoMime: 'video/mp4' });
    const body = { type: 'blob.generate-client-token', payload: { pathname: `shares/${'D'.repeat(22)}/video`, clientPayload: JSON.stringify({ revokeToken: 'tok' }), multipart: false } };
    for (const make of [req, withoutConsent]) expect((await POST(make('10.1.0.15', body))).status).toBe(200);
  });

  it('rate-limits the 61st token request from one IP', async () => {
    for (let i = 0; i < 60; i++) expect((await POST(req('10.1.9.9', tokenBody('tmp/a.mp4')))).status).toBe(200);
    const blocked = await POST(req('10.1.9.9', tokenBody('tmp/a.mp4')));
    expect(blocked.status).toBe(429);
    expect((await blocked.json()).error.code).toBe('rate_limited');
  });

  it('does not count upload-completed callbacks', async () => {
    handle.mockResolvedValue({ type: 'blob.upload-completed', response: 'ok' });
    for (let i = 0; i < 65; i++) {
      const res = await POST(req('10.1.8.8', { type: 'blob.upload-completed', payload: {} }));
      expect(res.status).toBe(200);
    }
  });

  it('503 upload_failed when the blob token is missing or malformed', async () => {
    process.env.BLOB_READ_WRITE_TOKEN = 'nope';
    const res = await POST(req('10.1.0.3', tokenBody('tmp/clip.mp4')));
    expect(res.status).toBe(503);
    expect((await res.json()).error.code).toBe('upload_failed');
    expect(handle).not.toHaveBeenCalled();
  });

  it('logs the refusal reason as the code, never the message', async () => {
    await POST(req('10.1.0.4', tokenBody('other/x.mp4')));
    const logged = spies.flatMap((s) => s.mock.calls).flat();
    expect(logged).toContainEqual(expect.objectContaining({ code: 'bad_path' }));
  });

  it('a non-policy handleUpload failure logs a fixed code, not e.message', async () => {
    handle.mockRejectedValue(new Error('SECRET https://x/shares/abc'));
    const res = await POST(req('10.1.0.5', tokenBody('tmp/a.mp4')));
    expect(res.status).toBe(400);
    const logged = JSON.stringify(spies.flatMap((s) => s.mock.calls));
    expect(logged).not.toMatch(/SECRET|shares/);
    expect(logged).toContain('upload_failed');
  });

  it('grants a share upload through checkShare with the revoke token', async () => {
    const id = 'D'.repeat(22);
    vi.mocked(checkShare).mockResolvedValue({ videoMime: 'video/mp4' });
    const body = { type: 'blob.generate-client-token', payload: { pathname: `shares/${id}/video`, clientPayload: JSON.stringify({ revokeToken: 'tok' }), multipart: false } };
    const res = await POST(req('10.1.0.6', body));
    expect(res.status).toBe(200);
    expect(JSON.parse((await res.json()).clientToken)).toEqual({ allowedContentTypes: ['video/mp4'], maximumSizeInBytes: MAX_UPLOAD_BYTES, addRandomSuffix: false });
    expect(vi.mocked(checkShare).mock.calls[0].slice(0, 2)).toEqual([id, 'tok']);
  });

  it('a checkShare outage is not logged with its message', async () => {
    const id = 'D'.repeat(22);
    vi.mocked(checkShare).mockRejectedValue(new Error('SECRET'));
    const body = { type: 'blob.generate-client-token', payload: { pathname: `shares/${id}/video`, clientPayload: JSON.stringify({ revokeToken: 'tok' }), multipart: false } };
    const res = await POST(req('10.1.0.7', body));
    expect(res.status).toBe(502);
    expect(JSON.stringify(spies.flatMap((s) => s.mock.calls))).not.toContain('SECRET');
  });
});
