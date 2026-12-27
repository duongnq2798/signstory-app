'use client';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { AddPage } from '@/components/AddPage';
import { ANSWER_LABEL } from '@/components/AnswerButtons';
import type { BookContext } from '@/components/BookScreen';
import { Disclaimer } from '@/components/Disclaimer';
import { FoldRow } from '@/components/look/FoldRow';
import { Sheet } from '@/components/look/Sheet';
import { useAfterFold } from '@/components/look/useAfterFold';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { deletePage, mergeWithNext } from '@/lib/book/assembler';
import { studentCheck } from '@/lib/book/check';
import { CHANGE_ERROR_COPY } from '@/lib/book/editor';
import type { Names } from '@/lib/book/names';
import { mustPick } from '@/lib/book/readings';
import { approvePage, approvedCount } from '@/lib/book/review';
import { nextToApprove, waitingWith } from '@/lib/book/reviewing';
import type { Page } from '@/lib/book/types';
import { clipOf } from '@/lib/clip';
import { BookTitle } from './BookTitle';
import { OpenPage, type Panel } from './OpenPage';

/** What stands at the end of a folded line. A page without a mark needs no words. */
function state(p: Page, who: Names): string | null {
  if (p.approved) return 'Approved';
  const check = p.aslOnly ? undefined : studentCheck(p);
  if (check === 'no' || check === 'unsure') return `${who.Name}: ${ANSWER_LABEL[check]}`;
  return mustPick(p) ? 'Two AI drafts' : null;
}

function FoldedLine({ page, number, who, onOpen }: { page: Page; number: number; who: Names; onOpen: () => void }) {
  const words = state(page, who);
  return (
    <button type="button" onClick={onOpen}
      className="btn flex min-h-11 w-full select-none items-baseline gap-3 px-(--in) py-2.5 text-left leading-6 [--press:1]! hover:bg-wash active:bg-stone">
      <span className="w-5 shrink-0 font-semibold tabular-nums"><span className="sr-only">Page </span>{number}</span>
      <span className="min-w-0 grow wrap-anywhere text-pencil beside:line-clamp-1">{page.aslOnly ? 'This page is told in ASL.' : page.approvedText}</span>
      {words && (
        <span className="flex shrink-0 items-baseline gap-1.5 font-semibold">
          {page.approved && <Icon name="check" className="drawn size-4 self-center" />}
          <span className={page.approved ? 'max-sm:sr-only' : 'max-sm:max-w-28 max-sm:text-right'}>{words}</span>
        </span>
      )}
      {page.approved && <span className="shrink-0 underline decoration-[1.5px] underline-offset-4">Change</span>}
    </button>
  );
}

function Marks({ pages, label, onOpen }: { pages: number[]; label: string; onOpen: (index: number) => void }) {
  if (pages.length === 0) return null;
  return (
    <p className="flex flex-wrap items-center">
      {label}:
      {pages.map((i) => <Button key={i} kind="quiet" onClick={() => onOpen(i)} className="px-1.5!">page {i + 1}</Button>)}
    </p>
  );
}

/** All pages of a book on one sheet: one is open, the others are folded to a line. */
export function ReviewList({ book, pages, videoUrl, change, player, who }: BookContext) {
  const [first] = useState(() => nextToApprove(pages));
  const [openId, setOpenId] = useState<string | null>(pages[first]?.id ?? null);
  const [leftId, setLeftId] = useState<string | null>(null); // it is still in view while it folds
  const [panel, setPanel] = useState<Panel>(null);
  const [error, setError] = useState<string | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const afterFold = useAfterFold();

  const clipAt = (all: Page[], i: number) => (videoUrl && all[i] ? clipOf(all[i], i, all[i].id) : null);
  const [firstClip] = useState(() => clipAt(pages, first));
  const { show } = player;
  useEffect(() => { if (firstClip) show(firstClip); }, [firstClip, show]);

  const rowOf = (id: string) => list.current?.querySelector<HTMLElement>(`[data-page="${CSS.escape(id)}"]`) ?? null;
  const swap = (id: string | null) => flushSync(() => { setLeftId(openId); setOpenId(id); setPanel(null); setError(null); });

  const open = (all: Page[], i: number) => {
    const { id } = all[i];
    const clip = clipAt(all, i);
    swap(id);
    rowOf(id)?.querySelector('h2')?.focus({ preventScroll: true });
    afterFold(list.current, () => rowOf(id), () => { if (clip) player.play(clip); });
  };

  /** Everything is approved, or nothing is left to look at: the way on is the next thing. */
  const finish = () => {
    swap(null);
    const on = document.querySelector<HTMLElement>('[data-next] a');
    on?.focus({ preventScroll: true });
    afterFold(list.current, () => on);
  };

  const goOn = (all: Page[], from: number) => {
    const next = nextToApprove(all, from);
    if (next === -1) finish();
    else open(all, next);
  };

  const approve = (i: number) => {
    const problem = change({ type: 'approve', index: i });
    if (problem) setError(CHANGE_ERROR_COPY[problem]);
    else goOn(approvePage(pages, i), i + 1);
    return !problem;
  };

  const merge = (i: number) => {
    const clip = clipAt(mergeWithNext(pages, i), i);
    flushSync(() => { change({ type: 'merge', index: i }); setPanel(null); setError(null); });
    if (clip) show(clip);
    rowOf(pages[i].id)?.querySelector('h2')?.focus();
  };

  const split = (i: number, atMs: number) => {
    const refused = flushSync(() => change({ type: 'split', index: i, atMs, after: 1 }));
    if (refused) return refused;
    flushSync(() => { setPanel(null); setError(null); });
    if (videoUrl) show(clipOf({ startMs: pages[i].startMs, endMs: atMs }, i, pages[i].id));
    rowOf(pages[i].id)?.scrollIntoView({ block: 'nearest' }); // on a phone the page stands lower than the cut
    rowOf(pages[i].id)?.querySelector('h2')?.focus();
    return null;
  };

  const remove = (i: number) => {
    flushSync(() => { change({ type: 'delete', index: i }); });
    goOn(deletePage(pages, i), i);
  };

  /** A page for signing that the AI missed. It opens at once, so the teacher sees it in its place. */
  const latest = useRef(pages);
  useLayoutEffect(() => { latest.current = pages; }, [pages]);
  const add = (piece: { startMs: number; endMs: number; words?: string }) => {
    const before = new Set(pages.map((p) => p.id));
    const refused = flushSync(() => change({ type: 'addPage', by: 'teacher', ...piece }));
    const at = latest.current.findIndex((p) => !before.has(p.id));
    if (!refused && at >= 0) open(latest.current, at);
    return refused;
  };

  const jump = (i: number) => open(pages, i);
  const approved = approvedCount(pages);

  return (
    <Sheet className="p-0!">
      {pages.length === 0 ? <p className="px-(--in) py-4 text-lg">There is no English to check yet.</p> : (
        <>
          <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-5 px-(--in)">
            <p role="status" className="flex items-center gap-1.5 font-semibold max-sm:min-h-11">
              {approved === pages.length ? <><Icon name="check" className="size-4" />Every page is approved.</> : `Approved ${approved} of ${pages.length} ${pages.length === 1 ? 'page' : 'pages'}.`}
            </p>
            <div className="flex flex-wrap items-center gap-x-4">
              <Marks label="Not quite" pages={waitingWith(pages, 'no')} onOpen={jump} />
              <Marks label="Not sure" pages={waitingWith(pages, 'unsure')} onOpen={jump} />
            </div>
          </div>
          <ol ref={list}>
            {pages.map((p, i) => {
              const isOpen = p.id === openId;
              return (
                <li key={p.id} data-page={p.id} className="border-t border-line">
                  <FoldRow open={isOpen} summary={<FoldedLine page={p} number={i + 1} who={who} onOpen={() => jump(i)} />}>
                    {(isOpen || p.id === leftId) && (
                      <OpenPage page={p} index={i} open={isOpen} last={pages.every((q) => q === p || q.approved)} canMerge={i < pages.length - 1}
                        clip={clipAt(pages, i)} player={player} who={who} change={change}
                        panel={isOpen ? panel : null} setPanel={setPanel} error={isOpen ? error : null} setError={setError}
                        onApprove={() => approve(i)} onSplit={(atMs) => split(i, atMs)} onMerge={() => merge(i)} onDelete={() => remove(i)} />
                    )}
                  </FoldRow>
                </li>
              );
            })}
          </ol>
        </>
      )}
      {videoUrl && (
        <div className="border-t border-line px-(--in) py-1">
          <AddPage player={player} durationMs={book.durationMs} by="teacher" onAdd={add} />
        </div>
      )}
      <div className="grid items-center gap-x-6 gap-y-3 border-t border-line px-(--in) pt-5 pb-3 beside:grid-cols-[3fr_2fr]">
        <BookTitle title={book.title} change={change} />
        {!book.noAi && <Disclaimer />}
      </div>
    </Sheet>
  );
}
