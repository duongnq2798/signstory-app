import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('@vercel/blob', () => ({ put: vi.fn(), list: vi.fn(), del: vi.fn() }));
vi.mock('@/lib/share/shareStore', () => ({ readMeta: vi.fn() }));
import { del, list } from '@vercel/blob';
import { readMeta } from '@/lib/share/shareStore';
import { GET } from './route';

const listMock = vi.mocked(list);
const delMock = vi.mocked(del);
const readMetaMock = vi.mocked(readMeta);
const FAKE = 'fake-cron-secret-for-tests';
const HOUR = 60 * 60 * 1000;
const ID = 'A'.repeat(22);
const ID2 = 'B'.repeat(22);

const req = (auth?: string) =>
  new Request('https://signstory.example/api/cron/sweep', { headers: auth ? { authorization: auth } : {} });
const ok = () => req(`Bearer ${FAKE}`);
const blob = (pathname: string, ageMs: number) => ({ pathname, uploadedAt: new Date(Date.now() - ageMs) });
const listing = (tmp: unknown[], shares: unknown[]) =>
  listMock.mockImplementation((async (o: { prefix: string }) => ({
    blobs: o.prefix === 'tmp/' ? tmp : shares,
    hasMore: false,
  })) as never);

const spies: ReturnType<typeof vi.spyOn>[] = [];
beforeEach(() => {
  vi.stubEnv('CRON_SECRET', FAKE);
  vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'vercel_blob_rw_s_secret');
  listMock.mockReset();
  delMock.mockReset();
  delMock.mockResolvedValue(undefined as never);
  readMetaMock.mockReset();
  listing([], []);
  for (const m of ['log', 'info', 'warn', 'error'] as const) spies.push(vi.spyOn(console, m).mockImplementation(() => {}));
});
afterEach(() => {
  try {
    for (const s of spies) {
      for (const call of s.mock.calls) {
        for (const arg of call) {
          if (typeof arg === 'object' && arg !== null) {
            for (const k of Object.keys(arg)) expect(['route', 'status', 'code', 'requestId']).toContain(k);
          }
        }
      }
    }
  } finally {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    spies.length = 0;
  }
});

describe('MOCKED: GET /api/cron/sweep', () => {
  it('401 without the header, with a wrong secret, and with the right secret plus a suffix', async () => {
    for (const r of [req(), req('Bearer wrong'), req(`Bearer ${FAKE}x`)]) {
      const res = await GET(r);
      expect(res.status).toBe(401);
      expect(res.headers.get('Cache-Control')).toBe('no-store');
    }
    expect(listMock).not.toHaveBeenCalled();
  });

  it('takes the secret without the line break that a pipe leaves behind', async () => {
    vi.stubEnv('CRON_SECRET', `${FAKE}\r\n`);
    expect((await GET(ok())).status).toBe(200);
  });

  it('503 when CRON_SECRET is unset or blank, even with a header', async () => {
    for (const v of [undefined, '', ' \n']) {
      if (v === undefined) vi.stubEnv('CRON_SECRET', undefined as never);
      else vi.stubEnv('CRON_SECRET', v);
      expect((await GET(req('Bearer '))).status).toBe(503);
      expect((await GET(ok())).status).toBe(503);
    }
    expect(listMock).not.toHaveBeenCalled();
  });

  it('503 sweep_failed when the blob token is missing', async () => {
    vi.stubEnv('BLOB_READ_WRITE_TOKEN', '');
    const res = await GET(ok());
    expect(res.status).toBe(503);
    expect((await res.json()).error.code).toBe('sweep_failed');
    expect(listMock).not.toHaveBeenCalled();
  });

  it('deletes only the stale tmp blob and returns { deleted: 1 }', async () => {
    listing([blob('tmp/old.mp4', 2 * HOUR), blob('tmp/new.mp4', 1000)], []);
    const res = await GET(ok());
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(await res.json()).toEqual({ deleted: 1 });
    expect(delMock).toHaveBeenCalledTimes(1);
    expect(delMock.mock.calls[0][0]).toEqual(['tmp/old.mp4']);
    const opts = delMock.mock.calls[0][1] as { token?: string; abortSignal?: AbortSignal };
    expect(opts.token).toBe('vercel_blob_rw_s_secret');
    expect(opts.abortSignal).toBeInstanceOf(AbortSignal);
  });

  it('lists each prefix once with limit 1000, the token and its own signal', async () => {
    await GET(ok());
    expect(listMock).toHaveBeenCalledTimes(2);
    const calls = listMock.mock.calls.map((c) => c[0] as { prefix: string; limit: number; token: string; abortSignal: AbortSignal });
    expect(calls.map((c) => c.prefix).sort()).toEqual(['shares/', 'tmp/']);
    for (const c of calls) {
      expect(c.limit).toBe(1000);
      expect(c.token).toBe('vercel_blob_rw_s_secret');
    }
    expect(calls[0].abortSignal).not.toBe(calls[1].abortSignal);
    expect(delMock).not.toHaveBeenCalled();
  });

  it('deletes the three blobs of an expired share and keeps a live one', async () => {
    listing(
      [],
      ['meta.json', 'book.json', 'video'].flatMap((n) => [blob(`shares/${ID}/${n}`, 9 * 24 * HOUR), blob(`shares/${ID2}/${n}`, HOUR)]),
    );
    readMetaMock.mockImplementation(async (id) =>
      id === ID
        ? { createdAt: 0, expiresAt: Date.now() - 1000, revokeHash: 'a'.repeat(64) }
        : { createdAt: 0, expiresAt: Date.now() + 5 * 24 * HOUR, revokeHash: 'b'.repeat(64) },
    );
    const res = await GET(ok());
    expect(await res.json()).toEqual({ deleted: 3 });
    expect((delMock.mock.calls[0][0] as string[]).sort()).toEqual(
      ['meta.json', 'book.json', 'video'].map((n) => `shares/${ID}/${n}`).sort(),
    );
  });

  it('keeps a share whose meta could not be read', async () => {
    listing([], [blob(`shares/${ID}/video`, 30 * 24 * HOUR)]);
    readMetaMock.mockRejectedValue(new Error('network'));
    const res = await GET(ok());
    expect(await res.json()).toEqual({ deleted: 0 });
    expect(delMock).not.toHaveBeenCalled();
  });

  it('deletes a meta-less share folder older than the tmp age', async () => {
    listing([], [blob(`shares/${ID}/video`, 2 * HOUR), blob(`shares/${ID2}/video`, 1000)]);
    readMetaMock.mockResolvedValue(null);
    const res = await GET(ok());
    expect(await res.json()).toEqual({ deleted: 1 });
    expect(delMock.mock.calls[0][0]).toEqual([`shares/${ID}/video`]);
  });

  it('reads metas with at most 5 in flight', async () => {
    const ids = Array.from({ length: 12 }, (_, i) => String.fromCharCode(65 + i).repeat(22));
    listing([], ids.map((id) => blob(`shares/${id}/video`, 1000)));
    let cur = 0;
    let max = 0;
    readMetaMock.mockImplementation(async () => {
      cur++;
      max = Math.max(max, cur);
      await new Promise((r) => setTimeout(r, 5));
      cur--;
      return null;
    });
    await GET(ok());
    expect(readMetaMock).toHaveBeenCalledTimes(12);
    expect(max).toBeLessThanOrEqual(5);
  });

  it('deletes in chunks of at most 100', async () => {
    listing(Array.from({ length: 250 }, (_, i) => blob(`tmp/f${i}.mp4`, 2 * HOUR)), []);
    const res = await GET(ok());
    expect(await res.json()).toEqual({ deleted: 250 });
    expect(delMock.mock.calls.map((c) => (c[0] as string[]).length)).toEqual([100, 100, 50]);
  });

  it('502 sweep_failed and no del when a list call fails', async () => {
    listMock.mockRejectedValue(new Error('SECRET INTERNAL'));
    const res = await GET(ok());
    expect(res.status).toBe(502);
    const b = await res.json();
    expect(b.error.code).toBe('sweep_failed');
    expect(JSON.stringify(b)).not.toContain('SECRET');
    expect(delMock).not.toHaveBeenCalled();
  });

  it('502 sweep_failed when del fails', async () => {
    listing([blob('tmp/old.mp4', 2 * HOUR)], []);
    delMock.mockRejectedValue(new Error('boom'));
    const res = await GET(ok());
    expect(res.status).toBe(502);
    expect((await res.json()).error.code).toBe('sweep_failed');
  });
});
