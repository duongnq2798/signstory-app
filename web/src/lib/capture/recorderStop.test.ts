import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startRecording, STOP_TIMEOUT_MS } from './recorder';

const made: FakeRec[] = [];
const inst = new Proxy({} as FakeRec, { get: (_t, k) => (made[made.length - 1] as never)[k as never] });
class FakeRec {
  static isTypeSupported = () => true;
  state: 'recording' | 'inactive' = 'recording';
  mimeType = 'video/mp4';
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstart: (() => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor() { made.push(this); }
  start() {}
  stop() { this.state = 'inactive'; }
}

describe('startRecording stop()', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal('MediaRecorder', FakeRec); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
  const stream = {} as MediaStream;

  it('returns the same promise and complete blob on double stop', async () => {
    const h = startRecording(stream);
    const a = h.stop();
    const b = h.stop();
    expect(a).toBe(b);
    inst.ondataavailable?.({ data: new Blob(['abc']) });
    inst.onstop?.();
    expect((await a).blob.size).toBe(3);
  });
  it('falls back after the timeout', async () => {
    const h = startRecording(stream);
    inst.ondataavailable?.({ data: new Blob(['ab']) });
    const p = h.stop();
    vi.advanceTimersByTime(STOP_TIMEOUT_MS);
    expect((await p).blob.size).toBe(2);
  });
  it('rejects after a recorder error', async () => {
    const h = startRecording(stream);
    inst.onerror?.();
    await expect(h.stop()).rejects.toThrow('Recording failed');
  });
});
