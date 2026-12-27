import 'server-only';

/** Best-effort per-client key for in-memory rate limits (first x-forwarded-for hop). */
export function clientKeyFromHeaders(headers: Pick<Headers, 'get'>): string {
  return headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
}

export function clientKey(req: Request): string {
  return clientKeyFromHeaders(req.headers);
}
