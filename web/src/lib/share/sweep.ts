import 'server-only';
import { TMP_MAX_AGE_MS } from '../config';
import { isExpired, isShareId, type ShareMeta } from './shareCore';

export type BlobEntry = { pathname: string; uploadedAt: number };

/**
 * Returns the pathnames to delete.
 * metas.get(id): undefined = could not be read this run (keep); null = absent or invalid
 * (half-finished share, delete when its oldest blob is stale); ShareMeta = delete when expired.
 */
export function planSweep(
  blobs: BlobEntry[],
  metas: Map<string, ShareMeta | null>,
  now: number,
): string[] {
  const del: string[] = [];
  const folders = new Map<string, BlobEntry[]>();

  for (const b of blobs) {
    if (b.pathname.startsWith('tmp/')) {
      if (now - b.uploadedAt > TMP_MAX_AGE_MS) del.push(b.pathname);
      continue;
    }
    const m = /^shares\/([^/]+)\/([^/]+)$/.exec(b.pathname);
    if (!m || !isShareId(m[1])) continue;
    const list = folders.get(m[1]);
    if (list) list.push(b);
    else folders.set(m[1], [b]);
  }

  for (const [id, entries] of folders) {
    const meta = metas.get(id);
    if (meta === undefined) continue;
    const drop =
      meta === null
        ? now - Math.min(...entries.map((e) => e.uploadedAt)) > TMP_MAX_AGE_MS
        : isExpired(meta, now);
    if (drop) for (const e of entries) del.push(e.pathname);
  }
  return del;
}
