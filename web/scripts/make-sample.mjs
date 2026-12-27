// Turns one REAL run of scripts/real-story.mjs into the sample book of the first screen. Every word of IRIS 5 comes from that run; nothing is typed here.
//
//   SECOND=1 BASE_URL=... node scripts/real-story.mjs <clip.mp4> <run.json>
//   STILLS='[56,174,318,441]' node scripts/make-sample.mjs <run.json> <clip.mp4>
//
// STILLS are the pictures of the clip that stand on the pages before they play, one for each page. Needs ffmpeg and ffprobe. Free: it calls no API.
// It writes public/sample/story.mp4, public/sample/page-1.jpg and so on, and src/lib/sampleRun.json.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const [runFile, clip] = process.argv.slice(2);
if (!clip) throw new Error('Which run, and which clip? node scripts/make-sample.mjs <run.json> <clip.mp4>');
const run = JSON.parse(readFileSync(runFile, 'utf8'));
const stills = JSON.parse(process.env.STILLS ?? '[]');
if (run.label !== 'REAL' || run.live !== 'complete') throw new Error('This is not a whole REAL run.');
if (!run.secondReading) throw new Error('The run has no second reading. Run real-story.mjs with SECOND=1.');
if (stills.length !== run.pages.length) throw new Error(`The run has ${run.pages.length} pages and STILLS names ${stills.length} pictures.`);

const web = fileURLToPath(new URL('../', import.meta.url));
const out = `${web}public/sample/`;
mkdirSync(out, { recursive: true });
const video = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height:format=duration', '-of', 'json', clip], { encoding: 'utf8' }));
const durationMs = Math.round(Number(video.format.duration) * 1000);
/** The run counts from the start of the recording, in which the clip begins a little later. */
const inClip = (ms) => Math.min(durationMs, Math.max(0, Math.round(ms - run.clipStartsAtMs)));

copyFileSync(clip, `${out}story.mp4`);
stills.forEach((frame, i) => {
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', clip, '-vf', `select=eq(n\\,${Number(frame)})`, '-frames:v', '1', '-q:v', '4', `${out}page-${i + 1}.jpg`]);
});
const sample = {
  about: 'REAL: what IRIS 5 returned for one recording. Made by scripts/make-sample.mjs. Do not change a word by hand.',
  date: run.date.slice(0, 10),
  models: { ...run.models, second: run.secondModel },
  jobs: run.jobs,
  video: { src: '/sample/story.mp4', durationMs, width: video.streams[0].width, height: video.streams[0].height },
  pages: run.pages.map((p, i) => ({
    startMs: inClip(p.startMs), endMs: inClip(p.endMs), still: `/sample/page-${i + 1}.jpg`,
    irisText: p.irisText, ...(p.irisAgain && { irisAgain: p.irisAgain }), segmentIds: p.segmentIds,
  })),
};
writeFileSync(`${web}src/lib/sampleRun.json`, `${JSON.stringify(sample, null, 2)}\n`);
for (const p of sample.pages) console.log(`  ${p.startMs}-${p.endMs}  ${p.irisText}${p.irisAgain ? `  |  second: ${p.irisAgain}` : ''}`);
