import { describe, expect, it, vi } from 'vitest';
import { ensureSeekable } from './seekable';

const webm = () => new Blob(['raw'], { type: 'video/webm;codecs=vp9' });

describe('ensureSeekable', () => {
  it('leaves MP4 untouched', async () => {
    const fix = vi.fn();
    const blob = new Blob(['mp4'], { type: 'video/mp4' });
    expect(await ensureSeekable(blob, 'video/mp4;codecs=avc1', 4000, fix)).toBe(blob);
    expect(fix).not.toHaveBeenCalled();
  });
  it('writes the duration into WebM and keeps the exact mime type', async () => {
    const fix = vi.fn(async () => new Blob(['fixed'], { type: 'video/webm' }));
    const out = await ensureSeekable(webm(), 'video/webm', 4000, fix);
    expect(fix).toHaveBeenCalledWith(expect.any(Blob), 4000);
    expect(await out.text()).toBe('fixed');
    expect(out.type).toBe('video/webm;codecs=vp9');
  });
  it('returns the original when the fix never settles', async () => {
    const original = webm();
    expect(await ensureSeekable(original, 'video/webm', 4000, () => new Promise<Blob>(() => {}), 20)).toBe(original);
  });
  it('keeps the original when the fix fails or returns nothing', async () => {
    const original = webm();
    expect(await ensureSeekable(original, 'video/webm', 4000, async () => { throw new Error('bad file'); })).toBe(original);
    expect(await ensureSeekable(original, 'video/webm', 4000, async () => new Blob([]))).toBe(original);
  });
  it('does nothing without a positive duration', async () => {
    const fix = vi.fn();
    const original = webm();
    expect(await ensureSeekable(original, 'video/webm', 0, fix)).toBe(original);
    expect(fix).not.toHaveBeenCalled();
  });
});
