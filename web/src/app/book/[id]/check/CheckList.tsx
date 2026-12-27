'use client';
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { AddPage } from '@/components/AddPage';
import type { BookContext } from '@/components/BookScreen';
import { Disclaimer } from '@/components/Disclaimer';
import { FoldRow } from '@/components/look/FoldRow';
import { Sheet } from '@/components/look/Sheet';
import { underStage, useAfterFold } from '@/components/look/useAfterFold';
import { RetranslatePanel } from '@/components/RetranslatePanel';
import { SampleLabel } from '@/components/SampleLabel';
import { SecondReadingNote } from '@/components/SecondReadingNote';
import { Button } from '@/components/ui/Button';
import { forgetSoon, lastTyped } from '@/components/useTyped';
import { studentCheck } from '@/lib/book/check';
import { emptyReason, nextToAnswer, restIsRight } from '@/lib/book/checking';
import { extraSentences } from '@/lib/book/readings';
import { canRetranslate } from '@/lib/book/retranslate';
import type { Page } from '@/lib/book/types';
import { clipOf, isWholeStory } from '@/lib/clip';
import { CoverName, nameAt } from './CoverName';
import { ExtraSentence } from './ExtraSentence';
import { FoldedLine } from './FoldedLine';
import { KeepPlace } from './KeepPlace';
import { OpenPage, wordsAt } from './OpenPage';
import { STORY_ID, SampleStory } from './SampleStory';
import { SignAgain } from './StoryLinks';

/** Every page of the story on one strip: one is open, the others are folded to a line. */
export function CheckList({ book, pages, videoUrl, change, player, who, second }: BookContext) {
  const [openId, setOpenId] = useState<string | null>(''); // null: every page has its answer, and nothing is open
  const [byItself, setByItself] = useState<Page | null>(null); // it opened without a press, so its clip only stands there
  const [left, setLeft] = useState<string | null>(null); // still in view while it folds
  const [played, setPlayed] = useState<string[]>([]);
  const [heard, setHeard] = useState(played); // the same, once nothing plays
  const [translating, setTranslating] = useState(false);
  const list = useRef<HTMLOListElement>(null);
  const afterFold = useAfterFold();

  // At the start, and when the chosen page is not in the book any more, it is the first page without an answer. After a reload in
  // the middle of a sentence it is the page with that sentence.
  if (openId !== null && pages.length > 0 && !pages.some((p) => p.id === openId)) {
    const first = pages.find((p) => (lastTyped(wordsAt(p))?.trim() || p.authorWords) !== p.authorWords) ?? pages[nextToAnswer(pages)] ?? null;
    setOpenId(first?.id ?? null);
    setByItself(first);
  }
  const takeLastTyped = useEffectEvent(() => {
    const take = (place: string, save: (text: string) => void) => {
      const text = lastTyped(place);
      if (text !== undefined) { save(text); forgetSoon(place, text); }
    };
    pages.forEach((p, index) => take(wordsAt(p), (text) => change({ type: 'authorWords', index, text }, { book, pages })));
    take(nameAt(book), (name) => change({ type: 'nickname', name }));
  });
  useEffect(() => takeLastTyped(), []);

  const clipAt = (all: Page[], i: number) => (videoUrl && all[i] ? clipOf(all[i], i, all[i].id) : null);

  const { show, clip, playing, waiting } = player;
  useEffect(() => {
    if (byItself && videoUrl) show(clipOf(byItself, byItself.order, byItself.id));
  }, [byItself, videoUrl, show]);
  // Somebody who comes back finds the question in view, also behind many answered pages.
  useEffect(() => {
    const row = byItself && byItself.order > 0 ? list.current?.querySelector<HTMLElement>('[data-open]') : null;
    if (row && !underStage(row)) row.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }, [byItself]);

  if (playing && !waiting && clip && !played.includes(clip.id)) setPlayed([...played, clip.id]);
  if (!playing && heard !== played) setHeard(played);
  const rest = restIsRight(pages);
  const others = rest.every((i) => heard.includes(pages[i].id)) && rest.some((i) => pages[i].id !== openId);

  const latest = useRef(pages);
  useLayoutEffect(() => { latest.current = pages; }, [pages]);
  const rowOf = (id: string) => list.current?.querySelector<HTMLElement>(`[data-page="${CSS.escape(id)}"]`) ?? null;
  const swap = (id: string | null) => flushSync(() => { setLeft(openId); setOpenId(id); });

  const openPage = (all: Page[], i: number) => {
    const { id } = all[i];
    const its = clipAt(all, i);
    swap(id);
    rowOf(id)?.querySelector('h2')?.focus({ preventScroll: true });
    afterFold(list.current, () => rowOf(id), () => { if (its) player.play(its); });
  };

  const goOn = (all: Page[], after: number) => {
    const next = nextToAnswer(all, after);
    if (next >= 0) return openPage(all, next);
    const row = rowOf(all[after].id);
    swap(null);
    row?.querySelector('button')?.focus({ preventScroll: true });
    afterFold(list.current, () => row);
  };

  const theRestIsRight = () => {
    flushSync(() => rest.forEach((index) => change({ type: 'answer', index, answer: 'yes' })));
    const now = latest.current;
    const open = now.findIndex((p) => p.id === openId);
    const asks = now.findIndex((p, i) => !rest.includes(i) && nextToAnswer([p]) === 0);
    if (asks >= 0) openPage(now, asks);
    else goOn(now, open >= 0 ? open : now.length - 1);
  };

  const add = (piece: { startMs: number; endMs: number; words?: string }) => {
    const before = new Set(pages.map((p) => p.id));
    const refused = flushSync(() => change({ type: 'addPage', by: 'student', ...piece }));
    const now = latest.current;
    const i = now.findIndex((p) => !before.has(p.id));
    if (refused || i < 0) return refused;
    if (!studentCheck(now[i])) openPage(now, i);
    else {
      const row = rowOf(now[i].id);
      row?.querySelector('button')?.focus();
    }
    return null;
  };

  const story = playing && isWholeStory(clip);
  const [extra] = book.secondReading && videoUrl ? extraSentences(pages, book.secondReading) : [];

  const needed = canRetranslate(book, !!videoUrl) === 'needed';
  const panel = <RetranslatePanel book={book} pages={pages} videoUrl={videoUrl} change={change} second={second} alone={pages.length === 0} onBusy={setTranslating} />;

  return (
    <KeepPlace when={book.secondReading}>
      <div data-check className="flex min-h-full flex-col max-sm:-mx-(--pad)">
        <div className="relative">
          <ol ref={list} className={story ? 'invisible' : ''}>
            {pages.map((p, i) => {
              const open = p.id === openId;
              return (
                <li key={p.id} data-page={p.id} className="strip-page">
                  <FoldRow open={open} summary={<FoldedLine page={p} number={i + 1} asking={openId === null} onOpen={() => openPage(pages, i)} />}>
                    {(open || p.id === left) && (
                      <OpenPage book={book} page={p} index={i} pages={pages} open={open} clip={clipAt(pages, i)} player={player} who={who}
                        change={change} onDone={() => goOn(pages, i)} />
                    )}
                  </FoldRow>
                </li>
              );
            })}
          </ol>
          <p role="status" className={story && pages.length > 0 ? 'absolute inset-0 bg-surface px-(--in) py-4 text-lg font-semibold' : ''}>
            {story && pages.length > 0 && 'Your story is playing. The English comes back when it ends.'}
          </p>
        </div>
        <Sheet className="mt-px grow space-y-4">
          {others && <Button onClick={theRestIsRight}>The other pages are right</Button>}
          {pages.length === 0 && (translating ? <div aria-hidden className="ruled" /> : <p className="text-lg">{emptyReason(book)}</p>)}
          {needed && panel}
          {pages.length > 0 && !book.noAi && <Disclaimer />}
          <div className="empty:hidden sm:hidden"><SecondReadingNote book={book} pages={pages} phase={second} /></div>
          {pages.length > 0 && !book.sample && <CoverName book={book} pages={pages} change={change} />}
          {!translating && extra && <ExtraSentence sentence={extra} durationMs={book.durationMs} player={player} onAdd={add} />}
          <div>
            {!translating && videoUrl && <AddPage player={player} durationMs={book.durationMs} by="student" onAdd={add} />}
            {!needed && panel}
            <div className="-mx-2 sm:hidden"><SignAgain book={book} /></div>
            {book.sample && <div className="space-y-2 sm:hidden"><SampleLabel book={book} />{book.source === 'live' && <p id={STORY_ID} tabIndex={-1}><SampleStory /></p>}</div>}
          </div>
        </Sheet>
      </div>
    </KeepPlace>
  );
}
