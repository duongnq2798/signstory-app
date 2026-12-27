import 'server-only';
import { MODELS } from '@/lib/config';
import type { Segment } from '@/lib/book/types';
import { toSegment } from './events';
import { SignSpeakError, toSignSpeakError } from './errors';

export type TranslationResult =
  | { status: 'pending' }
  | { status: 'completed'; segments: Segment[] }
  | { status: 'failed'; code: string };

type Common = { apiKey: string; apiBase: string; fetchImpl?: typeof fetch; timeoutMs?: number };
const DEFAULT_TIMEOUT_MS = 15_000;

export async function createTranslation(opts: Common & { url: string }): Promise<{ id: string }> {
  const f = opts.fetchImpl ?? fetch;
  const res = await f(`${opts.apiBase}/sign/translations`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${opts.apiKey}`, 'Content-Type': 'application/json' },
    // The label only tells our two paths apart. Nothing about the person goes into it.
    body: JSON.stringify({ model: MODELS.batch, input: { url: opts.url }, response_format: 'json', metadata: { path: 'batch' } }),
    signal: AbortSignal.timeout(opts.timeoutMs ?? DEFAULT_TIMEOUT_MS),
  });
  if (!res.ok) throw await toSignSpeakError(res);
  const body: unknown = await res.json().catch(() => null);
  const id = typeof body === 'object' && body !== null ? (body as { id?: unknown }).id : undefined;
  if (typeof id !== 'string' || id === '') throw new SignSpeakError(res.status, 'bad_response', 'Missing translation id');
  return { id };
}

export async function getTranslation(opts: Common & { id: string }): Promise<TranslationResult> {
  const f = opts.fetchImpl ?? fetch;
  const res = await f(`${opts.apiBase}/sign/translations/${encodeURIComponent(opts.id)}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${opts.apiKey}` },
    signal: AbortSignal.timeout(opts.timeoutMs ?? DEFAULT_TIMEOUT_MS),
  });
  if (!res.ok) throw await toSignSpeakError(res);
  return mapTranslation(await res.json().catch(() => null));
}

/** Throws a SignSpeakError with `not_cancelable` when the job has already ended. */
export async function cancelTranslation(opts: Common & { id: string }): Promise<void> {
  const f = opts.fetchImpl ?? fetch;
  const res = await f(`${opts.apiBase}/sign/translations/${encodeURIComponent(opts.id)}/cancel`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${opts.apiKey}` },
    signal: AbortSignal.timeout(opts.timeoutMs ?? DEFAULT_TIMEOUT_MS),
  });
  if (!res.ok) throw await toSignSpeakError(res);
  await res.body?.cancel();
}

export function mapTranslation(body: unknown): TranslationResult {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return { status: 'failed', code: 'bad_response' };
  const b = body as Record<string, unknown>;
  switch (b.status) {
    case 'queued':
    case 'in_progress':
      return { status: 'pending' };
    case 'canceled':
      return { status: 'failed', code: 'canceled' };
    case 'failed': {
      const e = typeof b.error === 'object' && b.error !== null ? (b.error as Record<string, unknown>) : {};
      return { status: 'failed', code: typeof e.code === 'string' && e.code !== '' ? e.code : 'failed' };
    }
    case 'completed': {
      const list = Array.isArray(b.segments) ? b.segments : [];
      const segments = list
        .map((x) => toSegment(x, 'final'))
        .filter((s): s is Segment => s !== null && s.text.trim() !== '')
        .map((s) => ({ ...s, status: 'final' as const }));
      return { status: 'completed', segments };
    }
    default:
      return { status: 'failed', code: 'bad_response' };
  }
}
