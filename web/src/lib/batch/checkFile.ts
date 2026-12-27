import { MAX_UPLOAD_BYTES, MAX_UPLOAD_MS, UPLOAD_MIME_TYPES } from '../config';

/** The iPhone records in a format that only some browsers know. */
export const CANNOT_OPEN = 'This browser cannot open the video. On an iPhone choose Settings > Camera > Formats > Most Compatible, or open this page in Safari.';
const NOT_A_VIDEO = 'Choose a video file (MP4, MOV or WebM).';

/** What to say about a file that shows no picture. The tip for the iPhone helps nobody who took a document. */
export const troubleWith = (type: string) => (type === '' || type.startsWith('video/') ? CANNOT_OPEN : NOT_A_VIDEO);

export type FileCheck = { ok: true; durationMs: number; mime: string } | { ok: false; message: string };

const BY_EXTENSION: Record<string, string> = {
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
};

/** Other names for a type we accept. Some browsers report .m4v files as video/x-m4v. */
const SAME_AS: Record<string, string> = { 'video/x-m4v': 'video/mp4' };

function baseMime(type: string): string {
  return type.split(';')[0].trim().toLowerCase();
}

export async function checkUploadFile(
  file: { type: string; size: number; name: string },
  probeDuration: () => Promise<number | null>,
): Promise<FileCheck> {
  let mime = baseMime(file.type);
  if (!mime) {
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    mime = BY_EXTENSION[ext] ?? '';
  }
  mime = SAME_AS[mime] ?? mime;
  if (!(UPLOAD_MIME_TYPES as readonly string[]).includes(mime)) {
    return { ok: false, message: NOT_A_VIDEO };
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return { ok: false, message: 'This video is larger than 100 MB.' };
  }
  const durationMs = await probeDuration();
  if (durationMs === null || !Number.isFinite(durationMs) || durationMs <= 0) {
    return { ok: false, message: CANNOT_OPEN };
  }
  if (durationMs > MAX_UPLOAD_MS) {
    return { ok: false, message: 'This video is longer than 5 minutes.' };
  }
  return { ok: true, durationMs, mime };
}

/** Browser only: reads a video's duration from a detached element. Null on error, timeout or bad duration. */
export function probeDurationMs(file: Blob, timeoutMs = 10_000): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    const done = (value: number | null) => {
      clearTimeout(timer);
      video.removeEventListener('loadedmetadata', onLoaded);
      video.removeEventListener('error', onError);
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
      resolve(value);
    };
    const onLoaded = () =>
      done(Number.isFinite(video.duration) && video.duration > 0 ? Math.round(video.duration * 1000) : null);
    const onError = () => done(null);
    const timer = setTimeout(() => done(null), timeoutMs);
    video.preload = 'metadata';
    video.muted = true;
    video.addEventListener('loadedmetadata', onLoaded);
    video.addEventListener('error', onError);
    video.src = url;
  });
}
