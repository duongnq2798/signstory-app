// Draws the five diagrams of this folder, and the name at the top of the project's README. The words stand in the drawings below as plain data, so change them here and run it again:
//   cd web && npm ci && npm run build && node ../docs/diagrams/make.mjs
// The build is needed once, because the two typefaces of the app are taken out of it. It stops when words do not fit or lie on a line.
import { globSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, join } from 'node:path';

const HERE = import.meta.dirname;
const WEB = join(HERE, '../../web');
const C = {
  paper: '#f7f7f5', sheet: '#ffffff', wash: '#ececea', ink: '#000000', soft: '#3a3d41', pencil: '#4a4d52', rule: '#cfd1d5', edge: '#6b6d71',
  cloth: '#d0106f', clothDeep: '#a50b57', sky: '#a9d6f7', lime: '#c9f4ab', peach: '#ffd3b5', stone: '#d8d8d3',
};
/** GitHub shows a picture of 1000 units about 850 px wide, so 16 units are 13.6 px. */
const WIDTH = 1000;
const SMALLEST = 16;

// ---------------------------------------------------------------- the two typefaces, out of the app's build (SIL Open Font License)

const fontkit = createRequire(join(WEB, 'package.json'))('next/dist/compiled/@next/font/dist/fontkit').default;
const css = globSync('.next/static/**/*.css', { cwd: WEB }).map((f) => readFileSync(join(WEB, f), 'utf8')).join('');
function typeface(family) {
  const face = [...css.matchAll(/@font-face\s*\{[^}]*\}/g)].map(([f]) => f)
    .find((f) => new RegExp(`font-family:\\s*["']?${family}["']?;`).test(f) && /unicode-range:\s*U\+(\?\?|0+-)/i.test(f));
  if (!face) throw new Error(`${family} is not in web/.next. Run "npm run build" in web/ first.`);
  const data = readFileSync(join(WEB, '.next/static/media', basename(/url\(["']?([^)"']+)/.exec(face)[1])));
  return { data: data.toString('base64'), font: fontkit(data) };
}
const FACES = { sans: typeface('Rethink Sans'), slab: typeface('Zilla Slab') };
/** Measured in the light weight. The heavier ones are up to 4% narrower, so what fits here fits there. */
const widthOf = (text, size, face) => (FACES[face].font.layout(text).advanceWidth / 1000) * size;

const STYLE = `
@font-face{font-family:"Rethink Sans";font-weight:400 800;src:url(data:font/woff2;base64,${FACES.sans.data}) format("woff2")}
@font-face{font-family:"Zilla Slab";font-weight:600;src:url(data:font/woff2;base64,${FACES.slab.data}) format("woff2")}
text{font-family:"Rethink Sans",Arial,sans-serif;white-space:pre}
.slab{font-family:"Zilla Slab",Rockwell,Georgia,serif;font-weight:600}`;

// ---------------------------------------------------------------- the drawing board

const ICON = { // the shapes of web/src/components/ui/Icon.tsx
  check: 'M20 6 9 17l-5-5', play: 'M6 4.5v15l13-7.5z', ring: 'M12 2.7a9.3 9.3 0 1 0 0 18.6 9.3 9.3 0 0 0 0-18.6z',
  pencil: 'M21.2 6.8a1 1 0 0 0-4-4L3.8 16.2a2 2 0 0 0-.5.8L2 21.4a.5.5 0 0 0 .6.6L7 20.7a2 2 0 0 0 .8-.5zM15 5l4 4',
  nib: 'M3 21l3.2-10.6 7-3.6 4 4-3.6 7L3 21zm7.9-6.9a1.9 1.9 0 1 0-1.1-1.1L5.2 17.7l1.1 1.1zM14.6 5.4l2-2a1.4 1.4 0 0 1 2 0l2 2a1.4 1.4 0 0 1 0 2l-2 2z',
};
/** The three kinds of line. Raspberry is the signing, everywhere. */
const LINE = {
  call: { color: C.ink, width: 2 }, answer: { color: C.ink, width: 2, dash: '7 5' },
  video: { color: C.cloth, width: 4 }, draft: { color: C.pencil, width: 2.5, dash: '3 5' },
};
const escape = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function board(name, { title, desc, height }) {
  const out = [];
  const texts = []; // every line of words, to see that none lies on another one, on an arrow or outside
  const strokes = [];
  const add = (s) => { out.push(s); };

  const rect = (x, y, w, h, fill = C.sheet, stroke = null, extra = '') =>
    add(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"${stroke ? ` stroke="${stroke}" stroke-width="1.5"` : ''}${extra}/>`);

  /** One line of words. `max` is the room it has. A list of words is one line, in which every second part stands out. */
  function text(x, y, said, { size = 17, weight = 400, fill = C.ink, face = 'sans', anchor = 'start', max = WIDTH, extra = '' } = {}) {
    const parts = [said].flat();
    const words = parts.join('');
    if (size < SMALLEST) throw new Error(`${name}: "${words}" is smaller than ${SMALLEST}`);
    const w = widthOf(words, size, face);
    if (w > max) throw new Error(`${name}: "${words}" needs ${Math.ceil(w)} and has ${Math.floor(max)}`);
    const left = anchor === 'middle' ? x - w / 2 : anchor === 'end' ? x - w : x;
    texts.push({ words, x0: left, x1: left + w, y0: y - size * 0.72, y1: y + size * 0.2 });
    add(`<text x="${x}" y="${y}" font-size="${size}"${face === 'slab' ? ' class="slab"' : ` font-weight="${weight}"`} fill="${fill}"${anchor === 'start' ? '' : ` text-anchor="${anchor}"`}${extra}>${
      parts.map((part, i) => (i % 2 ? `<tspan font-weight="700" fill="${C.ink}" text-decoration="underline">${escape(part)}</tspan>` : escape(part))).join('')}</text>`);
    return w;
  }

  /** Words over several lines, broken at `max`. Gives back the baseline of the line that would come next. */
  function para(x, y, words, { max, lead = 1.32, ...o }) {
    const size = o.size ?? 17;
    const lines = [];
    for (const word of words.split(' ')) {
      const longer = lines.length ? `${lines.at(-1)} ${word}` : word;
      if (lines.length && widthOf(longer, size, o.face ?? 'sans') <= max) lines[lines.length - 1] = longer;
      else lines.push(word);
    }
    lines.forEach((line, i) => text(x, y + i * size * lead, line, { ...o, max }));
    return y + lines.length * size * lead;
  }

  /** An arrow through the given corners, always level or upright. `hop` names a corner-free place where it steps over another line. */
  function arrow(points, kind = 'call', { both = false, hop = null } = {}) {
    const { color, width, dash } = LINE[kind];
    let d = `M${points[0].join(' ')}`;
    for (let i = 1; i < points.length; i++) {
      const [px, py] = points[i - 1];
      const [x, y] = points[i];
      if (px !== x && py !== y) throw new Error(`${name}: a slanted line to ${x},${y}`);
      strokes.push({ x0: Math.min(px, x), x1: Math.max(px, x), y0: Math.min(py, y), y1: Math.max(py, y) });
      const next = points[i + 1];
      if (hop && py === y && hop[1] === y) d += `H${hop[0] - Math.sign(x - px) * 9}a9 9 0 0 ${x > px ? 1 : 0} ${Math.sign(x - px) * 18} 0`;
      if (!next) { d += `L${x} ${y}`; continue; }
      const r = 8;
      const back = [x - Math.sign(x - px) * r, y - Math.sign(y - py) * r];
      const on = [x + Math.sign(next[0] - x) * r, y + Math.sign(next[1] - y) * r];
      d += `L${back.join(' ')}Q${x} ${y} ${on.join(' ')}`;
    }
    add(`<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}"${dash ? ` stroke-dasharray="${dash}"` : ''} marker-end="url(#${kind})"${both ? ` marker-start="url(#${kind})"` : ''}/>`);
  }

  const icon = (shape, x, y, size, color, { solid = shape === 'nib' || shape === 'play' } = {}) => add(
    `<path transform="translate(${x} ${y}) scale(${size / 24})" d="${ICON[shape]}" fill-rule="evenodd" stroke-linecap="round" stroke-linejoin="round" ${solid ? `fill="${color}"` : `fill="none" stroke="${color}" stroke-width="2.25"`}/>`);

  /** A white sheet with a name and what it does. */
  function sheet({ x, y, w, h, title: head, words, fill = C.sheet, color = C.ink, soft = C.soft }) {
    rect(x, y, w, h, fill, fill === C.sheet ? C.ink : null);
    let at = para(x + 14, y + 29, head, { size: 20, weight: 700, max: w - 28, fill: color, lead: 1.15 });
    for (const line of [words ?? []].flat()) at = para(x + 14, at + 1, line, { max: w - 28, fill: soft, lead: 1.27 }) + 3;
    if (at - 17 * 1.27 > y + h - 6) throw new Error(`${name}: "${head}" needs ${Math.ceil(at - y - 12)} and is ${h} high`);
  }

  function heading(sub) {
    add('<g transform="translate(24 27) scale(1.45)" stroke="#d0106f" stroke-linejoin="round"><path fill="#d0106f" d="M0 1l7.5 3v14L0 21zM15 1l7.5 3v14L15 21z"/><path fill="#fff" d="M7.5 4L15 1v20l-7.5-3zM22.5 4L30 1v20l-7.5-3z"/></g>');
    text(84, 47, title, { size: 34, face: 'slab' });
    text(84, 75, sub, { size: 18, fill: C.soft, max: WIDTH - 104 });
  }

  function save() {
    const wrong = [];
    for (const [i, a] of texts.entries()) {
      if (a.x0 < 8 || a.x1 > WIDTH - 8 || a.y0 < 8 || a.y1 > height - 6) wrong.push(`"${a.words}" is outside`);
      for (const b of texts.slice(i + 1)) if (a.x0 < b.x1 + 2 && b.x0 < a.x1 + 2 && a.y0 < b.y1 && b.y0 < a.y1) wrong.push(`"${a.words}" lies on "${b.words}"`);
      for (const s of strokes) if (a.x0 < s.x1 + 3 && s.x0 < a.x1 + 3 && a.y0 < s.y1 + 2 && s.y0 < a.y1 + 2) wrong.push(`"${a.words}" lies on a line`);
    }
    if (wrong.length) throw new Error(`${name}:\n  ${wrong.join('\n  ')}`);
    const heads = Object.entries(LINE).map(([id, { color, width }]) => {
      const s = width > 3 ? 13 : 11;
      return `<marker id="${id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="${s}" markerHeight="${s}" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="${color}"/></marker>`;
    }).join('');
    writeFileSync(join(HERE, `${name}.svg`), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${height}" width="${WIDTH}" height="${height}" role="img" aria-labelledby="${name}-title ${name}-desc">
<title id="${name}-title">${escape(title)}</title>
<desc id="${name}-desc">${escape(desc)}</desc>
<style>${STYLE}</style>
<defs>${heads}</defs>
<rect width="${WIDTH}" height="${height}" fill="${C.paper}"/>
${out.join('\n')}
</svg>
`);
    console.log(`${name}.svg`);
  }
  return { add, rect, text, para, arrow, icon, sheet, heading, save };
}

// ---------------------------------------------------------------- 1. Whose turn is it, and what does the page look like then?

{
  const steps = [
    { name: 'Sign', turn: "The student's turn", desk: C.sky, words: 'The student signs a story in ASL. IRIS 5 drafts the English.' },
    { name: 'Check', turn: "The student's turn", desk: C.sky, words: 'Is this what I signed? Where two readings differ, the student picks.' },
    { name: 'Review', turn: "The teacher's turn", desk: C.lime, words: 'The teacher checks the English, never the signing.' },
    { name: 'Write', turn: "The student's turn", desk: C.sky, words: 'The student writes each page in their own words.' },
    { name: 'Share', turn: 'Together', desk: C.peach, words: 'The family opens the book from a link, for 7 days.' },
  ];
  const pencil = ['A draft', 'The sentence the student picked', 'If the teacher changes an answered page, the app asks again', 'Pages without ink stay in pencil'];
  const b = board('user-flow', {
    title: 'The way of one story', height: 752,
    desc: 'Five steps. Sign, Check and Write are the student\'s turn, on a sky blue desk. Review is the teacher\'s turn, on a lime desk. Share is on a peach desk, for the family. The signing in the picture is the sample signer, a computer-made avatar. The English stands in pencil from Sign on, and in ink once the student has written the page.',
  });
  b.heading('One strip, five folds. The colour of the desk says whose turn it is.');
  const W = WIDTH / steps.length;
  const [top, bottom, wave] = [106, 494, 14];
  const pad = 18;
  const room = W - 2 * pad;
  const [sheetY, sheetH] = [204, 172];
  steps.forEach(({ name, turn, desk, words }, i) => {
    const [l, r] = i % 2 ? [wave, 0] : [0, wave];
    const x = i * W;
    const shape = `M${x} ${top + l}L${x + W} ${top + r}V${bottom + r}L${x} ${bottom + l}z`;
    b.add(`<path d="${shape}" fill="${desk}"/>`);
    if (i % 2) b.add(`<path d="${shape}" fill="#282c32" fill-opacity=".07"/>`);
    b.text(x + pad, 158, `${i + 1}  ${name}`, { size: 26, weight: 700, max: room });
    b.text(x + pad, 185, turn, { size: 18, weight: 500, fill: C.soft, max: room });
    b.para(x + pad, 405, words, { size: 18, max: room + 8 });
  });
  for (let i = 0; i < 4; i++) b.arrow([[(i + 1) * W - pad + 3, sheetY + 84], [(i + 1) * W + pad - 3, sheetY + 84]]);

  const at = (i) => i * W + pad;
  // 1: the clip in its cloth
  b.rect(at(0), sheetY, room, sheetH, C.cloth);
  b.rect(at(0) + 10, sheetY + 10, room - 20, 116, C.stone);
  const still = readFileSync(join(WEB, 'public/sample/page-3.jpg')).toString('base64'); // the sample signer, a computer-made avatar
  b.add(`<svg x="${at(0) + 10}" y="${sheetY + 10}" width="${room - 20}" height="116" viewBox="90 30 500 403" preserveAspectRatio="xMidYMid slice"><image width="664" height="498" href="data:image/jpeg;base64,${still}"/></svg>`);
  b.icon('play', at(0) + 12, sheetY + 136, 26, C.sheet);
  b.text(at(0) + 46, sheetY + 155, 'The signing', { weight: 600, fill: C.sheet });
  // 2 to 4: the same page, in pencil and then in ink
  const ruled = (x, y, line, o = {}) => {
    b.text(x, y, line, { fill: C.pencil, max: room - 24, ...o });
    b.add(`<path d="M${x} ${y + 7}H${x + room - 24}" stroke="${C.rule}" stroke-width="1.5"/>`);
  };
  const reading = (y, word, picked) => {
    const x = at(1) + 12;
    b.icon(picked ? 'check' : 'ring', x, y - 14, 17, picked ? C.ink : C.edge);
    b.text(x + 25, y, ['found ', word], { fill: C.pencil });
    b.text(x + 25, y + 23, 'under the', { fill: C.pencil });
    b.text(x + 25, y + 46, 'bridge.', { fill: C.pencil });
  };
  b.rect(at(1), sheetY, room, sheetH);
  reading(sheetY + 27, 'her', false);
  b.add(`<path d="M${at(1)} ${sheetY + 86}h${room}" stroke="${C.rule}" stroke-width="1.5"/>`);
  reading(sheetY + 111, 'him', true);
  b.rect(at(2), sheetY, room, sheetH);
  ['My cousin Thea', 'found him under', 'the bridge.'].forEach((line, i) => ruled(at(2) + 12, sheetY + 30 + i * 30, line));
  b.icon('check', at(2) + 10, sheetY + 133, 20, C.ink);
  b.text(at(2) + 38, sheetY + 149, 'Approved', { weight: 600 });
  b.rect(at(3), sheetY, room, sheetH);
  ['Thea looked', 'under a bridge.', 'There he was!'].forEach((line, i) => b.text(at(3) + 12, sheetY + 34 + i * 29, line, { face: 'slab', size: 22, max: room - 16 }));
  b.icon('nib', at(3) + 10, sheetY + 132, 22, C.ink);
  b.text(at(3) + 38, sheetY + 149, 'In ink', { weight: 600 });
  // 5: the closed book, woven from the story: a band for each page, a thread for each sentence
  const book = { x: at(4), y: sheetY, w: 128, h: sheetH };
  for (let i = 0; i < 4; i++) {
    b.rect(book.x + book.w + i * 5, book.y + 5, 2.5, book.h - 10, C.cloth);
    b.rect(book.x + book.w + i * 5 + 2.5, book.y + 5, 2.5, book.h - 10, C.sheet);
  }
  b.rect(book.x + book.w + 20, book.y, 7, book.h, C.clothDeep);
  b.rect(book.x, book.y, book.w, book.h, C.cloth);
  [[0, 32], [64, 32]].forEach(([dx, w]) => b.rect(book.x + dx, book.y, w, book.h, '#480024', null, ' fill-opacity=".2"'));
  ['The Day', 'Rocky', 'Ran Away'].forEach((line, i) => b.text(book.x + 14, book.y + 32 + i * 23, line, { face: 'slab', size: 21, fill: C.sheet, max: book.w - 16 }));
  [[104, 4], [118, 6], [134, 5], [149, 4]].forEach(([dy, h]) => b.rect(book.x, book.y + dy, book.w, h, C.ink));

  // The two voices, from left to right under the strip
  const [pencilY, inkY] = [552, 672];
  b.icon('pencil', pad, pencilY - 17, 21, C.pencil);
  b.text(pad + 30, pencilY, 'In pencil', { size: 18, weight: 700 });
  b.add(`<path d="M${pad} ${pencilY + 14}H${W}" stroke="${C.pencil}" stroke-width="2.5" stroke-dasharray="3 5"/><path d="M${W + 4} ${pencilY + 14}H${WIDTH - pad}" stroke="${C.pencil}" stroke-width="2.5"/>`);
  pencil.forEach((words, i) => b.para(i * W + pad, pencilY + 38, words, { size: 17, max: room + 10, fill: C.pencil, lead: 1.25 }));
  b.icon('nib', 3 * W + pad - 2, inkY - 18, 22, C.ink);
  b.text(3 * W + pad + 28, inkY, 'In ink', { size: 18, weight: 700 });
  b.add(`<path d="M${3 * W + pad} ${inkY + 14}H${WIDTH - pad}" stroke="${C.ink}" stroke-width="5"/>`);
  b.text(3 * W + pad, inkY + 46, "The student's own English", { face: 'slab', size: 24 });
  b.para(pad, inkY + 19, 'Pencil: page 3 of our sample story, as IRIS 5 read it. The sample signer in the picture is a computer-made avatar. Ink: our own example sentence.', { max: 520, fill: C.soft });
  b.save();
}

// ---------------------------------------------------------------- 2. What runs where, and where does the secret key stay?

{
  const b = board('system-architecture', {
    title: 'What runs where', height: 706,
    desc: 'The browser holds the app and the books. It sends live video to Sign-Speak IRIS 5 with a pass that our server on Vercel asks for. The live video never goes through our server. The secret key stays on the server. A temporary copy of the video goes through Vercel Blob for the second reading. The family opens a shared book from Vercel. A daily clean-up empties the storage.',
  });
  b.heading('The secret key stays on our server. The browser only gets a pass that is good for 60 seconds.');
  // Places
  b.rect(20, 104, 240, 394, C.sky);
  b.rect(20, 514, 240, 172, C.peach);
  b.rect(380, 204, 280, 482, C.wash);
  b.rect(780, 104, 200, 462, C.wash);
  b.text(36, 130, 'Student and teacher', { weight: 600 });
  b.text(36, 540, 'Family', { weight: 600 });
  b.text(396, 230, 'Vercel', { weight: 600 });
  b.text(796, 130, 'Sign-Speak', { weight: 600 });
  // Lines
  b.arrow([[244, 152], [796, 152]], 'video');
  b.text(520, 142, 'Live video (WebRTC), never through our server', { size: 18, weight: 600, anchor: 'middle' });
  b.arrow([[796, 172], [244, 172]], 'draft');
  b.text(520, 193, 'English, while the student signs', { anchor: 'middle', fill: C.pencil });
  b.arrow([[244, 258], [396, 258]]);
  b.text(265, 249, 'asks for a pass', { size: 16 });
  b.arrow([[396, 288], [244, 288]], 'answer');
  b.text(265, 307, 'gets pass and', { size: 16 }); b.text(265, 326, '2nd reading', { size: 16 });
  b.arrow([[244, 344], [354, 344], [354, 606], [396, 606]], 'video');
  b.text(268, 365, 'copy of', { size: 16 }); b.text(268, 384, 'the video', { size: 16 });
  b.arrow([[244, 562], [322, 562], [322, 404], [396, 404]], 'call', { hop: [354, 404] });
  b.text(312, 478, 'opens', { size: 16, anchor: 'end' }); b.text(312, 497, 'link', { size: 16, anchor: 'end' });
  b.arrow([[396, 640], [244, 640]], 'video');
  b.text(276, 663, 'shared video', { size: 16 });
  b.arrow([[644, 262], [796, 262]]);
  b.text(674, 235, 'asks for the', { size: 16 }); b.text(674, 253, 'pass', { size: 16 });
  b.arrow([[644, 402], [796, 402]], 'call', { both: true });
  b.text(674, 375, 'starts the', { size: 16 }); b.text(674, 393, '2nd reading', { size: 16 });
  b.arrow([[644, 626], [880, 626], [880, 550]], 'video');
  b.text(674, 616, 'reads the copy', { size: 16 });
  b.arrow([[430, 418], [430, 556]], 'call', { both: true });
  b.text(440, 466, 'shared', { size: 16 }); b.text(440, 485, 'book', { size: 16 });
  b.arrow([[590, 514], [590, 556]]);
  b.arrow([[140, 360], [140, 392]], 'call', { both: true });
  // Boxes
  b.sheet({ x: 36, y: 144, w: 208, h: 216, title: 'The app in the browser', words: ['Camera and recorder, all screens, pencil and ink.'] });
  b.sheet({ x: 36, y: 392, w: 208, h: 94, title: 'Books', words: ['Stay on this device (IndexedDB).'] });
  b.sheet({ x: 36, y: 552, w: 208, h: 120, title: 'The book', words: ['From a link, for 7 days. No account.'] });
  b.sheet({ x: 396, y: 244, w: 248, h: 174, title: 'SignStory server', words: ['Next.js pages and routes. Checks consent and limits.'] });
  b.sheet({ x: 396, y: 368, w: 248, h: 50, title: 'Secret key stays here', fill: C.ink, color: C.sheet });
  b.sheet({ x: 508, y: 444, w: 136, h: 70, title: 'Daily clean-up' });
  b.sheet({ x: 396, y: 556, w: 248, h: 116, title: 'Vercel Blob', words: ['Temporary copies and shared books.'] });
  b.sheet({ x: 796, y: 144, w: 168, h: 172, title: 'IRIS 5, live', words: ['Drafts while they sign (glance), then writes the sentences (view).'] });
  b.sheet({ x: 796, y: 372, w: 168, h: 178, title: 'IRIS 5, whole video', words: ['Reads a live story a second time (gaze).'] });
  b.save();
}

// ---------------------------------------------------------------- 3. How does one story get two readings?

{
  const X = { student: 90, browser: 290, server: 500, iris: 710, storage: 910 };
  const actors = [['student', 'Student'], ['browser', 'Browser'], ['server', 'Our server'], ['iris', 'IRIS 5'], ['storage', 'Vercel Blob']];
  const parts = [
    { y: 158, h: 276, fill: C.sheet, name: 'First reading, live' },
    { y: 442, h: 226, fill: C.wash, name: 'Second reading, the whole video' },
    { y: 676, h: 134, fill: C.sky, name: 'The student decides' },
  ];
  /** y, from, to, kind, words, and the place of the words: at the left or the right end of the line. */
  const messages = [
    [212, 'student', 'browser', 'call', 'Start'],
    [212, 'browser', 'server', 'call', 'asks for a pass'], [212, 'server', 'iris', 'call', 'with the secret key'],
    [250, 'iris', 'server', 'answer', ''], [250, 'server', 'browser', 'answer', 'pass for 60 seconds'],
    [292, 'browser', 'iris', 'video', 'live video (WebRTC)', 'left'],
    [330, 'iris', 'browser', 'draft', 'draft English', 'right'],
    [368, 'student', 'browser', 'call', 'Stop'], [368, 'browser', 'iris', 'call', 'stop', 'left'],
    [410, 'iris', 'browser', 'answer', 'the final sentences', 'right'],
    [496, 'browser', 'storage', 'video', 'copy of the video', 'left'],
    [534, 'browser', 'server', 'call', 'read it again'], [534, 'server', 'iris', 'call', 'with the secret key'],
    [572, 'storage', 'iris', 'video', 'reads the copy'],
    [610, 'iris', 'server', 'answer', ''], [610, 'server', 'browser', 'answer', 'second reading'],
    [648, 'browser', 'server', 'call', 'delete the copy'], [648, 'server', 'storage', 'call', 'deletes it', 'right'],
    [742, 'browser', 'student', 'answer', 'both sentences'],
    [786, 'student', 'browser', 'call', 'picks one or neither'],
  ];
  const b = board('two-readings', {
    title: 'One story, two readings', height: 818,
    desc: 'First reading: the browser gets a pass through our server, sends live video to IRIS 5 without passing our server, shows the draft while the student signs, and gets the final sentences after Stop. Second reading: a copy of the whole video goes through Vercel Blob to IRIS 5 and is deleted afterwards. Where the two readings differ, the student picks one or neither.',
  });
  b.heading('IRIS 5 reads a live story twice. Where the readings differ, the student picks.');
  for (const { y, h, fill } of parts) b.rect(0, y, WIDTH, h, fill);
  for (const [id] of actors) b.add(`<path d="M${X[id]} 146V${id === 'student' || id === 'browser' ? 802 : 668}" stroke="${C.edge}" stroke-width="1.5" stroke-dasharray="2 5"/>`);
  for (const [id, name] of actors) {
    b.rect(X[id] - 76, 98, 152, 48, id === 'student' ? C.sky : C.sheet, C.ink);
    b.text(X[id], 129, name, { size: 20, weight: 700, anchor: 'middle', max: 140 });
  }
  for (const { y, name, fill } of parts) {
    b.rect(14, y + 6, widthOf(name, 18, 'sans') + 12, 24, fill);
    b.text(20, y + 25, name, { size: 18, weight: 700 });
  }
  for (const [y, from, to, kind, words, side] of messages) {
    const way = Math.sign(X[to] - X[from]);
    b.arrow([[X[from] + way * 3, y], [X[to] - way * 3, y]], kind);
    if (!words) continue;
    const [l, r] = [Math.min(X[from], X[to]), Math.max(X[from], X[to])];
    const middle = side === 'left' ? l + 105 : side === 'right' ? r - 105 : (l + r) / 2;
    b.text(middle, y - 9, words, { size: 17, weight: kind === 'video' ? 600 : 400, anchor: 'middle', max: 188 });
  }
  // What the student sees then: page 3 of the sample story
  [[['found ', 'her', ' under the bridge.'], false], [['found ', 'him', ' under the bridge.'], true]].forEach(([sentence, picked], i) => {
    const x = 330 + i * 322;
    b.rect(x, 735, 306, 52, C.sheet, C.ink);
    b.icon(picked ? 'check' : 'ring', x + 14, 751, 20, picked ? C.ink : C.edge);
    b.text(x + 46, 768, sentence, { size: 19, fill: C.pencil });
  });
  b.save();
}

// ---------------------------------------------------------------- 4. Which copies are there, and how long does each one live?

{
  const b = board('data-flow', {
    title: 'Where the video and the words go', height: 742,
    desc: 'The camera picture goes live to IRIS 5 and is recorded on the device. The book stays on the device until somebody deletes it there. Sign-Speak may keep the video it reads, so the app asks first. The temporary copy for the second reading is deleted after the reading. A family link works for 7 days, or until sharing is stopped, and its files are deleted within about a day after that. The reading that was not picked and writing that is still in the box never go into the shared book.',
  });
  b.heading('Black: how long it stays.');
  // What the lines mean
  [['video', 'the video', 352], ['draft', "IRIS 5's English", 506], ['call', 'the finished book', 714]].forEach(([kind, words, x]) => {
    b.arrow([[x, 69], [x + 44, 69]], kind);
    b.text(x + 54, 75, words);
  });
  b.rect(20, 104, 270, 618, C.sky);
  b.rect(730, 478, 250, 244, C.peach);
  b.text(36, 131, 'On the device', { weight: 600 });
  b.text(746, 505, 'With the family', { weight: 600 });
  b.arrow([[274, 170], [400, 170]], 'video');
  b.arrow([[400, 192], [344, 192], [344, 316], [274, 316]], 'draft');
  b.arrow([[155, 236], [155, 284]], 'video');
  b.arrow([[274, 352], [400, 352]], 'video');
  b.arrow([[640, 352], [746, 352]], 'video');
  b.arrow([[855, 428], [855, 452], [274, 452]], 'draft');
  b.arrow([[274, 560], [400, 560]], 'video');
  b.arrow([[274, 600], [400, 600]]);
  b.arrow([[640, 560], [746, 560]], 'video');
  b.arrow([[640, 600], [746, 600]]);
  /** A sheet with a black foot that says how long this copy lives. */
  const copy = ({ x, y, w, h, title, words, life }) => {
    const foot = 30 + 21 * (life.length - 1);
    b.sheet({ x, y, w, h: h - foot, title, words });
    b.rect(x, y + h - foot, w, foot, C.ink);
    life.forEach((line, i) => b.text(x + 14, y + h - foot + 21 + i * 21, line, { weight: 600, fill: C.sheet, max: w - 22 }));
  };
  b.sheet({ x: 36, y: 144, w: 238, h: 92, title: 'Camera', words: ['Picture only. The microphone is never used.'] });
  copy({ x: 36, y: 284, w: 238, h: 422, title: 'The book', words: ['The video, the pages in pencil and in ink, title and nickname.'], life: ['Until somebody', 'deletes it here'] });
  b.text(50, 490, 'Never in the shared book:', { weight: 700 });
  ['the reading not picked', 'writing still in the box'].forEach((line, i) => b.text(50, 516 + i * 24, line, { fill: C.soft, max: 215 }));
  copy({ x: 400, y: 112, w: 240, h: 146, title: 'IRIS 5, live', words: ['Reads while the student signs.'], life: ['Sign-Speak may keep it,', 'so the app asks first'] });
  copy({ x: 400, y: 292, w: 240, h: 136, title: 'Temporary copy', words: ['In our storage.'], life: ['Deleted after the reading,', 'in about a day at most'] });
  copy({ x: 746, y: 292, w: 218, h: 136, title: 'IRIS 5, whole video', words: ['The second reading.'], life: ['Sign-Speak may keep it,', 'so the app asks first'] });
  copy({ x: 400, y: 494, w: 240, h: 212, title: 'Shared book', words: ['In our storage. Video, checked English, ink, title and nickname.'], life: ['Link: 7 days, or until', 'stopped. Then deleted', 'within about a day'] });
  copy({ x: 746, y: 520, w: 218, h: 186, title: 'The open book', words: ['Read in the browser, from a link.'], life: ['While the link works'] });
  b.save();
}

// ---------------------------------------------------------------- 5. Which module uses which?

{
  const b = board('component-architecture', {
    title: 'The modules of web/src', height: 700,
    desc: 'In the browser: the screens use lib/session, lib/batch and lib/share. These use lib/book, the rules and the storage of a book. lib/session also uses lib/capture and the live client of lib/signspeak. On the server: the routes in app/api use the server half of lib/share and the server half of lib/signspeak, whose calls carry the secret key.',
  });
  b.heading('An arrow means "uses". The main ones are drawn.');
  b.rect(20, 104, 270, 576, C.wash);
  b.rect(330, 104, 650, 576, C.sky);
  b.text(36, 131, 'On the server', { weight: 600 });
  b.text(346, 131, 'In the browser', { weight: 600 });
  b.arrow([[440, 236], [440, 296]]);
  b.arrow([[655, 236], [655, 296]]);
  b.arrow([[860, 236], [860, 296]]);
  b.arrow([[534, 350], [570, 350]]);
  b.arrow([[440, 432], [440, 500]]);
  b.arrow([[640, 432], [640, 500]]);
  b.arrow([[790, 416], [790, 440], [700, 440], [700, 500]]);
  b.arrow([[860, 416], [860, 468]]);
  b.arrow([[950, 356], [966, 356], [966, 620], [950, 620]]);
  b.arrow([[130, 344], [130, 378]]);
  b.arrow([[250, 344], [250, 506]]);
  b.sheet({ x: 36, y: 144, w: 238, h: 200, title: 'app/api, lib/server', words: ['The routes: pass, second reading, upload, share, clean-up.', 'They check origin, consent, limits and uploads.'] });
  b.sheet({ x: 36, y: 378, w: 190, h: 110, title: 'lib/share, server half', words: ['Keeps, ends and cleans up links.'] });
  b.sheet({ x: 36, y: 506, w: 238, h: 158, title: 'lib/signspeak, server half', words: ['Asks IRIS 5 for pass and second reading. Only these calls carry the secret key.'], fill: C.ink, color: C.sheet, soft: C.sheet });
  b.sheet({ x: 346, y: 144, w: 604, h: 92, title: 'app, components', words: ['The screens: Sign, Check, Review, Write, Share, and the open book for the student and the family.'] });
  b.sheet({ x: 346, y: 296, w: 188, h: 136, title: 'lib/share', words: ['Makes and stops a family link. Draws its QR code.'] });
  b.sheet({ x: 570, y: 296, w: 170, h: 136, title: 'lib/batch', words: ['Upload and second reading.'] });
  b.sheet({ x: 776, y: 296, w: 174, h: 120, title: 'lib/session', words: ['One live story, Start to Stop.'] });
  b.sheet({ x: 346, y: 500, w: 394, h: 164, title: 'lib/book', words: ['The pages, both readings, the answers, approval and ink.', 'Saves every change on the device.', 'Every screen of a book uses it, too.'] });
  b.sheet({ x: 776, y: 468, w: 174, h: 88, title: 'lib/capture', words: ['Camera and recorder.'] });
  b.sheet({ x: 776, y: 576, w: 174, h: 88, title: 'lib/signspeak', words: ['Live connection.'] });
  b.save();
}

// ---------------------------------------------------------------- The name, for the top of the README

{
  const b = board('signstory', {
    title: 'SignStory', height: 256,
    desc: 'SignStory. A book you sign and write. Beside the name lies an open accordion book: raspberry folds for the signing, white folds with pencil lines, and a last fold in black ink.',
  });
  b.rect(0, 0, WIDTH, 256, C.sky);
  b.add('<g transform="translate(44 48) scale(3)" stroke="#d0106f" stroke-linejoin="round"><path fill="#d0106f" d="M0 1l7.5 3v14L0 21zM15 1l7.5 3v14L15 21z"/><path fill="#fff" d="M7.5 4L15 1v20l-7.5-3zM22.5 4L30 1v20l-7.5-3z"/></g>');
  b.text(154, 113, 'SignStory', { size: 92, face: 'slab' });
  b.text(44, 190, 'A book you sign and write.', { size: 40, face: 'slab' });
  // The strip: a raspberry fold for the signing, then a white one for its English. The last one is in ink.
  const [left, w, top, bottom, wave] = [612, 62, 40, 216, 13];
  for (let i = 0; i < 6; i++) {
    const x = left + i * w;
    const [l, r] = i % 2 ? [wave, 0] : [0, wave];
    const y = (at, k) => at + l + (r - l) * k;
    const shape = `M${x} ${top + l}L${x + w} ${top + r}V${bottom - r}L${x} ${bottom - l}z`;
    b.add(`<path d="${shape}" fill="${i % 2 ? C.sheet : C.cloth}"/>`);
    if (!(i % 2)) { b.icon('play', x + 18, 115, 26, C.sheet); continue; }
    const inInk = i === 5;
    [84, 108, 132].forEach((line, k) => b.add(`<path d="M${x + 11} ${y(line, 0.2) - 6}L${x + (k === 2 ? 36 : w - 11)} ${y(line, 0.8) - 6}" stroke="${inInk ? C.ink : C.pencil}" stroke-width="${inInk ? 7 : 3}"${inInk ? '' : ' stroke-dasharray="4 4"'}/>`));
    b.icon(inInk ? 'nib' : 'pencil', x + 19, 156, 24, inInk ? C.ink : C.pencil);
  }
  b.save();
}
