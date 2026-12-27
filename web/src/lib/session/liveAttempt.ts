import type { RealtimeEvent } from '@/lib/signspeak/events';
import { SignSpeakError } from '@/lib/signspeak/errors';
import { connectRealtime, type RealtimeHandle } from '@/lib/signspeak/realtimeClient';
import { refusalOf } from './machine';
import { LiveSessionError, requestLiveSession } from './requestLiveSession';

export type AttemptEvent = { type: 'minted' } | RealtimeEvent;

/** One try at getting a live slot: mint, WebRTC, wait to be admitted. It knows nothing about the story. */
export type LiveAttempt = {
  /** The service has let this session in, so slr.start may be sent. */
  readonly admitted: boolean;
  /** False when the channel did not take it. */
  send(type: 'slr.start' | 'slr.stop'): boolean;
  /** Ends it for good: nothing more is tried, a call that is or gets opened is hung up, and no later event gets through. */
  end(): Promise<void>;
};

/** Why the call could not be opened, as a code the session has copy for. */
function openErrorCode(e: unknown): string {
  if (e instanceof LiveSessionError) return e.code;
  if (!(e instanceof SignSpeakError)) return 'connect_failed';
  if (e.status === 402 || e.code === 'quota_exceeded') return 'credits_exhausted';
  return e.status === 429 || e.status === 503 ? 'busy' : 'connect_failed';
}

export function openLiveAttempt(
  opts: { stream: MediaStream; onEvent: (e: AttemptEvent) => void },
  deps: { mint?: typeof requestLiveSession; connect?: typeof connectRealtime } = {},
): LiveAttempt {
  const { mint = requestLiveSession, connect = connectRealtime } = deps;
  const ended = new AbortController();
  let rt: RealtimeHandle | null = null;
  let admitted: RealtimeEvent | null = null;
  let batchApart = false;

  const tell = (e: AttemptEvent) => {
    if (ended.signal.aborted) return;
    if (e.type === 'admitted') {
      admitted = e;
      if (!rt) return; // passed on below, once slr.start can be sent
    }
    // The credit for live translation is gone, and only that.
    opts.onEvent(batchApart && e.type === 'error' && refusalOf(e.code) === 'off' ? { ...e, code: 'live_disabled' } : e);
  };

  const open = async () => {
    try {
      const minted = await mint({ signal: ended.signal });
      if (ended.signal.aborted) return;
      batchApart = minted.batchApart === true;
      tell({ type: 'minted' });
      const handle = await connect({
        stream: opts.stream, clientSecret: minted.clientSecret, iceServers: minted.iceServers, onEvent: tell, signal: ended.signal,
      });
      if (ended.signal.aborted) { await handle.hangup(); return; }
      rt = handle;
      if (admitted) tell(admitted);
    } catch (e) {
      tell({ type: 'error', code: openErrorCode(e), message: '', fatal: true });
    }
  };
  void open();

  return {
    get admitted() { return rt !== null && admitted !== null && !ended.signal.aborted; },
    send: (type) => !ended.signal.aborted && !!rt?.send({ type }),
    async end() {
      ended.abort();
      await rt?.hangup();
    },
  };
}
