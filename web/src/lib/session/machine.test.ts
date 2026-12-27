import { describe, expect, it } from 'vitest';
import { INITIAL_SESSION, sessionReducer as r, type SessionAction, type SessionState } from './machine';

const run = (actions: SessionAction[], from: SessionState = INITIAL_SESSION) => actions.reduce(r, from);
/** Every state between pressing Start and being told to sign. */
const STARTING: SessionState[] = [{ kind: 'requesting' }, { kind: 'connecting' }, { kind: 'waiting', position: 2 }];

describe('sessionReducer', () => {
  it('walks the happy path', () => {
    expect(run([{ type: 'start' }])).toEqual({ kind: 'requesting' });
    expect(run([{ type: 'start' }, { type: 'minted' }])).toEqual({ kind: 'connecting' });
    expect(run([{ type: 'start' }, { type: 'minted' }, { type: 'admitted' }])).toEqual({ kind: 'ready' });
    const signing = run([{ type: 'start' }, { type: 'minted' }, { type: 'admitted' }, { type: 'activity', state: 'signing' }]);
    expect(signing).toEqual({ kind: 'signing' });
    expect(r(signing, { type: 'activity', state: 'idle' })).toEqual({ kind: 'ready' });
    expect(run([{ type: 'stop' }, { type: 'flushed' }], signing)).toEqual({ kind: 'done' });
  });
  it('tracks queue position while waiting', () => {
    const w = run([{ type: 'start' }, { type: 'minted' }, { type: 'waiting', position: 3 }, { type: 'waiting', position: 1 }]);
    expect(w).toEqual({ kind: 'waiting', position: 1 });
    expect(r(w, { type: 'admitted' })).toEqual({ kind: 'ready' });
  });
  it('stop while waiting goes to finalizing, then done (Review Focus 1)', () => {
    expect(run([{ type: 'stop' }, { type: 'flushed' }], { kind: 'waiting', position: 2 })).toEqual({ kind: 'done' });
  });
  it('fatal error while signing fails with the message (Review Focus 2)', () => {
    expect(r({ kind: 'signing' }, { type: 'error', code: 'connection_failed', message: 'Lost.', fatal: true }))
      .toEqual({ kind: 'failed', code: 'connection_failed', message: 'The live connection was lost.', storyStarted: true });
  });
  it('fatal errors show plain copy, never the server text', () => {
    const cases: Array<[string, string]> = [
      ['quota_exceeded', 'Translation is off right now.'],
      ['insufficient_credits', 'Translation is off right now.'],
      ['credits_exhausted', 'Translation is off right now.'],
      ['session_expired', 'The live session reached its time limit.'],
      ['waiting_timeout', 'Waited too long for a free live slot.'],
      ['connection_failed', 'The live connection was lost.'],
      ['something_new', 'Live translation stopped unexpectedly.'],
    ];
    for (const [code, message] of cases) {
      const out = r({ kind: 'signing' }, { type: 'error', code, message: 'raw server text', fatal: true });
      expect(out).toEqual({ kind: 'failed', code, message, storyStarted: true });
      expect(JSON.stringify(out)).not.toContain('raw server text');
    }
  });
  it('failures before live translation starts keep their plain, specific copy', () => {
    const cases: Array<[string, string]> = [
      ['busy', 'Live translation is busy. Try again later.'],
      ['rate_limited', 'Too many live sessions from this network. Try again later.'],
      ['mint_timeout', 'Live translation took too long to answer.'],
      ['live_disabled', 'Live translation is turned off right now.'],
      ['translation_off', 'Translation is off right now.'],
      ['credits_exhausted', 'Translation is off right now.'],
      ['mint_failed', 'Could not start live translation.'],
      ['network', 'Could not reach the server.'],
      ['connect_failed', 'Could not connect to live translation.'],
      ['forbidden_origin', 'Could not start live translation.'],
      ['consent_required', 'Please accept the terms first.'],
      ['waiting_timeout', 'Waited too long for a free live slot.'],
      // Never "stopped unexpectedly" about something that never started.
      ['something_new', 'Could not connect to live translation.'],
    ];
    for (const [code, message] of cases) {
      for (const from of STARTING) {
        const out = r(from, { type: 'error', code, message: 'raw server text', fatal: true });
        expect(out).toEqual({ kind: 'failed', code, message, storyStarted: false });
      }
    }
  });
  it('remembers whether the story had started when live translation failed', () => {
    for (const from of STARTING) {
      expect(r(from, { type: 'ended', reason: 'waiting_timeout' })).toMatchObject({ kind: 'failed', storyStarted: false });
    }
    for (const from of [{ kind: 'ready' }, { kind: 'signing' }] as const) {
      expect(r(from, { type: 'ended', reason: 'worker_error' })).toMatchObject({ kind: 'failed', storyStarted: true });
      expect(r(from, { type: 'error', code: 'connection_failed', message: '', fatal: true })).toMatchObject({ kind: 'failed', storyStarted: true });
    }
  });
  it('ignores non-fatal errors', () => {
    const s: SessionState = { kind: 'ready' };
    expect(r(s, { type: 'error', code: 'x', message: 'y', fatal: false })).toBe(s);
  });
  it('server ending an active session fails it with a readable message', () => {
    expect(r({ kind: 'signing' }, { type: 'ended', reason: 'quota_exceeded' }))
      .toEqual({ kind: 'failed', code: 'quota_exceeded', message: 'Translation is off right now.', storyStarted: true });
  });
  it('ended during finalizing waits for flushed', () => {
    const s: SessionState = { kind: 'finalizing' };
    expect(r(s, { type: 'ended', reason: 'hung_up' })).toBe(s);
  });
  it('start ignored when not idle (Review Focus 5)', () => {
    const s: SessionState = { kind: 'requesting' };
    expect(r(s, { type: 'start' })).toBe(s);
    const d: SessionState = { kind: 'done' };
    expect(r(d, { type: 'start' })).toBe(d);
  });
  it('stop is ignored when idle or done', () => {
    expect(r(INITIAL_SESSION, { type: 'stop' })).toBe(INITIAL_SESSION);
  });
  it('reset returns to idle from anywhere', () => {
    expect(r({ kind: 'failed', code: 'a', message: 'b', storyStarted: false }, { type: 'reset' })).toEqual({ kind: 'idle' });
  });
});

describe('recording without live translation', () => {
  const failed = (storyStarted: boolean): SessionState => ({ kind: 'failed', code: 'busy', message: 'm', storyStarted });

  it('can be chosen while waiting, and after a failed start', () => {
    for (const from of [...STARTING, failed(false)]) expect(r(from, { type: 'record_only' })).toEqual({ kind: 'recording' });
  });
  it('remembers when no translation will come at all', () => {
    expect(r(failed(false), { type: 'record_only', untranslated: true })).toEqual({ kind: 'recording', untranslated: true });
  });
  it('changes nothing in any other state', () => {
    const others: SessionState[] = [{ kind: 'idle' }, { kind: 'ready' }, { kind: 'signing' }, { kind: 'recording' }, { kind: 'finalizing' }, { kind: 'done' }, failed(true)];
    for (const s of others) expect(r(s, { type: 'record_only' })).toBe(s);
  });
  it('ends with Stop like any other story', () => {
    expect(run([{ type: 'stop' }], { kind: 'recording' })).toEqual({ kind: 'finalizing' });
    expect(run([{ type: 'stop' }, { type: 'flushed' }], { kind: 'recording' })).toEqual({ kind: 'done' });
  });
  it('is not touched by what the abandoned live attempt still reports', () => {
    const s: SessionState = { kind: 'recording' };
    expect(r(s, { type: 'error', code: 'connection_failed', message: '', fatal: true })).toBe(s);
    expect(r(s, { type: 'ended', reason: 'hung_up' })).toBe(s);
    expect(r(s, { type: 'waiting', position: 2 })).toBe(s);
    expect(r(s, { type: 'admitted' })).toBe(s);
    expect(r(s, { type: 'activity', state: 'signing' })).toBe(s);
  });
});
