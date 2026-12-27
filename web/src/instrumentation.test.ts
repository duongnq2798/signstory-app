import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { register } from './instrumentation';

let error: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.stubEnv('NEXT_RUNTIME', 'nodejs');
  vi.stubEnv('SIGN_SPEAK_API_KEY', 's8k_sk_secret_test');
  vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'vercel_blob_rw_abc123_s');
  vi.stubEnv('CRON_SECRET', 'cron_test');
  error = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  error.mockRestore();
});

describe('register', () => {
  it('logs the missing names once, and no value', async () => {
    vi.stubEnv('BLOB_READ_WRITE_TOKEN', undefined);
    await register();
    expect(error).toHaveBeenCalledTimes(1);
    const line = error.mock.calls[0].join(' ');
    expect(line).toBe('[config] missing or invalid: BLOB_READ_WRITE_TOKEN');
    expect(line).not.toContain('s8k_sk_secret_test');
  });

  it('puts several names in one line', async () => {
    vi.stubEnv('SIGN_SPEAK_API_KEY', 'not_a_key');
    vi.stubEnv('CRON_SECRET', '');
    await register();
    expect(error.mock.calls).toEqual([['[config] missing or invalid:', 'SIGN_SPEAK_API_KEY, CRON_SECRET']]);
  });

  it('says nothing when everything is set', async () => {
    await register();
    expect(error).not.toHaveBeenCalled();
  });

  it('says nothing in the edge runtime', async () => {
    vi.stubEnv('NEXT_RUNTIME', 'edge');
    vi.stubEnv('BLOB_READ_WRITE_TOKEN', undefined);
    await register();
    expect(error).not.toHaveBeenCalled();
  });
});
