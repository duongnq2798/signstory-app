import { makeTestClip } from '../lib/testClip.mjs';

const choose = (file) => async (page) => {
  await page.getByLabel('Signed video').setInputFiles({ mimeType: 'video/webm', ...await file() });
  await page.waitForTimeout(800);
};
const states = [
  { name: 'question', path: '/upload', consent: false },
  { name: 'empty', path: '/upload' },
  { name: 'video chosen', path: '/upload', act: choose(async () => ({ name: 'my_story.webm', buffer: await makeTestClip(2) })) },
  { name: 'cannot be opened', path: '/upload', act: choose(async () => ({ name: 'IMG_0042.MOV', buffer: Buffer.from('MOCKED') })),
    allow: { 'layout-jumps': 'Only after it has tried does the browser know that it cannot open a file. Then the message takes the place of the picture.' } },
];
export default states;
