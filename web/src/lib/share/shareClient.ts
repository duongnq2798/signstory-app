import { anySignal } from '../anySignal';
import { defaultOnPageHide, defaultUpload } from '../batch/batchClient';
import type { UploadImpl } from '../batch/batchClient';
import type { Bytes } from '../batch/progress';
import type { Book, Page, ShareInfo } from '../book/types';
import { MAX_SHARE_PAGES, MAX_SHARED_PAGE_CHARS, UPLOAD_TIMEOUT_MS } from '../config';
// Not from shareCore: it imports node:crypto, which must never reach the browser bundle.
import { toSharedBook, type SharedBook } from './sharedBook';
import { forget, leftovers, remember } from './leftovers';

export type ShareErrorCode =
  | 'not_approved'
  | 'too_many_pages'
  | 'page_too_long'
  | 'create_failed'
  | 'upload_failed'
  | 'rate_limited'
  | 'revoke_limited'
  | 'network'
  | 'aborted';

export const SHARE_ERROR_COPY: Record<ShareErrorCode, string> = {
  not_approved: 'Approve every sentence before sharing.',
  too_many_pages: 'This book has too many pages to share.',
  /** ShareError fills in {n}, the 1-based page number. */
  page_too_long: 'Page {n} is too long to share. Shorten it in Teacher review.',
  create_failed: 'We could not create the link. Please try again.',
  upload_failed: 'We could not upload the video, so no link was made. Please try again.',
  rate_limited: 'Too many links from this network. Try again later.',
  /** The server refused the revoke, so the family can still open the book. */
  revoke_limited: 'We could not stop sharing yet, so the link still works. Please try again later.',
  network: 'Could not reach the server.',
  aborted: 'The upload was stopped, so no link was made.',
};

/** `message` is always the plain copy for the code, so a panel can show it as it is. */
export class ShareError extends Error {
  code: ShareErrorCode;
  /** The 1-based page number, for page_too_long only. */
  page?: number;
  constructor(code: ShareErrorCode, page?: number) {
    super(SHARE_ERROR_COPY[code].replace('{n}', String(page)));
    this.name = 'ShareError';
    this.code = code;
    this.page = page;
  }
}

const FETCH_TIMEOUT_MS = 15_000;

type Deps = { fetchImpl?: typeof fetch; uploadImpl?: UploadImpl };
type ShareDeps = Deps & {
  onProgress?: (p: Bytes) => void;
  /** Ends a share that is still being made, and takes its link back. After that it does nothing. */
  signal?: AbortSignal;
  onPageHide?: (cb: () => void) => () => void;
};

type SharePayloadResult =
  | { ok: true; payload: SharedBook }
  | { ok: false; reason: 'not_approved' | 'too_many_pages' }
  | { ok: false; reason: 'page_too_long'; page: number };

/** Checks the server's page limits first, so the teacher learns which page to fix instead of seeing a failed request. */
export function buildSharePayload(book: Book, pages: Page[]): SharePayloadResult {
  if (book.status !== 'approved') return { ok: false, reason: 'not_approved' };
  if (pages.length > MAX_SHARE_PAGES) return { ok: false, reason: 'too_many_pages' };
  const payload = toSharedBook(book, pages);
  const long = payload.pages.findIndex((p) => Math.max(p.text.length, p.ink?.length ?? 0) > MAX_SHARED_PAGE_CHARS);
  if (long !== -1) return { ok: false, reason: 'page_too_long', page: long + 1 };
  return { ok: true, payload };
}

function isShareInfo(v: unknown): v is ShareInfo {
  if (typeof v !== 'object' || v === null) return false;
  const o = v as Record<string, unknown>;
  return typeof o.id === 'string' && typeof o.url === 'string' && typeof o.revokeToken === 'string'
    && typeof o.expiresAt === 'number' && Number.isFinite(o.expiresAt);
}

export async function revoke(id: string, revokeToken: string, deps: Deps = {}): Promise<'revoked' | 'gone'> {
  const fetchImpl = deps.fetchImpl ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  let res: Response;
  try {
    res = await fetchImpl(`/api/share/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ revokeToken }),
      keepalive: true, // it is also sent while the page is being left
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
  } catch {
    throw new ShareError('network');
  }
  if (res.ok) return 'revoked';
  if (res.status === 404) return 'gone';
  throw new ShareError(res.status === 429 ? 'revoke_limited' : 'network');
}

/** Long enough for the first request to be answered, also when it was sent while the page was being left. */
const ASK_AGAIN_MS = 20_000;
/** After a refusal. The server allows a limited number of these requests per hour. */
const ASK_LATER_MS = 5 * 60_000;
/** An upload ends after ten minutes. A link that is older and was never finished belonged to a tab that was killed. */
const LOST_AFTER_MS = 60 * 60_000;
/** The shares that this tab is making right now. A computer can sleep for hours in the middle of one. */
const making = new Set<string>();

/**
 * Takes back the links that nobody has and that are still online, because the network was gone, the tab was killed or the book could
 * not be saved. `held`: the links that the saved books have. Those are none of them. `all`: also those whose time has not come yet.
 */
export async function takeBackLeftovers(held: Iterable<string | undefined>, { fetchImpl, all }: Pick<Deps, 'fetchImpl'> & { all?: boolean } = {}): Promise<void> {
  const kept = new Set(held);
  for (const link of leftovers(Date.now())) {
    if (kept.has(link.id)) { forget(link.id); continue; }
    if (navigator.onLine === false || making.has(link.id) || (!all && link.askAt > Date.now())) continue;
    remember(link, Date.now() + ASK_LATER_MS); // first, so that two calls do not both ask
    await revoke(link.id, link.revokeToken, { fetchImpl }).then(() => forget(link.id), () => {});
  }
}

async function makeLink(payload: SharedBook, fetchImpl: typeof fetch): Promise<ShareInfo> {
  let res: Response;
  try {
    res = await fetchImpl('/api/share', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
  } catch {
    throw new ShareError('network');
  }
  if (res.status === 429) throw new ShareError('rate_limited');
  if (!res.ok) throw new ShareError('create_failed');
  const info: unknown = await res.json().catch(() => null);
  if (!isShareInfo(info)) throw new ShareError('create_failed');
  return { id: info.id, url: info.url, expiresAt: info.expiresAt, revokeToken: info.revokeToken, book: payload };
}

/** A finished link that no book will hold. When it cannot be ended now, `takeBackLeftovers` asks again. */
export async function takeBackLink(link: ShareInfo, deps: Deps = {}): Promise<void> {
  remember(link, Date.now() + ASK_AGAIN_MS);
  await revoke(link.id, link.revokeToken, deps).then(() => forget(link.id), () => remember(link, Date.now() + ASK_LATER_MS));
}

/**
 * The link exists before the video is up. Whoever stops or leaves in between takes it back, once; a finished share is never touched.
 * It stays among the unfinished ones until a saved book holds it: only its key can end it.
 */
export async function share(input: { book: Book; pages: Page[]; video: Blob }, deps: ShareDeps = {}): Promise<ShareInfo> {
  const fetchImpl = deps.fetchImpl ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const uploadImpl = deps.uploadImpl ?? defaultUpload;

  const built = buildSharePayload(input.book, input.pages);
  if (!built.ok) throw new ShareError(built.reason, 'page' in built ? built.page : undefined);
  if (deps.signal?.aborted) throw new ShareError('aborted');

  const left = new AbortController();
  const stopListening = (deps.onPageHide ?? defaultOnPageHide)(() => left.abort());
  const quit = anySignal(deps.signal, left.signal);

  let made: ShareInfo | null = null;
  let takenBack: Promise<unknown> | null = null;
  const takeBack = (link: ShareInfo) => {
    if (takenBack) return;
    remember(link, Date.now() + ASK_AGAIN_MS);
    takenBack = revoke(link.id, link.revokeToken, { fetchImpl }).then(() => forget(link.id), () => remember(link, Date.now()));
  };
  let refuse: (e: ShareError) => void;
  const stopped = new Promise<never>((_resolve, reject) => { refuse = reject; });
  stopped.catch(() => {});
  // At once and not after the upload has ended: a page that is being left runs nothing more.
  const onQuit = () => {
    if (made) takeBack(made);
    refuse(new ShareError('aborted'));
  };
  quit.addEventListener('abort', onQuit);

  try {
    const asked = makeLink(built.payload, fetchImpl);
    asked.then((link) => { if (quit.aborted) takeBack(link); }, () => {}); // the answer may come after the person has stopped
    made = await Promise.race([asked, stopped]);
    making.add(made.id);
    remember(made, Date.now() + LOST_AFTER_MS);

    const mime = built.payload.videoMime;
    const upload = uploadImpl(`shares/${made.id}/video`, new Blob([input.video], { type: mime }), {
      contentType: mime,
      clientPayload: JSON.stringify({ revokeToken: made.revokeToken }),
      abortSignal: anySignal(quit, AbortSignal.timeout(UPLOAD_TIMEOUT_MS)),
      onProgress: deps.onProgress,
    });
    await Promise.race([upload, stopped]);
    return made;
  } catch (e) {
    if (e instanceof ShareError) throw e;
    if (made) takeBack(made);
    await takenBack;
    throw new ShareError('upload_failed');
  } finally {
    if (made) making.delete(made.id);
    quit.removeEventListener('abort', onQuit);
    stopListening();
  }
}
