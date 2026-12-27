import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { connectRealtime, postOffer, waitForIceGathering, withTlsRelay } from './realtimeClient';
import { SignSpeakError } from './errors';

describe('MOCKED: postOffer', () => {
  it('posts the SDP with the client secret and resolves a relative Location', async () => {
    const f = vi.fn<typeof fetch>(async () => new Response('v=0 answer', { status: 201, headers: { Location: '/v1/realtime/calls/call_1' } }));
    const out = await postOffer({ apiBase: 'https://api.sign-speak.com/v1', clientSecret: 's8k_cs_x', sdp: 'v=0 offer', fetchImpl: f });
    expect(out).toEqual({ answerSdp: 'v=0 answer', callUrl: 'https://api.sign-speak.com/v1/realtime/calls/call_1' });
    const [url, init] = f.mock.calls[0];
    expect(url).toBe('https://api.sign-speak.com/v1/realtime/calls');
    expect(init?.method).toBe('POST');
    expect(init?.headers).toEqual({ Authorization: 'Bearer s8k_cs_x', 'Content-Type': 'application/sdp' });
    expect(init?.body).toBe('v=0 offer');
  });
  it('returns callUrl null when Location is not readable', async () => {
    const f = vi.fn<typeof fetch>(async () => new Response('v=0 answer', { status: 201 }));
    expect((await postOffer({ apiBase: 'https://a/v1', clientSecret: 'c', sdp: 's', fetchImpl: f })).callUrl).toBeNull();
  });
  it('throws SignSpeakError when the call is not created', async () => {
    const f = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ error: { code: 'invalid_client_secret', message: 'bad' } }), { status: 401 }));
    const err = await postOffer({ apiBase: 'https://a/v1', clientSecret: 'c', sdp: 's', fetchImpl: f }).catch((e) => e);
    expect(err).toBeInstanceOf(SignSpeakError);
    expect(err).toMatchObject({ status: 401, code: 'invalid_client_secret' });
  });
});

describe('MOCKED: postOffer when no worker is free (503)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const answer = (status: number, retryAfter?: string) =>
    new Response(status === 201 ? 'v=0 answer' : JSON.stringify({ error: { code: 'overloaded', message: 'x' } }),
      { status, headers: retryAfter === undefined ? {} : { 'Retry-After': retryAfter } });
  const answering = (...responses: Response[]) => {
    const f = vi.fn<typeof fetch>();
    for (const res of responses) f.mockResolvedValueOnce(res);
    return f;
  };
  const post = (fetchImpl: typeof fetch, signal?: AbortSignal) =>
    postOffer({ apiBase: 'https://a.test/v1', clientSecret: 'c', sdp: 's', fetchImpl, signal }).catch((e) => e);

  it('sends the same offer again after 1 s and uses the second answer', async () => {
    const f = answering(answer(503), answer(201));
    const p = post(f);
    await vi.advanceTimersByTimeAsync(999);
    expect(f).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(await p).toEqual({ answerSdp: 'v=0 answer', callUrl: null });
    expect(f).toHaveBeenCalledTimes(2);
    expect(f.mock.calls[1][1]?.body).toBe('s');
    expect(f.mock.calls[1][1]?.headers).toEqual({ Authorization: 'Bearer c', 'Content-Type': 'application/sdp' });
  });
  it('waits 1 s, then 2 s, and gives up after exactly 3 attempts', async () => {
    const f = answering(answer(503), answer(503), answer(503));
    const p = post(f);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(f).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1_999);
    expect(f).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    const err = await p;
    expect(err).toBeInstanceOf(SignSpeakError);
    expect(err).toMatchObject({ status: 503, code: 'overloaded' });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(f).toHaveBeenCalledTimes(3);
  });
  it.each([400, 401, 429, 500, 502])('does not retry a %i', async (status) => {
    const f = answering(answer(status, '1'), answer(201));
    const err = await post(f);
    expect(err).toMatchObject({ status });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(f).toHaveBeenCalledTimes(1);
  });
  it.each([['3', 3_000], ['0', 0], ['5', 5_000]])('waits Retry-After: %s', async (header, ms) => {
    const f = answering(answer(503, header), answer(201));
    const p = post(f);
    if (ms > 0) {
      await vi.advanceTimersByTimeAsync(ms - 1);
      expect(f).toHaveBeenCalledTimes(1);
    }
    await vi.advanceTimersByTimeAsync(1);
    expect(await p).toMatchObject({ answerSdp: 'v=0 answer' });
  });
  it.each(['60', '-1', '', 'soon', '3 minutes', 'Wed, 30 Dec 2026 07:28:00 GMT'])('waits the default for Retry-After: "%s"', async (header) => {
    const f = answering(answer(503, header), answer(201));
    const p = post(f);
    await vi.advanceTimersByTimeAsync(999);
    expect(f).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(await p).toMatchObject({ answerSdp: 'v=0 answer' });
  });
  it('stops at once when it is aborted between attempts', async () => {
    const ac = new AbortController();
    const f = answering(answer(503), answer(201));
    const p = post(f, ac.signal);
    await vi.advanceTimersByTimeAsync(400);
    ac.abort();
    expect(await p).toMatchObject({ name: 'AbortError' });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(f).toHaveBeenCalledTimes(1);
  });
  it('stops at once when the abort came while the refused request was on its way', async () => {
    const ac = new AbortController();
    const f = vi.fn<typeof fetch>(async () => { ac.abort(); return answer(503); });
    const p = post(f, ac.signal);
    await vi.advanceTimersByTimeAsync(0);
    expect(await Promise.race([p, Promise.resolve('still waiting')])).toMatchObject({ name: 'AbortError' });
    expect(f).toHaveBeenCalledTimes(1);
  });
  it('does not cut off a request on its way, because the call it opens has to be hung up', async () => {
    const ac = new AbortController();
    const f = vi.fn<typeof fetch>(async (_url, init) => {
      ac.abort();
      expect(init?.signal?.aborted).toBe(false);
      return new Response('v=0 answer', { status: 201, headers: { Location: '/v1/realtime/calls/call_1' } });
    });
    expect(await post(f, ac.signal)).toMatchObject({ callUrl: 'https://a.test/v1/realtime/calls/call_1' });
  });
  it('never sends an offer that was given up before it was sent', async () => {
    const f = answering(answer(201));
    expect(await post(f, AbortSignal.abort())).toMatchObject({ name: 'AbortError' });
    expect(f).not.toHaveBeenCalled();
  });
});

describe('withTlsRelay', () => {
  const TLS = 'turns:turn.cloudflare.com:443?transport=tcp';
  const UDP = 'turn:turn.cloudflare.com:3478?transport=udp';
  const TCP = 'turn:turn.cloudflare.com:3478?transport=tcp';
  const login = { username: 'u', credential: 'c' };

  it('adds the TLS relay once to a Cloudflare TURN server and keeps its credentials', () => {
    expect(withTlsRelay([{ urls: [UDP, TCP], ...login }])).toEqual([{ urls: [UDP, TCP, TLS], ...login }]);
    expect(withTlsRelay([{ urls: UDP, ...login }])).toEqual([{ urls: [UDP, TLS], ...login }]);
  });
  it('adds nothing when TLS on port 443 is already there, so it can run twice', () => {
    const full = [{ urls: [UDP, TLS], ...login }];
    expect(withTlsRelay(full)).toEqual(full);
    const once = withTlsRelay([{ urls: [UDP], ...login }]);
    expect(withTlsRelay(once)).toEqual(once);
    expect(withTlsRelay([{ urls: [UDP, 'turns:turn.cloudflare.com:443'], ...login }])[0].urls).toHaveLength(2);
  });
  it('does not take TLS on another port for it', () => {
    const other = 'turns:turn.cloudflare.com:5349?transport=tcp';
    expect(withTlsRelay([{ urls: [UDP, other], ...login }])[0].urls).toEqual([UDP, other, TLS]);
  });
  it('leaves every other server as it is', () => {
    const others: RTCIceServer[] = [
      { urls: ['stun:stun.cloudflare.com:3478'] },
      { urls: 'stun:turn.cloudflare.com:3478', ...login },
      { urls: [UDP] },
      { urls: [UDP], username: 'u' },
      { urls: [UDP], credential: 'c' },
      { urls: ['turn:turn.example.com:3478'], ...login },
      { urls: ['turn:turn.cloudflare.com.example.com:3478'], ...login },
    ];
    expect(withTlsRelay(others)).toEqual(others);
    expect(withTlsRelay([])).toEqual([]);
  });
  it('does not change its input', () => {
    const input: RTCIceServer[] = [{ urls: [UDP], ...login }, { urls: 'stun:stun.cloudflare.com:3478' }];
    const before = structuredClone(input);
    withTlsRelay(input);
    expect(input).toEqual(before);
  });
});

class FakePc extends EventTarget { iceGatheringState: RTCIceGatheringState = 'gathering'; }
const asPc = (p: FakePc) => p as unknown as RTCPeerConnection;

describe('MOCKED: waitForIceGathering', () => {
  afterEach(() => vi.useRealTimers());
  it('resolves immediately when already complete', async () => {
    const pc = new FakePc(); pc.iceGatheringState = 'complete';
    await expect(waitForIceGathering(asPc(pc), 5000)).resolves.toBeUndefined();
  });
  it('resolves when gathering completes', async () => {
    const pc = new FakePc();
    const p = waitForIceGathering(asPc(pc), 5000);
    pc.iceGatheringState = 'complete';
    pc.dispatchEvent(new Event('icegatheringstatechange'));
    await expect(p).resolves.toBeUndefined();
  });
  it('resolves after the timeout even if gathering is not complete', async () => {
    vi.useFakeTimers();
    const p = waitForIceGathering(asPc(new FakePc()), 3000);
    vi.advanceTimersByTime(3000);
    await expect(p).resolves.toBeUndefined();
  });
});

class FakeChannel extends EventTarget {
  readyState = 'open';
  send = vi.fn();
  close = vi.fn(() => { this.readyState = 'closed'; });
  onmessage: unknown = null;
}
const pcs: FakeRtcPc[] = [];
const lastPcRef = () => pcs[pcs.length - 1];
class FakeRtcPc extends EventTarget {
  iceGatheringState = 'complete';
  connectionState = 'new';
  localDescription: { sdp: string } | null = null;
  channel = new FakeChannel();
  close = vi.fn();
  readonly config: RTCConfiguration;
  constructor(config: RTCConfiguration) { super(); this.config = config; pcs.push(this); }
  createDataChannel() { return this.channel; }
  addTransceiver = vi.fn();
  async createOffer() { return { type: 'offer', sdp: 'offer' }; }
  async setLocalDescription() { this.localDescription = { sdp: 'offer' }; }
  setRemoteDescription = vi.fn(async () => {});
}
const track = {};
const stream = { getVideoTracks: () => [track] } as unknown as MediaStream;
const okFetch = () => vi.fn<typeof fetch>(async (_u, init) =>
  init?.method === 'DELETE' ? new Response(null, { status: 204 })
    : new Response('answer', { status: 201, headers: { Location: '/v1/realtime/calls/c1' } }));
const connect = (fetchImpl: typeof fetch, onEvent = vi.fn()) =>
  connectRealtime({ stream, clientSecret: 'sec', iceServers: [], onEvent, apiBase: 'https://a.test/v1', fetchImpl }).then((h) => ({ h, onEvent }));
const fail = () => { lastPcRef().connectionState = 'failed'; lastPcRef().dispatchEvent(new Event('connectionstatechange')); };
const say = (event: object) => (lastPcRef().channel.onmessage as (m: { data: string }) => void)({ data: JSON.stringify(event) });
const errorsOf = (onEvent: ReturnType<typeof vi.fn>) => onEvent.mock.calls.map(([e]) => e).filter((e) => e.type === 'error');

describe('MOCKED: connectRealtime', () => {
  beforeEach(() => { vi.stubGlobal('RTCPeerConnection', FakeRtcPc); });
  afterEach(() => vi.unstubAllGlobals());

  it('emits one fatal error when the connection fails', async () => {
    const { onEvent } = await connect(okFetch());
    say({ type: 'session.admitted', session: { id: 'call_1' } });
    fail(); fail();
    expect(errorsOf(onEvent)).toEqual([{ type: 'error', code: 'connection_failed', message: 'The live connection was lost.', fatal: true }]);
  });
  it('does not call a connection "lost" that never worked', async () => {
    const never = { type: 'error', code: 'connect_failed', message: 'Could not connect to live translation.', fatal: true };
    const first = await connect(okFetch());
    fail();
    expect(errorsOf(first.onEvent)).toEqual([never]);
    // Waiting in line is not admitted yet.
    const second = await connect(okFetch());
    say({ type: 'session.created', session: { id: 'call_1' } });
    say({ type: 'session.waiting', queue_position: 1 });
    lastPcRef().channel.dispatchEvent(new Event('close'));
    expect(errorsOf(second.onEvent)).toEqual([never]);
  });
  it('gives the peer connection a TLS relay for networks that block UDP', async () => {
    const turn = 'turn:turn.cloudflare.com:3478?transport=udp';
    await connectRealtime({
      stream, clientSecret: 'sec', iceServers: [{ urls: [turn], username: 'u', credential: 'c' }], onEvent: vi.fn(),
      apiBase: 'https://a.test/v1', fetchImpl: okFetch(),
    });
    expect(lastPcRef().config.iceServers).toEqual([
      { urls: [turn, 'turns:turn.cloudflare.com:443?transport=tcp'], username: 'u', credential: 'c' },
    ]);
  });
  it('closes the pc and opens no call when it is given up before the offer is sent', async () => {
    const f = okFetch();
    await expect(connectRealtime({
      stream, clientSecret: 'sec', iceServers: [], onEvent: vi.fn(), apiBase: 'https://a.test/v1', fetchImpl: f, signal: AbortSignal.abort(),
    })).rejects.toMatchObject({ name: 'AbortError' });
    expect(f).not.toHaveBeenCalled();
    expect(lastPcRef().close).toHaveBeenCalled();
  });
  it('emits one fatal error when the channel closes, none more on failed', async () => {
    const { onEvent } = await connect(okFetch());
    lastPcRef().channel.dispatchEvent(new Event('close'));
    fail();
    expect(onEvent).toHaveBeenCalledTimes(1);
  });
  it('hangs up a call whose answer it cannot use', async () => {
    const f = okFetch();
    vi.stubGlobal('RTCPeerConnection', class extends FakeRtcPc { setRemoteDescription = vi.fn(async () => { throw new Error('MOCKED'); }); });
    await expect(connect(f)).rejects.toThrow('MOCKED');
    const deletes = f.mock.calls.filter(([, i]) => i?.method === 'DELETE');
    expect(deletes.map(([url]) => url)).toEqual(['https://a.test/v1/realtime/calls/c1']);
    expect(lastPcRef().close).toHaveBeenCalled();
  });
  it('emits nothing after hangup', async () => {
    const { h, onEvent } = await connect(okFetch());
    await h.hangup();
    fail();
    lastPcRef().channel.dispatchEvent(new Event('close'));
    expect(onEvent).not.toHaveBeenCalled();
  });
  it('hangup twice sends one DELETE with the bearer secret, which outlives a closed tab', async () => {
    const f = okFetch();
    const { h } = await connect(f);
    await Promise.all([h.hangup(), h.hangup()]);
    await h.hangup();
    const deletes = f.mock.calls.filter(([, i]) => i?.method === 'DELETE');
    expect(deletes).toHaveLength(1);
    expect(deletes[0][0]).toBe('https://a.test/v1/realtime/calls/c1');
    expect(deletes[0][1]?.headers).toEqual({ Authorization: 'Bearer sec' });
    expect(deletes[0][1]?.keepalive).toBe(true);
    expect(lastPcRef().close).toHaveBeenCalled();
  });
  it('rejects and closes the pc when the offer POST fails', async () => {
    const f = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ error: { code: 'x', message: 'y' } }), { status: 401 }));
    await expect(connect(f)).rejects.toBeInstanceOf(SignSpeakError);
    expect(lastPcRef().close).toHaveBeenCalled();
  });
  it('adds the audio section before the video, which may use up to 2.5 Mbit/s', async () => {
    await connect(okFetch());
    const added = lastPcRef().addTransceiver.mock.calls;
    expect(added).toEqual([
      ['audio'],
      [track, { direction: 'sendonly', streams: [stream], sendEncodings: [{ maxBitrate: 2_500_000 }] }],
    ]);
    expect(added[1][0]).toBe(track);
  });
  it('starts the video at 2 Mbit/s: the answer it applies asks for that', async () => {
    const answer = ['v=0', 'm=audio 9 RTP 111', 'a=rtpmap:111 opus/48000/2', 'm=video 9 RTP 96', 'a=rtpmap:96 VP8/90000', ''].join('\r\n');
    await connect(vi.fn<typeof fetch>(async () => new Response(answer, { status: 201 })));
    expect(lastPcRef().setRemoteDescription.mock.calls).toEqual([
      [{ type: 'answer', sdp: `${answer}a=fmtp:96 x-google-start-bitrate=2000\r\n` }],
    ]);
  });
  it('ignores a cross-origin Location', async () => {
    const f = vi.fn<typeof fetch>(async () => new Response('a', { status: 201, headers: { Location: 'https://evil.test/x' } }));
    expect((await postOffer({ apiBase: 'https://a.test/v1', clientSecret: 'c', sdp: 's', fetchImpl: f })).callUrl).toBeNull();
  });
});
