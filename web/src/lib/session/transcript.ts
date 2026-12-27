import type { Segment } from '@/lib/book/types';
import { LIVE_TEXT_MS } from '@/lib/config';
import type { TranscriptEvent } from '@/lib/signspeak/events';

export type TranscriptState = {
  itemId: string | null; segments: Segment[]; done: boolean; confidence: number | null; ignoredEvents: number;
  /** The provisional text is no longer trusted, so what is here stays as it is until the final text comes. */
  frozen: boolean;
};

export const EMPTY_TRANSCRIPT: TranscriptState = { itemId: null, segments: [], done: false, confidence: null, ignoredEvents: 0, frozen: false };

/** One story = one slr.start..slr.stop span = one item. Every event carries the whole text so far: replace, never append. */
export function applyTranscript(state: TranscriptState, e: TranscriptEvent, sinceStartMs: number): TranscriptState {
  if (!e.final && state.itemId !== null && e.itemId !== state.itemId) return { ...state, ignoredEvents: state.ignoredEvents + 1 };
  if (state.done) return state;
  if (!e.final && sinceStartMs > LIVE_TEXT_MS) return { ...state, frozen: true };
  return {
    itemId: e.itemId, segments: e.segments, done: e.final, confidence: e.final ? e.confidence : null,
    ignoredEvents: state.ignoredEvents, frozen: false,
  };
}
