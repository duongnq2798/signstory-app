import 'server-only';
import { MAX_UPLOAD_BYTES, UPLOAD_MIME_TYPES } from '@/lib/config';
import { isShareId } from '@/lib/share/shareCore';
import { TMP_NAME_PATTERN } from './blobUrls';

export type UploadGrant = { allowedContentTypes: string[]; maximumSizeInBytes: number; addRandomSuffix: boolean };
export type UploadDecision = { ok: true; grant: UploadGrant } | { ok: false; reason: 'bad_path' | 'bad_payload' | 'not_allowed' };
export type UploadPolicyDeps = {
  checkShare(id: string, revokeToken: string): Promise<{ videoMime: string } | null>;
};

const MAX_PATH_CHARS = 200;
// Same character rule as isTmpBlobUrl's path (blobUrls.ts).
const TMP_PATH_RE = new RegExp(`^tmp/${TMP_NAME_PATTERN}$`);

export type UploadPolicy = (pathname: string, clientPayload: string | null, deps: UploadPolicyDeps) => Promise<UploadDecision>;

const SHARE_PATH_RE = /^shares\/([A-Za-z0-9_-]{22})\/video$/;

function parseRevokeToken(clientPayload: string | null): string | null {
  if (clientPayload === null) return null;
  try {
    const p: unknown = JSON.parse(clientPayload);
    const t = typeof p === 'object' && p !== null ? (p as { revokeToken?: unknown }).revokeToken : undefined;
    return typeof t === 'string' ? t : null;
  } catch {
    return null;
  }
}

export const uploadPolicy: UploadPolicy = async (pathname, clientPayload, deps) => {
  if (pathname.length > MAX_PATH_CHARS) return { ok: false, reason: 'bad_path' };
  if (pathname.startsWith('shares/')) {
    const m = SHARE_PATH_RE.exec(pathname);
    if (!m || !isShareId(m[1])) return { ok: false, reason: 'bad_path' };
    const token = parseRevokeToken(clientPayload);
    if (token === null) return { ok: false, reason: 'bad_payload' };
    const share = await deps.checkShare(m[1], token);
    if (!share) return { ok: false, reason: 'not_allowed' };
    return {
      ok: true,
      grant: { allowedContentTypes: [share.videoMime], maximumSizeInBytes: MAX_UPLOAD_BYTES, addRandomSuffix: false },
    };
  }
  if (!TMP_PATH_RE.test(pathname) || pathname.includes('..')) return { ok: false, reason: 'bad_path' };
  return {
    ok: true, // one file for each counted request: with a random suffix, one token could store many
    grant: { allowedContentTypes: [...UPLOAD_MIME_TYPES], maximumSizeInBytes: MAX_UPLOAD_BYTES, addRandomSuffix: false },
  };
};
