import { describe, expect, it } from 'vitest';
import { EnvError } from '@/lib/env';
import { SignSpeakError } from '@/lib/signspeak/errors';
import { apiError, translateErrorResponse } from './apiErrors';

describe('MOCKED: translateErrorResponse', () => {
  it.each([
    [new SignSpeakError(402, 'x', 'UPSTREAM SECRET'), 402, 'credits_exhausted'],
    [new SignSpeakError(429, 'quota_exceeded', 'x'), 402, 'credits_exhausted'],
    [new SignSpeakError(429, 'rate_limited', 'x'), 429, 'busy'],
    [new SignSpeakError(400, 'unsupported_media', 'x'), 400, 'unsupported_media'],
    [new SignSpeakError(400, 'other', 'x'), 502, 'translate_failed'],
    [new SignSpeakError(500, 'internal', 'x'), 502, 'translate_failed'],
    [new Error('boom'), 502, 'translate_failed'],
    ['str', 502, 'translate_failed'],
    [new DOMException('t', 'TimeoutError'), 504, 'translate_timeout'],
    [new EnvError('SIGN_SPEAK_API_KEY'), 503, 'translate_failed'],
  ])('maps %o to %i %s', async (error, status, code) => {
    const res = translateErrorResponse(error, 'test');
    expect(res.status).toBe(status);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const body = await res.json();
    expect(body.error.code).toBe(code);
    expect(body.error.message).not.toMatch(/UPSTREAM|boom|SIGN_SPEAK/);
  });

  it('says the same when the credit is gone and when translation is switched off', async () => {
    for (const code of ['credits_exhausted', 'translation_off'] as const) {
      expect(await apiError(503, code).json()).toEqual({ error: { code, message: 'Translation is off right now.' } });
    }
  });

  it('apiError sets no-store and the fixed body shape', async () => {
    const res = apiError(400, 'bad_request');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(Object.keys((await res.json()).error).sort()).toEqual(['code', 'message']);
  });
});
