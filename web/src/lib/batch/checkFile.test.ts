import { describe, expect, it, vi } from 'vitest';
import { MAX_UPLOAD_BYTES } from '../config';
import { CANNOT_OPEN, checkUploadFile, troubleWith } from './checkFile';

const mp4 = { type: 'video/mp4', size: 1000, name: 'a.mp4' };

describe('checkUploadFile', () => {
  it('MOCKED: wrong type is refused without probing', async () => {
    const probe = vi.fn();
    const r = await checkUploadFile({ type: 'image/png', size: 10, name: 'a.png' }, probe);
    expect(r).toEqual({ ok: false, message: 'Choose a video file (MP4, MOV or WebM).' });
    expect(probe).not.toHaveBeenCalled();
  });

  it('MOCKED: empty type with a .MOV name is accepted as video/quicktime', async () => {
    const r = await checkUploadFile({ type: '', size: 10, name: 'story.MOV' }, async () => 1000);
    expect(r).toEqual({ ok: true, durationMs: 1000, mime: 'video/quicktime' });
  });

  it('MOCKED: an .m4v is accepted as video/mp4, whether the browser calls it video/x-m4v or nothing', async () => {
    for (const type of ['video/x-m4v', '']) {
      const r = await checkUploadFile({ type, size: 10, name: 'story.m4v' }, async () => 1000);
      expect(r).toEqual({ ok: true, durationMs: 1000, mime: 'video/mp4' });
    }
  });

  it('MOCKED: too big is refused without probing', async () => {
    const probe = vi.fn();
    const r = await checkUploadFile({ ...mp4, size: MAX_UPLOAD_BYTES + 1 }, probe);
    expect(r).toEqual({ ok: false, message: 'This video is larger than 100 MB.' });
    expect(probe).not.toHaveBeenCalled();
  });

  it('MOCKED: too long is refused', async () => {
    const r = await checkUploadFile(mp4, async () => 300_001);
    expect(r).toEqual({ ok: false, message: 'This video is longer than 5 minutes.' });
  });

  it('MOCKED: refuses unreadable duration', async () => {
    const r = await checkUploadFile(mp4, async () => null);
    expect(r).toEqual({ ok: false, message: 'This browser cannot open the video. On an iPhone choose Settings > Camera > Formats > Most Compatible, or open this page in Safari.' });
  });

  it('gives the iPhone tip only for a video', () => {
    for (const type of ['', 'video/quicktime']) expect(troubleWith(type)).toBe(CANNOT_OPEN);
    expect(troubleWith('application/pdf')).toBe('Choose a video file (MP4, MOV or WebM).');
  });

  it('MOCKED: accepted file returns duration and mime', async () => {
    const r = await checkUploadFile(mp4, async () => 42_000);
    expect(r).toEqual({ ok: true, durationMs: 42_000, mime: 'video/mp4' });
  });
});
