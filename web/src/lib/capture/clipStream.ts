/** A video file that stands in for the camera. */
export type ClipStream = {
  stream: MediaStream;
  durationMs: number;
  /** The clip has played to its end. */
  readonly ended: boolean;
  /** Plays the clip while somebody can see the tab, and holds it while nobody can. */
  play(): void;
  /** Calls back once, when the clip has played to its end. */
  onEnded(cb: () => void): void;
  /** Calls back once, when the clip breaks off or the browser does not play it. Then it does not end any more. */
  onBroken(cb: () => void): void;
  close(): void;
};
type ClipOptions = { width?: number; height?: number; fps?: number; timeoutMs?: number };

const GROUND = '#f5f5f5';
/** Longer than the time between two frames of any clip. */
const STILL_AFTER_MS = 100;
/** Longer than a browser takes to show the first picture of a file that it has. */
const PICTURE_MS = 1_000;

/** The largest box with the shape of the source that fits into the target, in the middle of it. Nothing is cropped. */
export function fitBox(srcW: number, srcH: number, dstW: number, dstH: number): { x: number; y: number; w: number; h: number } {
  if (!(srcW > 0 && srcH > 0 && dstW > 0 && dstH > 0)) return { x: 0, y: 0, w: 0, h: 0 };
  const scale = Math.min(dstW / srcW, dstH / srcH);
  const [w, h] = [Math.round(srcW * scale), Math.round(srcH * scale)];
  return { x: Math.floor((dstW - w) / 2), y: Math.floor((dstH - h) / 2), w, h };
}

/** Chrome loads no video in a tab that was opened in the background, so the time limit starts when the tab is looked at. */
function tabSeen(): Promise<void> {
  return new Promise((resolve) => {
    if (document.visibilityState === 'hidden') document.addEventListener('visibilitychange', () => resolve(), { once: true });
    else resolve();
  });
}

/**
 * Resolves when the browser expects to play the clip to its end without a stop. An iPhone may load only the size and the length before
 * the clip plays, and a slow connection may take too long. So a browser that loads no more will do, and the first picture when the time is up.
 */
function load(video: HTMLVideoElement, url: string, timeoutMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const settled = new AbortController();
    const on = (event: string, then: () => void) => video.addEventListener(event, then, { signal: settled.signal });
    const limit = setTimeout(() => end(video.readyState >= video.HAVE_CURRENT_DATA ? resolve : reject), timeoutMs);
    let noPicture: ReturnType<typeof setTimeout> | undefined;
    const end = (how: () => void) => { settled.abort(); clearTimeout(limit); clearTimeout(noPicture); how(); };
    const loadsNoMore = () => {
      if (video.readyState < video.HAVE_METADATA || video.networkState !== video.NETWORK_IDLE) return;
      clearTimeout(noPicture);
      noPicture = setTimeout(() => end(resolve), PICTURE_MS);
    };
    on('canplaythrough', () => end(resolve));
    on('loadedmetadata', loadsNoMore);
    on('suspend', loadsNoMore);
    on('error', () => end(reject));
    video.src = url;
  });
}

/** Draws the clip on a canvas and streams that. Safari cannot stream a video element itself. */
export async function openClipStream(
  url: string, { width = 640, height = 480, fps = 30, timeoutMs = 15_000 }: ClipOptions = {},
): Promise<ClipStream> {
  const video = document.createElement('video');
  video.muted = true; // with sound, a browser may refuse to play it without a click
  video.playsInline = true;
  video.preload = 'auto';
  video.crossOrigin = 'anonymous'; // otherwise a canvas with a clip from another host gives no stream
  let stream: MediaStream | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;

  const over = new AbortController(); // the clip has ended, has broken off or is closed: the first of these counts
  const tell: { ended?: () => void; broken?: () => void } = {};
  const end = (how: 'ended' | 'broken') => {
    if (over.signal.aborted) return;
    over.abort();
    tell[how]?.();
  };
  let lastFrame = Infinity; // its time in the clip. Not known without requestVideoFrameCallback
  // In a hidden tab the browser draws about one picture a second, and the stream gets no more than that. So the clip waits there.
  const playIfSeen = () => {
    if (document.visibilityState !== 'hidden') {
      video.play().catch((e: Error) => { if (e.name !== 'AbortError') end('broken'); }); // AbortError: pause() came first
      return;
    }
    video.pause();
    // On a busy computer the page can hear this seconds late. The clip has then played on, and the stream has missed that part.
    if (video.currentTime - lastFrame > STILL_AFTER_MS / 1000) video.currentTime = lastFrame;
  };

  const close = () => {
    over.abort();
    clearInterval(timer);
    stream?.getTracks().forEach((t) => t.stop());
    video.pause();
    video.removeAttribute('src');
    video.load(); // lets go of the file
  };

  try {
    await tabSeen();
    await load(video, url, timeoutMs);
    const canvas = Object.assign(document.createElement('canvas'), { width, height });
    const ctx = canvas.getContext('2d', { alpha: false })!;
    ctx.fillStyle = GROUND;
    const { x, y, w, h } = fitBox(video.videoWidth, video.videoHeight, width, height);
    const draw = () => { ctx.fillRect(0, 0, width, height); ctx.drawImage(video, x, y, w, h); };
    let newFrameAt = -Infinity;
    const onFrame: VideoFrameRequestCallback = (_now, { mediaTime }) => {
      draw();
      newFrameAt = performance.now();
      lastFrame = mediaTime;
      video.requestVideoFrameCallback(onFrame);
    };
    if ('requestVideoFrameCallback' in video) video.requestVideoFrameCallback(onFrame);
    // The stream gets a frame when the canvas is drawn on, and only then. So the timer draws while no new frames come:
    // before the clip plays, after its end, and all the time in a browser without requestVideoFrameCallback.
    timer = setInterval(() => { if (performance.now() - newFrameAt > STILL_AFTER_MS) draw(); }, 1000 / fps);
    draw();
    stream = canvas.captureStream(); // with a frame rate of 30, Chrome lost 3 to 51 of the 120 frames of a clip
  } catch {
    close();
    throw new Error('clip_unavailable');
  }
  video.addEventListener('ended', () => end('ended'));
  video.addEventListener('error', () => end('broken'));

  return {
    stream,
    durationMs: Math.round(video.duration * 1000),
    get ended() { return video.ended; },
    play() {
      document.addEventListener('visibilitychange', playIfSeen, { signal: over.signal });
      playIfSeen();
    },
    onEnded(cb) { tell.ended = cb; },
    onBroken(cb) { tell.broken = cb; },
    close,
  };
}
