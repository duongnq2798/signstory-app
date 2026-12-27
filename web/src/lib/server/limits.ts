import 'server-only';
import type { EnvSource } from '@/lib/env';

const MAX_LIMIT = 100_000;

/** A whole number from 1 to 100,000. Anything else means the fallback, so a typo never closes a route or opens it wide. */
export function limitFromEnv(name: string, fallback: number, source: EnvSource = process.env): number {
  const text = source[name]?.trim() ?? '';
  const n = /^\d+$/.test(text) ? Number(text) : 0;
  return n >= 1 && n <= MAX_LIMIT ? n : fallback;
}

/** Requests an hour: from one address (PerIp), or from everyone together (Global). Read once, when the module loads. */
export const LIMITS = {
  livePerIp: limitFromEnv('LIVE_LIMIT_PER_IP_HOUR', 40),
  translatePerIp: limitFromEnv('TRANSLATE_LIMIT_PER_IP_HOUR', 60),
  uploadPerIp: limitFromEnv('UPLOAD_LIMIT_PER_IP_HOUR', 60),
  sharePerIp: limitFromEnv('SHARE_LIMIT_PER_IP_HOUR', 40),
  revokePerIp: limitFromEnv('REVOKE_LIMIT_PER_IP_HOUR', 40),
  familyPerIp: limitFromEnv('FAMILY_LIMIT_PER_IP_HOUR', 120),
  liveGlobal: limitFromEnv('LIVE_LIMIT_GLOBAL_HOUR', 120),
  translateGlobal: limitFromEnv('TRANSLATE_LIMIT_GLOBAL_HOUR', 120),
  tmpDeletePerIp: limitFromEnv('TMP_DELETE_LIMIT_PER_IP_HOUR', 120),
  pollPerIp: limitFromEnv('POLL_LIMIT_PER_IP_HOUR', 4_000),
} as const;

/** Kill switches for new shares, new uploads and new translations: only 1 turns a feature off. */
export function isSwitchedOff(name: 'SHARE_DISABLED' | 'UPLOAD_DISABLED' | 'TRANSLATION_OFF'): boolean {
  return process.env[name]?.trim() === '1';
}
