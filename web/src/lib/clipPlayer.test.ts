import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WHOLE_STORY, clipOf } from './clip';
import { createClipPlayer } from './clipPlayer';

/** A video element as far as the player needs one. The test says when the browser has done its part. */
class FakeVideo extends EventTarget {
  readyState = 1;
  duration = 60;
  videoWidth = 640;
  error: { code: number } | null = null;
  src = 'https://mocked.example/video';
  currentSrc = ''; // WebKit, when the address itself is blocked
  paused = true;
  ended = false;
  seeking = false;
  played = { length: 0 };
  playbackRate = 1;
  defaultPlaybackRate = 1;
  refusal: Error | null = null;
  /** WebKit: a second jump to the place it is already on its way to ends at once, and the video stands at the old place. */
  endsRepeatedJumps = false;
  /** WebKit with a recording that states no length: nothing moves, and no event says so. */
  cannotJump = false;
  /** Firefox: the length it states, or the part it can jump to, grows while the file loads. */
  loadedTo: number | null = null;
  get seekable() { const to = this.loadedTo; return { length: to === null ? 0 : 1, end: () => to ?? 0 }; }
  /** What the player asked for, in order. */
  asked: string[] = [];
  private time = 0;
  private goal = 0;
  get currentTime() { return this.seeking ? this.goal : this.time; }
  set currentTime(s: number) {
    this.asked.push(`seek ${s}`);
    if (this.endsRepeatedJumps && this.seeking && s === this.goal) setTimeout(() => { this.seeking = false; this.dispatchEvent(new Event('seeked')); });
    if (this.cannotJump) setTimeout(() => { this.seeking = false; });
    this.goal = s;
    this.seeking = true;
    this.ended = false;
  }
  async play() { this.asked.push('play'); if (this.refusal) throw this.refusal; this.paused = false; }
  pause() { this.paused = true; }
  load() { this.asked.push('load'); this.error = null; this.time = 0; this.played = { length: 0 }; }
  /** The frame of the last seek is there. */
  arrive(s = this.goal) { this.time = s; this.seeking = false; this.dispatchEvent(new Event('seeked')); }
  reach(s: number) { this.time = s; if (!this.paused) this.played = { length: 1 }; }
}

const settle = () => (vi.isFakeTimers() ? vi.advanceTimersByTimeAsync(0) : new Promise((resolve) => setTimeout(resolve)));
/** The browser draws for so long. The test says before whether the picture moves. */
async function frames(ms: number) {
  for (let t = 0; t < ms; t += 50) { await vi.advanceTimersByTimeAsync(50); player.onFrame(); }
}
const PAGE_1 = clipOf({ startMs: 2_000, endMs: 5_000 }, 0, 'a');
const PAGE_2 = clipOf({ startMs: 5_000, endMs: 9_000 }, 1, 'b');

let video: FakeVideo;
let player: ReturnType<typeof createClipPlayer>;
beforeEach(() => {
  video = new FakeVideo();
  player = createClipPlayer();
  player.videoRef.current = video as unknown as HTMLVideoElement;
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

/** Plays a clip up to the moment its picture moves. */
async function running(clip = PAGE_1) {
  player.play(clip);
  await settle();
  video.arrive();
  await settle();
  player.videoProps.onPlay();
  video.reach(clip.startMs / 1000 + 0.04);
  player.onFrame();
}

describe('MOCKED: a clip starts', () => {
  it('waits for its own first frame before it plays', async () => {
    player.play(PAGE_1);
    await settle();
    expect(video.asked).toEqual(['seek 2']);
    expect(player.state()).toMatchObject({ clip: PAGE_1, playing: true });
    video.arrive();
    await settle();
    expect(video.asked).toEqual(['seek 2', 'play']);
  });

  it('lets the newest request win while an older one still seeks', async () => {
    player.play(PAGE_1);
    await settle();
    player.play(PAGE_2);
    await settle();
    video.arrive();
    await settle();
    expect(video.asked).toEqual(['seek 2', 'seek 5', 'play']);
    expect(player.state().clip).toBe(PAGE_2);
  });

  it('lets the newest request win while the video still loads', async () => {
    video.readyState = 0;
    player.play(PAGE_1);
    player.play(PAGE_2);
    await settle();
    expect(video.asked).toEqual([]);
    video.readyState = 1;
    video.dispatchEvent(new Event('loadedmetadata'));
    await settle();
    expect(video.asked).toEqual(['seek 5']);
  });

  it('jumps once when the same clip is asked for again on the way, because WebKit would cancel it', async () => {
    video.endsRepeatedJumps = true;
    for (const again of [() => player.play(PAGE_1), player.again]) {
      video.asked = [];
      video.reach(30); // the old place is behind the end of the clip
      player.play(PAGE_1);
      await settle();
      again();
      await settle();
      expect(video.asked).toEqual(['seek 2']);
      video.arrive();
      await settle();
      player.onFrame();
      expect(video.asked).toEqual(['seek 2', 'play']);
      expect(player.state()).toMatchObject({ clip: PAGE_1, playing: true });
    }
  });

  it('jumps once for two clips with the same start, and ends with the newest', async () => {
    const first = clipOf({ startMs: 0, endMs: 2_000 }, 0, 'first');
    video.endsRepeatedJumps = true;
    video.reach(30);
    player.play(WHOLE_STORY);
    await settle();
    player.play(first);
    await settle();
    video.arrive();
    await settle();
    expect(video.asked).toEqual(['seek 0', 'play']);
    video.reach(2);
    player.onFrame();
    expect(player.state()).toMatchObject({ clip: first, playing: false });
  });

  it('jumps again when the browser ends the jump at the place of the one before', async () => { // WebKit, two quick taps
    vi.useFakeTimers();
    player.play(PAGE_1);
    await settle();
    player.play(PAGE_2);
    await settle();
    video.arrive(2);
    await frames(1_000);
    expect(video.asked).toEqual(['seek 2', 'seek 5', 'seek 5']);
    expect(player.state()).toMatchObject({ clip: PAGE_2, playing: true, waiting: true });
    video.arrive();
    await settle();
    expect(video.asked.at(-1)).toBe('play');
  });

  it('is not confused by the end of an older seek', async () => {
    player.play(PAGE_1);
    await settle();
    video.dispatchEvent(new Event('seeked')); // still seeking: this event belongs to an earlier seek
    await settle();
    expect(video.asked).toEqual(['seek 2']);
  });

  it('keeps saying "playing" while it moves from one clip to the next', async () => {
    await running(PAGE_1);
    player.play(PAGE_2);
    player.videoProps.onPause(); // the pause that the move itself needs
    expect(player.state()).toMatchObject({ clip: PAGE_2, playing: true });
    expect(player.currentMs()).toBe(5_000);
  });

  it('shows a clip without playing it', async () => {
    player.show(PAGE_2);
    await settle();
    video.arrive();
    await settle();
    expect(video.asked).toEqual(['seek 5']);
    expect(player.state()).toMatchObject({ clip: PAGE_2, playing: false });
  });

  it('does not say "playing" when the browser refuses to play', async () => {
    video.refusal = new DOMException('MOCKED', 'NotAllowedError');
    await running();
    await settle();
    expect(player.state().playing).toBe(false);
  });

  it('does nothing without a video, and nothing after the screen is gone', async () => {
    player.videoRef.current = null;
    player.play(PAGE_1);
    player.toggle();
    expect(player.state()).toMatchObject({ clip: null, playing: false });
    player.videoRef.current = video as unknown as HTMLVideoElement;
    player.play(PAGE_1);
    await settle();
    player.dispose();
    video.arrive();
    await settle();
    expect(video.asked).toEqual(['seek 2']);
  });
});

describe('MOCKED: before a clip is chosen', () => {
  it('shows the first frame, because an iPhone draws nothing before a video has moved', () => {
    player.videoProps.onLoadedMetadata();
    expect(video.asked).toEqual(['seek 0.001']);
    player.videoProps.onLoadedData();
    expect(video.asked).toHaveLength(1);
    expect(player.state()).toMatchObject({ clip: null, playing: false });
  });

  it('leaves the video alone when a clip is already on its way', async () => {
    video.readyState = 0;
    player.play(PAGE_1);
    video.readyState = 1;
    player.videoProps.onLoadedMetadata();
    expect(video.asked).toEqual([]);
  });
});

describe('MOCKED: a clip ends', () => {
  it('stops at its own end, not in the next sentence', async () => {
    await running();
    video.reach(4.99);
    player.onFrame();
    expect(player.state().playing).toBe(true);
    video.reach(5.01);
    player.onFrame();
    expect(video.paused).toBe(true);
    expect(player.state()).toMatchObject({ clip: PAGE_1, playing: false });
  });

  it('is watched by timeupdate too, because a hidden tab draws no frames', async () => {
    await running();
    video.reach(5.2);
    player.videoProps.onTimeUpdate();
    expect(player.state().playing).toBe(false);
  });

  it('starts again from its own start with Repeat on, and never says it stopped', async () => {
    const said: boolean[] = [];
    await running();
    player.setRepeat(true);
    player.subscribe(() => said.push(player.state().playing));
    video.asked = [];
    video.reach(5);
    player.onFrame();
    player.onFrame(); // the next frame comes before the seek is done
    await settle();
    video.arrive();
    await settle();
    expect(video.asked).toEqual(['seek 2', 'play']);
    expect(said).not.toContain(false);
  });

  it('ends with the video when the video is shorter than the clip', async () => {
    await running();
    video.reach(4);
    video.paused = video.ended = true;
    player.videoProps.onPause();
    player.videoProps.onEnded();
    expect(player.state().playing).toBe(false);
    player.toggle();
    await settle();
    expect(video.asked.at(-1)).toBe('seek 2');
  });
});

describe('MOCKED: the buttons of the stage', () => {
  it('Play goes on from where it stopped', async () => {
    await running();
    video.reach(3.5);
    player.toggle();
    expect(video.paused).toBe(true);
    expect(player.state().playing).toBe(false);
    video.asked = [];
    player.toggle();
    expect(video.asked).toEqual(['play']); // in the tap itself, without a seek
    expect(player.state().playing).toBe(true);
  });

  it('Play starts from the beginning at the end, even if the browser reports a moment before it', async () => {
    await running();
    video.reach(5);
    player.onFrame();
    video.reach(4.98); // some browsers step back a little when they pause
    video.asked = [];
    player.toggle();
    await settle();
    expect(video.asked).toEqual(['seek 2']);
  });

  it('Pause wins over a clip that is still on its way', async () => {
    player.play(PAGE_1);
    await settle();
    player.toggle();
    await settle();
    video.arrive();
    await settle();
    expect(video.asked).not.toContain('play');
    expect(player.state()).toMatchObject({ clip: PAGE_1, playing: false });
  });

  it('Pause on the way leaves the picture at the newest clip, not at the old place', async () => {
    video.endsRepeatedJumps = true;
    video.reach(30);
    player.play(PAGE_1);
    await settle();
    player.play(PAGE_2);
    await settle();
    player.toggle();
    await settle();
    video.arrive();
    await settle();
    expect(video.asked).toEqual(['seek 2', 'seek 5']);
    expect(video.currentTime).toBe(5);
    expect(player.state()).toMatchObject({ clip: PAGE_2, playing: false });
  });

  it('Pause and then Play on the way still plays, with one jump', async () => {
    video.endsRepeatedJumps = true;
    player.play(PAGE_1);
    await settle();
    player.toggle();
    await settle();
    player.toggle();
    await settle();
    video.arrive();
    await settle();
    expect(video.asked).toEqual(['seek 2', 'play']);
    expect(player.state().playing).toBe(true);
  });

  it('Play works again after the screen was left in the middle of a jump', async () => {
    player.play(PAGE_1);
    await settle();
    player.dispose();
    player.play(PAGE_1);
    await settle();
    video.arrive();
    await settle();
    expect(video.asked.at(-1)).toBe('play');
  });

  it('Play plays the whole story before any clip is chosen', async () => {
    player.toggle();
    await settle();
    video.arrive();
    await settle();
    expect(video.asked).toEqual(['seek 0', 'play']);
    expect(player.state()).toMatchObject({ clip: WHOLE_STORY, playing: true });
  });

  it('Again starts the clip from its start, also in the middle', async () => {
    await running();
    video.reach(3.5);
    video.asked = [];
    player.again();
    await settle();
    expect(video.asked).toEqual(['seek 2']);
  });

  it('Slow is half speed, at once and for the next clip', async () => {
    await running();
    player.setSlow(true);
    expect(video.playbackRate).toBe(0.5);
    video.playbackRate = 1; // a video that loads again forgets its speed
    await running(PAGE_2);
    expect(video.playbackRate).toBe(0.5);
    expect(player.state().slow).toBe(true);
    player.setSlow(false);
    expect(video.playbackRate).toBe(1);
  });
});

describe('MOCKED: waiting for the picture', () => {
  beforeEach(() => { vi.useFakeTimers(); });

  it('says so from the press until the picture moves', async () => {
    player.play(PAGE_1);
    expect(player.state()).toMatchObject({ playing: true, waiting: true });
    await settle();
    video.arrive();
    await settle();
    await frames(100); // it is told to play, and stands still
    expect(player.state().waiting).toBe(true);
    video.reach(2.04);
    player.onFrame();
    expect(player.state()).toMatchObject({ playing: true, waiting: false });
  });

  it('says so when the data runs out in the middle, and stops saying it by itself', async () => {
    await running();
    await frames(300);
    expect(player.state().waiting).toBe(false);
    await frames(500);
    expect(player.state()).toMatchObject({ playing: true, waiting: true });
    video.reach(2.1);
    player.onFrame();
    expect(player.state().waiting).toBe(false);
  });

  it('does not say so when it goes on after a pause, nor for the short jump of Repeat', async () => {
    const said: boolean[] = [];
    await running();
    player.setRepeat(true);
    player.toggle();
    await vi.advanceTimersByTimeAsync(60_000);
    player.subscribe(() => said.push(player.state().waiting));
    player.toggle();
    await frames(400);
    video.reach(5);
    player.onFrame();
    await frames(100);
    video.arrive();
    await frames(100);
    expect(said.length).toBeGreaterThan(0);
    expect(said).not.toContain(true);
  });

  it('is over with Pause, and there is nothing to wait for when a clip is only shown', async () => {
    player.play(PAGE_1);
    player.toggle();
    expect(player.state()).toMatchObject({ playing: false, waiting: false });
    player.show(PAGE_2);
    expect(player.state().waiting).toBe(false);
  });

  it.each([['Try again', () => player.again()], ['Play', () => player.toggle()]])('gives up when nothing has come for ten seconds, and %s loads the video again', async (_, press) => {
    video.readyState = 0;
    player.play(PAGE_1);
    await frames(9_000);
    expect(player.state()).toMatchObject({ playing: true, waiting: true, trouble: null });
    await frames(1_500);
    expect(player.state()).toMatchObject({ clip: PAGE_1, playing: false, waiting: false, trouble: 'line' });
    video.asked = [];
    press();
    expect(video.asked).toEqual(['load']);
    expect(player.state()).toMatchObject({ clip: PAGE_1, playing: true, trouble: null });
  });

  it('waits as long as data comes', async () => {
    video.readyState = 0;
    player.play(PAGE_1);
    for (let i = 0; i < 5; i++) { await frames(8_000); player.videoProps.onProgress(); }
    expect(player.state()).toMatchObject({ playing: true, waiting: true, trouble: null });
  });

  it('does not count the time in a hidden tab, where no frames are drawn', async () => {
    video.readyState = 0;
    player.play(PAGE_1);
    await frames(1_000);
    await vi.advanceTimersByTimeAsync(120_000);
    await frames(1_000);
    expect(player.state().trouble).toBeNull();
  });

  it('tells a video that has never played to play after three seconds, because a phone may load nothing before that', async () => {
    player.play(PAGE_1);
    await frames(2_500);
    expect(video.asked).toEqual(['seek 2']);
    await frames(1_000);
    expect(video.asked).toEqual(['seek 2', 'play']);
    player.toggle(); // Pause counts for that one too
    expect(video.paused).toBe(true);
  });

  it('never plays on from the old place while a jump takes long', async () => {
    await running();
    video.asked = [];
    player.play(PAGE_2);
    await frames(9_000);
    expect(video.asked).toEqual(['seek 5']);
    expect(video.paused).toBe(true);
  });
});

describe('MOCKED: a clip that this video cannot show', () => {
  it('starts early enough when the page lies at or behind the end of the video', async () => {
    video.duration = 9;
    player.play(clipOf({ startMs: 9_400, endMs: 9_900 }, 4, 'late'));
    await settle();
    expect(video.asked).toEqual(['seek 7.8']);
  });

  it('jumps again when the video turns out to be shorter than it said', async () => {
    vi.useFakeTimers();
    player.play(clipOf({ startMs: 50_000, endMs: 55_000 }, 4, 'late'));
    await settle();
    video.duration = 40;
    video.arrive(40);
    await frames(1_000);
    expect(video.asked).toEqual(['seek 50', 'seek 38.8']);
  });

  it('plays a page behind the end only when that end stays where it is, and asks once', async () => {
    vi.useFakeTimers();
    const late = clipOf({ startMs: 9_400, endMs: 9_900 }, 4, 'late');
    video.duration = 9;
    player.play(late);
    await settle();
    video.arrive();
    await frames(2_000);
    expect(video.asked).toEqual(['seek 7.8']);
    expect(player.state()).toMatchObject({ clip: late, playing: true, waiting: true });
    await frames(1_500);
    expect(video.asked).toEqual(['seek 7.8', 'play']);
    player.play(late);
    await settle();
    video.arrive();
    await settle();
    expect(video.asked).toEqual(['seek 7.8', 'play', 'seek 7.8', 'play']);
  });

  it('does not wait for the end when the page only looks later by a rounding error', async () => {
    const startMs = Array.from({ length: 50_000 }, (_, i) => i).find((ms) => (ms / 1000) * 1000 < ms) ?? 0;
    expect(startMs).toBeGreaterThan(0);
    player.play(clipOf({ startMs, endMs: startMs + 2_000 }, 0, 'odd'));
    await settle();
    video.arrive();
    await settle();
    expect(video.asked.at(-1)).toBe('play');
  });

  it('follows the end of a recording that states no length, until the page is there', async () => { // Firefox, MP4
    vi.useFakeTimers();
    video.duration = video.loadedTo = 20;
    player.play(clipOf({ startMs: 30_000, endMs: 34_000 }, 3, 'late'));
    await settle();
    video.arrive();
    await frames(500);
    video.duration = video.loadedTo = 25;
    await frames(300);
    video.arrive();
    expect(video.asked).toEqual(['seek 18.8', 'seek 23.8']);
    video.duration = video.loadedTo = 36;
    await frames(800);
    video.arrive();
    await frames(300);
    expect(video.asked).toEqual(['seek 18.8', 'seek 23.8', 'seek 30', 'play']);
  });

  it('ends with the newest of two pages that both lie behind the end so far', async () => {
    vi.useFakeTimers();
    video.duration = video.loadedTo = 20;
    player.play(clipOf({ startMs: 30_000, endMs: 34_000 }, 3, 'late'));
    await settle();
    player.play(clipOf({ startMs: 25_000, endMs: 29_000 }, 2, 'newest'));
    video.arrive();
    await settle();
    video.duration = video.loadedTo = 36;
    await frames(300);
    video.arrive();
    await frames(300);
    expect(video.asked).toEqual(['seek 18.8', 'seek 25', 'play']);
  });

  it('does not blame a browser that gets nearer with every jump', async () => { // Firefox, WebM
    vi.useFakeTimers();
    const late = clipOf({ startMs: 35_000, endMs: 39_000 }, 7, 'late');
    video.loadedTo = 4;
    player.play(late);
    for (const to of [8, 14, 20, 26, 32]) { await settle(); video.arrive(video.loadedTo); video.loadedTo = to; await frames(600); }
    expect(player.state()).toMatchObject({ clip: late, playing: true, trouble: null });
    video.arrive();
    await frames(300);
    expect(video.asked.at(-1)).toBe('play');
    expect(video.asked.at(-2)).toBe('seek 35');
  });

  describe.each([0, Infinity])('in a browser that cannot jump in it and calls it %s long', (duration) => {
    beforeEach(async () => {
      vi.useFakeTimers();
      video.duration = duration;
      video.cannotJump = true;
      player.play(PAGE_2);
      await frames(7_000);
    });

    it('never plays another page under this name', () => {
      expect(video.asked.slice(-3)).toEqual(['seek 5', 'seek 5', 'seek 5']);
      expect(video.asked).not.toContain('play');
      expect(player.state()).toMatchObject({ clip: WHOLE_STORY, playing: false, trouble: 'jump' });
    });

    it('still plays the whole story, which starts where a video starts', async () => {
      video.reach(3);
      video.asked = [];
      player.toggle();
      expect(player.state().trouble).toBe('jump'); // the pages stay out of reach
      await frames(500);
      expect(video.asked).toEqual(['load', 'seek 0', 'play']);
      expect(player.state()).toMatchObject({ clip: WHOLE_STORY, playing: true, trouble: 'jump' });
    });
  });
});

describe('MOCKED: a video that does not work', () => {
  const fail = async (code: number) => { video.error = { code }; player.videoProps.onError(); await settle(); };
  /** What the network says when the player asks for the first byte. */
  const network = (answer: () => Promise<unknown>) => { const ask = vi.fn<(url: string, init: RequestInit) => Promise<unknown>>(answer); vi.stubGlobal('fetch', ask); return ask; };
  const file = async () => new Response('x', { status: 206 });
  const gone = async () => new Response(null, { status: 404 });
  const blocked = async () => { throw new TypeError('MOCKED: Failed to fetch'); };

  it.each([['decode', 3], ['not supported', 4]])('blames the browser when the file is there: %s', async (_, code) => {
    const ask = network(file);
    await fail(code);
    await fail(code);
    expect(player.state()).toMatchObject({ trouble: 'browser', playing: false });
    expect(ask).toHaveBeenCalledTimes(2);
    expect(ask.mock.calls[0]).toMatchObject(['https://mocked.example/video', { headers: { Range: 'bytes=0-0' }, cache: 'no-store' }]);
  });

  it.each([['blocked', blocked], ['gone', gone]])('does not blame the browser when the file is out of reach: %s', async (_, answer) => {
    network(answer);
    player.play(PAGE_1);
    await fail(4);
    expect(player.state()).toMatchObject({ clip: PAGE_1, trouble: 'line', playing: false });
  });

  it('loads the video once more before it blames the browser, because one request can fail', async () => {
    network(file);
    await fail(4);
    expect(video.asked).toEqual(['load']);
    expect(player.state().trouble).toBeNull();
  });

  it('plays the clip that somebody asked for when only the first request failed', async () => {
    network(file);
    video.readyState = 0;
    player.play(PAGE_1);
    await fail(4);
    expect(player.state()).toMatchObject({ clip: PAGE_1, playing: true, trouble: null });
    video.readyState = 1;
    video.dispatchEvent(new Event('loadedmetadata'));
    await settle();
    video.arrive();
    await settle();
    expect(video.asked).toEqual(['load', 'seek 2', 'play']);
  });

  it('says so after a lost connection too, and the next Play loads the video again', async () => {
    const ask = network(file); // the line may be back by now, and that proves nothing against the browser
    await running();
    await fail(2);
    expect(player.state()).toMatchObject({ trouble: 'line', playing: false });
    expect(ask).not.toHaveBeenCalled();
    video.asked = [];
    player.play(PAGE_2);
    await settle();
    expect(video.asked).toEqual(['load', 'seek 5']);
    expect(player.state()).toMatchObject({ clip: PAGE_2, playing: true, trouble: null });
  });

  it('never blames a browser that has already played some of it', async () => {
    network(file);
    await running();
    await fail(3); // WebKit reports a lost connection like this
    expect(player.state().trouble).toBe('line');
  });

  it('goes on waiting until it knows what to say', async () => {
    let say: (answer: unknown) => void = () => {};
    network(() => new Promise((resolve) => { say = resolve; }));
    player.play(PAGE_1);
    await fail(4);
    expect(player.state()).toMatchObject({ clip: PAGE_1, playing: true, waiting: true, trouble: null });
    say(await gone());
    await settle();
    expect(player.state()).toMatchObject({ clip: PAGE_1, playing: false, waiting: false, trouble: 'line' });
  });

  it('forgets the question when somebody presses Play before the answer is there', async () => {
    let say: (answer: unknown) => void = () => {};
    network(() => new Promise((resolve) => { say = resolve; }));
    await fail(4);
    expect(player.state()).toMatchObject({ trouble: null, playing: false });
    player.play(PAGE_1);
    say(await file());
    await settle();
    expect(player.state()).toMatchObject({ clip: PAGE_1, playing: true, trouble: null });
  });

  it('says so when there is a sound track but no picture that this browser knows', () => {
    video.readyState = 2;
    video.videoWidth = 0;
    player.videoProps.onLoadedData();
    expect(player.state().trouble).toBe('browser');
  });

  it('does not judge the picture before the first frame is there', () => {
    video.videoWidth = 0;
    player.checkVideo();
    expect(player.state().trouble).toBeNull();
  });

  it('hears of a failure that came before the page was alive', async () => {
    network(blocked);
    video.error = { code: 4 };
    player.checkVideo();
    await settle();
    expect(player.state().trouble).toBe('line');
  });
});
