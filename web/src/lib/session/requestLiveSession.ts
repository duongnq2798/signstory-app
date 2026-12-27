import { consentHeaders, withdrawConsent } from '@/lib/consent';
import type { MintResult } from '@/lib/signspeak/mint';

export class LiveSessionError extends Error {
  readonly code: string;
  readonly status: number | null;
  constructor(code: string, message: string, status: number | null) {
    super(message);
    this.name = 'LiveSessionError';
    this.code = code;
    this.status = status;
  }
}


export async function requestLiveSession(deps: {
  fetchImpl?: typeof fetch; sleep?: (ms: number) => Promise<void>; timeoutMs?: number;
  /** The person has moved on: nothing more is asked for. */
  signal?: AbortSignal;
} = {}): Promise<MintResult> {
  const f = deps.fetchImpl ?? fetch.bind(globalThis);
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let last = new LiveSessionError('network', 'Could not reach the server.', null);
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt > 0) await sleep(1000);
    if (deps.signal?.aborted) throw last;
    let res: Response;
    try {
      res = await f('/api/realtime/session', { method: 'POST', headers: consentHeaders(), signal: AbortSignal.timeout(deps.timeoutMs ?? 12_000) });
    } catch {
      last = new LiveSessionError('network', 'Could not reach the server.', null);
      continue;
    }
    const body = await res.json().catch(() => null);
    if (res.ok) {
      if (typeof body?.clientSecret !== 'string' || !Array.isArray(body?.iceServers)) {
        throw new LiveSessionError('mint_failed', 'Could not start live translation.', res.status);
      }
      return body as MintResult;
    }
    const err = new LiveSessionError(
      body?.error?.code ?? 'mint_failed',
      body?.error?.message ?? 'Could not start live translation.',
      res.status,
    );
    if (err.code === 'consent_required') withdrawConsent();
    if (res.status < 500 || res.status === 503) throw err;
    last = err;
  }
  throw last;
}
