import { describe, expect, it } from 'vitest';
import { BUSY_AFTER_MS } from '@/lib/config';
import { captionsComing, CONTROL_LABEL, isAtRisk, storyControls, type Control } from './controls';
import type { SessionState } from './machine';

const failed = (storyStarted: boolean): SessionState => ({ kind: 'failed', code: 'busy', message: 'm', storyStarted });
const STARTING: SessionState[] = [{ kind: 'requesting' }, { kind: 'connecting' }, { kind: 'waiting', position: 1 }];
const RUNNING: SessionState[] = [{ kind: 'ready' }, { kind: 'signing' }, { kind: 'recording' }];
const ALL: SessionState[] = [{ kind: 'idle' }, ...STARTING, ...RUNNING, { kind: 'finalizing' }, { kind: 'done' }, failed(false), failed(true)];

const controls = (state: SessionState, over: { waitedMs?: number; hasCamera?: boolean; saving?: boolean } = {}) =>
  storyControls({ state, waitedMs: 0, hasCamera: true, saving: false, ...over });

describe('storyControls', () => {
  it('offers Start only when there is a camera', () => {
    expect(controls({ kind: 'idle' })).toEqual(['start']);
    expect(controls({ kind: 'idle' }, { hasCamera: false })).toEqual([]);
  });
  it('offers Cancel while live translation gets ready, and recording without it from 10 seconds on', () => {
    for (const s of STARTING) {
      expect(controls(s)).toEqual(['cancel']);
      expect(controls(s, { waitedMs: BUSY_AFTER_MS - 1 })).toEqual(['cancel']);
      expect(controls(s, { waitedMs: BUSY_AFTER_MS })).toEqual(['recordOnly', 'cancel']);
      expect(controls(s, { waitedMs: 60_000 })).toEqual(['recordOnly', 'cancel']);
    }
  });
  it('offers only Stop while the story runs, however long the wait was', () => {
    for (const s of RUNNING) expect(controls(s, { waitedMs: 60_000 })).toEqual(['stop']);
  });
  it('after a failed start offers another try and recording without live translation, never an empty book', () => {
    expect(controls(failed(false))).toEqual(['retryLive', 'recordOnly']);
  });
  it('after a refusal offers only what can still work: no second try while live is off, and no translation later while all of it is off', () => {
    const refused = (code: string) => controls({ kind: 'failed', code, message: 'm', storyStarted: false });
    for (const code of ['busy', 'rate_limited', 'connect_failed', 'waiting_timeout', 'network']) expect(refused(code)).toEqual(['retryLive', 'recordOnly']);
    expect(refused('live_disabled')).toEqual(['recordOnly']);
    for (const code of ['translation_off', 'credits_exhausted', 'quota_exceeded']) expect(refused(code)).toEqual(['recordForYourself']);
  });
  it('after live translation stops in the middle, offers to save the story', () => {
    expect(controls(failed(true))).toEqual(['saveSoFar']);
  });
  it('offers nothing while the story is finished or being saved', () => {
    expect(controls({ kind: 'finalizing' })).toEqual([]);
    expect(controls({ kind: 'done' })).toEqual([]);
    for (const s of ALL) expect(controls(s, { saving: true })).toEqual([]);
  });
  it('has a plain label for every control', () => {
    const labels: Record<Control, string> = {
      start: 'Start',
      cancel: 'Cancel',
      recordOnly: 'Sign now, translate after I stop',
      recordForYourself: 'Record and write the pages yourself',
      retryLive: 'Try again',
      stop: 'Stop and make my book',
      saveSoFar: 'Save what I have',
    };
    expect(CONTROL_LABEL).toEqual(labels);
  });
});

describe('isAtRisk', () => {
  const calm = { saving: false, pendingSave: false, saved: false };

  it('is true from the start of the story until the book is saved', () => {
    for (const state of [...RUNNING, failed(true), { kind: 'finalizing' } as const]) expect(isAtRisk({ ...calm, state })).toBe(true);
    expect(isAtRisk({ ...calm, state: { kind: 'done' }, saving: true })).toBe(true);
    expect(isAtRisk({ ...calm, state: failed(true), saving: true })).toBe(true);
  });
  it('stays true while a failed save can still be tried again', () => {
    expect(isAtRisk({ ...calm, state: { kind: 'done' }, pendingSave: true })).toBe(true);
    expect(isAtRisk({ ...calm, state: failed(true), pendingSave: true })).toBe(true);
  });
  it('is false when idle and while only waiting for a slot', () => {
    for (const state of [{ kind: 'idle' } as const, ...STARTING, failed(false)]) expect(isAtRisk({ ...calm, state })).toBe(false);
  });
  it('is false once saved, even though the saving flag stays on until the page changes', () => {
    expect(isAtRisk({ state: { kind: 'done' }, saving: true, pendingSave: false, saved: true })).toBe(false);
    expect(isAtRisk({ state: failed(true), saving: true, pendingSave: false, saved: true })).toBe(false);
  });
  it('is false after the recorder failed, because nothing is left to lose', () => {
    expect(isAtRisk({ ...calm, state: { kind: 'done' } })).toBe(false);
    // Live translation had stopped first: the state alone cannot tell this from a story that is still recording.
    expect(isAtRisk({ ...calm, state: failed(true), recordingFailed: true })).toBe(false);
  });
});

describe('captionsComing', () => {
  it('is false when no live English will arrive any more', () => {
    for (const s of [{ kind: 'recording' }, { kind: 'finalizing' }, { kind: 'done' }] as const) expect(captionsComing(s)).toBe(false);
    expect(captionsComing(failed(false))).toBe(false);
    expect(captionsComing(failed(true))).toBe(false);
  });
  it('is true before and during a live story', () => {
    for (const s of [{ kind: 'idle' } as const, ...STARTING, { kind: 'ready' } as const, { kind: 'signing' } as const]) expect(captionsComing(s)).toBe(true);
  });
});
