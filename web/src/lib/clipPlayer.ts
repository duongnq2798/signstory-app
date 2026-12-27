import type { RefObject } from 'react';
import { WHOLE_STORY, clipEnded, clipStart, type Clip } from './clip';

const SLOW_RATE = 0.5;
const MEDIA_ERR_NETWORK = 2;
/** Not every browser sends every event, so the player also looks by itself. */
const LOOK_MS = 250;
const PATIENCE_MS = 3_000;
/** A picture that has not moved for so long is waiting for data. */
const STILL_MS = 500;
/** When nothing has come for so long, nothing will. */
const SILENCE_MS = 10_000;
const ANSWER_MS = 5_000;
/** A jump that ends further from its goal has not arrived. */
const OFF_S = 0.5;

/** Why there is nothing to see. `line`: the video did not come. `browser`: it cannot play it. `jump`: it can only play it from the start. */
export type Trouble = 'line' | 'browser' | 'jump';

export type ClipState = {
  clip: Clip | null;
  /** It plays, or will as soon as it can. */
  playing: boolean;
  /** It should play, and its picture does not move yet. */
  waiting: boolean;
  /** The picture belongs to the clip. False while the first frame of another clip is still on its way. */
  ready: boolean;
  slow: boolean;
  repeat: boolean;
  trouble: Trouble | null;
};

/** Resolves when ok() is true, or when the limit is over. */
function until(v: HTMLVideoElement, event: string, ok: () => boolean, limitMs = PATIENCE_MS): Promise<void> {
  return new Promise((resolve) => {
    const from = performance.now();
    const look = () => {
      if (!ok() && performance.now() - from < limitMs) return;
      clearInterval(timer);
      v.removeEventListener(event, look);
      resolve();
    };
    const timer = setInterval(look, LOOK_MS);
    v.addEventListener(event, look);
    look();
  });
}

/** How much of the video this browser knows and can jump to. In Firefox both grow while a recording loads. */
function reachOf({ duration, seekable }: HTMLVideoElement): number {
  return (Number.isFinite(duration) ? duration : 0) + (seekable.length > 0 ? seekable.end(seekable.length - 1) : 0);
}

/** Asks for the first byte of the video, past the cache. */
async function isThere(url: string): Promise<boolean> {
  try {
    const answer = await fetch(url, { headers: { Range: 'bytes=0-0' }, cache: 'no-store', signal: AbortSignal.timeout(ANSWER_MS) });
    void answer.body?.cancel();
    return answer.ok;
  } catch {
    return false;
  }
}

/** Plays one piece of a video at a time. There is no React in here, so its tests need no browser. */
export function createClipPlayer() {
  const videoRef: RefObject<HTMLVideoElement | null> = { current: null };
  const listeners = new Set<() => void>();
  let state: ClipState = { clip: null, playing: false, waiting: false, ready: true, slow: false, repeat: false, trouble: null };
  let request = 0; // the newest wins: an older one finds a higher number when it wakes up
  let moving = false; // on the way to a first frame, when the video's own events say nothing about the clip
  let wish = false; // play as soon as that frame is there
  let atEnd = false; // the next Play begins at the start
  let fullReach = 0; // the reach that did not grow any more, so the video ends there
  let triedAgain = false; // one request can fail, so a video gets a second chance before the browser is blamed
  let lookedAt = 0;
  let lastTime = 0;
  let stillMs = 0; // how long the picture has not moved
  let silentMs = 0; // how long nothing at all has come

  function set(change: Partial<ClipState>) {
    const next = { ...state, ...change };
    next.waiting &&= next.playing;
    if ((Object.keys(next) as (keyof ClipState)[]).every((key) => next[key] === state[key])) return;
    state = next;
    listeners.forEach((tell) => tell());
  }

  /** Requests that are still on their way do nothing any more. */
  function cancel() {
    request++;
    moving = false;
  }

  function stop(trouble: Trouble) {
    cancel();
    atEnd = true;
    videoRef.current?.pause();
    set({ playing: false, ready: true, trouble });
  }

  function start(v: HTMLVideoElement) {
    const mine = request;
    lookedAt = performance.now();
    v.defaultPlaybackRate = v.playbackRate = state.slow ? SLOW_RATE : 1;
    set({ playing: true });
    v.play().catch(() => { if (mine === request) set({ playing: !v.paused }); });
  }

  /** `lap`: Repeat goes back to the start. That is a short way, so nobody is told to wait at once. */
  async function go(clip: Clip, andPlay: boolean, lap = false) {
    const v = videoRef.current;
    if (!v) return;
    const startOf = (c: Clip) => clipStart(c, v.duration * 1000) / 1000;
    const onItsWay = moving && !v.error && state.clip !== null && startOf(state.clip) === startOf(clip);
    const loadAgain = v.error !== null || state.trouble !== null;
    wish = andPlay;
    stillMs = lap ? 0 : Infinity;
    silentMs = 0;
    set({ clip, playing: andPlay, waiting: !lap, ready: state.ready && state.clip?.id === clip.id, trouble: state.trouble === 'jump' ? 'jump' : null });
    if (onItsWay) { // no second jump: WebKit ends that one at once, at the old place
      if (!andPlay) v.pause();
      return;
    }
    cancel();
    const mine = request;
    const over = () => mine !== request;
    /** False when a newer request has taken over. */
    const came = async (event: string, ok: () => boolean) => {
      while (!over() && !ok()) {
        await until(v, event, () => over() || ok());
        // A phone may load nothing before it is told to play. Not after the first time: Safari would go on from the old place.
        if (!over() && !ok() && wish && v.played.length === 0) v.play().catch(() => {});
      }
      return !over();
    };
    moving = true;
    atEnd = false;
    v.pause();
    if (loadAgain) v.load();
    if (!(await came('loadedmetadata', () => v.readyState >= 1))) return;
    if (!Number.isFinite(v.duration) && !state.trouble) { // it cannot jump until the browser has scanned it, and a jump far past the end makes it scan
      v.currentTime = 1e101;
      await until(v, 'durationchange', () => over() || Number.isFinite(v.duration));
      if (over()) return;
    }
    const goal = () => state.clip ?? clip; // another clip with the same start may have taken over on the way
    const there = () => Math.abs(v.currentTime - startOf(goal())) <= OFF_S;
    let jumps = 0;
    do { // WebKit can end a jump at the place of the one before. A video can also turn out to be shorter than it said.
      const reach = reachOf(v);
      const grown = () => reachOf(v) > reach;
      // Chromium can lose both jumps when the second goes to the place the first is on its way to.
      if (!v.seeking || Math.abs(v.currentTime - startOf(goal())) > 0.01) v.currentTime = startOf(goal());
      if (!(await came('seeked', () => !v.seeking))) return; // Safari otherwise plays on from the old frame
      await until(v, 'timeupdate', () => over() || there(), STILL_MS);
      if (over()) return;
      if (there()) {
        if (clipStart(goal(), v.duration * 1000) >= goal().startMs || reach === fullReach) break;
        // The page lies behind the end. That may only be the end of what has come so far.
        await until(v, 'durationchange', () => over() || grown());
        if (over()) return;
        if (!grown()) { fullReach = reach; break; }
      }
      jumps = grown() ? 0 : jumps + 1; // whoever gets nearer has not failed
    } while (jumps < 3);
    moving = false;
    lastTime = v.currentTime;
    set({ ready: true });
    if (!there()) {
      atEnd = true;
      set({ clip: WHOLE_STORY, playing: false, trouble: 'jump' });
    } else if (wish) start(v);
  }

  function finish() {
    if (state.repeat) { void go(state.clip ?? WHOLE_STORY, true, true); return; }
    atEnd = true;
    videoRef.current?.pause();
    set({ playing: false });
  }

  /** For every frame while a clip should play. */
  function onFrame() {
    const v = videoRef.current;
    const now = performance.now();
    const passed = Math.min(now - lookedAt, LOOK_MS); // a hidden tab draws no frames, and that time does not count
    lookedAt = now;
    if (!v || !state.playing) return;
    if (!moving && v.currentTime !== lastTime) stillMs = silentMs = 0;
    else { stillMs += passed; silentMs += passed; }
    lastTime = v.currentTime;
    if (silentMs > SILENCE_MS) stop('line');
    else if (!moving && !v.paused && state.clip && clipEnded(v.currentTime * 1000, state.clip)) finish();
    else set({ waiting: stillMs > STILL_MS });
  }

  function toggle() {
    const v = videoRef.current;
    if (!v) return;
    const clip = state.clip ?? WHOLE_STORY;
    if (state.playing && moving) void go(clip, false); // stopped before its first frame: that is where it waits
    else if (state.playing) { v.pause(); set({ playing: false }); }
    else if (!state.clip || moving || atEnd || v.error || clipEnded(v.currentTime * 1000, clip)) void go(clip, true);
    else { stillMs = silentMs = 0; start(v); }
  }

  /** Follows what the browser does by itself. At the end of the video `ended` decides, because the clip may repeat. */
  function follow() {
    const v = videoRef.current;
    if (v && !moving && !v.ended) set({ playing: !v.paused });
  }

  /** Looks at what the browser has made of the video so far. */
  async function checkVideo() {
    const v = videoRef.current;
    if (!v) return;
    if (v.readyState >= 2 && v.videoWidth === 0) stop('browser'); // it knows the sound track, but not the picture
    else if (v.error) {
      cancel();
      const mine = request;
      // A video that never came is "not supported" too, so ask. A browser that has played some of it can play it.
      const browser = v.error.code !== MEDIA_ERR_NETWORK && v.played.length === 0 && await isThere(v.src);
      if (mine !== request) return;
      if (!browser || triedAgain) { stop(browser ? 'browser' : 'line'); return; }
      triedAgain = true;
      if (state.clip) void go(state.clip, state.playing);
      else v.load();
    } else if (v.readyState >= 1 && !state.clip && v.currentTime === 0) {
      v.currentTime = 0.001; // an iPhone shows a dark box until the video has moved
    }
  }

  return {
    videoRef,
    videoProps: {
      onPlay: follow, onPause: follow, onTimeUpdate: onFrame, onEnded: () => { if (!moving) finish(); },
      onLoadedMetadata: checkVideo, onLoadedData: checkVideo, onError: checkVideo,
      onProgress: () => { silentMs = 0; },
    },
    state: () => state,
    subscribe: (tell: () => void) => { listeners.add(tell); return () => { listeners.delete(tell); }; },
    play: (clip: Clip) => { void go(clip, true); },
    show: (clip: Clip) => { void go(clip, false); },
    again: () => { void go(state.clip ?? WHOLE_STORY, true); },
    toggle,
    setSlow: (slow: boolean) => {
      set({ slow });
      if (videoRef.current) videoRef.current.playbackRate = slow ? SLOW_RATE : 1;
    },
    setRepeat: (repeat: boolean) => set({ repeat }),
    currentMs: () => (moving && state.clip ? state.clip.startMs : (videoRef.current?.currentTime ?? 0) * 1000),
    onFrame,
    checkVideo,
    dispose: cancel,
  };
}
