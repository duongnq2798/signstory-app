/** The size of a title on a cover, and the room it has, in percent of the width of the cover. */
const FULL = 12.6;
const LEAST = 6.6;
const COLUMN = 79;
const HEIGHT = 46; // at most

/** How wide a letter of the title face is, as a share of its size. A little more than measured, so a title always fits. */
const wide = (c: string) =>
  /\s/.test(c) ? 0.2 : /[mwMW]/.test(c) ? 0.93 : /[A-HJ-Z&–]/.test(c) ? 0.72 : /[ijlI.,:;!'’]/.test(c) ? 0.28 : /[frt()-]/.test(c) ? 0.42 : 0.56;

/** A number stays on the line of the word before it: "Grade 4", "Dec 26, 9:16 PM". */
export const keepNumbers = (title: string) => title.trim().replace(/\s+(?=\d|[AP]M\b)/g, '\u00a0');

const widthOf = (text: string) => [...text].reduce((sum, c) => sum + wide(c), 0);

/** How many lines a text takes at this size. A word that is too long for a line is cut. */
function linesOf(text: string, size: number): number {
  let lines = 1;
  let at = 0;
  for (const word of text.split(/[^\S\u00a0]+/).map(widthOf)) {
    if (at > 0 && (at + wide(' ') + word) * size > COLUMN) [lines, at] = [lines + 1, 0];
    at += at > 0 ? wide(' ') + word : word;
    while (at * size > COLUMN) [lines, at] = [lines + 1, at - COLUMN / size];
  }
  return lines;
}

/** The size of the words at the foot of a cover, in percent of its width, and the height of one of their lines: see .cover-foot. */
const FOOT = 5.6;
const FOOT_LINE = 7.56;
/** The cover without its margins, the gaps and a field of a fifth: what the title and the foot share. */
const SHARED = 79;

/** The height that is left for the title. A long name takes some of it: who signed the book is never pushed off the cover. */
export function titleRoom(foot: string[]): number {
  const lines = foot.reduce((sum, sentence) => sum + linesOf(sentence, FOOT), 0);
  return Math.max(2 * LEAST, Math.min(HEIGHT, SHARED - FOOT_LINE * lines));
}

/** The largest size at which every word stands on one line, and all lines fit into the room above the woven field. */
export function titleSize(title: string, room = HEIGHT): number {
  const text = keepNumbers(title);
  const longest = Math.max(...text.split(/[^\S\u00a0]+/).map(widthOf));
  let size = FULL;
  while (size > LEAST && (longest * size > COLUMN || linesOf(text, size) * size > room)) size = Math.round((size - 0.2) * 10) / 10;
  return size;
}

/** No title takes more lines than this. */
export const linesAt = (size: number, room = HEIGHT) => Math.floor(room / size);
