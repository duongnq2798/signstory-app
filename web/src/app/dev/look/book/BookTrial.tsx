'use client';
import { useState } from 'react';
import { PageLine } from '@/components/PageLine';
import { FoldStrip } from '@/components/look/FoldStrip';
import { OpenBook } from '@/components/look/OpenBook';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import type { Line } from '@/lib/book/line';

type State = { pages: number; at: number; line: '3' | '8' | '40'; cover: boolean; desk: 'student' | 'teacher' | 'family'; closes: 'never' | 'open' | 'closed' };

const DESK = { student: 'bg-sky', teacher: 'bg-lime', family: 'bg-peach' };
const TEXT = {
  '3': 'He came home.',
  '8': 'We found a small boat near the lake.',
  '40': 'We found a small boat near the lake, and my uncle said that it was older than he was, so we cleaned it, painted it blue, and waited the whole summer for a day with enough wind to try it.',
};

/** Pencil, ink and ASL by turns, so every voice is there. */
const lineOf = (page: number, line: State['line']): Line => (page % 4 === 2 ? { kind: 'asl' }
  : page % 4 === 1 ? { kind: 'ink', text: TEXT[line] } : { kind: 'pencil', text: TEXT[line], by: 'iris' });
const SAID = { asl: 'told in ASL', ink: 'in ink', pencil: 'AI draft' };

/** Stands in for ClipStage, which gets its cloth mount in Task L1. */
function Clip({ page }: { page: number }) {
  return (
    <div className="p-2.5 pb-1.5">
      <div data-picture className="grid aspect-4/3 place-items-center bg-stone text-soft">Clip of page {page + 1}</div>
      <div className="mt-1.5 flex gap-1.5">{['Play', 'Again', 'Slow'].map((word) => <Button key={word} className="border-0! px-3.5! text-[0.9375rem]">{word}</Button>)}</div>
    </div>
  );
}

/** Stands in for the woven cover of Task L2. */
const Cover = () => (
  <div className="flex flex-col justify-between bg-cloth py-[8%] pr-[7%] pl-[14%] text-white">
    <p className="font-book text-3xl leading-none font-semibold">The Blue Boat</p>
    <p className="font-semibold">Example cover</p>
  </div>
);

function Choice<T extends string | number>({ name, options, now, onPick }: { name: string; options: readonly T[]; now: T; onPick: (value: T) => void }) {
  return (
    <fieldset className="flex items-center gap-1">
      <legend className="float-left pr-2 font-semibold">{name}</legend>
      {options.map((value) => (
        <Button key={value} aria-pressed={value === now} onClick={() => onPick(value)} className="px-3! aria-pressed:bg-ink! aria-pressed:text-surface">{value}</Button>
      ))}
    </fieldset>
  );
}

const foldsOf = (pages: number, done = 0) => Array.from({ length: pages }, (_, page) => {
  const voice = lineOf(page, '8').kind;
  return { id: `p${page}`, name: `Page ${page + 1}, ${SAID[voice]}`, mark: String(page + 1), voice, done: page < done };
});

const COVER = { id: 'cover', name: 'Cover', mark: 'Cover', voice: 'board' as const };

/** A strip by itself, between its two boards. */
function StripTrial({ pages }: { pages: number }) {
  const [at, setAt] = useState(Math.floor(pages / 2));
  return <FoldStrip label={`Pages of a book of ${pages}`} folds={[COVER, ...foldsOf(pages, at), { id: 'end', name: 'How it was made', mark: 'How', voice: 'board' }]} at={at} onGo={setAt} />;
}

export function BookTrial({ start }: { start: State }) {
  const [state, setState] = useState(start);
  const { pages, at, line, cover, desk, closes } = state;
  const set = (more: Partial<State>) => setState((old) => ({ ...old, ...more }));
  const go = (to: number) => setState((old) => ({ ...old, at: Math.min(Math.max(to, 0), old.pages - 1) }));

  return (
    <main className={`min-h-svh pb-10 ${DESK[desk]}`}>
      <div className="flex flex-wrap content-start items-center gap-x-6 gap-y-2 px-(--pad) py-3 sm:h-[231px]">
        <h1 className="w-full text-2xl font-semibold">The open book (dev only)</h1>
        <Choice name="Pages" options={[1, 4, 9, 30]} now={pages} onPick={(n) => set({ pages: n, at: Math.min(at, n - 1) })} />
        <Choice name="Words" options={['3', '8', '40']} now={line} onPick={(l) => set({ line: l })} />
        <Choice name="Cover" options={['yes', 'no']} now={cover ? 'yes' : 'no'} onPick={(c) => set({ cover: c === 'yes' })} />
        <Choice name="Closes" options={['never', 'open', 'closed']} now={closes} onPick={(c) => set({ closes: c })} />
        <Choice name="Desk" options={['student', 'teacher', 'family']} now={desk} onPick={(d) => set({ desk: d })} />
      </div>
      <OpenBook at={at} onGo={go} cover={cover && <Cover />} closed={closes === 'never' ? undefined : closes === 'closed'}
        pages={Array.from({ length: pages }, (_, page) => ({ id: `p${page}`, voice: lineOf(page, line).kind, words: Number(line) + (page % 3) }))}
        clip={<Clip page={at} />} words={(page) => <PageLine line={lineOf(page, line)} name="Maya" checked={page % 2 === 0} size="page" />} />
      {closes === 'closed' && <a href="#page-1" onClick={() => set({ closes: 'open' })} className="mx-auto block w-fit font-semibold underline">Open the book</a>}
      <div className="book-row">
        <FoldStrip label="Pages" folds={[...(closes === 'never' ? [] : [COVER]), ...foldsOf(pages)]} at={closes === 'never' ? at : closes === 'closed' ? 0 : at + 1}
          onGo={(i) => (closes === 'never' ? go(i) : i ? set({ at: i - 1, closes: 'open' }) : set({ closes: 'closed' }))} />
        <div className="flex gap-2">
          <Button kind="quiet" onClick={() => go(at - 1)} disabled={at === 0}><Icon name="left" />Previous</Button>
          <Button kind="quiet" onClick={() => go(at + 1)} disabled={at === pages - 1}>Next<Icon name="right" /></Button>
        </div>
      </div>
      <h2 className="mt-24 px-(--pad) text-xl font-semibold">The strip of folds by itself</h2>
      <div data-strips className="mt-4 grid gap-6 px-(--pad)">{[1, 4, 9, 30].map((n) => <StripTrial key={n} pages={n} />)}</div>
    </main>
  );
}
