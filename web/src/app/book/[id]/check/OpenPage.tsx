'use client';
import { useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { AnswerButtons } from '@/components/AnswerButtons';
import type { BookContext } from '@/components/BookScreen';
import { ClipButton } from '@/components/ClipButton';
import { MakeTwoPages, TwoSentences } from '@/components/MakeTwoPages';
import { PageLine } from '@/components/PageLine';
import { TwoReadings, pickQuestion } from '@/components/TwoReadings';
import { Button } from '@/components/ui/Button';
import { TextBox } from '@/components/ui/Field';
import { useLateConfirm } from '@/components/ui/useLateConfirm';
import { useTyped } from '@/components/useTyped';
import { canSplit } from '@/lib/book/assembler';
import { studentCheck } from '@/lib/book/check';
import { pencilBy } from '@/lib/book/line';
import { choiceOf } from '@/lib/book/readings';
import { MAX_SENTENCE_CHARS } from '@/lib/book/review';
import { seenBefore } from '@/lib/book/saveQueue';
import type { Page, StudentAnswer } from '@/lib/book/types';
import { clipOf, type Clip } from '@/lib/clip';

/** Where the words of a page stand while they are typed, see useTyped. */
export const wordsAt = (page: Pick<Page, 'id'>) => `${page.id}:words`;

type Props = Pick<BookContext, 'book' | 'player' | 'who' | 'change'> & {
  page: Page; index: number; pages: Page[]; open: boolean; clip: Clip | null;
  /** The page has its answer, so the next one opens. */
  onDone: () => void;
};

/** One page as the student checks it: the clip, the English, and three answers. "Not quite" adds a box for their own words. */
export function OpenPage({ book, page: stored, index, pages, open, clip, player, who, change, onDone }: Props) {
  // A page told in ASL shows its English again, but it stays told in ASL until there is another answer. To look changes nothing.
  const page = stored.aslOnly ? { ...stored, aslOnly: undefined } : stored;
  const takeEnglishBack = () => { if (stored.aslOnly) change({ type: 'aslOnly', index, on: false }); };
  const choice = choiceOf(page);
  const english = page.approvedText.trim() !== '';
  const asks = choice ? 'pick' : english ? 'answer' : null;
  const said = studentCheck(page);
  const [box, setBox] = useState(said === 'no' || !asks); // once open, it stays when the second reading comes
  const [cutting, setCutting] = useState(false);
  const words = useTyped(wordsAt(page), page.authorWords ?? '', (text, before) => {
    // With the pages of this screen: another tab may have taken this one away while its last words were typed.
    change({ type: 'authorWords', index, text }, seenBefore({ book, pages }, index, 'authorWords', before));
  });
  const root = useRef<HTMLDivElement>(null);
  const opened = useLateConfirm(open);
  const changedAt = useRef(-Infinity);
  /** False for a moment after the page has opened, or after the second reading has changed what the buttons mean. */
  const isMeant = () => opened && performance.now() - changedAt.current > 300;

  // The button that had the focus can go when the second reading comes.
  const hadFocus = useRef(false);
  useLayoutEffect(() => {
    changedAt.current = performance.now();
    if (hadFocus.current && document.activeElement === document.body) root.current?.querySelector('h2')?.focus({ preventScroll: true });
  }, [asks]);

  const answer = (a: StudentAnswer) => {
    if (!isMeant()) return;
    takeEnglishBack();
    if (a !== 'no') { change({ type: 'answer', index, answer: a }); onDone(); return; }
    flushSync(() => { change({ type: 'answer', index, answer: a }); setBox(true); });
    player.videoRef.current?.pause();
    root.current?.querySelector('[data-words]')?.scrollIntoView({ block: 'nearest' });
    root.current?.querySelector('textarea')?.focus({ preventScroll: true });
  };
  const pick = (reading: 'first' | 'second') => {
    if (!isMeant()) return;
    takeEnglishBack();
    change({ type: 'pick', index, reading });
    onDone();
  };
  const goOn = (withWords: boolean) => {
    if (!opened) return;
    takeEnglishBack();
    words.flush();
    // What a student writes on a page without English is its English.
    if (withWords && !asks && words.value.trim()) change({ type: 'useAuthorWords', index });
    else change({ type: 'answer', index, answer: 'no' });
    onDone();
  };
  const noEnglish = () => {
    if (!opened) return;
    words.flush();
    change({ type: 'answer', index, answer: 'no' });
    change({ type: 'aslOnly', index, on: true });
    onDone();
  };

  const name = who.name === 'the student' ? undefined : who.name;
  /** Between the page and the cut: other buttons stand in the same place, so a double press counts once. */
  const swap = (on: boolean) => {
    flushSync(() => setCutting(on));
    changedAt.current = performance.now();
  };
  const cancelCut = () => {
    player.videoRef.current?.pause();
    swap(false);
    root.current?.querySelector<HTMLElement>('[data-ask="split"]')?.focus();
  };
  const split = (atMs: number) => {
    const refused = change({ type: 'split', index, atMs, after: 1 });
    if (refused) return refused;
    setBox(false);
    swap(false);
    player.show(clipOf({ startMs: page.startMs, endMs: atMs }, index, page.id));
    root.current?.scrollIntoView({ block: 'nearest' }); // on a phone the page stands lower than the cut
    root.current?.querySelector('h2')?.focus();
    return null;
  };

  return (
    <div ref={root} onFocus={() => { hadFocus.current = true; }} onBlur={(e) => { hadFocus.current = e.currentTarget.contains(e.relatedTarget); }}
      className="relative grid grid-cols-[1.25rem_minmax(0,1fr)] gap-x-3 px-(--in) pt-1.5 pb-4 max-sm:pt-0.5">
      <h2 tabIndex={-1} className="mt-2.5 self-start text-base leading-6">
        <span className="sr-only">Page </span>{index + 1}<span className="sr-only"> of {pages.length}</span>
      </h2>
      {clip && <ClipButton player={player} clip={clip} className="absolute! top-1.5 max-sm:top-0.5 right-(--in) min-h-11!" />}
      {cutting && clip && canSplit(stored) ? (
        <div className="col-span-2 pt-2 max-sm:pt-3">
          <MakeTwoPages page={page} clip={clip} player={player} name={name} onSave={split} onCancel={cancelCut} />
        </div>
      ) : (
        <div className="min-w-0 space-y-3 pt-2.5 max-sm:contents">
          {asks === 'answer' && (
            <div className="min-w-0 max-sm:pt-2.5 [&>div>p:first-child]:pr-30">
              <PageLine line={{ kind: 'pencil', text: page.approvedText, by: pencilBy(page) }} name={name} checked={page.approved} size="page" />
            </div>
          )}
          {!asks && <div className="h-7" />}
          <div className={`space-y-3 max-sm:col-span-2 ${asks === 'pick' ? 'sm:[&>fieldset>legend]:pr-30' : ''}`}>
            {asks === 'answer' && (
              <AnswerButtons page={page} onAnswer={answer}
                question={said === 'again' ? 'The English has changed. Is this what you signed?' : 'Is this what you signed?'} />
            )}
            {asks === 'pick' && (
              <TwoReadings page={page} question={pickQuestion(page)} onPick={pick} onNeither={() => answer('no')} onUnsure={() => answer('unsure')} />
            )}
            {box && (
              <div data-words className="scroll-mb-3 space-y-3">
                {/* On a phone the clip covers the sentences above while the student writes. */}
                {english && <p className="wrap-anywhere text-pencil sm:hidden">AI draft: {choice?.first ? `${choice.first} / ${choice.second}` : page.approvedText}</p>}
                <TextBox label="Write what you signed" hint="Your own words are fine. Your teacher sees them." value={words.value}
                  maxLength={Math.max(MAX_SENTENCE_CHARS, words.value.length)} onChange={(e) => words.type(e.target.value)} onBlur={words.flush} />
                <div className="flex flex-wrap items-center gap-2">
                  <Button onClick={() => goOn(true)}>Save and go on</Button>
                  <Button onClick={() => goOn(false)}>Go on without writing</Button>
                  <Button kind="quiet" onClick={noEnglish}>This page needs no English</Button>
                </div>
              </div>
            )}
            {clip && !player.trouble && <TwoSentences page={stored} onOpen={() => { words.flush(); if (opened && !words.value.trim()) swap(true); }} />}
          </div>
        </div>
      )}
    </div>
  );
}
