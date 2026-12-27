import { describe, expect, it } from 'vitest';
import { clientKey, clientKeyFromHeaders } from './clientKey';

describe('clientKey', () => {
  it('is the first x-forwarded-for hop, for a request and for bare headers', () => {
    const headers = { 'x-forwarded-for': ' 203.0.113.7 , 10.0.0.1' };
    expect(clientKeyFromHeaders(new Headers(headers))).toBe('203.0.113.7');
    expect(clientKey(new Request('http://localhost/', { headers }))).toBe('203.0.113.7');
  });
  it('falls back to one shared key when the header is missing or empty', () => {
    expect(clientKeyFromHeaders(new Headers())).toBe('local');
    expect(clientKeyFromHeaders(new Headers({ 'x-forwarded-for': '' }))).toBe('local');
    expect(clientKey(new Request('http://localhost/'))).toBe('local');
  });
});
