import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { withTimeout } from './withTimeout';

describe('withTimeout', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('resolves with the value when the promise settles before the timeout', async () => {
    const p = withTimeout(Promise.resolve(42), 1000);
    await expect(p).resolves.toBe(42);
  });

  it('rejects with an Error naming the label when the promise is still pending after the timeout', async () => {
    const never = new Promise<number>(() => {});
    const p = withTimeout(never, 1000, 'saveReview');
    const assertion = expect(p).rejects.toThrow('saveReview timed out after 1000 ms');
    await vi.advanceTimersByTimeAsync(1000);
    await assertion;
  });

  it('clears its timer when the promise settles first', async () => {
    const clear = vi.spyOn(globalThis, 'clearTimeout');
    await withTimeout(Promise.resolve('ok'), 1000);
    expect(clear).toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
    clear.mockRestore();
  });

  it('passes the original rejection through when the promise fails before the timeout', async () => {
    const p = withTimeout(Promise.reject(new Error('boom')), 1000);
    await expect(p).rejects.toThrow('boom');
    expect(vi.getTimerCount()).toBe(0);
  });
});
