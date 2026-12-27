'use client';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { canSplit } from '@/lib/book/assembler';
import { STEP_MS, cutAt, cutProblem, moveCut } from '@/lib/book/cutting';
import { CHANGE_ERROR_COPY, type ChangeError } from '@/lib/book/editor';
import { pencilBy } from '@/lib/book/line';
import { joinText } from '@/lib/book/review';
import { sentencesOf } from '@/lib/book/sentences';
import type { Page } from '@/lib/book/types';
import { pieceClip, type Clip } from '@/lib/clip';
import { PageLine } from './PageLine';
import { Button } from './ui/Button';
import { Icon } from './ui/Icon';
import type { ClipPlayer } from './useClipPlayer';
import { useShownMs } from './useShownMs';

/** The second press of a double click on "Save as two pages" would fall on whatever stands there now, such as the next page. */
function dropSecondPress() {
  const drop = (e: Event) => { e.preventDefault(); e.stopPropagation(); };
  addEventListener('click', drop, true);
  setTimeout(() => removeEventListener('click', drop, true), 300);
}

export const MAKE_TWO = 'Make two pages';

type Props = {
  page: Page; clip: Clip; player: ClipPlayer; name?: string;
  /** The first sentence stays on the first page. */
  onSave: (atMs: number) => ChangeError | null;
  onCancel: () => void;
};

/**
 * One page with several sentences, cut in two. The page plays, and the person says when the first sentence ends. Then the picture
 * stands still at the cut, and can be moved by a tenth of a second. It opens in the press on "Make two pages".
 */
export function MakeTwoPages({ page, clip, player, name, onSave, onCancel }: Props) {
  const [cutMs, setCutMs] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const cutButton = useRef<HTMLButtonElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const shownMs = useShownMs(player);
  const [first, ...rest] = sentencesOf(page.approvedText);

  const begin = useEffectEvent(() => {
    cutButton.current?.focus({ preventScroll: true });
    const panel = cutButton.current?.closest('[role="group"]');
    panel?.scrollIntoView({ block: 'nearest' });
    panel?.firstElementChild?.scrollIntoView({ block: 'nearest' }); // when the window is too low for all of it
    player.play(clip);
  });
  useEffect(() => begin(), []);

  const part = (which: 'first' | 'second', atMs: number) =>
    (which === 'first' ? pieceClip(page.startMs, atMs, 'the first part') : pieceClip(atMs, page.endMs, 'the second part'));
  const put = (atMs: number) => {
    setProblem(null);
    setCutMs(atMs);
    player.show(part('second', atMs)); // its first picture is the cut
  };
  const cut = () => {
    const atMs = cutAt(shownMs());
    const wrong = cutProblem(page, atMs);
    if (!wrong) {
      put(atMs);
      if (cutMs === null) end.current?.scrollIntoView({ block: 'nearest' }); // on a phone, "Save" is below the window
      return;
    }
    player.videoRef.current?.pause();
    setProblem(wrong);
  };
  const move = (steps: number) => {
    if (cutMs !== null) put(moveCut(page, cutMs, steps));
    else player.show({ ...clip, startMs: Math.min(page.endMs, Math.max(page.startMs, shownMs() + steps * STEP_MS)) });
  };
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    const steps = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    const typing = e.target instanceof Element && e.target.closest('input, textarea, select');
    const folded = cutButton.current?.closest('[inert]'); // another page has been opened
    if (!steps || typing || folded || player.playing || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    move(steps);
  });
  useEffect(() => {
    const press = (e: KeyboardEvent) => onKey(e);
    addEventListener('keydown', press);
    return () => removeEventListener('keydown', press);
  }, []);

  const save = () => {
    if (cutMs === null) return;
    const wrong = cutProblem(page, cutMs); // another tab can have cut this page meanwhile
    const refused = wrong ? null : onSave(cutMs);
    setProblem(wrong ?? (refused && CHANGE_ERROR_COPY[refused]));
    if (!wrong && !refused) dropSecondPress();
  };

  const half = (which: 'first' | 'second', text: string) => (
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
      <div className="min-w-0 basis-64 grow wrap-anywhere">
        <PageLine line={{ kind: 'pencil', text, by: pencilBy(page) }} name={name} checked={false} size="list" />
      </div>
      <Button onClick={() => { if (cutMs !== null) player.play(part(which, cutMs)); }} className={`sm:w-56 ${cutMs === null ? 'invisible' : ''}`}>
        <Icon name="play" className="size-[18px]" />{`Play the ${which} part`}
      </Button>
    </div>
  );

  return (
    <div role="group" aria-label={MAKE_TWO} className="space-y-3">
      <p className="text-lg/snug">Play the page. Press “Cut here” when the first sentence ends.</p>
      {half('first', first)}
      {/* The desk shows between the two sheets. */}
      <div className="-mx-(--in) flex flex-wrap items-center gap-2 bg-(--ground) px-(--in) py-2 forced-colors:border-y">
        <Button ref={cutButton} onClick={cut}>Cut here</Button>
        {cutMs !== null && (
          <>
            <Button kind="quiet" onClick={() => move(-1)}>A little earlier</Button>
            <Button kind="quiet" onClick={() => move(1)}>A little later</Button>
          </>
        )}
        {problem && <p role="alert" className="font-semibold">{problem}</p>}
      </div>
      {half('second', joinText(...rest))}
      <div ref={end} className="flex scroll-mb-3 flex-wrap gap-2">
        <Button onClick={save} disabled={cutMs === null}>Save as two pages</Button>
        <Button kind="quiet" onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}

/** The way in: one quiet line, only where a page has two sentences or more. */
export function TwoSentences({ page, onOpen }: { page: Page; onOpen: () => void }) {
  if (!canSplit(page)) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-1">
      Two sentences on one page?<Button kind="quiet" data-ask="split" onClick={onOpen}>{MAKE_TWO}</Button>
    </p>
  );
}
