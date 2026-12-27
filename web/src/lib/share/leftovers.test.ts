import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Book, Page } from '../book/types';
import { leftovers, remember } from './leftovers';
import { share, takeBackLeftovers, takeBackLink } from './shareClient';

const NOW = 1_000_000_000;
const link = { id: 'a'.repeat(22), url: 'https://x/s/a', expiresAt: NOW + 7 * 86_400_000, revokeToken: 'tok' };
const book: Book = {
  id: 'b', title: 'Story', source: 'live', status: 'approved', createdAt: 1, videoId: 'v',
  recordingMime: 'video/webm', durationMs: 9000, models: { final: 'iris.5.view' },
};
const page: Page = {
  id: 'p', bookId: 'b', order: 0, startMs: 0, endMs: 900,
  irisText: 'One.', approvedText: 'One.', approved: true, segmentIds: ['s'],
};
const REVOKE = `DELETE /api/share/${link.id}`;

let asked: string[];
/** What the server says to a DELETE. */
let answer: () => Promise<Response>;
const ok = async () => Response.json({ ok: true });
const noNetwork = () => Promise.reject(new TypeError('Failed to fetch'));
const fetchImpl = (async (url: string, init: RequestInit) => {
  asked.push(`${init.method} ${url}`);
  return init.method === 'DELETE' ? answer() : Response.json(link);
}) as never;
const input = { book, pages: [page], video: new Blob(['v'], { type: 'video/webm' }) };
const onPageHide = () => () => {};
const ids = () => leftovers(Date.now()).map((l) => l.id);
const settle = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
const later = async (ms: number, held: string[] = []) => { vi.setSystemTime(Date.now() + ms); await takeBackLeftovers(held, { fetchImpl }); };

beforeEach(() => {
  asked = [];
  answer = ok;
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); },
  });
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('MOCKED: a link that could not be taken back', () => {
  it('without a network it is taken back as soon as there is one, and never again after that', async () => {
    answer = noNetwork;
    await expect(share(input, { fetchImpl, onPageHide, uploadImpl: noNetwork })).rejects.toMatchObject({ code: 'upload_failed' });
    expect(ids()).toEqual([link.id]);
    answer = ok;
    vi.stubGlobal('navigator', { onLine: false });
    await later(0);
    expect(asked).toEqual(['POST /api/share', REVOKE]);
    vi.stubGlobal('navigator', { onLine: true });
    await later(0);
    await later(3_600_000);
    expect(asked).toEqual(['POST /api/share', REVOKE, REVOKE]);
    expect(ids()).toEqual([]);
  });
  it('a refusal is not asked again for five minutes', async () => {
    remember(link, NOW);
    answer = async () => new Response('{}', { status: 429 });
    await later(0);
    await later(4 * 60_000);
    expect(asked).toEqual([REVOKE]);
    await later(60_000);
    expect(asked).toEqual([REVOKE, REVOKE]);
  });
  it('one whose time has not come yet is asked for at once when everything is deleted', async () => {
    remember(link, NOW + 3_600_000);
    await takeBackLeftovers([], { fetchImpl, all: true });
    expect(asked).toEqual([REVOKE]);
    expect(ids()).toEqual([]);
  });
  it('one that another window was faster than is asked for again after a refusal, without an error', async () => {
    answer = async () => new Response('{}', { status: 429 });
    await expect(takeBackLink({ ...link, book: {} as never }, { fetchImpl })).resolves.toBeUndefined();
    expect(ids()).toEqual([link.id]);
    answer = ok;
    await later(5 * 60_000);
    expect(asked).toEqual([REVOKE, REVOKE]);
    expect(ids()).toEqual([]);
  });
  it('one that has ended by itself is forgotten', async () => {
    remember(link, NOW);
    await later(8 * 86_400_000);
    expect(asked).toEqual([]);
  });
  it('blocked storage breaks nothing', async () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } });
    await expect(share(input, { fetchImpl, onPageHide, uploadImpl: async () => ({ url: 'u' }) })).resolves.toMatchObject(link);
    await later(0);
  });
});

describe('MOCKED: a share that is being made', () => {
  const begin = () => {
    let uploaded = () => {};
    const run = share(input, { fetchImpl, onPageHide, uploadImpl: () => new Promise((done) => { uploaded = () => done({ url: 'u' }); }) });
    return { run, uploaded: () => uploaded() };
  };
  it('is not touched, not even after hours of sleep, and it is forgotten once a saved book holds it', async () => {
    const s = begin();
    await settle();
    expect(ids()).toEqual([link.id]);
    await later(5 * 3_600_000);
    expect(asked).toEqual(['POST /api/share']);
    s.uploaded();
    await expect(s.run).resolves.toMatchObject(link);
    expect(ids()).toEqual([link.id]);
    await later(5 * 3_600_000, [link.id]);
    expect(asked).toEqual(['POST /api/share']);
    expect(ids()).toEqual([]);
  });
  it('that no book could save is taken back, because nobody has the key to end it', async () => {
    const s = begin();
    await settle();
    s.uploaded();
    await s.run;
    await later(59 * 60_000);
    expect(asked).toEqual(['POST /api/share']);
    await later(60_000);
    expect(asked).toEqual(['POST /api/share', REVOKE]);
  });
  it('one whose tab was killed is taken back by another visit, after an hour', async () => {
    remember(link, NOW + 3_600_000); // what a killed tab leaves behind
    await later(59 * 60_000);
    expect(asked).toEqual([]);
    await later(60_000);
    expect(asked).toEqual([REVOKE]);
  });
});
