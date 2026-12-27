import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fitBox, openClipStream } from './clipStream';

describe('fitBox', () => {
  it('shows all of a wide picture, with room above and below', () => {
    expect(fitBox(1280, 720, 640, 480)).toEqual({ x: 0, y: 60, w: 640, h: 360 });
  });
  it('shows all of a tall picture, with room on both sides', () => {
    expect(fitBox(480, 640, 640, 480)).toEqual({ x: 140, y: 0, w: 360, h: 480 });
  });
  it('fills the whole box when the shape is the same, whatever the size', () => {
    for (const [w, h] of [[640, 480], [320, 240], [1280, 960]]) {
      expect(fitBox(w, h, 640, 480)).toEqual({ x: 0, y: 0, w: 640, h: 480 });
    }
  });
  it('gives an empty box when a size is zero or not known yet', () => {
    const empty = { x: 0, y: 0, w: 0, h: 0 };
    expect(fitBox(0, 0, 640, 480)).toEqual(empty);
    expect(fitBox(1280, 0, 640, 480)).toEqual(empty);
    expect(fitBox(0, 720, 640, 480)).toEqual(empty);
    expect(fitBox(1280, 720, 0, 480)).toEqual(empty);
    expect(fitBox(1280, 720, 640, 0)).toEqual(empty);
    expect(fitBox(NaN, NaN, 640, 480)).toEqual(empty);
  });
  it('never reaches over the edge and uses whole pixels', () => {
    for (const [srcW, srcH] of [[1919, 1079], [333, 1000], [641, 479], [1, 999]]) {
      const { x, y, w, h } = fitBox(srcW, srcH, 640, 480);
      for (const n of [x, y, w, h]) expect(Number.isInteger(n)).toBe(true);
      expect(x).toBeGreaterThanOrEqual(0);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(x + w).toBeLessThanOrEqual(640);
      expect(y + h).toBeLessThanOrEqual(480);
    }
  });
});

/** A <video> that does only what the test tells it to do. */
class FakeVideo extends EventTarget {
  muted = false;
  playsInline = false;
  preload = '';
  crossOrigin: string | null = null;
  src = '';
  videoWidth = 1280;
  videoHeight = 720;
  duration = 4.0004;
  currentTime = 0;
  paused = true;
  ended = false;
  readyState = 0;
  networkState = 2; // loading
  NETWORK_IDLE = 1;
  HAVE_METADATA = 1;
  HAVE_CURRENT_DATA = 2;
  play = vi.fn(async () => { this.paused = false; });
  pause = vi.fn(() => { this.paused = true; });
  load = vi.fn();
  removeAttribute(name: string) { if (name === 'src') this.src = ''; }
  say(event: string) {
    if (event === 'ended') Object.assign(this, { ended: true, paused: true });
    this.dispatchEvent(new Event(event));
  }
}

/** Puts fake elements where the browser's would be. `frameCallback` gives the video requestVideoFrameCallback. */
function fakePage({ frameCallback = false, visibilityState = 'visible' } = {}) {
  const video = new FakeVideo();
  const waiting: ((now: number, picture: { mediaTime: number }) => void)[] = [];
  if (frameCallback) Object.assign(video, { requestVideoFrameCallback: (cb: (typeof waiting)[number]) => waiting.push(cb) });
  const draw = { fillStyle: '', fillRect: vi.fn(), drawImage: vi.fn() };
  const track = { stop: vi.fn() };
  const stream = { getTracks: () => [track] };
  const canvas = { width: 0, height: 0, getContext: vi.fn(() => draw), captureStream: vi.fn(() => stream) };
  const page = Object.assign(new EventTarget(), {
    visibilityState, createElement: (tag: string) => (tag === 'video' ? video : canvas),
  });
  vi.stubGlobal('document', page);
  return {
    video, canvas, draw, track, stream, page,
    /** How often the picture is drawn in this time. */
    drawnIn(ms: number) {
      const before = draw.drawImage.mock.calls.length;
      vi.advanceTimersByTime(ms);
      return draw.drawImage.mock.calls.length - before;
    },
    newFrame(mediaTime = 0) {
      video.currentTime = mediaTime;
      waiting.splice(0).forEach((cb) => cb(performance.now(), { mediaTime }));
    },
    /** The person goes to another tab, or comes back to this one. */
    see(visibilityState: 'hidden' | 'visible') {
      Object.assign(page, { visibilityState });
      page.dispatchEvent(new Event('visibilitychange'));
    },
    async open(opts?: Parameters<typeof openClipStream>[1]) {
      const opening = openClipStream('/clip.mp4', opts);
      await vi.advanceTimersByTimeAsync(0);
      Object.assign(video, { readyState: 4 });
      video.say('loadeddata');
      video.say('canplaythrough');
      return opening;
    },
  };
}

describe('openClipStream', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('loads the clip without sound and inline, and gives back a 640x480 stream', async () => {
    const p = fakePage();
    const clip = await p.open();
    expect(p.video).toMatchObject({ src: '/clip.mp4', muted: true, playsInline: true, crossOrigin: 'anonymous' });
    expect(p.canvas).toMatchObject({ width: 640, height: 480 });
    expect(p.canvas.captureStream).toHaveBeenCalledWith(); // with a rate, the browser drops frames of the clip
    expect(clip.stream).toBe(p.stream);
    expect(clip.durationMs).toBe(4_000);
    expect(p.video.play).not.toHaveBeenCalled(); // it plays when the story starts, not when it is loaded
  });

  it('draws the whole picture on a plain light ground', async () => {
    const p = fakePage();
    await p.open();
    p.drawnIn(100);
    expect(p.draw.fillRect).toHaveBeenCalledWith(0, 0, 640, 480);
    expect(p.draw.fillStyle).toMatch(/^#[ef][0-9a-f][ef][0-9a-f][ef][0-9a-f]$/);
    expect(p.draw.drawImage).toHaveBeenLastCalledWith(p.video, 0, 60, 640, 360);
  });

  it('takes another size and frame rate', async () => {
    const p = fakePage();
    await p.open({ width: 320, height: 240, fps: 10 });
    expect(p.canvas).toMatchObject({ width: 320, height: 240 });
    expect(p.drawnIn(1_000)).toBe(10);
    expect(p.draw.drawImage).toHaveBeenLastCalledWith(p.video, 0, 30, 320, 180);
  });

  it.each([false, true])('never goes silent: before it plays, while it plays and after the end (requestVideoFrameCallback: %s)', async (frameCallback) => {
    const p = fakePage({ frameCallback });
    const clip = await p.open();
    expect(p.drawnIn(1_000)).toBeGreaterThanOrEqual(30);
    clip.play();
    expect(p.video.play).toHaveBeenCalledTimes(1);
    expect(p.drawnIn(1_000)).toBeGreaterThanOrEqual(30);
    p.video.say('ended');
    expect(p.drawnIn(5_000)).toBeGreaterThanOrEqual(150);
  });

  it.each([24, 25, 30])('draws each new frame of a clip with %i a second at once, and nothing in between', async (rate) => {
    const p = fakePage({ frameCallback: true });
    await p.open();
    for (let i = 0; i < rate; i++) {
      const before = p.draw.drawImage.mock.calls.length;
      p.newFrame();
      expect(p.draw.drawImage.mock.calls.length).toBe(before + 1);
      expect(p.drawnIn(1000 / rate)).toBe(0);
    }
    expect(p.drawnIn(1_000)).toBeGreaterThanOrEqual(25); // no new frames any more: the timer goes on
  });

  it('says once that the clip is over', async () => {
    const p = fakePage();
    const clip = await p.open();
    const over = vi.fn();
    clip.onEnded(over);
    expect(over).not.toHaveBeenCalled();
    p.video.say('ended');
    p.video.say('ended');
    expect(over).toHaveBeenCalledTimes(1);
  });

  it('a clip that breaks off has not ended: it says so, once, and nothing after it', async () => {
    const p = fakePage();
    const clip = await p.open();
    const [over, broken] = [vi.fn(), vi.fn()];
    clip.onEnded(over);
    clip.onBroken(broken);
    clip.play();
    p.video.say('error');
    p.video.say('error');
    p.video.say('ended');
    expect(broken).toHaveBeenCalledTimes(1);
    expect(over).not.toHaveBeenCalled();
  });

  it('a clip that has played to its end cannot break off any more', async () => {
    const p = fakePage();
    const clip = await p.open();
    const broken = vi.fn();
    clip.onBroken(broken);
    clip.play();
    expect(clip.ended).toBe(false);
    p.video.say('ended');
    p.video.say('error');
    expect(clip.ended).toBe(true);
    expect(broken).not.toHaveBeenCalled();
  });

  it('a clip that the browser does not play is broken too', async () => {
    const p = fakePage();
    const clip = await p.open();
    const broken = vi.fn();
    clip.onBroken(broken);
    p.video.play.mockRejectedValue(Object.assign(new Error('MOCKED'), { name: 'NotAllowedError' }));
    clip.play();
    await vi.advanceTimersByTimeAsync(0);
    expect(broken).toHaveBeenCalledTimes(1);
  });

  it('waits while nobody can see the tab: the browser draws about one picture a second there', async () => {
    const p = fakePage();
    const clip = await p.open();
    clip.play();
    for (const plays of [2, 3]) {
      p.see('hidden');
      expect(p.video.paused).toBe(true);
      vi.advanceTimersByTime(20_000);
      expect(p.video.play).toHaveBeenCalledTimes(plays - 1);
      p.see('visible');
      expect(p.video.play).toHaveBeenCalledTimes(plays);
      expect(p.video.paused).toBe(false);
    }
  });

  it.each([
    ['late, on a busy computer: goes back to the last new frame', { frameCallback: true, currentTime: 3.2, goesOnFrom: 1.5 }],
    ['in time: stays where it is', { frameCallback: true, currentTime: 1.54, goesOnFrom: 1.54 }],
    ['in a browser that does not tell of new frames: stays where it is', { frameCallback: false, currentTime: 3.2, goesOnFrom: 3.2 }],
  ])('hears that its tab is hidden %s', async (_, { frameCallback, currentTime, goesOnFrom }) => {
    const p = fakePage({ frameCallback });
    const clip = await p.open();
    clip.play();
    p.newFrame(1.5);
    p.video.currentTime = currentTime; // the clip has played on, and only the timer has drawn it
    p.drawnIn(1_000);
    p.see('hidden');
    p.see('visible');
    expect(p.video.currentTime).toBe(goesOnFrom);
    expect(p.video.paused).toBe(false);
  });

  it('does not begin in a hidden tab, but as soon as somebody looks', async () => {
    const p = fakePage();
    const clip = await p.open();
    p.see('hidden');
    clip.play();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(p.video.play).not.toHaveBeenCalled();
    p.see('visible');
    expect(p.video.play).toHaveBeenCalledTimes(1);
  });

  it('a look at another tab before the story does not make it play', async () => {
    const p = fakePage();
    await p.open();
    p.see('hidden');
    p.see('visible');
    expect(p.video.play).not.toHaveBeenCalled();
  });

  it('a look at another tab after the end does not play it again', async () => {
    const p = fakePage();
    const clip = await p.open();
    clip.play();
    p.video.say('ended');
    p.see('hidden');
    p.see('visible');
    expect(p.video.play).toHaveBeenCalledTimes(1);
  });

  it('waiting is not breaking off, also when the tab is hidden before the browser has begun to play', async () => {
    const p = fakePage();
    const clip = await p.open();
    const broken = vi.fn();
    clip.onBroken(broken);
    // The browser still waits for data. pause() then makes play() fail with this error.
    let interrupt = () => {};
    p.video.play.mockImplementationOnce(() => new Promise((_, reject) => { interrupt = () => reject(Object.assign(new Error('MOCKED'), { name: 'AbortError' })); }));
    p.video.pause.mockImplementationOnce(() => interrupt());
    clip.play();
    p.see('hidden');
    await vi.advanceTimersByTimeAsync(0);
    expect(broken).not.toHaveBeenCalled();
    p.see('visible');
    expect(p.video.play).toHaveBeenCalledTimes(2);
  });

  it('close ends the waiting: nobody hears anything of it any more', async () => {
    const p = fakePage();
    const clip = await p.open();
    const [over, broken] = [vi.fn(), vi.fn()];
    clip.onEnded(over);
    clip.onBroken(broken);
    p.see('hidden');
    clip.play();
    clip.close();
    p.see('visible');
    p.video.say('error');
    p.video.say('ended');
    expect(p.video.play).not.toHaveBeenCalled();
    expect(over).not.toHaveBeenCalled();
    expect(broken).not.toHaveBeenCalled();
  });

  it('rejects when the clip cannot be read, and lets go of it', async () => {
    const p = fakePage();
    const opening = openClipStream('/clip.mp4');
    const refused = expect(opening).rejects.toThrow(/^clip_unavailable$/);
    await vi.advanceTimersByTimeAsync(0);
    p.video.say('error');
    await refused;
    expect(p.video.src).toBe('');
    expect(p.drawnIn(1_000)).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('rejects when nothing comes for 15 seconds, and not before', async () => {
    const p = fakePage();
    const settled = vi.fn();
    const refused = openClipStream('/clip.mp4').catch((e: Error) => settled(e.message));
    await vi.advanceTimersByTimeAsync(14_999);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await refused;
    expect(settled).toHaveBeenCalledWith('clip_unavailable');
    Object.assign(p.video, { readyState: 4 });
    p.video.say('canplaythrough'); // too late
    expect(p.canvas.captureStream).not.toHaveBeenCalled();
    expect(p.video.src).toBe('');
  });

  it('needs only the size and the length when the browser loads no picture before the clip plays, as an iPhone does', async () => {
    const p = fakePage();
    const settled = vi.fn();
    const opening = openClipStream('/clip.mp4').finally(settled);
    await vi.advanceTimersByTimeAsync(0);
    Object.assign(p.video, { networkState: 1 });
    p.video.say('suspend'); // nothing is known yet
    await vi.advanceTimersByTimeAsync(2_000);
    expect(settled).not.toHaveBeenCalled();
    Object.assign(p.video, { readyState: 1 });
    p.video.say('loadedmetadata');
    await vi.advanceTimersByTimeAsync(1_000);
    expect(settled).toHaveBeenCalledTimes(1);
    expect(await opening).toMatchObject({ stream: p.stream, durationMs: 4_000 });
    const before = p.draw.fillRect.mock.calls.length;
    vi.advanceTimersByTime(1_000);
    expect(p.draw.fillRect.mock.calls.length - before).toBeGreaterThanOrEqual(30); // drawImage draws nothing yet, but the track must not go silent
  });

  it('gives the first picture a moment when the whole file is there first, as Chrome has it with a short clip', async () => {
    const p = fakePage();
    const settled = vi.fn();
    const opening = openClipStream('/clip.mp4').finally(settled);
    await vi.advanceTimersByTimeAsync(0);
    Object.assign(p.video, { networkState: 1, readyState: 1 });
    p.video.say('loadedmetadata');
    p.video.say('suspend');
    await vi.advanceTimersByTimeAsync(500);
    expect(settled).not.toHaveBeenCalled();
    expect(p.draw.drawImage).not.toHaveBeenCalled(); // nothing without the signer gets into the stream
    Object.assign(p.video, { readyState: 4 });
    p.video.say('canplaythrough');
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).toHaveBeenCalledTimes(1);
    (await opening).close();
    expect(vi.getTimerCount()).toBe(0);
  });

  /** The clip while it is still coming: the size and the length first, then the first picture. */
  const firstPicture = async (p: ReturnType<typeof fakePage>, settled: () => void) => {
    const opening = openClipStream('/clip.mp4').finally(settled);
    await vi.advanceTimersByTimeAsync(0);
    Object.assign(p.video, { readyState: 1 });
    p.video.say('loadedmetadata');
    Object.assign(p.video, { readyState: 2 });
    p.video.say('loadeddata');
    return opening;
  };

  it('is not ready at the first picture, but when the browser can play it to its end without a stop', async () => {
    const p = fakePage();
    const settled = vi.fn();
    const opening = firstPicture(p, settled);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(settled).not.toHaveBeenCalled();
    p.video.say('canplaythrough');
    expect((await opening).stream).toBe(p.stream);
  });

  it('makes do with the first picture after 15 seconds of a slow connection', async () => {
    const p = fakePage();
    const settled = vi.fn();
    const opening = firstPicture(p, settled);
    await vi.advanceTimersByTimeAsync(14_999);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect((await opening).stream).toBe(p.stream);
  });

  it('makes do with the first picture when the browser loads no more before the clip plays', async () => {
    const p = fakePage();
    const settled = vi.fn();
    const opening = firstPicture(p, settled);
    await vi.advanceTimersByTimeAsync(0);
    Object.assign(p.video, { networkState: 1 });
    p.video.say('suspend');
    await vi.advanceTimersByTimeAsync(1_000);
    expect(settled).toHaveBeenCalledTimes(1);
    expect((await opening).stream).toBe(p.stream);
  });

  it('takes a shorter time limit', async () => {
    fakePage();
    const refused = expect(openClipStream('/clip.mp4', { timeoutMs: 200 })).rejects.toThrow('clip_unavailable');
    await vi.advanceTimersByTimeAsync(200);
    await refused;
  });

  it('counts the 15 seconds from the moment the tab is looked at: Chrome loads no video in a tab opened in the background', async () => {
    const p = fakePage({ visibilityState: 'hidden' });
    const settled = vi.fn();
    const opening = openClipStream('/clip.mp4').finally(settled);
    await vi.advanceTimersByTimeAsync(600_000);
    expect(settled).not.toHaveBeenCalled();
    p.see('visible');
    await vi.advanceTimersByTimeAsync(14_999);
    expect(settled).not.toHaveBeenCalled();
    p.video.say('canplaythrough');
    expect((await opening).stream).toBe(p.stream);
  });

  it('gives the same error when the browser cannot make a stream from a canvas', async () => {
    const p = fakePage();
    p.canvas.captureStream.mockImplementation(() => { throw new TypeError('not a function'); });
    await expect(p.open()).rejects.toThrow(/^clip_unavailable$/);
    expect(p.drawnIn(1_000)).toBe(0);
    expect(p.video.src).toBe('');
  });

  it('close stops the track, the timer and the video, and may be called twice', async () => {
    const p = fakePage({ frameCallback: true });
    const clip = await p.open();
    clip.close();
    expect(() => clip.close()).not.toThrow();
    expect(p.track.stop).toHaveBeenCalled();
    expect(p.video.pause).toHaveBeenCalled();
    expect(p.video.src).toBe('');
    expect(p.drawnIn(1_000)).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });
});
