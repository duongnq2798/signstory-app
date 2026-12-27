export type SessionState =
  | { kind: 'idle' }
  | { kind: 'requesting' }
  | { kind: 'connecting' }
  | { kind: 'waiting'; position: number | null }
  | { kind: 'ready' }
  | { kind: 'signing' }
  /** The story is being recorded without live translation. `untranslated`: none comes later either. */
  | { kind: 'recording'; untranslated?: true }
  | { kind: 'finalizing' }
  | { kind: 'done' }
  | { kind: 'failed'; code: string; message: string; storyStarted: boolean };

export type SessionAction =
  | { type: 'start' }
  | { type: 'minted' }
  | { type: 'waiting'; position: number | null }
  | { type: 'admitted' }
  | { type: 'activity'; state: 'signing' | 'idle' }
  | { type: 'record_only'; untranslated?: true }
  | { type: 'stop' }
  | { type: 'flushed' }
  | { type: 'ended'; reason: string }
  | { type: 'error'; code: string; message: string; fatal: boolean }
  | { type: 'reset' };

export const INITIAL_SESSION: SessionState = { kind: 'idle' };

type Kinds = ReadonlySet<SessionState['kind']>;
/** Start was pressed, but the story has not started: recognition is not running yet. */
const STARTING: Kinds = new Set(['requesting', 'connecting', 'waiting']);
/** The story is running with live translation. */
const LIVE: Kinds = new Set(['ready', 'signing']);

const OFF_COPY = 'Translation is off right now.';
// Plain copy only: server-provided message text is never shown to the student.
const FAILURE_COPY: Record<string, string> = {
  quota_exceeded: OFF_COPY,
  insufficient_credits: OFF_COPY,
  credits_exhausted: OFF_COPY,
  translation_off: OFF_COPY,
  session_expired: 'The live session reached its time limit.',
  expired: 'The live session reached its time limit.',
  waiting_timeout: 'Waited too long for a free live slot.',
  connection_failed: 'The live connection was lost.',
  // Failures before live translation starts: the same plain copy the session route sends.
  busy: 'Live translation is busy. Try again later.',
  rate_limited: 'Too many live sessions from this network. Try again later.',
  mint_timeout: 'Live translation took too long to answer.',
  live_disabled: 'Live translation is turned off right now.',
  mint_failed: 'Could not start live translation.',
  forbidden_origin: 'Could not start live translation.',
  consent_required: 'Please accept the terms first.',
  network: 'Could not reach the server.',
  connect_failed: 'Could not connect to live translation.',
};

/** What a refused start leaves open. `retry`: everything. `liveOnly`: the video can still be translated later. `off`: no translation at all. */
export type Refusal = 'retry' | 'liveOnly' | 'off';
export function refusalOf(code: string): Refusal {
  if (FAILURE_COPY[code] === OFF_COPY) return 'off';
  return code === 'live_disabled' ? 'liveOnly' : 'retry';
}

const FALLBACK_COPY = 'Live translation stopped unexpectedly.';

/** Only a live attempt can fail. A story recorded without live translation is not touched by it. */
function fail(state: SessionState, code: string): SessionState {
  const storyStarted = LIVE.has(state.kind);
  if (!storyStarted && !STARTING.has(state.kind)) return state;
  const message = FAILURE_COPY[code] ?? (storyStarted ? FALLBACK_COPY : FAILURE_COPY.connect_failed);
  return { kind: 'failed', code, message, storyStarted };
}

export function sessionReducer(state: SessionState, action: SessionAction): SessionState {
  switch (action.type) {
    case 'reset':
      return INITIAL_SESSION;
    case 'start':
      return state.kind === 'idle' ? { kind: 'requesting' } : state;
    case 'minted':
      return state.kind === 'requesting' ? { kind: 'connecting' } : state;
    case 'waiting':
      return state.kind === 'connecting' || state.kind === 'waiting' ? { kind: 'waiting', position: action.position } : state;
    case 'admitted':
      return state.kind === 'connecting' || state.kind === 'waiting' ? { kind: 'ready' } : state;
    case 'activity':
      if (state.kind === 'ready' && action.state === 'signing') return { kind: 'signing' };
      if (state.kind === 'signing' && action.state === 'idle') return { kind: 'ready' };
      return state;
    case 'record_only':
      if (!STARTING.has(state.kind) && !(state.kind === 'failed' && !state.storyStarted)) return state;
      return action.untranslated ? { kind: 'recording', untranslated: true } : { kind: 'recording' };
    case 'stop':
      return STARTING.has(state.kind) || LIVE.has(state.kind) || state.kind === 'recording' ? { kind: 'finalizing' } : state;
    // 'finalizing' is left only via 'flushed'. The caller (useSignSession.stop) must always dispatch it after a bounded wait, even on errors.
    case 'flushed':
      return state.kind === 'finalizing' ? { kind: 'done' } : state;
    case 'ended':
      return fail(state, action.reason);
    case 'error':
      return action.fatal ? fail(state, action.code) : state;
  }
}
