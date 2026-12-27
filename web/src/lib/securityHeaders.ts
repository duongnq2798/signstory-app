/** Browser rules for every answer. next.config.ts imports this file, so it must not use the "@/" alias. */
export const SECURITY_HEADERS: { source: string; headers: { key: string; value: string }[] }[] = [
  {
    source: '/:path*',
    headers: [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=()' },
      // Nothing here limits scripts, media or connections: one wrong line would break live video.
      { key: 'Content-Security-Policy', value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'" },
      { key: 'X-Robots-Tag', value: 'noindex' },
    ],
  },
  // The address of a family link is its only key. When two rules set the same header, Next uses the last one.
  { source: '/s/:path*', headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }] },
];
