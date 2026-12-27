import { describe, expect, it } from 'vitest';
import { MAX_UPLOAD_BYTES, UPLOAD_MIME_TYPES } from '@/lib/config';
import { uploadPolicy } from './uploadPolicy';

const deps = { checkShare: async () => null };

describe('MOCKED: uploadPolicy', () => {
  it('grants a tmp path', async () => {
    expect(await uploadPolicy('tmp/clip.mp4', null, deps)).toEqual({
      ok: true,
      grant: { allowedContentTypes: [...UPLOAD_MIME_TYPES], maximumSizeInBytes: MAX_UPLOAD_BYTES, addRandomSuffix: false },
    });
  });

  it.each(['other/x.mp4', 'tmp/../shares/x', 'tmp/', 'tmp/a/b', 'tmp/.hidden', '/tmp/x', `tmp/${'a'.repeat(200)}`])(
    'refuses bad path %s',
    async (path) => {
      expect(await uploadPolicy(path, null, deps)).toEqual({ ok: false, reason: 'bad_path' });
    },
  );

  describe('share branch', () => {
    const ID = 'C'.repeat(22);
    const ok = async (id: string, t: string) => (id === ID && t === 'good' ? { videoMime: 'video/webm' } : null);
    const sdeps = { checkShare: ok };
    const payload = (t: unknown) => JSON.stringify({ revokeToken: t });

    it('grants with a correct token', async () => {
      expect(await uploadPolicy(`shares/${ID}/video`, payload('good'), sdeps)).toEqual({
        ok: true,
        grant: { allowedContentTypes: ['video/webm'], maximumSizeInBytes: MAX_UPLOAD_BYTES, addRandomSuffix: false },
      });
    });
    it('not_allowed for a wrong token or an unknown/expired share', async () => {
      expect(await uploadPolicy(`shares/${ID}/video`, payload('bad'), sdeps)).toEqual({ ok: false, reason: 'not_allowed' });
      expect(await uploadPolicy(`shares/${ID}/video`, payload('good'), { checkShare: async () => null })).toEqual({ ok: false, reason: 'not_allowed' });
    });
    it.each([[null], ['{nope'], ['[]'], ['{}'], [JSON.stringify({ revokeToken: 5 })]])('bad_payload for %s', async (cp) => {
      expect(await uploadPolicy(`shares/${ID}/video`, cp, sdeps)).toEqual({ ok: false, reason: 'bad_payload' });
    });
    it.each([`shares/${ID}/other`, 'shares/abc/video', `shares/${ID}/video/x`, `shares/${ID}/`, `shares/${ID}/video/../meta.json`, `shares//video`])(
      'bad_path for %s',
      async (path) => {
        expect(await uploadPolicy(path, payload('good'), sdeps)).toEqual({ ok: false, reason: 'bad_path' });
      },
    );
  });
});
