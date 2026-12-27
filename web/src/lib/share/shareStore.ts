import 'server-only';
import { BlobNotFoundError, del, head, put } from '@vercel/blob';
import { BLOB_TIMEOUT_MS, blobToken } from '../server/blobUrls';
import { isExpired, isShareId, tokenMatches, validateSharedBook, type SharedBook, type ShareMeta } from './shareCore';

const signal = () => AbortSignal.timeout(BLOB_TIMEOUT_MS);
const HEX64 = /^[0-9a-f]{64}$/;

/**
 * Everything a share can hold. The names are fixed (no random suffix), so reads use `head`, a Simple Operation.
 * Never `list` here: it is an Advanced Operation, and on the Hobby plan using those up locks the store for 30 days.
 */
const SHARE_FILES = ['meta.json', 'book.json', 'video'] as const;
type ShareFile = (typeof SHARE_FILES)[number];
const pathOf = (id: string, file: ShareFile) => `shares/${id}/${file}`;

/** The file's public URL, or null when it does not exist. Throws on any other Blob failure. */
async function urlOf(id: string, file: ShareFile): Promise<string | null> {
  try {
    return (await head(pathOf(id, file), { token: blobToken(), abortSignal: signal() })).url;
  } catch (e) {
    if (e instanceof BlobNotFoundError) return null;
    throw e;
  }
}

/** Undefined when the file does not exist or is not valid JSON. Throws on a Blob failure and on a non-OK or failed fetch. */
async function readJson(id: string, file: 'meta.json' | 'book.json'): Promise<unknown> {
  const url = await urlOf(id, file);
  if (url === null) return undefined;
  const res = await fetch(url, { cache: 'no-store', signal: signal() });
  if (!res.ok) throw new Error(`fetch ${res.status}`);
  const text = await res.text();
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

function asMeta(v: unknown): ShareMeta | null {
  if (typeof v !== 'object' || v === null) return null;
  const { createdAt, expiresAt, revokeHash } = v as Record<string, unknown>;
  if (typeof createdAt !== 'number' || !Number.isFinite(createdAt)) return null;
  if (typeof expiresAt !== 'number' || !Number.isFinite(expiresAt)) return null;
  if (typeof revokeHash !== 'string' || !HEX64.test(revokeHash)) return null;
  return { createdAt, expiresAt, revokeHash };
}

export async function writeShare(id: string, meta: ShareMeta, book: SharedBook): Promise<void> {
  const opts = () =>
    ({ access: 'public', addRandomSuffix: false, contentType: 'application/json', token: blobToken(), abortSignal: signal() }) as const;
  // book.json first: a share only exists once meta.json is there.
  await put(pathOf(id, 'book.json'), JSON.stringify(book), opts());
  await put(pathOf(id, 'meta.json'), JSON.stringify(meta), opts());
}

/** Meta only, expired or not. Null for a bad id, missing or invalid meta. Throws on Blob or network failure. */
export async function readMeta(id: string): Promise<ShareMeta | null> {
  if (!isShareId(id)) return null;
  return asMeta(await readJson(id, 'meta.json'));
}

export async function readShare(
  id: string,
  now: number,
): Promise<{ meta: ShareMeta; book: SharedBook; videoUrl: string | null } | null> {
  const meta = await readMeta(id); // on its own first, so an unknown id costs a single operation
  if (!meta || isExpired(meta, now)) return null;
  const [json, videoUrl] = await Promise.all([readJson(id, 'book.json'), urlOf(id, 'video')]);
  const v = validateSharedBook(json);
  return v.ok ? { meta, book: v.book, videoUrl } : null;
}

/** `del` takes pathnames and ignores the ones that do not exist, so there is nothing to look up first. */
export async function deleteShare(id: string): Promise<void> {
  if (!isShareId(id)) return;
  await del(SHARE_FILES.map((file) => pathOf(id, file)), { token: blobToken(), abortSignal: signal() });
}

export async function checkShare(id: string, revokeToken: string, now: number): Promise<{ videoMime: string } | null> {
  const share = await readShare(id, now);
  if (!share || !tokenMatches(revokeToken, share.meta.revokeHash)) return null;
  return { videoMime: share.book.videoMime };
}
