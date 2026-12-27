import { describe, expect, it, vi } from 'vitest';
import type { RealtimeEvent } from '@/lib/signspeak/events';
import { SignSpeakError } from '@/lib/signspeak/errors';
import type { connectRealtime } from '@/lib/signspeak/realtimeClient';
import { openLiveAttempt, type AttemptEvent } from './liveAttempt';
import { LiveSessionError, type requestLiveSession } from './requestLiveSession';

const stream = {} as MediaStream;
const minted: Awaited<ReturnType<typeof requestLiveSession>> = { clientSecret: 's8k_cs_x', expiresAt: 1, iceServers: [{ urls: 'stun:a.test' }] };
const admitted: RealtimeEvent = { type: 'admitted', callId: 'call_1' };
/** Lets every promise that is already settled run its callbacks. */
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** A mocked service. `mint` and `open` wait until the test lets them go on. */
function service() {
  const gate = <T>() => { let go!: (v: T) => void; let fail!: (e: unknown) => void; const p = new Promise<T>((a, b) => { go = a; fail = b; }); return { p, go, fail }; };
  const mint = gate<typeof minted>();
  const open = gate<void>();
  const send = vi.fn<(e: { type: string }) => string | null>(() => 'evt_1');
  const hangup = vi.fn(async () => {});
  let emit: (e: RealtimeEvent) => void = () => {};
  const connect = vi.fn(async (opts: Parameters<typeof connectRealtime>[0]) => {
    emit = opts.onEvent;
    await open.p;
    return { send, hangup, callUrl: null };
  });
  const events: AttemptEvent[] = [];
  const attempt = openLiveAttempt({ stream, onEvent: (e) => events.push(e) }, { mint: () => mint.p, connect });
  const ready = async () => { mint.go(minted); await flush(); open.go(); await flush(); };
  return { attempt, events, types: () => events.map((e) => e.type), mint, open, connect, send, hangup, ready, emit: (e: RealtimeEvent) => emit(e) };
}

describe('MOCKED: openLiveAttempt', () => {
  it('mints, connects, and passes on what the session says', async () => {
    const s = service();
    await s.ready();
    s.emit({ type: 'waiting', position: 1 });
    s.emit(admitted);
    expect(s.types()).toEqual(['minted', 'waiting', 'admitted']);
    expect(s.connect.mock.calls[0][0]).toMatchObject({ stream, clientSecret: 's8k_cs_x', iceServers: minted.iceServers });
  });

  it('only connects: it never starts the story by itself', async () => {
    const s = service();
    await s.ready();
    expect(s.attempt.admitted).toBe(false);
    s.emit(admitted);
    expect(s.attempt.admitted).toBe(true);
    expect(s.send).not.toHaveBeenCalled();
    expect(s.attempt.send('slr.start')).toBe(true);
    expect(s.send).toHaveBeenCalledWith({ type: 'slr.start' });
  });

  it('says "admitted" only when slr.start can be sent, even if the news comes first', async () => {
    const s = service();
    s.mint.go(minted);
    await flush();
    s.emit(admitted);
    expect(s.types()).toEqual(['minted']);
    expect(s.attempt.admitted).toBe(false);
    expect(s.attempt.send('slr.start')).toBe(false);
    s.open.go();
    await flush();
    expect(s.types()).toEqual(['minted', 'admitted']);
    expect(s.attempt.send('slr.start')).toBe(true);
  });

  it('reports a send that the channel did not take', async () => {
    const s = service();
    await s.ready();
    s.send.mockReturnValue(null);
    expect(s.attempt.send('slr.stop')).toBe(false);
  });

  it('lets no late event through once it has ended, and hangs up once', async () => {
    const s = service();
    await s.ready();
    s.emit({ type: 'waiting', position: 2 });
    await s.attempt.end();
    s.emit(admitted);
    s.emit({ type: 'error', code: 'connection_failed', message: '', fatal: true });
    s.emit({ type: 'ended', reason: 'hung_up' });
    expect(s.types()).toEqual(['minted', 'waiting']);
    expect(s.attempt.admitted).toBe(false);
    expect(s.hangup).toHaveBeenCalledTimes(1);
  });

  it('opens no call when it ends during the mint', async () => {
    const s = service();
    void s.attempt.end();
    s.mint.go(minted);
    await flush();
    expect(s.connect).not.toHaveBeenCalled();
    expect(s.types()).toEqual([]);
  });

  it('hangs up a call that opens after it has ended, and tells the client to stop trying', async () => {
    const s = service();
    s.mint.go(minted);
    await flush();
    void s.attempt.end();
    expect(s.connect.mock.calls[0][0].signal?.aborted).toBe(true);
    s.open.go();
    await flush();
    expect(s.hangup).toHaveBeenCalledTimes(1);
    expect(s.types()).toEqual(['minted']);
  });

  it('is silent when it fails after it has ended', async () => {
    const s = service();
    void s.attempt.end();
    s.mint.fail(new LiveSessionError('network', 'x', null));
    await flush();
    expect(s.types()).toEqual([]);
  });

  it('says that only live is off when the credit is gone after the start, and whole videos are paid from another key', async () => {
    const refused = service();
    refused.mint.go({ ...minted, batchApart: true });
    await flush();
    refused.open.fail(new SignSpeakError(402, 'insufficient_credits', 'raw'));
    await flush();
    expect(refused.events.at(-1)).toMatchObject({ type: 'error', code: 'live_disabled', fatal: true });

    const inLine = service();
    inLine.mint.go({ ...minted, batchApart: true });
    await flush();
    inLine.open.go();
    await flush();
    inLine.emit({ type: 'error', code: 'quota_exceeded', message: 'raw', fatal: true });
    expect(inLine.events.at(-1)).toMatchObject({ code: 'live_disabled' });

    const oneKey = service();
    await oneKey.ready();
    oneKey.emit({ type: 'error', code: 'quota_exceeded', message: 'raw', fatal: true });
    expect(oneKey.events.at(-1)).toMatchObject({ code: 'quota_exceeded' });
  });

  it.each([
    ['our server refuses', new LiveSessionError('rate_limited', 'x', 429), 'rate_limited'],
    ['no worker is free', new SignSpeakError(503, 'overloaded', 'raw'), 'busy'],
    ['the waiting room is full', new SignSpeakError(429, 'too_many_waiting', 'raw'), 'busy'],
    ['the credit is used up', new SignSpeakError(402, 'insufficient_credits', 'raw'), 'credits_exhausted'],
    ['the quota is used up', new SignSpeakError(429, 'quota_exceeded', 'raw'), 'credits_exhausted'],
    ['the service refuses for another reason', new SignSpeakError(401, 'invalid_client_secret', 'raw'), 'connect_failed'],
    ['the browser cannot connect', new TypeError('Failed to fetch'), 'connect_failed'],
  ])('one fatal error with a code that has copy when %s', async (_why, thrown, code) => {
    const s = service();
    s.mint.fail(thrown);
    await flush();
    expect(s.events).toEqual([{ type: 'error', code, message: '', fatal: true }]);
  });
});
