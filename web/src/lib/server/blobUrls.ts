import 'server-only';

const TOKEN_RE = /^vercel_blob_rw_([A-Za-z0-9]+)_.+$/;
/** One safe path segment. Shared with uploadPolicy so the two tmp rules stay the same. */
export const TMP_NAME_PATTERN = '[A-Za-z0-9][A-Za-z0-9._-]*';
const TMP_PATH_RE = new RegExp(`^/tmp/${TMP_NAME_PATTERN}$`);

/** The one timeout for every server-side Blob call and share JSON read. */
export const BLOB_TIMEOUT_MS = 10_000;

/** The one place the Blob read-write token is read; passed explicitly to every server-side Blob call. */
export function blobToken(): string | undefined {
  return process.env.BLOB_READ_WRITE_TOKEN || undefined;
}

/** Public host of the Blob store a read-write token belongs to, or null if the token is malformed. */
export function blobStoreHost(token: string): string | null {
  const m = TOKEN_RE.exec(token);
  return m ? `${m[1].toLowerCase()}.public.blob.vercel-storage.com` : null;
}

/** True only for an https URL on exactly `host`, one safe segment under /tmp/, no query, no user info. */
export function isTmpBlobUrl(url: string, host: string): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  return (
    u.protocol === 'https:' &&
    u.hostname === host &&
    u.port === '' &&
    u.username === '' &&
    u.password === '' &&
    u.search === '' &&
    u.hash === '' &&
    u.href === url &&
    TMP_PATH_RE.test(u.pathname) &&
    !u.pathname.includes('..')
  );
}
