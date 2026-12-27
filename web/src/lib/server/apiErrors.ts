import 'server-only';
import { NextResponse } from 'next/server';
import { EnvError } from '@/lib/env';
import { SignSpeakError } from '@/lib/signspeak/errors';

const MESSAGES = {
  bad_request: 'That request was not valid.',
  rate_limited: 'Too many requests from this network. Try again later.',
  credits_exhausted: 'Translation is off right now.',
  translation_off: 'Translation is off right now.',
  busy: 'Translation is busy. Try again later.',
  unsupported_media: 'That video format is not supported.',
  translate_failed: 'Could not translate this video.',
  translate_timeout: 'Translation took too long to answer.',
  not_found: 'That share was not found.',
  forbidden: 'That request is not allowed.',
  forbidden_origin: 'Forbidden.',
  consent_required: 'Please accept the terms first.',
  share_failed: 'Could not complete that share request.',
  upload_failed: 'Could not start that upload.',
  sweep_failed: 'Could not complete the sweep.',
  unauthorized: 'That request is not allowed.',
} as const;

export type ApiErrorCode = keyof typeof MESSAGES;

/** Error response with a fixed English message per code (never upstream text) and no-store. */
export function apiError(status: number, code: ApiErrorCode, headers?: Record<string, string>) {
  return NextResponse.json(
    { error: { code, message: MESSAGES[code] } },
    { status, headers: { 'Cache-Control': 'no-store', ...headers } },
  );
}

/** Maps a failed translate call to a response; logs only route, status, code, requestId or a missing variable's name. */
export function translateErrorResponse(e: unknown, route: string) {
  if (e instanceof SignSpeakError) {
    console.error('[translate] upstream error', { route, status: e.status, code: e.code, requestId: e.requestId });
    if (e.status === 402 || (e.status === 429 && e.code === 'quota_exceeded')) return apiError(402, 'credits_exhausted');
    if (e.status === 429) return apiError(429, 'busy');
    if (e.status === 400 && e.code === 'unsupported_media') return apiError(400, 'unsupported_media');
    return apiError(502, 'translate_failed');
  }
  if (e instanceof EnvError) {
    console.error(`[${route}] config missing`, e.variable);
    return apiError(503, 'translate_failed');
  }
  if (e instanceof Error && e.name === 'TimeoutError') {
    console.error('[translate] timeout', { route });
    return apiError(504, 'translate_timeout');
  }
  console.error('[translate] unexpected', { route, code: e instanceof Error ? e.name : typeof e });
  return apiError(502, 'translate_failed');
}
