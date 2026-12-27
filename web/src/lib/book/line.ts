import type { SharedBook, SharedPage } from '../share/sharedBook';
import { sameText, usedWords } from './review';
import type { Page } from './types';

/** What a reader sees on a page, and who wrote it. */
export type Line =
  | { kind: 'asl' }
  | { kind: 'ink'; text: string }
  | { kind: 'pencil'; text: string; by: 'iris' | 'student' | 'teacher' };

/** `drafted` pages came from the AI, `changed` are those a teacher reworded, `english` show ink or pencil. */
export type Counts = { total: number; drafted: number; changed: number; ink: number; english: number; byHand: number; asl: number };

/** Both readings are the AI's. A page added by hand has no first one, but it can get a second. */
export function pencilBy(p: Page): 'iris' | 'student' | 'teacher' {
  if ([p.irisText, p.irisAgain].some((text) => text && sameText(p.approvedText, text))) return 'iris';
  return usedWords(p) ? 'student' : 'teacher';
}

/** Did the AI draft any of this English? Not where the student wrote it, and not on a page that a teacher added and wrote. */
export const fromAi = (p: SharedPage): boolean => !p.by || (p.by === 'teacher' && !p.hand);

export function displayLine(p: SharedPage): Line {
  if (p.asl) return { kind: 'asl' };
  if (p.ink) return { kind: 'ink', text: p.ink };
  return p.text.trim() ? { kind: 'pencil', text: p.text, by: p.by ?? 'iris' } : { kind: 'asl' };
}

/** The student by name, as it was typed, or "the student". */
const student = (name: string | undefined, the: 'the' | 'The' = 'the') => name || `${the} student`;

/** `checked`: a teacher has approved the page. */
export function lineLabel(line: Line, o: { name?: string; checked: boolean }): string {
  if (line.kind === 'asl') return 'This page is told in ASL.';
  if (line.kind === 'ink') return `${student(o.name, 'The')}'s own English`;
  if (line.by === 'teacher') return o.checked ? 'Changed and checked by a teacher' : 'Changed by a teacher';
  const label = line.by === 'iris' ? 'AI draft' : `In ${student(o.name)}'s words`;
  return o.checked ? `${label}, checked by a teacher` : label;
}

export function bookCounts(pages: SharedPage[]): Counts {
  const lines = pages.map(displayLine);
  const show = (kind: Line['kind']) => lines.filter((l) => l.kind === kind).length;
  const drafts = pages.filter((p) => !p.hand);
  return {
    total: pages.length,
    drafted: drafts.length,
    changed: drafts.filter((p) => p.by === 'teacher').length,
    ink: show('ink'),
    english: show('ink') + show('pencil'),
    byHand: pages.length - drafts.length,
    asl: show('asl'),
  };
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

export const changedLine = (c: Counts) =>
  `The teacher changed ${c.changed} of ${c.drafted} AI ${plural(c.drafted, 'draft', 'drafts')}.`;

/** The line under the title: who signed the book, and who wrote it. */
export function coverLine(book: SharedBook): string | null {
  if (book.sample) return "Signed by Sign-Speak's avatar, not a person.";
  const name = book.authorNickname;
  const { total, ink, english } = bookCounts(book.pages);
  if (ink === 0) return name ? `Signed by ${name}` : null;
  if (ink === english) return `Signed and written by ${student(name)}`;
  const written = `${ink} of ${total} pages written by ${student(name)}.`;
  return name ? `Signed by ${name}. ${written}` : written;
}

/** How the book was made. Only the lines that are true for it. */
export function madeOfLines(book: SharedBook): string[] {
  const c = bookCounts(book.pages);
  const name = book.authorNickname;
  const lines: [boolean | undefined, string][] = [
    [c.drafted > 0, 'Drafted by IRIS 5.'],
    [c.changed > 0, changedLine(c)],
    [c.ink > 0, `${c.ink} of ${c.total} ${plural(c.total, 'page', 'pages')} ${plural(c.ink, 'is', 'are')} in ${student(name)}'s own English.`],
    [c.byHand > 0, plural(c.byHand, '1 page was added by hand.', `${c.byHand} pages were added by hand.`)],
    [c.asl > 0, plural(c.asl, '1 page is told in ASL alone.', `${c.asl} pages are told in ASL alone.`)],
    [book.checkedByStudent, `${student(name, 'The')} compared every page with the signing.`],
  ];
  return lines.filter(([isTrue]) => isTrue).map(([, line]) => line);
}
