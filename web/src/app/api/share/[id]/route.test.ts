import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('@vercel/blob', async (importOriginal) => ({
  BlobNotFoundError: (await importOriginal<typeof import('@vercel/blob')>()).BlobNotFoundError,
  put: vi.fn(), head: vi.fn(), list: vi.fn(), del: vi.fn(),
}));
import { BlobNotFoundError, del, head, list } from '@vercel/blob';
import { LIMITS } from '@/lib/server/limits';
import { hashToken } from '@/lib/share/shareCore';
import { foreignRequests, sameOriginRequest } from '@/test/requests';
import { DELETE } from './route';

const ID = 'B'.repeat(22);
const TOKEN = 'the-revoke-token';
const NOW = Date.now();
const meta = { createdAt: NOW - 5, expiresAt: NOW + 60_000, revokeHash: hashToken(TOKEN) };
const headMock = vi.mocked(head);
const listMock = vi.mocked(list);
const delMock = vi.mocked(del);
const fetchMock = vi.fn();
let nextIp = 0;
const urlOf = (id: string) => `http://localhost/api/share/${id}`;
const from = (body: unknown, ip = `10.3.0.${nextIp++}`) => ({
  method: 'DELETE',
  headers: { 'x-forwarded-for': ip },
  body: typeof body === 'string' ? body : JSON.stringify(body),
});
const req = (id: string, body: unknown, ip?: string) => sameOriginRequest(urlOf(id), from(body, ip));
const send = (id: string, r: Request) => DELETE(r, { params: Promise.resolve({ id }) });
/** Each call comes from its own address unless one is given, so only the limiter test meets the limit. */
const call = (id: string, body: unknown, ip?: string) => send(id, req(id, body, ip));
const spies: ReturnType<typeof vi.spyOn>[] = [];

beforeEach(() => {
  process.env.BLOB_READ_WRITE_TOKEN = 'vercel_blob_rw_s_secret';
  headMock.mockReset();
  listMock.mockReset();
  delMock.mockReset();
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  headMock.mockImplementation((async (pathname: string) => ({ url: `https://s.public.blob.vercel-storage.com/${pathname}`, pathname })) as never);
  fetchMock.mockImplementation(async () => new Response(JSON.stringify(meta), { status: 200 }));
  delMock.mockResolvedValue(undefined);
  for (const m of ['log', 'info', 'warn', 'error'] as const) spies.push(vi.spyOn(console, m).mockImplementation(() => {}));
});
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

describe('MOCKED: DELETE /api/share/[id]', () => {
  it('404 for an invalid id with no Blob call', async () => {
    const res = await call('nope', { revokeToken: TOKEN });
    expect(res.status).toBe(404);
    expect((await res.json()).error.code).toBe('not_found');
    expect(headMock).not.toHaveBeenCalled();
    expect(delMock).not.toHaveBeenCalled();
  });

  it('404 for an unknown share', async () => {
    headMock.mockRejectedValue(new BlobNotFoundError());
    const res = await call(ID, { revokeToken: TOKEN });
    expect(res.status).toBe(404);
    expect(delMock).not.toHaveBeenCalled();
  });

  it('404 for an expired share', async () => {
    fetchMock.mockImplementation(async () => new Response(JSON.stringify({ ...meta, expiresAt: Date.now() - 1 }), { status: 200 }));
    const res = await call(ID, { revokeToken: TOKEN });
    expect(res.status).toBe(404);
    expect(delMock).not.toHaveBeenCalled();
  });

  it('403 for a wrong token', async () => {
    const res = await call(ID, { revokeToken: 'wrong' });
    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe('forbidden');
    expect(delMock).not.toHaveBeenCalled();
  });

  it('400 for a body without a string revokeToken', async () => {
    for (const b of [{}, { revokeToken: 5 }, 'nope', '[]']) {
      const res = await call(ID, b);
      expect(res.status).toBe(400);
      expect((await res.json()).error.code).toBe('bad_request');
    }
    expect(delMock).not.toHaveBeenCalled();
  });

  it('200 and deletes the three share files with no-store, never listing', async () => {
    const res = await call(ID, { revokeToken: TOKEN });
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(await res.json()).toEqual({ ok: true });
    expect(delMock.mock.calls.map((c) => c[0])).toEqual([['meta.json', 'book.json', 'video'].map((n) => `shares/${ID}/${n}`)]);
    expect(listMock).not.toHaveBeenCalled();
  });

  it('403 forbidden_origin for a foreign Origin and for none, before the body is read or Blob is reached', async () => {
    for (const r of foreignRequests(urlOf(ID), from({ revokeToken: TOKEN }))) {
      const res = await send(ID, r);
      expect(res.status).toBe(403);
      expect(res.headers.get('Cache-Control')).toBe('no-store');
      expect(await res.json()).toEqual({ error: { code: 'forbidden_origin', message: 'Forbidden.' } });
      expect(r.bodyUsed).toBe(false);
    }
    expect(headMock).not.toHaveBeenCalled();
    expect(delMock).not.toHaveBeenCalled();
  });

  it('foreign requests use up no call of the address that they come from', async () => {
    for (let i = 0; i <= LIMITS.revokePerIp; i++) {
      for (const r of foreignRequests(urlOf(ID), from({ revokeToken: TOKEN }, '10.3.9.11'))) expect((await send(ID, r)).status).toBe(403);
    }
    expect((await call(ID, { revokeToken: TOKEN }, '10.3.9.11')).status).toBe(200);
  });

  it('still revokes with SHARE_DISABLED=1 and UPLOAD_DISABLED=1', async () => {
    vi.stubEnv('SHARE_DISABLED', '1');
    vi.stubEnv('UPLOAD_DISABLED', '1');
    expect((await call(ID, { revokeToken: TOKEN })).status).toBe(200);
    expect(delMock).toHaveBeenCalledTimes(1);
  });

  it('429 on the 41st call in an hour from one address, before the body is read or Blob is reached', async () => {
    for (let i = 0; i < 40; i++) expect((await call(ID, { revokeToken: 'wrong' }, '10.3.9.9')).status).toBe(403);
    headMock.mockClear();
    const blocked = req(ID, { revokeToken: TOKEN }, '10.3.9.9');
    const res = await send(ID, blocked);
    expect(res.status).toBe(429);
    expect((await res.json()).error.code).toBe('rate_limited');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(Number(res.headers.get('Retry-After'))).toBeGreaterThan(0);
    expect(blocked.bodyUsed).toBe(false);
    expect(headMock).not.toHaveBeenCalled();
    expect(delMock).not.toHaveBeenCalled();
    expect((await call(ID, { revokeToken: TOKEN }, '10.3.9.10')).status).toBe(200); // other addresses are not affected
  });

  it('503 when the blob token is missing', async () => {
    delete process.env.BLOB_READ_WRITE_TOKEN;
    const res = await call(ID, { revokeToken: TOKEN });
    expect(res.status).toBe(503);
    expect((await res.json()).error.code).toBe('share_failed');
  });

  it('502 when the blob store fails on the read or on the delete, without leaking text', async () => {
    delMock.mockRejectedValue(new Error('SECRET'));
    const onDelete = await call(ID, { revokeToken: TOKEN });
    expect(onDelete.status).toBe(502);
    expect(JSON.stringify(await onDelete.json())).not.toContain('SECRET');
    headMock.mockRejectedValue(new Error('SECRET'));
    const onRead = await call(ID, { revokeToken: TOKEN });
    expect(onRead.status).toBe(502);
    expect(JSON.stringify(await onRead.json())).not.toContain('SECRET');
  });
});
