import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('@vercel/blob', () => ({ del: vi.fn() }));
import { del } from '@vercel/blob';
import { LIMITS } from '@/lib/server/limits';
import { foreignRequests, sameOriginRequest } from '@/test/requests';
import { DELETE } from './route';

const delMock = vi.mocked(del);
const TOKEN = 'vercel_blob_rw_abc123_secret';
const ROUTE_URL = 'http://localhost/api/blob/tmp';
const STORE = 'https://abc123.public.blob.vercel-storage.com';
const COPY = `${STORE}/tmp/clip-xyz.mp4`;
const from = (ip: string, body: unknown) => ({
  method: 'DELETE',
  headers: { 'x-forwarded-for': ip },
  body: typeof body === 'string' ? body : JSON.stringify(body),
});
/** Without a consent on purpose: nobody has to agree to anything to have a copy deleted. */
const call = (ip: string, body: unknown) => DELETE(sameOriginRequest(ROUTE_URL, from(ip, body)));

let log: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.stubEnv('BLOB_READ_WRITE_TOKEN', TOKEN);
  delMock.mockReset();
  delMock.mockResolvedValue(undefined);
  log = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  log.mockRestore();
  vi.unstubAllEnvs();
});

describe('MOCKED: DELETE /api/blob/tmp', () => {
  it('deletes a copy in our own store and answers 204', async () => {
    const res = await call('10.4.0.1', { blobUrl: COPY });
    expect(res.status).toBe(204);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(await res.text()).toBe('');
    expect(delMock.mock.calls).toEqual([[COPY, { token: TOKEN, abortSignal: expect.any(AbortSignal) }]]);
    expect(log).not.toHaveBeenCalled();
  });

  it.each([
    ["another store's address", { blobUrl: 'https://other.public.blob.vercel-storage.com/tmp/clip-xyz.mp4' }],
    ["a family link's video", { blobUrl: `${STORE}/shares/${'D'.repeat(22)}/video` }],
    ['a way out of tmp/', { blobUrl: `${STORE}/tmp/../shares/x` }],
    ['several addresses at once', { blobUrl: [COPY, COPY] }],
    ['no address', {}],
    ['no JSON', 'nope'],
  ])('400 bad_request for %s, and deletes nothing', async (_name, body) => {
    const res = await call('10.4.0.2', body);
    expect(res.status).toBe(400);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect((await res.json()).error.code).toBe('bad_request');
    expect(delMock).not.toHaveBeenCalled();
  });

  it('403 forbidden_origin for a foreign Origin and for none, before the body is read', async () => {
    for (const r of foreignRequests(ROUTE_URL, from('10.4.0.3', { blobUrl: COPY }))) {
      const res = await DELETE(r);
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: { code: 'forbidden_origin', message: 'Forbidden.' } });
      expect(r.bodyUsed).toBe(false);
    }
    expect(delMock).not.toHaveBeenCalled();
  });

  it('foreign requests use up no call of the address that they come from', async () => {
    for (let i = 0; i <= LIMITS.tmpDeletePerIp; i++) {
      for (const r of foreignRequests(ROUTE_URL, from('10.4.0.6', { blobUrl: COPY }))) expect((await DELETE(r)).status).toBe(403);
    }
    expect((await call('10.4.0.6', { blobUrl: COPY })).status).toBe(204);
  });

  it('120 an hour from one address work, the 121st is rate_limited', async () => {
    for (let i = 0; i < 119; i++) expect((await call('10.4.9.9', { blobUrl: COPY })).status).toBe(204);
    expect((await call('10.4.9.9', {})).status).toBe(400); // an invalid body counts too
    const blocked = await call('10.4.9.9', { blobUrl: COPY });
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get('Retry-After'))).toBeGreaterThan(0);
    expect((await blocked.json()).error.code).toBe('rate_limited');
    expect(delMock).toHaveBeenCalledTimes(119);
  });

  it('502 upload_failed when the store does not delete it: the log has a code and no address', async () => {
    delMock.mockRejectedValue(new Error(`SECRET ${COPY}`));
    const res = await call('10.4.0.4', { blobUrl: COPY });
    expect(res.status).toBe(502);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect((await res.json()).error.code).toBe('upload_failed');
    expect(log.mock.calls).toEqual([['[blob-tmp] error', { route: 'blob/tmp', status: 502, code: 'delete_failed', requestId: undefined }]]);
  });

  it.each([undefined, 'nope'])('503 upload_failed when the Blob token is %j', async (token) => {
    vi.stubEnv('BLOB_READ_WRITE_TOKEN', token);
    const res = await call('10.4.0.5', { blobUrl: COPY });
    expect(res.status).toBe(503);
    expect((await res.json()).error.code).toBe('upload_failed');
    expect(delMock).not.toHaveBeenCalled();
    expect(log.mock.calls).toEqual([['[blob-tmp] error', { route: 'blob/tmp', status: 503, code: 'no_blob_token', requestId: undefined }]]);
  });
});
