// Finds words this project must never show: false claims, pity wording, invented examples and names of other entries.
// Looks at the source, the public files, both READMEs and, when there is one, the built site. Exits 1 on any hit.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const FORBIDDEN = [
  "children's signing", 'Small frog jump', 'picked potatoes', 'Every other entry', 'Approved by a teacher', 'number 1 in line',
  'never use your videos to train', 'first bilingual book tool', '4th-grade reading', 'breaking barriers', 'giving a voice', 'silent world',
  'hearing-impaired', 'hearing impaired', 'deaf-mute', 'co-designed', 'codesigned', 'tested with', 'with the community', 'SignStory Studio',
];
/** The READMEs say what the app does. */
const NOT_IN_A_README = [
  'hearing developers', 'no deaf person', 'nobody', 'not tested', 'not yet', 'not verified', 'unverified', 'not measured', 'not checked', 'do not know yet',
  'makes mistakes', 'accuracy varies', 'limitation', 'falls short', 'work in progress',
];
const WEB = join(dirname(fileURLToPath(import.meta.url)), '..');
const PLACES = ['src', 'public', 'README.md', '../README.md', '.next/server/app', '.next/static'];
const TEXT = new Set(['.ts', '.tsx', '.js', '.mjs', '.css', '.html', '.rsc', '.body', '.json', '.md', '.txt', '.svg', '.vtt', '.webmanifest']);

/** Straight and curly quotes, escaped quotes and line breaks all count as the same text. */
const plain = (s) => s.replace(/\\u2019|&#x27;|&#39;|&rsquo;|&apos;|\\'|[‘’]/gi, "'").replace(/[‐-―]/g, '-').replace(/\s+/g, ' ').toLowerCase();

function* filesIn(path) {
  if (!existsSync(path)) return;
  if (statSync(path).isFile()) { yield path; return; }
  for (const name of readdirSync(path)) yield* filesIn(join(path, name));
}

let seen = 0;
const hits = [];
for (const place of PLACES) for (const file of filesIn(join(WEB, place))) {
  if (!TEXT.has(extname(file)) || /\.test\.tsx?$/.test(file)) continue;
  seen++;
  const text = plain(readFileSync(file, 'utf8'));
  const never = file.endsWith('README.md') ? [...FORBIDDEN, ...NOT_IN_A_README] : FORBIDDEN;
  for (const words of never) if (text.includes(plain(words))) hits.push(`${relative(WEB, file).replaceAll('\\', '/')}: "${words}"`);
}
if (seen === 0) { console.error('No files found: run this from the project.'); process.exit(1); }
console.log(hits.length ? hits.join('\n') : `None of ${FORBIDDEN.length} forbidden phrases in ${seen} files.`);
process.exit(hits.length ? 1 : 0);
