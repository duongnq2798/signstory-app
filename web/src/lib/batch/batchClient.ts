import { put } from '@vercel/blob/client';
import { anySignal } from '../anySignal';
import { signedPart } from '../capture/recordedMp4';
import {
  MAX_POLL_FAILURES, POLL_FIRST_MS, POLL_MAX_MS, POLL_TIMEOUT_MS, PROGRESS_START_MS, UPLOAD_MIME_TYPES, UPLOAD_TIMEOUT_MS,
} from '../config';
import { consentHeaders, withdrawConsent } from '../consent';
import type { Segment } from '../book/types';
import type { Bytes } from './progress';

export type BatchErrorCode =
  | 'upload_failed'
  | 'unsupported_media'
  | 'credits_exhausted'
  | 'translation_off'
  | 'busy'
  | 'rate_limited'
  | 'consent_required'
  | 'timeout'
  | 'failed'
  | 'network'
  | 'aborted';

export const BATCH_ERROR_COPY: Record<BatchErrorCode, string> = {
  upload_failed: 'We could not upload this video. Please try again in a few minutes.',
  unsupported_media: "This video format can't be translated. Try an MP4 file.",
  credits_exhausted: 'Translation is off right now.',
  translation_off: 'Translation is off right now.',
  busy: 'Translation is busy. Try again later.',
  rate_limited: 'Too many translations from this network. Try again later.',
  consent_required: 'Please accept the terms first.',
  timeout: 'Translation took too long. Your video is still on this device.',
  failed: 'Translation did not work for this video.',
  network: 'Could not reach the server.',
  aborted: 'Translation was stopped.',
};

export class BatchError extends Error {
  code: BatchErrorCode;
  constructor(code: BatchErrorCode) {
    super(BATCH_ERROR_COPY[code]);
    this.name = 'BatchError';
    this.code = code;
  }
}

export type BatchPhase = 'uploading' | 'translating';

/** Must reject as soon as `abortSignal` aborts: nothing else ends the upload on Stop, at the deadline or when the page is left. */
export type UploadImpl = (
  pathname: string,
  body: Blob,
  opts: { contentType: string; clientPayload?: string; abortSignal?: AbortSignal; onProgress?: (p: Bytes) => void },
) => Promise<{ url: string }>;

export type BatchDeps = {
  uploadImpl?: UploadImpl;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  now?: () => number;
  onPhase?: (p: BatchPhase) => void;
  /** How far the upload is. It may never be called: not every connection can count. */
  onProgress?: (p: Bytes) => void;
  /** Calls back when the page is closed or left. Returns the function that stops listening. */
  onPageHide?: (cb: () => void) => () => void;
  signal?: AbortSignal;
  /** For a recording of ours: where the signing begins. The time before it is not sent. The sentences keep the times of the whole recording. */
  fromMs?: number;
};

const FETCH_TIMEOUT_MS = 15_000;
const EXT: Record<string, string> = { 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm' };

/** The token request of the SDK's `upload`, made here: `upload` hides why it was refused, and does not stop it on abort. */
async function uploadToken(pathname: string, clientPayload: string | undefined, signal: AbortSignal | undefined): Promise<string> {
  const res = await fetch('/api/blob/upload', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...consentHeaders() },
    body: JSON.stringify({ type: 'blob.generate-client-token', payload: { pathname, clientPayload: clientPayload ?? null, multipart: false } }),
    signal,
  });
  if (!res.ok) throw await refusal(res);
  return ((await res.json()) as { clientToken: string }).clientToken;
}

type Send = (file: Blob, signal?: AbortSignal, onUploadProgress?: (p: Bytes) => void) => Promise<{ url: string }>;

const PIECE_BYTES = 64 * 1024;

/**
 * A copy of the file whose stream gives one small piece at a time. The SDK counts what the browser takes from the stream, and the
 * stream of a plain Blob gives 2 MB at once: the number would say 80 while nothing has left the device.
 */
function inPieces(file: Blob, { onStream, onTaken }: { onStream: () => void; onTaken: () => void }): Blob {
  const copy = file.slice(0, file.size, file.type);
  copy.stream = () => {
    onStream();
    let at = 0;
    return new ReadableStream<Uint8Array<ArrayBuffer>>({
      async pull(c) {
        if (at > 0) onTaken(); // the browser asks for more only when it has passed the first piece on
        if (at >= file.size) return c.close();
        const piece = new Uint8Array(await file.slice(at, at + PIECE_BYTES).arrayBuffer());
        at += piece.byteLength;
        c.enqueue(piece);
      },
    }, { highWaterMark: 0 });
  };
  return copy;
}

/**
 * Chromium can only count a file that it sends as a stream, and a stream needs HTTP/2. Behind a filter that speaks HTTP/1.1 such a
 * request fails at once, and the SDK repeats it for minutes. So a stream that does not begin is given up, and the file is sent the
 * ordinary way, without a number. Other browsers count without a stream, and nothing is given up there.
 */
async function sendCounted(send: Send, file: Blob, onProgress: (p: Bytes) => void, signal: AbortSignal | undefined): Promise<{ url: string }> {
  const noStream = new AbortController();
  let streams = 0;
  let begun = false;
  const giveUp = () => { if (streams > 0 && !begun) noStream.abort(); };
  const timer = setTimeout(giveUp, PROGRESS_START_MS);
  const counted = inPieces(file, {
    onStream: () => { if (++streams > 1) giveUp(); }, // a second stream: the first request has failed
    onTaken: () => { begun = true; },
  });
  try {
    return await send(counted, anySignal(signal, noStream.signal), (p) => { if (!noStream.signal.aborted) onProgress(p); });
  } catch (e) {
    if (!noStream.signal.aborted || signal?.aborted) throw e;
  } finally {
    clearTimeout(timer);
  }
  return send(file, signal);
}

export const defaultUpload: UploadImpl = async (pathname, body, { contentType, clientPayload, abortSignal, onProgress }) => {
  const token = await uploadToken(pathname, clientPayload, abortSignal);
  const send: Send = (file, signal, onUploadProgress) =>
    put(pathname, file, { access: 'public', token, contentType, abortSignal: signal, onUploadProgress });
  const { url } = await (onProgress ? sendCounted(send, body, onProgress, abortSignal) : send(body, abortSignal));
  return { url };
};

function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new BatchError('aborted'));
    const onAbort = () => {
      clearTimeout(t);
      reject(new BatchError('aborted'));
    };
    const t = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export function defaultOnPageHide(cb: () => void): () => void {
  window.addEventListener('pagehide', cb);
  return () => window.removeEventListener('pagehide', cb);
}

/** Rejects when Stop is pressed. */
function stopped(signal: AbortSignal | undefined): Promise<never> {
  return new Promise((_resolve, reject) => {
    signal?.addEventListener('abort', () => reject(new BatchError('aborted')), { once: true });
  });
}

function mapCode(code: unknown): BatchErrorCode {
  switch (code) {
    case 'credits_exhausted':
    case 'translation_off':
    case 'busy':
    case 'rate_limited':
    case 'consent_required':
    case 'unsupported_media':
      return code;
    case 'translate_timeout':
      return 'timeout';
    case 'canceled': // by us, when the page was left and then came back
      return 'aborted';
    default:
      return 'failed';
  }
}

async function errorCodeOf(res: Response): Promise<BatchErrorCode> {
  try {
    const body = (await res.json()) as { error?: { code?: unknown } };
    return mapCode(body?.error?.code);
  } catch {
    return 'failed';
  }
}

/** Our error for a refused request. When the server asks for the consent, it is withdrawn here, so the question comes back. */
async function refusal(res: Response): Promise<BatchError> {
  const code = await errorCodeOf(res);
  if (code === 'consent_required') withdrawConsent();
  return new BatchError(code);
}

export async function translateFile(file: Blob, deps: BatchDeps = {}): Promise<Segment[]> {
  const { signal, onPhase } = deps;
  const uploadImpl = deps.uploadImpl ?? defaultUpload;
  const fetchImpl = deps.fetchImpl ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const sleep = deps.sleep ?? defaultSleep;
  const now = deps.now ?? Date.now;
  const onPageHide = deps.onPageHide ?? defaultOnPageHide;

  const throwIfAborted = () => {
    if (signal?.aborted) throw new BatchError('aborted');
  };
  const request = async (url: string, init: RequestInit): Promise<Response> => {
    throwIfAborted();
    try {
      return await fetchImpl(url, { ...init, signal: anySignal(init.signal ?? undefined, AbortSignal.timeout(FETCH_TIMEOUT_MS)) });
    } catch {
      throwIfAborted();
      throw new BatchError('network');
    }
  };
  /** Nobody waits for the answer, and `keepalive` lets the request outlive the page. */
  const sendDelete = async (url: string, body?: object): Promise<void> => {
    try {
      await fetchImpl(url, {
        method: 'DELETE', keepalive: true, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body),
      });
    } catch {
      // The result does not depend on it. The daily sweep takes a copy that is left behind.
    }
  };

  const mime = file.type.split(';')[0].trim().toLowerCase();
  if (!(UPLOAD_MIME_TYPES as readonly string[]).includes(mime)) throw new BatchError('unsupported_media');
  const { video, startMs } = deps.fromMs === undefined ? { video: file, startMs: 0 } : await signedPart(file, deps.fromMs);
  throwIfAborted();

  // As soon as the copy has an address, it is deleted once, however this ends. A job that still runs is cancelled first.
  let blobUrl: string | null = null;
  let runningJob: string | null = null;
  let cleanedUp = false;
  const cleanUp = () => {
    if (cleanedUp || blobUrl === null) return;
    cleanedUp = true;
    if (runningJob) void sendDelete(runningJob);
    void sendDelete('/api/blob/tmp', { blobUrl });
  };
  /** Stop does not end this request: the job it starts can only be cancelled by its id. */
  const startJob = async (): Promise<string> => {
    const res = await request('/api/translate', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...consentHeaders() },
      body: JSON.stringify({ blobUrl }),
    });
    if (!res.ok) throw await refusal(res);
    const body = (await res.json().catch(() => null)) as { id?: unknown } | null;
    if (typeof body?.id !== 'string' || !body.id) throw new BatchError('failed');
    const job = `/api/translate/${encodeURIComponent(body.id)}`;
    if (cleanedUp) void sendDelete(job);
    else runningJob = job;
    return job;
  };

  // Leaving ends the upload too. A page that is kept for the Back button runs nothing more, but its upload would go on.
  const left = new AbortController();
  const stopListening = onPageHide(() => { left.abort(); cleanUp(); });
  try {
    onPhase?.('uploading');
    const name = crypto.randomUUID();
    // One deadline for both attempts, so a stalled connection ends with an error instead of hanging.
    const uploadSignal = anySignal(signal, left.signal, AbortSignal.timeout(UPLOAD_TIMEOUT_MS));
    for (let attempt = 0; attempt < 2 && blobUrl === null && !uploadSignal.aborted; attempt++) {
      const pathname = `tmp/${name}${attempt ? '-2' : ''}.${EXT[mime]}`; // another one, because the first can have come through after all
      try {
        blobUrl = (await uploadImpl(pathname, video, { contentType: mime, abortSignal: uploadSignal, onProgress: deps.onProgress })).url;
      } catch (e) {
        if (e instanceof BatchError && (e.code === 'consent_required' || e.code === 'translation_off')) throw e;
        // The loop tries once more, unless its signal ended the upload.
      }
    }
    if (signal?.aborted || left.signal.aborted) throw new BatchError('aborted');
    if (blobUrl === null) throw new BatchError('upload_failed');

    onPhase?.('translating');
    const job = await Promise.race([startJob(), stopped(signal)]);

    const startedAt = now();
    let delay = POLL_FIRST_MS;
    let failures = 0;
    for (;;) {
      throwIfAborted();
      if (now() - startedAt >= POLL_TIMEOUT_MS) throw new BatchError('timeout');
      try {
        await sleep(delay, signal);
      } catch {
        throw new BatchError('aborted');
      }
      throwIfAborted();
      delay = Math.min(Math.round(delay * 1.5), POLL_MAX_MS);

      let res: Response | null = null;
      try {
        res = await request(job, { method: 'GET', signal });
      } catch (e) {
        if (e instanceof BatchError && e.code === 'aborted') throw e;
      }
      if (res === null || res.status >= 500 || res.status === 429) {
        // A limit is not a lost connection: say which one it was.
        if (++failures >= MAX_POLL_FAILURES) throw new BatchError(res?.status === 429 ? await errorCodeOf(res) : 'network');
        continue;
      }
      if (!res.ok) throw new BatchError(await errorCodeOf(res));
      let body: { status?: string; segments?: Segment[]; code?: string };
      try {
        body = await res.json();
      } catch {
        throwIfAborted();
        if (++failures >= MAX_POLL_FAILURES) throw new BatchError('network');
        continue;
      }
      failures = 0;
      if (body.status === 'completed' || body.status === 'failed') runningJob = null;
      if (body.status === 'completed') {
        const segments = Array.isArray(body.segments) ? body.segments : [];
        return segments.map((s) => ({ ...s, startMs: s.startMs + startMs, endMs: s.endMs + startMs }));
      }
      if (body.status === 'failed') throw new BatchError(mapCode(body.code));
    }
  } finally {
    stopListening();
    cleanUp();
  }
}
