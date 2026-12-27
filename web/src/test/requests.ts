import { CONSENT_HEADER, CONSENT_VERSION } from '@/lib/consentTerms';

/** A Request as the app's own pages send it: its Origin is the origin of `url`. Other headers are kept. */
export function sameOriginRequest(url: string, init: RequestInit = {}): Request {
  const headers = new Headers(init.headers);
  headers.set('Origin', new URL(url).origin);
  return new Request(url, { ...init, headers });
}

/** The same request from a tab where the terms were accepted. Whatever leads to Sign-Speak refuses one without it. */
export function agreedRequest(url: string, init: RequestInit = {}): Request {
  const headers = new Headers(init.headers);
  headers.set(CONSENT_HEADER, CONSENT_VERSION);
  return sameOriginRequest(url, { ...init, headers });
}

/** The same request from another site, and from a script that sends no Origin. Every guarded route refuses both. */
export function foreignRequests(url: string, init: RequestInit = {}): Request[] {
  const crossSite = new Headers(init.headers);
  crossSite.set('Origin', 'https://evil.example');
  return [new Request(url, { ...init, headers: crossSite }), new Request(url, init)];
}
