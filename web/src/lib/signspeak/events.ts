import type { Segment, SegmentStatus } from '@/lib/book/types';

export type TranscriptEvent = {
  type: 'transcript'; final: boolean; itemId: string; text: string; segments: Segment[]; confidence: number | null;
};

export type RealtimeEvent =
  | { type: 'created' }
  | { type: 'waiting'; position: number | null }
  | { type: 'admitted'; callId: string | null }
  | { type: 'slrStarted' }
  | { type: 'activity'; state: 'signing' | 'idle' }
  | TranscriptEvent
  | { type: 'ended'; reason: string }
  | { type: 'error'; code: string; message: string; fatal: boolean };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const STATUSES: readonly string[] = ['tentative', 'finalizing', 'final'];

export function toSegment(raw: unknown, fallback: SegmentStatus): Segment | null {
  if (!isObj(raw)) return null;
  const { id, start, end, text, status } = raw;
  if (typeof id !== 'string' || typeof start !== 'number' || typeof end !== 'number' || typeof text !== 'string') return null;
  return {
    id,
    startMs: Math.round(start * 1000),
    endMs: Math.round(end * 1000),
    text,
    status: typeof status === 'string' && STATUSES.includes(status) ? (status as SegmentStatus) : fallback,
  };
}

export function parseServerEvent(raw: unknown): RealtimeEvent | null {
  if (!isObj(raw) || typeof raw.type !== 'string') return null;
  switch (raw.type) {
    case 'session.created':
      return { type: 'created' };
    case 'session.waiting':
      return { type: 'waiting', position: typeof raw.queue_position === 'number' ? raw.queue_position : null };
    case 'session.admitted': {
      const session = isObj(raw.session) ? raw.session : {};
      return { type: 'admitted', callId: typeof session.id === 'string' ? session.id : null };
    }
    case 'slr.started':
      return { type: 'slrStarted' };
    case 'sign_activity_detection.activity':
    case 'hotsign.activity': {
      const state = raw.state;
      return state === 'signing' || state === 'idle' ? { type: 'activity', state } : null;
    }
    case 'slr.transcript.delta':
    case 'slr.transcript.done': {
      if (typeof raw.item_id !== 'string') return null;
      const final = raw.type === 'slr.transcript.done';
      const list = Array.isArray(raw.segments) ? raw.segments : [];
      const parsed = list
        .map((x) => toSegment(x, final ? 'final' : 'tentative'))
        .filter((x): x is Segment => x !== null);
      return {
        type: 'transcript',
        final,
        itemId: raw.item_id,
        text: typeof raw.text === 'string' ? raw.text : '',
        // Contract: every segment in `done` is final.
        segments: final ? parsed.map((x) => ({ ...x, status: 'final' as const })) : parsed,
        confidence: final && typeof raw.confidence === 'number' ? raw.confidence : null,
      };
    }
    case 'session.ended':
      return { type: 'ended', reason: typeof raw.reason === 'string' ? raw.reason : 'unknown' };
    case 'error': {
      const e = isObj(raw.error) ? raw.error : {};
      return {
        type: 'error',
        code: typeof e.code === 'string' ? e.code : 'unknown',
        message: typeof e.message === 'string' ? e.message : 'Unknown error',
        fatal: raw.fatal === true,
      };
    }
    default:
      return null;
  }
}
