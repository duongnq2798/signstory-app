import { describe, expect, it } from 'vitest';
import { planSweep, type BlobEntry } from './sweep';
import { newShareId, type ShareMeta } from './shareCore';
import { TMP_MAX_AGE_MS } from '../config';

const now = 10_000_000_000;
const idA = 'A'.repeat(22);
const idB = 'B'.repeat(22);
const live: ShareMeta = { createdAt: now - 1000, expiresAt: now + 1000, revokeHash: 'h' };
const dead: ShareMeta = { createdAt: now - 5000, expiresAt: now - 1, revokeHash: 'h' };
const blob = (pathname: string, age: number): BlobEntry => ({ pathname, uploadedAt: now - age });

describe('MOCKED: planSweep', () => {
  it('deletes old tmp blobs and keeps fresh ones', () => {
    const out = planSweep(
      [blob('tmp/a.mp4', TMP_MAX_AGE_MS + 1), blob('tmp/b.mp4', 1000), blob('tmp/c.mp4', TMP_MAX_AGE_MS)],
      new Map(),
      now,
    );
    expect(out).toEqual(['tmp/a.mp4']);
  });

  it('deletes every blob of an expired share', () => {
    const blobs = [blob(`shares/${idA}/meta.json`, 10), blob(`shares/${idA}/book.json`, 10), blob(`shares/${idA}/video`, 10)];
    expect(planSweep(blobs, new Map([[idA, dead]]), now).sort()).toEqual(blobs.map((b) => b.pathname).sort());
  });

  it('keeps blobs of a valid share', () => {
    const blobs = [blob(`shares/${idA}/meta.json`, 10), blob(`shares/${idA}/video`, 10)];
    expect(planSweep(blobs, new Map([[idA, live]]), now)).toEqual([]);
  });

  it('deletes a half-finished share (null meta) once its oldest blob is stale', () => {
    const blobs = [
      blob(`shares/${idA}/book.json`, TMP_MAX_AGE_MS + 1),
      blob(`shares/${idA}/video`, 10),
    ];
    expect(planSweep(blobs, new Map([[idA, null]]), now).sort()).toEqual(blobs.map((b) => b.pathname).sort());
  });

  it('keeps a young half-finished share', () => {
    const blobs = [blob(`shares/${idA}/book.json`, 1000)];
    expect(planSweep(blobs, new Map([[idA, null]]), now)).toEqual([]);
  });

  it('treats a share with no meta entry at all as unreadable and keeps it', () => {
    const blobs = [blob(`shares/${idA}/book.json`, TMP_MAX_AGE_MS * 10)];
    expect(planSweep(blobs, new Map(), now)).toEqual([]);
  });

  it('MOCKED: a meta that could not be read this run (undefined) keeps blobs, other shares still swept', () => {
    const blobs = [
      blob(`shares/${idA}/meta.json`, TMP_MAX_AGE_MS * 10),
      blob(`shares/${idA}/video`, TMP_MAX_AGE_MS * 10),
      blob(`shares/${idB}/video`, 10),
    ];
    const out = planSweep(blobs, new Map<string, ShareMeta | null>([[idB, dead]]), now);
    expect(out).toEqual([`shares/${idB}/video`]);
  });

  it('MOCKED: malformed share paths are never deleted', () => {
    const old = TMP_MAX_AGE_MS * 10;
    const blobs = [
      blob('shares/', old),
      blob('shares/short/video', old),
      blob(`shares/${idA}`, old),
      blob(`shares/${idA}/a/b`, old),
      blob(`shares/${idA}/`, old),
      blob('shares/../x/video', old),
      blob(`shares/${'!'.repeat(22)}/video`, old),
    ];
    const metas = new Map<string, ShareMeta | null>([[idA, dead], ['short', dead], [`${'!'.repeat(22)}`, dead]]);
    expect(planSweep(blobs, metas, now)).toEqual([]);
  });

  it('never deletes any other prefix', () => {
    const old = TMP_MAX_AGE_MS * 10;
    const blobs = [blob('other/x', old), blob('tmpx/a', old), blob('book.json', old), blob('TMP/a', old)];
    expect(planSweep(blobs, new Map([[newShareId(), dead]]), now)).toEqual([]);
  });
});
