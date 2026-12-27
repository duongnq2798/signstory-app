import 'server-only';

/** The host in the browser's address bar. Behind a proxy that is the first x-forwarded-host. */
function publicHost(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-host')?.split(',')[0].trim();
  return forwarded || req.headers.get('host') || new URL(req.url).host;
}

/**
 * True when one of our own pages sent the request. Browsers put an Origin on every POST and DELETE, so a request
 * without one comes from a script. A script can also fake it, so the hourly limits and the key's credit cap still matter.
 */
export function isSameOrigin(req: Request): boolean {
  if (req.method === 'GET' || req.method === 'HEAD') return true;
  const site = req.headers.get('sec-fetch-site');
  if (site !== null && site !== 'same-origin') return false;
  let origin: URL;
  try {
    origin = new URL(req.headers.get('origin') ?? '');
  } catch {
    return false; // missing, empty, "null" or malformed
  }
  return origin.host.toLowerCase() === publicHost(req).toLowerCase();
}
