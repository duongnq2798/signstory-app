// /sign, /sample and /record. The sample states need ffmpeg: the clip is a test picture made here.
import { ADMITTED, DELTA, say, STORY, WAITING } from '../lib/mockLive.mjs';
import { makeTestClip } from '../lib/testClip.mjs';

const press = (page, name) => page.getByRole('button', { name, exact: true }).click();
const start = async (page) => { await press(page, 'Start'); await page.getByText('Wait', { exact: true }).waitFor(); };
const signing = async (page) => {
  await start(page);
  await say(page, ADMITTED);
  await say(page, DELTA(`${STORY[1]} MOCKED: then my friend came to our house, and we walked to the park together.`));
};
const refused = (code) => async (page) => {
  await page.route('**/api/realtime/session', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code, message: 'MOCKED' } }) }));
  await press(page, 'Start');
  await page.getByText('Live translation did not start').waitFor();
};
let clip;
const withClip = async (page) => {
  clip ??= makeTestClip(8);
  const body = await clip;
  await page.route((url) => url.protocol.startsWith('http'), (route) => (route.request().resourceType() === 'media'
    ? route.fulfill({ status: 206, contentType: 'video/webm', body, headers: { 'access-control-allow-origin': '*', 'content-range': `bytes 0-${body.length - 1}/${body.length}` } })
    : route.fallback()));
  await page.reload();
  await page.getByText('Ready', { exact: true }).waitFor();
};

const states = [
  { name: 'question', path: '/sign', consent: false },
  { name: 'ready', path: '/sign' },
  { name: 'waiting', path: '/sign', act: start },
  { name: 'waiting in line', path: '/sign', act: async (page) => { await start(page); await say(page, WAITING(3)); await page.getByRole('button', { name: /^Sign now, translate/ }).waitFor(); } },
  { name: 'signing', path: '/sign', act: signing },
  { name: 'leaving', path: '/sign', act: async (page) => { await signing(page); await page.getByRole('link', { name: 'SignStory' }).click(); } },
  { name: 'busy', path: '/sign', act: refused('busy') },
  { name: 'only live is off', path: '/sign', act: refused('live_disabled') },
  { name: 'translation is off', path: '/sign', act: refused('translation_off') },
  { name: 'making the book', path: '/sign', act: async (page) => { await signing(page); await page.waitForTimeout(1_200); await press(page, 'Stop and make my book'); await page.getByText('Making your book…').waitFor(); } },
  { name: 'camera blocked', path: '/sign', act: async (page) => {
    await page.addInitScript(() => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('MOCKED', 'NotAllowedError'); }; });
    await page.reload();
    await page.getByText('Camera needed').waitFor();
  } },
  { name: 'sample question', path: '/sample', consent: false },
  { name: 'sample does not load', path: '/sample', act: async (page) => {
    await page.route('**/*.mp4', (route) => route.fulfill({ status: 404 }));
    await page.reload();
    await page.getByText('The sample video could not be loaded.').waitFor();
  } },
  { name: 'sample ready', path: '/sample', act: withClip },
  { name: 'sample playing', path: '/sample', act: async (page) => { await withClip(page); await signing(page); } },
  { name: 'record ready', path: '/record' },
  { name: 'record', path: '/record', act: async (page) => { await press(page, 'Start'); await page.getByText('Sign now', { exact: true }).waitFor(); } },
];
export default states;
