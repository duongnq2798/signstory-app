export const SIGN_SPEAK_API_BASE = 'https://api.sign-speak.com/v1';

/**
 * The draft while someone signs comes from `interim`. A live session costs what the dearer of its two models costs, so a better draft
 * model is free next to `view`. Seen in our own runs on 2026-12-26.
 */
export const MODELS = { final: 'iris.5.view', interim: 'iris.5.glance', batch: 'iris.5.gaze' } as const;

export const BETA_HEADER = 'sign-activity-detection';
export const CLIENT_SECRET_TTL_S = 60;

/** No `continuous`: it cuts a story into phrases. Without it the final text has one segment per sentence. */
export const REALTIME_SESSION_CONFIG = {
  modalities: ['slr'],
  slr: {
    model: MODELS.final,
    fps: 15,
    interim: { model: MODELS.interim, rate_hz: 4 },
    sign_activity_detection: { enabled: true, autotrigger: false },
  },
} as const;

export const MAX_STORY_MS = 180_000;
/** From Stop. The final text of a story of 153 seconds came after 9.5 seconds. */
export const FINAL_WAIT_MS = 30_000;
export const CLIP_PAD_MS = 300;
/** Half of a page that a person cuts in two is never shorter. */
export const MIN_PAGE_MS = 700;
export const ICE_GATHER_TIMEOUT_MS = 3_000;
/**
 * Added to the time between the start of the recording and the start of recognition. Live sentence times come too early: in 7 REAL
 * runs with 4 avatar clips (2026-12-26) a sentence began and ended about 270 ms before the hands did (median of 53 starts and 60 ends).
 */
export const TIME_ANCHOR_CORRECTION_MS = 250;

export const MAX_UPLOAD_BYTES = 100 * 1024 * 1024;
export const MAX_UPLOAD_MS = 300_000;
export const UPLOAD_MIME_TYPES = ['video/mp4', 'video/quicktime', 'video/webm'] as const;
export const POLL_FIRST_MS = 2_000;
export const POLL_MAX_MS = 5_000;
export const POLL_TIMEOUT_MS = 300_000;
export const MAX_POLL_FAILURES = 3;
export const SHARE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const TMP_MAX_AGE_MS = 60 * 60 * 1000;
export const MAX_SHARE_PAGES = 200;
/** Longer than one sentence on purpose: merging in Teacher review has no length cap. 200 such pages fit the share body cap. */
export const MAX_SHARED_PAGE_CHARS = 2_000;
export const MAX_NICKNAME_CHARS = 40;
export const UPLOAD_TIMEOUT_MS = 10 * 60 * 1000;

// The live session
/** The whole recording, from Start to Stop. A batch translation accepts 5 minutes, so this stays a little below. */
export const MAX_RECORDING_MS = 290_000;
/** From Start. Without a live slot by then, the live attempt ends. */
export const MAX_LIVE_WAIT_MS = 100_000;
/** From Start. After this the person can record without live translation. */
export const BUSY_AFTER_MS = 10_000;
/** From Start. Most real starts took 4 to 18 seconds, so only after this is a person at the front of the line told that it is busy. */
export const BUSY_TEXT_AFTER_MS = 20_000;
/** The browser may be waiting for an answer about the camera. After this the screen says so. */
export const CAMERA_QUESTION_AFTER_MS = 3_000;
export const CLOCK_WARN_MS = 15_000;

// Whole-story recognition
/** From the start of recognition. Provisional text that comes later leaves sentences out and makes others up. */
export const LIVE_TEXT_MS = 30_000;
export const LIVE_VIDEO = { maxBitrate: 2_500_000, startKbps: 2_000 } as const;

// A sample signer instead of the camera
/** From the end of the clip until the story stops by itself, so that the last sign is not cut off. */
export const SAMPLE_TAIL_MS = 900;
/** From Stop until recognition stops. The last pictures are still on their way then: a REAL run without this lost its last word. */
export const LIVE_TAIL_MS = 600;

// How far an upload is
/** From the token. A streamed upload that has not begun by then is sent again as an ordinary one, which cannot be counted. */
export const PROGRESS_START_MS = 4_000;
/** Without a new byte for this long, the screen says that the connection is slow. */
export const STILL_AFTER_MS = 15_000;
