import { ICE_GATHER_TIMEOUT_MS, LIVE_VIDEO, SIGN_SPEAK_API_BASE } from '@/lib/config';
import { toSignSpeakError } from './errors';
import { parseServerEvent, type RealtimeEvent } from './events';
import { withStartBitrate } from './liveVideo';

export type RealtimeHandle = {
  /** Sends a client event with a fresh event_id. Returns the id, or null if the channel is not open. */
  send(event: { type: string } & Record<string, unknown>): string | null;
  hangup(): Promise<void>;
  readonly callUrl: string | null;
};

export function waitForIceGathering(pc: RTCPeerConnection, timeoutMs: number): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      pc.removeEventListener('icegatheringstatechange', onChange);
      resolve();
    };
    const onChange = () => { if (pc.iceGatheringState === 'complete') finish(); };
    const timer = setTimeout(finish, timeoutMs);
    pc.addEventListener('icegatheringstatechange', onChange);
  });
}

const TLS_RELAY = 'turns:turn.cloudflare.com:443?transport=tcp';

/** Some school and office networks let only TLS on port 443 out. Gives the browser that way to Cloudflare's relay too. */
export function withTlsRelay(iceServers: RTCIceServer[]): RTCIceServer[] {
  return iceServers.map((server) => {
    const urls = [server.urls].flat();
    const isCloudflare = urls.some((u) => /^turn:turn\.cloudflare\.com(:|\?|$)/i.test(u));
    const hasTls443 = urls.some((u) => /^turns:[^?]*:443(\?|$)/i.test(u));
    return isCloudflare && !hasTls443 && server.username && server.credential ? { ...server, urls: [...urls, TLS_RELAY] } : server;
  });
}

/** Waits before the 2nd and 3rd attempt, unless the service names a short wait itself. */
const RETRY_WAITS_MS = [1_000, 2_000];
const MAX_RETRY_AFTER_S = 5;

function retryWaitMs(res: Response, fallbackMs: number): number {
  const seconds = Number(res.headers.get('Retry-After') || NaN); // Number('') would be 0
  return seconds >= 0 && seconds <= MAX_RETRY_AFTER_S ? seconds * 1000 : fallbackMs;
}

/** Ends early when the signal aborts. */
function pause(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) { resolve(); return; }
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true });
  });
}

/**
 * Opens the call. 503 means that no worker is free right now and that the client secret still works, so it is tried again.
 * `signal` stops further attempts. It does not cut off a request on its way: the call it may open has to be hung up.
 */
export async function postOffer(opts: {
  apiBase: string; clientSecret: string; sdp: string; fetchImpl: typeof fetch; signal?: AbortSignal;
}): Promise<{ answerSdp: string; callUrl: string | null }> {
  const send = () => {
    opts.signal?.throwIfAborted();
    return opts.fetchImpl(`${opts.apiBase}/realtime/calls`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${opts.clientSecret}`, 'Content-Type': 'application/sdp' },
      body: opts.sdp,
      signal: AbortSignal.timeout(15_000),
    });
  };
  let res = await send();
  for (const waitMs of RETRY_WAITS_MS) {
    if (res.status !== 503) break;
    await pause(retryWaitMs(res, waitMs), opts.signal);
    res = await send();
  }
  if (res.status !== 201) throw await toSignSpeakError(res);
  const location = res.headers.get('Location');
  const origin = new URL(opts.apiBase).origin;
  let callUrl: string | null = null;
  if (location) {
    const resolved = new URL(location, origin);
    callUrl = resolved.origin === origin ? resolved.toString() : null;
  }
  return { answerSdp: await res.text(), callUrl };
}

export async function connectRealtime(opts: {
  stream: MediaStream;
  clientSecret: string;
  iceServers: RTCIceServer[];
  onEvent: (e: RealtimeEvent) => void;
  onRaw?: (raw: unknown) => void;
  apiBase?: string;
  fetchImpl?: typeof fetch;
  /** Stops opening the call. A handle that already exists is ended with hangup(). */
  signal?: AbortSignal;
}): Promise<RealtimeHandle> {
  const fetchImpl = opts.fetchImpl ?? fetch.bind(globalThis);
  const apiBase = opts.apiBase ?? SIGN_SPEAK_API_BASE;
  const videoTrack = opts.stream.getVideoTracks()[0];
  if (!videoTrack) throw new Error('No camera video track');

  const pc = new RTCPeerConnection({ iceServers: withTlsRelay(opts.iceServers) });
  const channel = pc.createDataChannel('sign-speak-events');
  let admitted = false;
  channel.onmessage = (msg) => {
    let raw: unknown;
    try { raw = JSON.parse(String(msg.data)); } catch { return; }
    opts.onRaw?.(raw);
    const event = parseServerEvent(raw);
    if (event?.type === 'admitted') admitted = true;
    if (event) opts.onEvent(event);
  };

  // Server reads the first m-section as audio, the second as video. No microphone is used.
  pc.addTransceiver('audio');
  pc.addTransceiver(videoTrack, {
    direction: 'sendonly', streams: [opts.stream], sendEncodings: [{ maxBitrate: LIVE_VIDEO.maxBitrate }],
  });

  let closed = false;
  let lostEmitted = false;
  const emitLost = () => {
    if (closed || lostEmitted) return;
    lostEmitted = true;
    opts.onEvent(admitted
      ? { type: 'error', code: 'connection_failed', message: 'The live connection was lost.', fatal: true }
      : { type: 'error', code: 'connect_failed', message: 'Could not connect to live translation.', fatal: true });
  };
  pc.addEventListener('connectionstatechange', () => {
    if (pc.connectionState === 'failed') emitLost();
  });
  channel.addEventListener('close', emitLost);

  let callUrl: string | null = null;
  /** Best effort: closing the peer connection ends the call too, only later. `keepalive` lets the request outlive a closed tab. */
  const endCall = () => {
    if (!callUrl) return;
    fetchImpl(callUrl, {
      method: 'DELETE', keepalive: true, headers: { Authorization: `Bearer ${opts.clientSecret}` }, signal: AbortSignal.timeout(5000),
    }).catch(() => {});
  };
  try {
    await pc.setLocalDescription(await pc.createOffer());
    await waitForIceGathering(pc, ICE_GATHER_TIMEOUT_MS);
    const answer = await postOffer({ apiBase, clientSecret: opts.clientSecret, sdp: pc.localDescription!.sdp, fetchImpl, signal: opts.signal });
    callUrl = answer.callUrl;
    await pc.setRemoteDescription({ type: 'answer', sdp: withStartBitrate(answer.answerSdp, LIVE_VIDEO.startKbps) });
  } catch (e) {
    closed = true;
    pc.close();
    endCall();
    throw e;
  }

  let hangupPromise: Promise<void> | null = null;
  return {
    get callUrl() { return callUrl; },
    send(event) {
      if (channel.readyState !== 'open') return null;
      const eventId = `evt_${crypto.randomUUID()}`;
      try {
        channel.send(JSON.stringify({ ...event, event_id: eventId }));
      } catch {
        return null;
      }
      return eventId;
    },
    hangup() {
      if (!hangupPromise) {
        closed = true;
        hangupPromise = (async () => {
          channel.close();
          pc.close();
          endCall();
        })();
      }
      return hangupPromise;
    },
  };
}
