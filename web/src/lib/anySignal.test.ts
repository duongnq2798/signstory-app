import { afterEach, describe, expect, it, vi } from 'vitest';
import { anySignal } from './anySignal';

afterEach(() => vi.restoreAllMocks());

describe('anySignal', () => {
  it('aborts when any input aborts, with that input\'s reason, and keeps the first reason', () => {
    const a = new AbortController();
    const b = new AbortController();
    const both = anySignal(a.signal, b.signal);
    expect(both.aborted).toBe(false);
    b.abort('second input');
    expect(both.aborted).toBe(true);
    expect(both.reason).toBe('second input');
    a.abort('too late');
    expect(both.reason).toBe('second input');
  });

  it('fires one abort event', () => {
    const a = new AbortController();
    const b = new AbortController();
    const onAbort = vi.fn();
    anySignal(a.signal, b.signal).addEventListener('abort', onAbort);
    a.abort();
    b.abort();
    expect(onAbort).toHaveBeenCalledTimes(1);
  });

  it('is aborted from the start when an input already is, and listens to nothing', () => {
    const live = new AbortController();
    const add = vi.spyOn(live.signal, 'addEventListener');
    const signal = anySignal(live.signal, AbortSignal.abort('gone'));
    expect(signal.aborted).toBe(true);
    expect(signal.reason).toBe('gone');
    expect(add).not.toHaveBeenCalled();
  });

  it('skips undefined inputs', () => {
    const a = new AbortController();
    const signal = anySignal(undefined, a.signal);
    expect(signal.aborted).toBe(false);
    a.abort();
    expect(signal.aborted).toBe(true);
    expect(anySignal(undefined).aborted).toBe(false);
  });

  it('removes every listener it added once it settles', () => {
    const controllers = [new AbortController(), new AbortController(), new AbortController()];
    const spies = controllers.map(({ signal }) => ({
      add: vi.spyOn(signal, 'addEventListener'),
      remove: vi.spyOn(signal, 'removeEventListener'),
    }));
    anySignal(...controllers.map((c) => c.signal));
    for (const { add, remove } of spies) {
      expect(add).toHaveBeenCalledTimes(1);
      expect(remove).not.toHaveBeenCalled();
    }
    controllers[1].abort();
    for (const { add, remove } of spies) {
      expect(remove).toHaveBeenCalledTimes(1);
      expect(remove.mock.calls[0].slice(0, 2)).toEqual(add.mock.calls[0].slice(0, 2)); // the same event and handler
    }
  });

  it('passes on the reason of a real AbortSignal.timeout', async () => {
    const signal = anySignal(new AbortController().signal, AbortSignal.timeout(5));
    await new Promise((resolve) => signal.addEventListener('abort', resolve));
    expect((signal.reason as DOMException).name).toBe('TimeoutError');
  });
});
