import { describe, expect, it } from 'vitest';
import { sameOriginRequest } from '@/test/requests';
import { isSameOrigin } from './origin';

const URL_LOCAL = 'http://localhost:3000/api/share';
const send = (headers: Record<string, string>, method = 'POST', url = URL_LOCAL) => isSameOrigin(new Request(url, { method, headers }));

describe('isSameOrigin: allowed', () => {
  it('allows same-origin POST', () => {
    expect(isSameOrigin(sameOriginRequest(URL_LOCAL, { method: 'POST' }))).toBe(true);
    expect(isSameOrigin(sameOriginRequest('https://signstory.app/api/share/x', { method: 'DELETE' }))).toBe(true);
  });

  it('uses the first x-forwarded-host', () => {
    const forwarded = { 'x-forwarded-host': 'signstory.app, other', host: 'internal:3000' };
    expect(send({ Origin: 'https://signstory.app', ...forwarded }, 'POST', 'http://internal:3000/api/share')).toBe(true);
    expect(send({ Origin: 'https://other', ...forwarded }, 'POST', 'http://internal:3000/api/share')).toBe(false);
    expect(send({ Origin: 'http://internal:3000', ...forwarded }, 'POST', 'http://internal:3000/api/share')).toBe(false);
  });

  it('uses the host header when there is no x-forwarded-host, or a blank one', () => {
    const url = 'http://internal:3000/api/share';
    expect(send({ Origin: 'https://signstory.app', host: 'signstory.app' }, 'POST', url)).toBe(true);
    expect(send({ Origin: 'https://signstory.app', host: 'signstory.app', 'x-forwarded-host': ' ' }, 'POST', url)).toBe(true);
    expect(send({ Origin: 'http://internal:3000', host: 'signstory.app' }, 'POST', url)).toBe(false);
  });

  it('ignores upper and lower case in the host', () => {
    expect(send({ Origin: 'https://SignStory.app', 'x-forwarded-host': 'signstory.APP' })).toBe(true);
  });

  it('allows GET without Origin', () => {
    expect(send({}, 'GET')).toBe(true);
    expect(send({}, 'HEAD')).toBe(true);
  });

  it('allows Sec-Fetch-Site same-origin', () => {
    expect(send({ Origin: 'http://localhost:3000', 'Sec-Fetch-Site': 'same-origin' })).toBe(true);
  });
});

describe('isSameOrigin: refused, without throwing', () => {
  it('rejects POST without Origin', () => {
    expect(send({})).toBe(false);
    expect(send({ Origin: '' })).toBe(false);
    expect(send({}, 'DELETE')).toBe(false);
  });

  it('rejects Origin null', () => {
    expect(send({ Origin: 'null' })).toBe(false);
  });

  it('rejects a foreign Origin', () => {
    expect(send({ Origin: 'https://evil.example' })).toBe(false);
    expect(send({ Origin: 'http://localhost:3000.evil.example' })).toBe(false);
  });

  it('rejects another port', () => {
    expect(send({ Origin: 'http://localhost:3001', host: 'localhost:3000' })).toBe(false);
  });

  it('rejects a malformed Origin', () => {
    for (const Origin of ['localhost:3000', '//localhost:3000', 'http://', 'nope']) expect(send({ Origin }), Origin).toBe(false);
  });

  it('rejects Sec-Fetch-Site cross-site', () => {
    for (const site of ['cross-site', 'same-site', 'none']) {
      expect(send({ Origin: 'http://localhost:3000', 'Sec-Fetch-Site': site }), site).toBe(false);
    }
  });
});
