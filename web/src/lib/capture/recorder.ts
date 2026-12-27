export const MIME_PREFERENCE = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'] as const;

export function pickMimeType(isSupported: (t: string) => boolean, forced?: string): string | undefined {
  if (forced && isSupported(forced)) return forced;
  return MIME_PREFERENCE.find((t) => isSupported(t));
}

export const STOP_TIMEOUT_MS = 3000;

export type Recording = { blob: Blob; mime: string; durationMs: number };
/** `t0` is where the recording begins, on the clock of `performance.now()`. */
export type RecordingHandle = { readonly t0: number; readonly mime: string | undefined; stop(): Promise<Recording> };

export function startRecording(stream: MediaStream, opts: { mime?: string } = {}): RecordingHandle {
  const mime = pickMimeType((t) => MediaRecorder.isTypeSupported(t), opts.mime);
  const rec = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: 1_000_000 });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };
  let recError = false;
  rec.onerror = () => { recError = true; };
  // The file begins with the next camera picture after this call. The "start" event is no use: it came up to 1.6 seconds later.
  const t0 = performance.now();
  rec.start(1000);

  const finish = (): Recording => {
    const type = rec.mimeType || mime || 'video/webm';
    return { blob: new Blob(chunks, { type }), mime: type, durationMs: performance.now() - t0 };
  };

  let stopPromise: Promise<Recording> | null = null;
  const stop = (): Promise<Recording> => {
    if (stopPromise) return stopPromise;
    stopPromise = new Promise<Recording>((resolve, reject) => {
      if (recError) { reject(new Error('Recording failed')); return; }
      if (rec.state === 'inactive') { resolve(finish()); return; }
      const timer = setTimeout(() => resolve(finish()), STOP_TIMEOUT_MS);
      rec.onstop = () => {
        clearTimeout(timer);
        if (recError) reject(new Error('Recording failed')); else resolve(finish());
      };
      rec.stop();
    });
    return stopPromise;
  };

  return {
    t0,
    mime,
    stop,
  };
}
