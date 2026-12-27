import { describe, expect, it } from 'vitest';
import { createRateLimiter } from './rateLimit';

describe('createRateLimiter', () => {
  it('allows up to the limit per key inside the window, then blocks with Retry-After', () => {
    const rl = createRateLimiter({ limit: 2, windowMs: 1000 });
    expect(rl.check('a', 0).ok).toBe(true);
    expect(rl.check('a', 10).ok).toBe(true);
    expect(rl.check('a', 20)).toEqual({ ok: false, retryAfterS: 1 });
    expect(rl.check('b', 20).ok).toBe(true);
  });
  it('frees capacity when old hits leave the window', () => {
    const rl = createRateLimiter({ limit: 2, windowMs: 1000 });
    rl.check('a', 0); rl.check('a', 10);
    expect(rl.check('a', 1001).ok).toBe(true);
  });
});
