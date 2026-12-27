// A synthetic clip for smokes: a test picture with a running time code. No person and no signing. Needs ffmpeg on the PATH.
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const FPS = 30;
const BITS = 10; // enough for 34 seconds
const BLOCK = 64;

/** The number of every frame stands at the bottom of the picture as black and white blocks, so a script can read it. */
const code = [
  `drawbox=y=${480 - BLOCK}:w=640:h=${BLOCK}:color=black:t=fill`,
  ...Array.from({ length: BITS }, (_, bit) =>
    `drawbox=x=${bit * BLOCK}:y=${480 - BLOCK}:w=${BLOCK}:h=${BLOCK}:color=white:t=fill:enable='gt(bitand(n,${1 << bit}),0)'`),
].join(',');

const WEBM = ['-c:v', 'libvpx', '-threads', '4', '-deadline', 'realtime', '-cpu-used', '8'];
/** In pieces, with no length and no index in front, the way Chrome records an MP4. */
const MP4 = ['-c:v', 'libx264', '-preset', 'veryfast', '-profile:v', 'baseline', '-pix_fmt', 'yuv420p', '-movflags', 'frag_keyframe+empty_moov+default_base_moof'];

export async function makeTestClip(seconds, { mp4 = false } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'signstory-clip-'));
  const file = join(dir, mp4 ? 'clip.mp4' : 'clip.webm');
  try {
    await promisify(execFile)('ffmpeg', [
      '-loglevel', 'error', '-f', 'lavfi', '-i', `testsrc2=size=640x480:rate=${FPS}:duration=${seconds}`, '-vf', code,
      ...(mp4 ? MP4 : WEBM), '-b:v', mp4 ? '300k' : '1500k', '-g', String(FPS), file,
    ]);
    return await readFile(file);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** The moment, in ms, that the picture on screen really shows. Runs in the page. */
export const shownMs = (video) => video.evaluate((v, { FPS, BITS, BLOCK }) => {
  const canvas = Object.assign(document.createElement('canvas'), { width: 640, height: 480 });
  const g = canvas.getContext('2d');
  g.drawImage(v, 0, 0, 640, 480);
  let frame = 0;
  for (let bit = 0; bit < BITS; bit++) if (g.getImageData((bit + 0.5) * BLOCK, 480 - BLOCK / 2, 1, 1).data[0] > 127) frame |= 1 << bit;
  return (frame * 1000) / FPS;
}, { FPS, BITS, BLOCK });
