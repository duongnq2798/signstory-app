import { missingServerEnv } from '@/lib/env';

/** Next calls this once when the server starts. */
export function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const names = missingServerEnv();
  if (names.length > 0) console.error('[config] missing or invalid:', names.join(', '));
}
