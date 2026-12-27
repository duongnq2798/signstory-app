import { describe, it, expect } from 'vitest';
import { blobStoreHost, isTmpBlobUrl } from './blobUrls';

const HOST = 'abc123.public.blob.vercel-storage.com';

describe('blobStoreHost', () => {
  it('MOCKED: derives the lower-cased public host from a token', () => {
    expect(blobStoreHost('vercel_blob_rw_AbC123_secret')).toBe(HOST);
  });
  it('MOCKED: returns null for empty or malformed tokens', () => {
    expect(blobStoreHost('')).toBeNull();
    expect(blobStoreHost('nope')).toBeNull();
    expect(blobStoreHost('vercel_blob_rw__secret')).toBeNull();
    expect(blobStoreHost('vercel_blob_rw_abc')).toBeNull();
  });
});

describe('isTmpBlobUrl', () => {
  it('MOCKED: accepts a tmp URL on the store host', () => {
    expect(isTmpBlobUrl(`https://${HOST}/tmp/x-k3j.mp4`, HOST)).toBe(true);
  });
  it.each([
    ['http scheme', `http://${HOST}/tmp/x.mp4`],
    ['another host', 'https://other.public.blob.vercel-storage.com/tmp/x.mp4'],
    ['host in path of another host', `https://evil.com/${HOST}/tmp/x.mp4`],
    ['host as a prefix of another host', `https://${HOST}.evil.com/tmp/x.mp4`],
    ['shares path', `https://${HOST}/shares/x/video`],
    ['dot-dot under shares', `https://${HOST}/shares/ID/video/../../../tmp/x`],
    ['encoded dot-dot under shares', `https://${HOST}/shares/ID/video/%2e%2e/%2e%2e/%2e%2e/tmp/x`],
    ['dot-dot traversal', `https://${HOST}/tmp/../shares/x`],
    ['encoded slash traversal', `https://${HOST}/tmp/%2F..%2Fshares/x`],
    ['nested tmp path', `https://${HOST}/tmp/a/b.mp4`],
    ['query string', `https://${HOST}/tmp/x.mp4?a=1`],
    ['user info', `https://user:pw@${HOST}/tmp/x.mp4`],
    ['not a URL', 'not a url'],
    ['empty', ''],
  ])('MOCKED: rejects %s', (_n, url) => {
    expect(isTmpBlobUrl(url, HOST)).toBe(false);
  });
});
