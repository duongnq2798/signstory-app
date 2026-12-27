import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatShareDate } from './shareDate';

afterEach(() => vi.unstubAllEnvs());

describe('formatShareDate', () => {
  it('names the day in the time zone it runs in, so it must run in the reader\'s browser', () => {
    const expiresAt = Date.UTC(2026, 11, 30, 2); // December 30, 02:00 UTC
    vi.stubEnv('TZ', 'UTC');
    expect(formatShareDate(expiresAt)).toBe('December 30');
    vi.stubEnv('TZ', 'America/New_York');
    expect(formatShareDate(expiresAt)).toBe('December 29');
  });
});
