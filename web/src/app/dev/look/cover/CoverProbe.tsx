'use client';
import { useState, type ReactNode } from 'react';
import { ClosedBook } from '@/components/look/ClosedBook';
import { Cover } from '@/components/look/Cover';
import { MakersLabel } from '@/components/look/MakersLabel';
import { Button } from '@/components/ui/Button';
import { coverLine } from '@/lib/book/line';
import { threadsOf } from '@/lib/book/threads';
import type { SharedBook, SharedPage } from '@/lib/share/sharedBook';

type Voices = 'pencil' | 'half' | 'ink';
const MS = [3_620, 4_210, 3_080, 5_100, 2_400, 6_300, 1_900];
const WORDS = [5, 8, 6, 9, 3, 12, 4, 7, 15];

/** An example book: every clip and every line has another length, as in a real one. */
function bookOf(title: string, n: number, voices: Voices = 'half', o: { name?: string; asl?: number; from?: number; sample?: true } = {}): SharedBook {
  const pages = Array.from({ length: n }, (_, k): SharedPage => {
    const i = k + (o.from ?? 0);
    const text = 'word '.repeat(WORDS[i % WORDS.length]).trim();
    const page: SharedPage = { startMs: 0, endMs: MS[i % MS.length], text };
    if (k === o.asl) return { ...page, text: '', asl: true };
    return voices === 'ink' || (voices === 'half' && k % 2 === 1) ? { ...page, ink: text } : page;
  });
  return { title, pages, videoMime: 'video/mp4', ...(o.name && { authorNickname: o.name }), ...(o.sample && { sample: true }) };
}
const withPages = (n: number) => bookOf(`${n} ${n === 1 ? 'page' : 'pages'}`, n, 'half', { name: 'Maya' });
const propsOf = (book: SharedBook) => ({ title: book.title, line: coverLine(book), threads: threadsOf(book.pages) });

/** A book by hand: the seconds and the words of every clip, and "ink" or "asl" where it is not in pencil. */
const byHand = (title: string, pages: [number, number, ('ink' | 'asl')?][], name?: string): SharedBook => ({
  title, videoMime: 'video/mp4', ...(name && { authorNickname: name }),
  pages: pages.map(([s, words, voice]): SharedPage => {
    const text = 'word '.repeat(words).trim();
    return { startMs: 0, endMs: s * 1000, text: voice === 'asl' ? '' : text, ...(voice === 'ink' && { ink: text }), ...(voice === 'asl' && { asl: true }) };
  }),
});
const EDGES = [
  byHand('Six by Hand', [[2, 4], [4, 8, 'ink'], [6, 12], [1, 0, 'asl'], [3, 6, 'ink'], [8, 2]], 'Maya'),
  byHand('Short and Long', [[0.2, 1, 'ink'], [30, 60], [0.2, 1], [30, 60, 'ink']], 'Maya'),
  byHand('Hello', [[2, 1]], 'Leo'),
  byHand('Only ASL', [[2, 0, 'asl'], [3, 0, 'asl']], 'Leo'),
  byHand('W', [[2, 5, 'ink'], [3, 5]]),
  byHand('Donaudampfschifffahrtsgesellschaftskapitaen', [[2, 5], [3, 5]], 'Christopher-Alexander Montgomery Smith-J'),
  byHand('The Morning We Missed the Bus and Walked to School', [[2, 5, 'ink'], [3, 5], [4, 7]], 'Alexander'),
  byHand('How My Little Brother and I Built a Snow Fort Behind the Gym and Kept It All', [[2, 5, 'ink'], [3, 5], [4, 7]], 'Christopher-Alexander Montgomery Smith-J'),
];

const NOTE = 'You can open this book until January 3.';
const TITLES = [
  'Rex', 'Congratulations', 'My Grandmother\'s Garden', 'Story – Dec 26, 9:16 PM', 'The Morning We Missed the Bus and Walked to School',
  'How My Little Brother and I Built a Snow Fort Behind the Gym and Kept It All Winter',
  'The day my cousin and I went to the big market by the river to buy a red kite and came home with a small grey goat instead',
];
const SHELF: [SharedBook, string][] = [
  [bookOf('The Day Rocky Ran Away', 4, 'half', { sample: true }), '2 of 4 pages are in ink.'],
  [bookOf('My Grandmother\'s Garden', 6, 'ink', { name: 'Maya', from: 3 }), 'Every page is in ink.'],
  [bookOf('Rex', 1, 'pencil', { name: 'Leo', from: 1 }), 'Next: a teacher checks it.'],
  [bookOf('Snow Day', 11, 'half', { name: 'Ana', asl: 4, from: 5 }), '5 of 11 pages are in ink.'],
  [bookOf('How We Built the Tree House', 9, 'pencil', { from: 2 }), 'Next: check your story.'],
];

const Part = ({ id, children }: { id: string; children: ReactNode }) => (
  <section id={id} className="flex flex-wrap items-start gap-x-8 gap-y-6">
    <h2 className="w-full text-lg font-semibold">{id}</h2>
    {children}
  </section>
);
const Wide = ({ px, children }: { px: number; children: ReactNode }) => <div data-px={px} style={{ width: px }} className="max-w-full">{children}</div>;

function Shelf({ px }: { px: number }) {
  return SHELF.map(([book, next]) => (
    <Wide key={book.title} px={px}>
      <a href="#shelf" className="mb-3 block"><ClosedBook {...propsOf(book)} /></a>
      <MakersLabel title={book.title} lines={[coverLine(book) ?? 'No name yet', next]}><a href="#shelf" className="underline underline-offset-4">Open</a></MakersLabel>
    </Wide>
  ));
}

const GROUND = { student: 'bg-sky', teacher: 'bg-lime', family: 'bg-peach' };
const Desk = ({ of, children }: { of: keyof typeof GROUND; children: ReactNode }) => (
  <div data-desk={of} className={`-mx-4 p-4 sm:-mx-10 sm:p-10 ${GROUND[of]}`}>{children}</div>
);

/** Every cover and closed book of the app, in every state. Not in production. */
export default function CoverProbe() {
  const [woven, setWoven] = useState(false);
  const [inked, setInked] = useState(false);
  const four = bookOf('The Day Rocky Ran Away', 4, 'half', { name: 'Maya' });
  const eleven = bookOf('Snow Day', 11, 'half', { name: 'Ana', asl: 4 });
  const five = bookOf('The Day Rocky Ran Away', 5, 'pencil', { name: 'Maya' });
  const turned = { ...five, pages: five.pages.map((p, i) => (i === 2 && inked ? { ...p, ink: p.text } : p)) };
  return (
    <main className="space-y-14 p-4 sm:p-10">
      <h1 className="text-2xl font-bold">Covers</h1>
      <Part id="sizes">
        {[72, 96, 160, 200, 320, 480].map((px) => <Wide key={px} px={px}><Cover {...propsOf(four)} note={NOTE} /></Wide>)}
      </Part>
      <Part id="pages">
        {[0, 1, 4, 6, 11, 30, 60].map((n) => <Wide key={n} px={200}><Cover {...propsOf(withPages(n))} /></Wide>)}
        {[1, 11, 30, 60].map((n) => <Wide key={n} px={320}><Cover {...propsOf(withPages(n))} /></Wide>)}
      </Part>
      <Part id="voices">
        {(['pencil', 'half', 'ink'] as const).map((v) => <Wide key={v} px={320}><Cover {...propsOf(bookOf('Snow Day', 6, v, { name: 'Maya' }))} /></Wide>)}
        <Wide px={320}><Cover {...propsOf(bookOf('One Page in ASL', 6, 'half', { name: 'Maya', asl: 2 }))} /></Wide>
        <Wide px={320}><Cover {...propsOf(bookOf('No Name Yet', 6, 'pencil'))} /></Wide>
      </Part>
      <Part id="titles">
        {[320, 200, 160].flatMap((px) => TITLES.map((title) => (
          <Wide key={px + title} px={px}><Cover {...propsOf(bookOf(title, 6, 'half', { name: px === 200 ? 'Christopher-Alexander Montgomery Smith' : 'Maya' }))} note={NOTE} /></Wide>
        )))}
      </Part>
      <Part id="edges">
        {[96, 160, 200, 260, 320].flatMap((px) => EDGES.map((book) => <Wide key={px + book.title} px={px}><Cover {...propsOf(book)} note={NOTE} /></Wide>))}
      </Part>
      <Desk of="student"><Part id="shelf"><Shelf px={160} /></Part></Desk>
      <Desk of="student"><Part id="shelf-large"><Shelf px={320} /></Part></Desk>
      {(['student', 'teacher', 'family'] as const).map((desk) => (
        <Desk key={desk} of={desk}>
          <Part id={desk}>
            <Wide px={160}><ClosedBook title="" line={null} threads={[]} /></Wide>
            <Wide px={200}><ClosedBook {...propsOf(four)} /></Wide>
            <Wide px={448}><ClosedBook {...propsOf(bookOf('The Day Rocky Ran Away', 4, 'ink', { sample: true }))} note={desk === 'family' ? NOTE : undefined} /></Wide>
          </Part>
        </Desk>
      ))}
      <Desk of="student">
        <Part id="weaving">
          <Wide px={200}><ClosedBook title="" line={null} threads={woven ? propsOf(four).threads : []} weaving={woven} /></Wide>
          <Wide px={320}><ClosedBook title="" line={null} threads={woven ? propsOf(eleven).threads : []} weaving={woven} /></Wide>
          <Button onClick={() => setWoven(!woven)}>{woven ? 'Back to plain cloth' : 'Weave the cover'}</Button>
        </Part>
      </Desk>
      <Part id="ink">
        <Wide px={96}><Cover {...propsOf(turned)} /></Wide>
        <Wide px={320}><Cover {...propsOf(turned)} /></Wide>
        <Button onClick={() => setInked(!inked)}>{inked ? 'Back to pencil' : 'Write page 3 in ink'}</Button>
      </Part>
    </main>
  );
}
