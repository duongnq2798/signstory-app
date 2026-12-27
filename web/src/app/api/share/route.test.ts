import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('@vercel/blob', () => ({ put: vi.fn(), head: vi.fn(), del: vi.fn() }));
import { put } from '@vercel/blob';
import { LIMITS } from '@/lib/server/limits';
import { foreignRequests, sameOriginRequest } from '@/test/requests';
import { POST } from './route';

const putMock = vi.mocked(put);
const good = { title: 'T', pages: [{ text: 'hi', startMs: 0, endMs: 5 }], videoMime: 'video/mp4' };
const ROUTE_URL = 'https://signstory.example/api/share';
const from = (ip: string, body: unknown) => ({
  method: 'POST',
  headers: { 'x-forwarded-for': ip },
  body: typeof body === 'string' ? body : JSON.stringify(body),
});
const req = (ip: string, body: unknown) => sameOriginRequest(ROUTE_URL, from(ip, body));
const spies: ReturnType<typeof vi.spyOn>[] = [];
beforeEach(() => {
  process.env.BLOB_READ_WRITE_TOKEN = 'vercel_blob_rw_s_secret';
  putMock.mockReset();
  putMock.mockResolvedValue({} as never);
  for (const m of ['log', 'info', 'warn', 'error'] as const) spies.push(vi.spyOn(console, m).mockImplementation(() => {}));
});
afterEach(() => {
  for (const s of spies) {
    for (const call of s.mock.calls) {
      for (const arg of call) {
        if (typeof arg === 'object' && arg !== null) {
          for (const k of Object.keys(arg)) expect(['route', 'status', 'code', 'requestId']).toContain(k);
        }
      }
    }
    s.mockRestore();
  }
  spies.length = 0;
  vi.unstubAllEnvs();
});

describe('MOCKED: POST /api/share', () => {
  it('returns id, url, expiresAt and revokeToken with no-store', async () => {
    const res = await POST(req('10.2.0.1', good));
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const b = await res.json();
    expect(b.id).toHaveLength(22);
    expect(b.url).toBe(`https://signstory.example/s/${b.id}`);
    expect(typeof b.expiresAt).toBe('number');
    expect(typeof b.revokeToken).toBe('string');
    const metaJson = JSON.parse(putMock.mock.calls[1][1] as string);
    expect(JSON.stringify(metaJson)).not.toContain(b.revokeToken);
    expect(metaJson.revokeHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('writes no irisText or unknown keys to book.json', async () => {
    const dirty = { ...good, irisText: 'secret', pages: [{ ...good.pages[0], irisText: 'secret', myEnglish: 'x', id: 'seg' }] };
    const res = await POST(req('10.2.0.2', dirty));
    expect(res.status).toBe(200);
    const written = putMock.mock.calls[0][1] as string;
    expect(putMock.mock.calls[0][0]).toMatch(/book\.json$/);
    expect(written).not.toMatch(/irisText|myEnglish|secret|seg/);
  });

  it('400 bad_request for an invalid payload or unparsable body, with no put', async () => {
    for (const body of [{ ...good, pages: [] }, 'nope', '[]']) {
      const res = await POST(req('10.2.0.3', body));
      expect(res.status).toBe(400);
      expect((await res.json()).error.code).toBe('bad_request');
    }
    expect(putMock).not.toHaveBeenCalled();
  });

  it('400 for an oversized body', async () => {
    const res = await POST(req('10.2.0.4', JSON.stringify({ ...good, pad: 'x'.repeat(600_000) })));
    expect(res.status).toBe(400);
    expect(putMock).not.toHaveBeenCalled();
  });

  it('MOCKED: accepts a merged page over 600 and up to 2,000 characters', async () => {
    const res = await POST(req('10.2.0.7', { ...good, pages: [{ text: 'a'.repeat(1_500), startMs: 0, endMs: 5 }, { text: 'b'.repeat(2_000), startMs: 5, endMs: 9 }] }));
    expect(res.status).toBe(200);
    expect(putMock).toHaveBeenCalledTimes(2);
  });

  it('MOCKED: 200 pages of 2,000 characters fit under the body cap', async () => {
    const pages = Array.from({ length: 200 }, (_, i) => ({ text: 'a'.repeat(2_000), startMs: i, endMs: i + 1 }));
    const res = await POST(req('10.2.0.8', { ...good, pages }));
    expect(res.status).toBe(200);
  });

  it('MOCKED: logs every 400 with a fixed snake_case reason code and only the allowed keys', async () => {
    const error = vi.mocked(console.error);
    const cases: Array<[unknown, string]> = [
      ['nope', 'bad_json'],
      [JSON.stringify({ ...good, pad: 'x'.repeat(600_000) }), 'body_too_large'],
      [{ ...good, pages: [] }, 'no_pages'],
      [{ ...good, pages: [{ text: 'a'.repeat(2_001), startMs: 0, endMs: 5 }] }, 'page_too_long'],
      [{ ...good, title: '' }, 'bad_title'],
    ];
    for (const [body, code] of cases) {
      error.mockClear();
      const res = await POST(req('10.2.0.9', body));
      expect(res.status).toBe(400);
      expect((await res.json()).error.code).toBe('bad_request');
      expect(error).toHaveBeenCalledTimes(1);
      expect(error.mock.calls[0][1]).toEqual({ route: 'share', status: 400, code, requestId: undefined });
      expect(code).toMatch(/^[a-z]+(_[a-z]+)*$/);
    }
  });

  it('403 forbidden_origin for a foreign Origin and for none, before the body is read, with no put', async () => {
    for (const r of foreignRequests(ROUTE_URL, from('10.2.0.10', good))) {
      const res = await POST(r);
      expect(res.status).toBe(403);
      expect(res.headers.get('Cache-Control')).toBe('no-store');
      expect(await res.json()).toEqual({ error: { code: 'forbidden_origin', message: 'Forbidden.' } });
      expect(r.bodyUsed).toBe(false);
    }
    expect(putMock).not.toHaveBeenCalled();
  });

  it('foreign requests use up no call of the address that they come from', async () => {
    for (let i = 0; i <= LIMITS.sharePerIp; i++) {
      for (const r of foreignRequests(ROUTE_URL, from('10.2.0.12', good))) expect((await POST(r)).status).toBe(403);
    }
    expect((await POST(req('10.2.0.12', good))).status).toBe(200);
  });

  it('503 share_failed with SHARE_DISABLED=1, and no put', async () => {
    vi.stubEnv('SHARE_DISABLED', '1');
    const res = await POST(req('10.2.0.11', good));
    expect(res.status).toBe(503);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect((await res.json()).error.code).toBe('share_failed');
    expect(putMock).not.toHaveBeenCalled();
    expect(vi.mocked(console.error).mock.calls.map((c) => c[1])).toEqual([{ route: 'share', status: 503, code: 'share_disabled', requestId: undefined }]);
    vi.stubEnv('SHARE_DISABLED', '0');
    expect((await POST(req('10.2.0.11', good))).status).toBe(200);
  });

  it('429 on the 41st call in an hour, checked before the body is read', async () => {
    for (let i = 0; i < 40; i++) expect((await POST(req('10.2.9.9', good))).status).toBe(200);
    const blocked = await POST(req('10.2.9.9', 'not even json'));
    expect(blocked.status).toBe(429);
    expect((await blocked.json()).error.code).toBe('rate_limited');
    expect(blocked.headers.get('Cache-Control')).toBe('no-store');
  });

  it('503 share_failed when the blob token is missing', async () => {
    delete process.env.BLOB_READ_WRITE_TOKEN;
    const res = await POST(req('10.2.0.5', good));
    expect(res.status).toBe(503);
    expect((await res.json()).error.code).toBe('share_failed');
    expect(putMock).not.toHaveBeenCalled();
  });

  it('502 share_failed when put fails, without leaking the error text', async () => {
    putMock.mockRejectedValue(new Error('SECRET INTERNAL'));
    const res = await POST(req('10.2.0.6', good));
    expect(res.status).toBe(502);
    const b = await res.json();
    expect(b.error.code).toBe('share_failed');
    expect(JSON.stringify(b)).not.toContain('SECRET');
  });
});
