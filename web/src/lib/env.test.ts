import { describe, expect, it } from 'vitest';
import { SIGN_SPEAK_API_BASE } from './config';
import { EnvError, getServerEnv, missingServerEnv } from './env';

const VALID = { SIGN_SPEAK_API_KEY: 's8k_sk_abc', BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_abc_s', CRON_SECRET: 'cron_abc' };

describe('getServerEnv', () => {
  it('returns the key and the API base', () => {
    expect(getServerEnv({ SIGN_SPEAK_API_KEY: 's8k_sk_abc' }))
      .toEqual({ apiKey: 's8k_sk_abc', batchKey: 's8k_sk_abc', apiBase: 'https://api.sign-speak.com/v1' });
  });
  it('takes the batch key from its own variable, and the one key there is when that is blank', () => {
    const batchKey = (value?: string) => getServerEnv({ SIGN_SPEAK_API_KEY: 's8k_sk_abc', SIGN_SPEAK_BATCH_API_KEY: value });
    expect(batchKey('s8k_sk_batch')).toMatchObject({ apiKey: 's8k_sk_abc', batchKey: 's8k_sk_batch' });
    for (const blank of [undefined, '', ' \n']) expect(batchKey(blank).batchKey).toBe('s8k_sk_abc');
  });
  it('drops the line break that a paste or a pipe leaves behind', () => {
    expect(getServerEnv({ SIGN_SPEAK_API_KEY: ' s8k_sk_abc\r\n', SIGN_SPEAK_BATCH_API_KEY: 's8k_sk_batch\n' }))
      .toMatchObject({ apiKey: 's8k_sk_abc', batchKey: 's8k_sk_batch' });
    expect(missingServerEnv({ ...VALID, SIGN_SPEAK_API_KEY: 's8k_sk_abc\r\n' })).toEqual([]);
  });
  it('ignores SIGN_SPEAK_API_BASE', () => {
    expect(getServerEnv({ SIGN_SPEAK_API_KEY: 's8k_sk_abc', SIGN_SPEAK_API_BASE: 'https://evil.example' }).apiBase)
      .toBe(SIGN_SPEAK_API_BASE);
  });
  it('rejects a missing key', () => {
    expect(() => getServerEnv({})).toThrow(/SIGN_SPEAK_API_KEY/);
  });
  it('rejects a publishable or client key in place of the secret key', () => {
    expect(() => getServerEnv({ SIGN_SPEAK_API_KEY: 's8k_pk_abc' })).toThrow(/secret key/);
    expect(() => getServerEnv({ SIGN_SPEAK_API_KEY: 's8k_cs_abc' })).toThrow(/secret key/);
  });
  it.each([undefined, 's8k_pk_x'])('EnvError names the variable, not its value (key %j)', (key) => {
    let error: unknown;
    try { getServerEnv({ SIGN_SPEAK_API_KEY: key }); } catch (e) { error = e; }
    expect(error).toBeInstanceOf(EnvError);
    expect((error as EnvError).variable).toBe('SIGN_SPEAK_API_KEY');
    expect((error as EnvError).message).not.toContain('s8k_pk_x');
  });
  it.each(['s8k_pk_x', 's8k_cs_x', 'x'])('refuses a batch key that is not a secret key (%j)', (key) => {
    let error: unknown;
    try { getServerEnv({ SIGN_SPEAK_API_KEY: 's8k_sk_abc', SIGN_SPEAK_BATCH_API_KEY: key }); } catch (e) { error = e; }
    expect(error).toBeInstanceOf(EnvError);
    expect((error as EnvError).variable).toBe('SIGN_SPEAK_BATCH_API_KEY');
    expect((error as EnvError).message).toBe('SIGN_SPEAK_BATCH_API_KEY is missing or invalid');
  });
});

describe('missingServerEnv', () => {
  it('names everything when nothing is set', () => {
    expect(missingServerEnv({})).toEqual(['SIGN_SPEAK_API_KEY', 'BLOB_READ_WRITE_TOKEN', 'CRON_SECRET']);
  });
  it('is empty when everything is set', () => {
    expect(missingServerEnv(VALID)).toEqual([]);
  });
  it('names a blank variable', () => {
    expect(missingServerEnv({ ...VALID, BLOB_READ_WRITE_TOKEN: '', CRON_SECRET: '  ' }))
      .toEqual(['BLOB_READ_WRITE_TOKEN', 'CRON_SECRET']);
  });
  it.each(['abc', '', ' \n', 's8k_pk_abc'])('names the key whenever getServerEnv refuses it (%j)', (key) => {
    const source = { ...VALID, SIGN_SPEAK_API_KEY: key };
    expect(() => getServerEnv(source)).toThrow(EnvError);
    expect(missingServerEnv(source)).toEqual(['SIGN_SPEAK_API_KEY']);
  });
  it('names the batch key only when it is set and getServerEnv refuses it', () => {
    for (const fine of [undefined, '', ' ', 's8k_sk_batch']) expect(missingServerEnv({ ...VALID, SIGN_SPEAK_BATCH_API_KEY: fine })).toEqual([]);
    expect(missingServerEnv({ ...VALID, SIGN_SPEAK_BATCH_API_KEY: 's8k_pk_x' })).toEqual(['SIGN_SPEAK_BATCH_API_KEY']);
  });
  it('never returns a value from the source', () => {
    const names = missingServerEnv({ SIGN_SPEAK_API_KEY: 'wrong_key_value', BLOB_READ_WRITE_TOKEN: ' ', CRON_SECRET: '' });
    expect(names).toHaveLength(3);
    expect(names.join()).not.toContain('wrong_key_value');
  });
});
