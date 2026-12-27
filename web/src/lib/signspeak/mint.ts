import 'server-only';
import { BETA_HEADER, CLIENT_SECRET_TTL_S, REALTIME_SESSION_CONFIG } from '@/lib/config';
import { toSignSpeakError } from './errors';

export type MintResult = {
  clientSecret: string; expiresAt: number; iceServers: RTCIceServer[];
  /** Whole videos are paid from another account, so without credit for live translation they can still be translated. */
  batchApart?: true;
};

export async function mintClientSecret(opts: {
  apiKey: string; apiBase: string; fetchImpl?: typeof fetch; timeoutMs?: number;
}): Promise<MintResult> {
  const f = opts.fetchImpl ?? fetch;
  const res = await f(`${opts.apiBase}/realtime/client_secrets`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${opts.apiKey}`,
      'Content-Type': 'application/json',
      'Sign-Speak-Beta': BETA_HEADER,
    },
    // The label only tells our two paths apart. Nothing about the person goes into it.
    body: JSON.stringify({ expires_after_seconds: CLIENT_SECRET_TTL_S, session: { ...REALTIME_SESSION_CONFIG, metadata: { path: 'live' } } }),
    signal: AbortSignal.timeout(opts.timeoutMs ?? 10_000),
  });
  if (!res.ok) throw await toSignSpeakError(res);
  const body = await res.json();
  return {
    clientSecret: body.client_secret.value,
    expiresAt: body.client_secret.expires_at,
    iceServers: body.ice_servers ?? [],
  };
}
