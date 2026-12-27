import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('./rateLimit', () => ({ createRateLimiter: vi.fn() }));
import { isSwitchedOff, limitFromEnv } from './limits';

const TABLE = [
  ['livePerIp', 'LIVE_LIMIT_PER_IP_HOUR', 40],
  ['translatePerIp', 'TRANSLATE_LIMIT_PER_IP_HOUR', 60],
  ['uploadPerIp', 'UPLOAD_LIMIT_PER_IP_HOUR', 60],
  ['sharePerIp', 'SHARE_LIMIT_PER_IP_HOUR', 40],
  ['revokePerIp', 'REVOKE_LIMIT_PER_IP_HOUR', 40],
  ['familyPerIp', 'FAMILY_LIMIT_PER_IP_HOUR', 120],
  ['liveGlobal', 'LIVE_LIMIT_GLOBAL_HOUR', 120],
  ['translateGlobal', 'TRANSLATE_LIMIT_GLOBAL_HOUR', 120],
  ['tmpDeletePerIp', 'TMP_DELETE_LIMIT_PER_IP_HOUR', 120],
  ['pollPerIp', 'POLL_LIMIT_PER_IP_HOUR', 4_000],
] as const;

afterEach(() => vi.unstubAllEnvs());

describe('limitFromEnv', () => {
  const read = (text: string | undefined) => limitFromEnv('A_LIMIT', 7, { A_LIMIT: text });

  it('reads a valid number', () => {
    expect([read('1'), read('250'), read('100000')]).toEqual([1, 250, 100_000]);
    expect(read(' 40\n')).toBe(40); // a value piped into the Vercel CLI can keep its line break
  });

  it('falls back on empty, zero, negative, fraction, text and 100001', () => {
    for (const text of [undefined, '', ' ', '0', '-5', '2.5', '1e3', 'many', '100001']) expect(read(text), String(text)).toBe(7);
  });

  it('reads process.env by default', () => {
    vi.stubEnv('A_LIMIT', '12');
    expect(limitFromEnv('A_LIMIT', 7)).toBe(12);
  });
});

describe('LIMITS', () => {
  /** A fresh copy of the module, loaded with exactly these variables. */
  async function load(env: Record<string, string>) {
    for (const [, name] of TABLE) vi.stubEnv(name, env[name]);
    vi.resetModules();
    return (await import('./limits')).LIMITS;
  }
  /** 1 for the first row, 2 for the second and so on, so a mix-up shows. Some defaults are equal and would hide it. */
  const NUMBERED = Object.fromEntries(TABLE.map(([, name], i) => [name, String(i + 1)]));

  it('defaults match the table', async () => {
    expect(await load({})).toEqual(Object.fromEntries(TABLE.map(([key, , value]) => [key, value])));
  });

  it('takes each limit from its own variable', async () => {
    expect(await load(NUMBERED)).toEqual(Object.fromEntries(TABLE.map(([key], i) => [key, i + 1])));
  });

  it.each([
    ['api/realtime/session', () => import('@/app/api/realtime/session/route'), ['livePerIp', 'liveGlobal']],
    ['api/translate', () => import('@/app/api/translate/route'), ['translatePerIp', 'translateGlobal']],
    ['api/translate/[id]', () => import('@/app/api/translate/[id]/route'), ['pollPerIp', 'pollPerIp']],
    ['api/blob/upload', () => import('@/app/api/blob/upload/route'), ['uploadPerIp']],
    ['api/blob/tmp', () => import('@/app/api/blob/tmp/route'), ['tmpDeletePerIp']],
    ['api/share', () => import('@/app/api/share/route'), ['sharePerIp']],
    ['api/share/[id]', () => import('@/app/api/share/[id]/route'), ['revokePerIp']],
    ['s/[id]', () => import('@/app/s/[id]/page'), ['familyPerIp']],
  ] as const)('%s builds its limiters from LIMITS, each for one hour', async (_name, importRoute, keys) => {
    const limits = await load(NUMBERED);
    const create = vi.mocked((await import('./rateLimit')).createRateLimiter);
    create.mockReset();
    await importRoute();
    expect(create.mock.calls).toEqual(keys.map((key) => [{ limit: limits[key], windowMs: 3_600_000 }]));
  });
});

describe('isSwitchedOff', () => {
  it('is on only for 1', () => {
    for (const [value, off] of [['1', true], ['1\n', true], [undefined, false], ['', false], ['0', false], ['no', false]] as const) {
      vi.stubEnv('SHARE_DISABLED', value);
      expect(isSwitchedOff('SHARE_DISABLED'), String(value)).toBe(off);
    }
    vi.stubEnv('SHARE_DISABLED', '1');
    expect(isSwitchedOff('UPLOAD_DISABLED')).toBe(false);
    expect(isSwitchedOff('TRANSLATION_OFF')).toBe(false);
  });
});
