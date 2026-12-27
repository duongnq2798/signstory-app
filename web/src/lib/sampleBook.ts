import { differInHeOrShe } from './book/readings';
import { sameText } from './book/review';
import run from './sampleRun.json';
import { SAMPLE, SAMPLE_SIGNER } from './sample';
import type { SharedBook, SharedPage } from './share/sharedBook';

/** What scripts/make-sample.mjs saves: one REAL run of IRIS 5. No word of it is ever changed by hand. */
export type SampleRun = {
  date: string;
  models: { final: string; interim?: string; second?: string };
  jobs: string[];
  video: { src: string; durationMs: number; width: number; height: number };
  pages: { startMs: number; endMs: number; still: string; irisText: string; irisAgain?: string }[];
};

/**
 * What can happen to a page, told by the run itself:
 * write: open in pencil, the visitor writes. checked: the AI was right. changed: it was not, and our team reworded it.
 * choose: the two readings differ, and one of them is right. ink: written by us.
 */
export type SampleTask = 'write' | 'checked' | 'changed' | 'choose' | 'ink';
export type SamplePage = SampleRun['pages'][number] & { task: SampleTask; text: string; ink?: string; known?: string };

export const SAMPLE_TITLE = SAMPLE.title;
/** Stands wherever the avatar can be seen. */
export const SIGNER = SAMPLE_SIGNER;
export const EXAMPLE_SENTENCE = 'My dog Rocky was gone.';

/** The story as our team wrote it, before the avatar signed it. `names` is what a reading can get wrong, and `known` why nobody else can tell. */
const STORY: { text: string; names?: RegExp; known?: string }[] = [
  { text: SAMPLE.story[0] },
  { text: SAMPLE.story[1], names: /\bMaple Lake\b/i, known: 'The signer signed Maple Lake. Only the signer can know.' },
  { text: SAMPLE.story[2], names: /\bThea\b.*\bhim\b/i, known: 'The signer spelled T-H-E-A. Only the signer can know.' },
  { text: SAMPLE.story[3] },
];
const POINTS = 'ASL points. English has to say “he” or “she”. ';
/** The same answer whatever the visitor picked. */
const rocky = (second: boolean) => `Only the signer knows: the ${second ? 'second' : 'first'} is right.`;
const OUR_INK = 'Now Rocky sleeps next to my bed, and he is safe.';

export function samplePages(pages: SampleRun['pages']): SamplePage[] {
  return pages.map((p, i) => {
    const { text, names, known } = STORY[i] ?? { text: p.irisText };
    if (i === 0) return { ...p, task: 'write', text: p.irisText };
    if (i === pages.length - 1) return { ...p, task: 'ink', text: p.irisText, ink: OUR_INK };
    const again = p.irisAgain && !sameText(p.irisAgain, p.irisText) ? p.irisAgain : undefined;
    const right = [p.irisText, again].filter((line) => line !== undefined && (!names || names.test(line)));
    if (again && right.length === 1) return { ...p, task: 'choose', text: right[0]!, known: differInHeOrShe(p.irisText, again) ? POINTS + rocky(right[0] === again) : known };
    return right.length ? { ...p, task: 'checked', text: p.irisText } : { ...p, task: 'changed', text };
  });
}

export const SAMPLE_RUN: SampleRun = run;
export const SAMPLE_PAGES = samplePages(SAMPLE_RUN.pages);

/** The sample as a book that a reader can open. `mine` is the sentence that the visitor wrote on page 1. */
export function sampleBook(pages: SamplePage[], mine: string | null): SharedBook {
  return {
    title: SAMPLE_TITLE,
    sample: true,
    videoMime: 'video/mp4',
    pages: pages.map((p, i): SharedPage => {
      const ink = i === 0 ? mine : p.ink;
      return { startMs: p.startMs, endMs: p.endMs, text: p.text, ...(p.task === 'changed' && { by: 'teacher' }), ...(ink && { ink }) };
    }),
  };
}

/** Who wrote the line. In the sample our team took the part of the student and of the teacher, so no label names them. */
export const SAMPLE_LABEL = {
  draft: 'AI draft', checked: 'Checked by our team', changed: 'Changed and checked by our team', ours: 'Our example sentence', yours: 'Your page, in ink',
};

/** "December 27, 2026". The day is the one that was saved, wherever the reader is. */
export const runDate = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
