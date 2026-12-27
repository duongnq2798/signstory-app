// MOCKED: a file store for family links, so /s/[id] can be opened without the real one. The app has to be started for it:
//   VERCEL_BLOB_API_URL=http://localhost:3341 BLOB_READ_WRITE_TOKEN=vercel_blob_rw_mocked_mocked FAMILY_LIMIT_PER_IP_HOUR=100000 npx next start
// The sentences are FIXTURES, not IRIS output, and the clip shows nobody.
import { createServer } from 'node:http';
import { FIXTURE } from './seed.mjs';
import { makeTestClip } from './testClip.mjs';

export const BLOB_URL = process.env.VERCEL_BLOB_API_URL ?? 'http://localhost:3341';
const STEP_MS = 2_000;
const OWN = ['I went to see my grandma on Saturday.', 'Her garden is as big as our school yard!', 'We picked red tomatoes and ate them there.'];
const LONG = 'We found a small boat near the lake, and my uncle said that it was older than he was, so we cleaned it, painted it blue, and waited the whole summer for a day with enough wind to try it.';

const pageOf = (i, more = {}) => ({ text: FIXTURE[i % FIXTURE.length], startMs: i * STEP_MS, endMs: i * STEP_MS + 1_600, ...more });
const bookOf = (pages, more = {}) => ({ title: 'MOCKED: My Grandmother’s Garden', authorNickname: 'Maya', videoMime: 'video/webm', checkedByStudent: true, pages, ...more });
/** Every kind of page once: in ink, in pencil, reworded, told in ASL, long. */
const six = [
  pageOf(0, { ink: OWN[0] }), pageOf(1, { ink: OWN[1], by: 'teacher' }), pageOf(2), pageOf(3, { by: 'teacher' }),
  { ...pageOf(4), text: '', asl: true }, pageOf(5, { text: LONG }),
];
/** By name. A link is made of the name, see `familyPath`. */
export const SHARES = {
  six: bookOf(six),
  one: bookOf([pageOf(0, { text: 'Hello.' })], { title: 'MOCKED: Hello', authorNickname: undefined }),
  twelve: bookOf(Array.from({ length: 12 }, (_, i) => pageOf(i, i % 2 ? { ink: OWN[i % 3] } : {}))),
  /** Shared before there was pencil and ink: only text and times. */
  old: { title: 'MOCKED: The lost dog', authorNickname: 'Mia', videoMime: 'video/webm', pages: [pageOf(0), pageOf(1)] },
  /** The first page has 40 words and the title is long. */
  wordy: bookOf([pageOf(0, { text: `${LONG} It was cold.`, ink: `${LONG} It was cold.` }), pageOf(1)], { title: 'MOCKED: The very long summer my grandma and I built a garden near the lake' }),
  novideo: bookOf(six),
  sample: bookOf(six.slice(0, 4), { sample: true, authorNickname: undefined }),
};
export const familyPath = (name) => `/s/${name.padEnd(22, '0')}`;

/** Answers the two questions of `readShare`: where is this file, and what is in it. */
export async function startMockBlob() {
  const clip = await makeTestClip(24);
  const meta = { createdAt: Date.now(), expiresAt: Date.now() + 7 * 86_400_000, revokeHash: 'a'.repeat(64) };
  const server = createServer((req, res) => {
    const url = new URL(req.url, BLOB_URL);
    const asked = url.searchParams.get('url');
    const [, id, file] = /^\/?shares\/(\w{22})\/(meta\.json|book\.json|video)$/.exec(asked ?? url.pathname.slice(1)) ?? [];
    const name = id?.replace(/0+$/, '');
    const cors = { 'access-control-allow-origin': '*' };
    if (!SHARES[name] || (file === 'video' && name === 'novideo')) {
      res.writeHead(404, { 'content-type': 'application/json' }).end(JSON.stringify({ error: { code: 'not_found', message: 'MOCKED' } }));
    } else if (asked) {
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
        url: `${BLOB_URL}/shares/${id}/${file}`, downloadUrl: '', pathname: asked, contentType: '', contentDisposition: '', cacheControl: '',
        size: 1, uploadedAt: new Date(0).toISOString(), etag: '',
      }));
    } else if (file !== 'video') {
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(file === 'meta.json' ? meta : SHARES[name]));
    } else {
      const [, a, b] = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? '') ?? [];
      const from = Number(a ?? 0);
      const to = b ? Math.min(Number(b), clip.length - 1) : clip.length - 1;
      const range = a === undefined ? {} : { 'content-range': `bytes ${from}-${to}/${clip.length}` };
      res.writeHead(a === undefined ? 200 : 206, { ...cors, ...range, 'content-type': 'video/webm', 'accept-ranges': 'bytes', 'content-length': to - from + 1 });
      res.end(clip.subarray(from, to + 1));
    }
  });
  await new Promise((resolve, reject) => { server.once('error', reject).listen(Number(new URL(BLOB_URL).port), resolve); });
  return { stop: () => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); }) };
}
