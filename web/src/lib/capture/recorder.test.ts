import { afterEach, describe, expect, it, vi } from 'vitest';
import { pickMimeType, startRecording } from './recorder';

describe('pickMimeType', () => {
  it('prefers MP4 (H.264) because batch translation documents MP4', () => {
    expect(pickMimeType((t) => ['video/webm', 'video/mp4;codecs=avc1', 'video/mp4'].includes(t))).toBe('video/mp4;codecs=avc1');
  });
  it('falls back to WebM', () => {
    expect(pickMimeType((t) => t === 'video/webm')).toBe('video/webm');
  });
  it('returns undefined when nothing listed is supported', () => {
    expect(pickMimeType(() => false)).toBeUndefined();
  });
  it('uses a forced type when it is supported, and the preference order otherwise', () => {
    const supported = (t: string) => t === 'video/webm' || t === 'video/mp4';
    expect(pickMimeType(supported, 'video/webm')).toBe('video/webm');
    expect(pickMimeType(supported, 'video/x-unknown')).toBe('video/mp4');
  });
});

describe('startRecording', () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('counts from the call that starts the recorder, not from its "start" event, which can come more than a second later', async () => {
    vi.useFakeTimers();
    class SlowRecorder {
      static isTypeSupported = () => true;
      state = 'inactive';
      mimeType = 'video/mp4';
      onstart: (() => void) | null = null;
      onstop: (() => void) | null = null;
      start() { this.state = 'recording'; setTimeout(() => this.onstart?.(), 1_600); }
      stop() { this.state = 'inactive'; this.onstop?.(); }
    }
    vi.stubGlobal('MediaRecorder', SlowRecorder);
    const called = performance.now();
    const recording = startRecording({} as MediaStream);
    vi.advanceTimersByTime(5_000);
    expect(recording.t0).toBe(called);
    expect((await recording.stop()).durationMs).toBe(5_000);
  });
});
