import { describe, expect, it } from 'vitest';
import { unstable_getResponseFromNextConfig } from 'next/experimental/testing/server';
import nextConfig from '../../next.config';
import { SECURITY_HEADERS } from './securityHeaders';

const EVERYWHERE = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=(self), microphone=(), geolocation=()',
  'content-security-policy': "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'",
  'x-robots-tag': 'noindex',
};

/** What Next adds to one address, by the rules of the real next.config.ts. */
async function headersOf(path: string) {
  const res = await unstable_getResponseFromNextConfig({ url: `https://signstory.test${path}`, nextConfig });
  return Object.fromEntries(Object.keys(EVERYWHERE).map((name) => [name, res.headers.get(name)]));
}

describe('SECURITY_HEADERS', () => {
  it('is this table and nothing more: a stricter content policy could break live video', () => {
    expect(SECURITY_HEADERS).toEqual([
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=()' },
          { key: 'Content-Security-Policy', value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'" },
          { key: 'X-Robots-Tag', value: 'noindex' },
        ],
      },
      { source: '/s/:path*', headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }] },
    ]);
  });

  it('names a header once in a rule, and only the referrer rule of family links in two', () => {
    const names = SECURITY_HEADERS.map(({ headers }) => headers.map(({ key }) => key.toLowerCase()));
    for (const rule of names) expect(new Set(rule).size).toBe(rule.length);
    const all = names.flat();
    expect(all.filter((name, i) => all.indexOf(name) !== i)).toEqual(['referrer-policy']);
  });

  it.each(['/', '/sign', '/upload', '/book/a/review', '/api/share', '/story', '/s-x'])('gives %s the general rules, each once', async (path) => {
    expect(await headersOf(path)).toEqual(EVERYWHERE);
  });

  it.each(['/s/x', '/s/AbCdEfGhIjKlMnOpQrStUv'])('keeps the address of a family link to itself on %s, and changes nothing else', async (path) => {
    expect(await headersOf(path)).toEqual({ ...EVERYWHERE, 'referrer-policy': 'no-referrer' });
  });
});
