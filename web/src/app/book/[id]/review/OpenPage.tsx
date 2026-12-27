'use client';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { ANSWER_LABEL, AnswerButtons } from '@/components/AnswerButtons';
import type { BookContext } from '@/components/BookScreen';
import { ClipButton } from '@/components/ClipButton';
import { MAKE_TWO, MakeTwoPages } from '@/components/MakeTwoPages';
import { PageLine } from '@/components/PageLine';
import { TwoReadings } from '@/components/TwoReadings';
import { Button } from '@/components/ui/Button';
import { TextBox } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { useLateConfirm } from '@/components/ui/useLateConfirm';
import { canSplit } from '@/lib/book/assembler';
import { studentCheck } from '@/lib/book/check';
import type { ChangeError } from '@/lib/book/editor';
import { lineLabel, pencilBy } from '@/lib/book/line';
import type { Names } from '@/lib/book/names';
import { mustPick } from '@/lib/book/readings';
import { MAX_SENTENCE_CHARS, hasWriting, isEdited, sameText, usedWords } from '@/lib/book/review';
import type { Page, Reading, StudentAnswer } from '@/lib/book/types';
import type { Clip } from '@/lib/clip';

/** What stands open under "More". */
export type Panel = 'more' | 'split' | 'merge' | 'delete' | null;

type Props = Pick<BookContext, 'player' | 'who' | 'change'> & {
  page: Page; index: number; open: boolean;
  /** No other page is left to approve. */
  last: boolean;
  canMerge: boolean;
  clip: Clip | null;
  panel: Panel; setPanel: (panel: Panel) => void;
  error: string | null; setError: (error: string | null) => void;
  /** False when the page cannot be approved yet. */
  onApprove: () => boolean;
  onSplit: (atMs: number) => ChangeError | null;
  onMerge: () => void; onDelete: () => void;
};

const hasName = (who: Names) => who.name !== 'the student';

/** Runs `then` when the press that is going on has done its work. Without one, at once. */
function useAfterPress() {
  const down = useRef(false);
  useEffect(() => {
    const press = (e: PointerEvent) => { down.current = e.type === 'pointerdown'; };
    const types = ['pointerdown', 'pointerup', 'pointercancel'] as const;
    types.forEach((type) => addEventListener(type, press, true));
    return () => types.forEach((type) => removeEventListener(type, press, true));
  }, []);
  return (then: () => void) => {
    const wait = () => setTimeout(() => { if (down.current) wait(); else then(); });
    wait();
  };
}

/** The student's desk on the teacher's: here the student decides. */
const STUDENT = '-mx-(--in) bg-sky px-(--in) py-3 focus-visible:-outline-offset-6 focus-visible:shadow-none forced-colors:border-y';

/** Asks before something that cannot be undone. The safe answer has the focus, and a double press counts for nothing. */
function Ask({ question, yes, no, onYes, onNo, student }: {
  question: string; yes: string; no: string; onYes: () => void; onNo: () => void; student?: boolean;
}) {
  const id = useId();
  const safe = useRef<HTMLButtonElement>(null);
  const sure = useLateConfirm(true);
  useEffect(() => safe.current?.focus(), []);
  return (
    <div role="group" aria-labelledby={id} className={student ? `${STUDENT} -mb-2.5` : ''}>
      <p id={id} className="mb-2 text-lg font-semibold">{question}</p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => { if (sure) onYes(); }}>{yes}</Button>
        <Button ref={safe} onClick={() => { if (sure) onNo(); }}>{no}</Button>
      </div>
    </div>
  );
}

/** IRIS 5 wrote two sentences. The student and the teacher settle it together. */
function pickQuestion(page: Page, who: Names): string {
  if (!page.irisText) return hasName(who) ? `${who.name}, is this what you signed?` : 'Ask the student: is this what you signed?';
  return hasName(who) ? `${who.name}, which one did you sign?` : 'Ask the student: which one did they sign?';
}

function answerLine(page: Page, who: Names): string | null {
  const check = studentCheck(page);
  if (page.aslOnly || check === 'again') return null;
  return check ? `${who.Name}: ${ANSWER_LABEL[check]}` : `${who.Name} has not answered.`;
}

/** Who wrote the English that stands in the box. */
function Origin({ page, who }: { page: Page; who: Names }) {
  return (
    <p className="flex items-center gap-1.5 text-soft">
      <Icon name="pencil" className="size-4" />
      {lineLabel({ kind: 'pencil', text: page.approvedText, by: pencilBy(page) }, { name: hasName(who) ? who.name : undefined, checked: false })}
    </p>
  );
}

/** One page as the teacher works on it: the student's answer, the English, and one button. */
export function OpenPage({ page, index, open, last, canMerge, clip, player, who, change, panel, setPanel, error, setError, onApprove, onSplit, onMerge, onDelete }: Props) {
  const [typing, setTyping] = useState(false);
  const [withoutPick, setWithoutPick] = useState(false); // the student is not here, or not sure
  const afterPress = useAfterPress();
  const root = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const student = useRef<HTMLDivElement>(null);
  const english = page.approvedText.trim() !== '';
  const again = !page.aslOnly && english && studentCheck(page) === 'again';
  const cutting = panel === 'split' && clip !== null && canSplit(page);
  const confirming = cutting || panel === 'merge' || panel === 'delete';
  const choosing = mustPick(page) && !withoutPick && !confirming;
  const asking = again && !choosing && !typing && !confirming;
  const sureToApprove = useLateConfirm(open && !again && !choosing && !confirming);
  const sureToAnswer = useLateConfirm(open && (asking || choosing));
  const words = !page.aslOnly && studentCheck(page) !== 'yes' && usedWords(page) === undefined ? page.authorWords : undefined;
  const answered = answerLine(page, who);
  /** Approving would be refused, and the student's own words are there. */
  const wordsLead = !!words && studentCheck(page) === 'no';

  const type = (text: string) => {
    setError(null);
    if (!asking) setTyping(true);
    change({ type: 'text', index, text });
  };
  /** The student reads the sentence and the answers together, also on a phone, where the picture is pinned above them. */
  const askStudent = () => {
    const question = student.current;
    question?.focus({ preventScroll: true });
    const top = document.querySelector('[data-stage]')?.getBoundingClientRect();
    const inView = (box.current?.getBoundingClientRect().top ?? 0) >= (top && top.width > innerWidth / 1.5 ? top.bottom : 0);
    question?.scrollIntoView({ block: inView ? 'nearest' : 'end' });
  };
  /**
   * The question takes the place of the button. When that had just got the focus, or nothing had, the question gets it.
   * It waits for the press that left the box: unfolding would push the pressed row or link away, and the press would be lost.
   */
  const leaveBox = () => {
    if (!typing) return;
    afterPress(() => {
      if (document.activeElement === box.current) return;
      flushSync(() => setTyping(false));
      if (!document.activeElement || document.activeElement === document.body) askStudent();
    });
  };
  const approve = () => {
    if (sureToApprove && !onApprove()) box.current?.focus();
  };
  const answer = (a: StudentAnswer) => {
    if (!sureToAnswer) return;
    flushSync(() => { change({ type: 'answer', index, answer: a }); setWithoutPick(a === 'unsure'); });
    (a === 'no' ? box : button).current?.focus();
  };
  const pick = (reading: Reading) => {
    if (!sureToAnswer) return;
    flushSync(() => { change({ type: 'pick', index, reading }); });
    button.current?.focus();
  };
  const goOnAlone = () => {
    flushSync(() => setWithoutPick(true));
    box.current?.focus();
  };
  const takeWords = () => {
    flushSync(() => { setError(null); setTyping(false); change({ type: 'useAuthorWords', index }); });
    if (student.current) askStudent();
    else button.current?.focus();
  };
  const unfold = (next: Panel) => {
    player.videoRef.current?.pause();
    setPanel(next);
  };
  const keep = () => {
    const pressed = panel;
    flushSync(() => setPanel('more'));
    root.current?.querySelector<HTMLElement>(`[data-ask="${pressed}"]`)?.focus();
  };

  let turn: ReactNode;
  if (cutting) {
    turn = <MakeTwoPages page={page} clip={clip} player={player} name={hasName(who) ? who.name : undefined} onSave={onSplit} onCancel={() => { player.videoRef.current?.pause(); keep(); }} />;
  } else if (panel === 'merge') {
    turn = <Ask key="merge" question="Merge with the next page? This cannot be undone." yes="Yes, merge" no="Keep both" onYes={onMerge} onNo={keep} />;
  } else if (panel === 'delete') {
    turn = page.authorCheck || hasWriting(page)
      ? <Ask key="delete" student question={`${who.Name} ${page.authorCheck ? 'answered' : 'wrote on'} this page. Ask ${who.name}: take it out?`} yes="Yes, take it out" no="Keep it" onYes={onDelete} onNo={keep} />
      : <Ask key="delete" question="Delete this page? The video stays." yes="Yes, delete" no="Keep it" onYes={onDelete} onNo={keep} />;
  } else {
    turn = (
      <>
        {asking && (
          <div ref={student} tabIndex={-1} className={STUDENT}>
            <AnswerButtons page={page} onAnswer={answer}
              question={hasName(who) ? `${who.name}, is this what you signed?` : 'Ask the student: is this what you signed?'} />
          </div>
        )}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          {choosing && !again && <Button kind="quiet" className="-ml-2" onClick={goOnAlone}>{`${who.Name} is not here`}</Button>}
          {/* When the whole book is approved, "Next" is the filled button. */}
          {!asking && !choosing && <Button ref={button} kind={wordsLead || (page.approved && last) ? 'plain' : 'main'} onClick={approve} className="max-sm:grow">{last ? 'Approve' : 'Approve and next'}</Button>}
          {!choosing && words && <Button kind={wordsLead ? 'main' : undefined} onClick={takeWords} className="max-sm:grow">{`Use ${who.of} words`}</Button>}
          <Button kind="quiet" className="first:-ml-2 max-sm:-ml-2" aria-expanded={panel === 'more'} onClick={() => unfold(panel ? null : 'more')}>More</Button>
          {panel === 'more' && (
            <div className="-ml-2 flex basis-full flex-wrap gap-x-3">
              {canMerge && <Button kind="quiet" data-ask="merge" onClick={() => unfold('merge')}>Merge with next</Button>}
              {clip && !player.trouble && canSplit(page) && <Button kind="quiet" data-ask="split" onClick={() => unfold('split')}>{MAKE_TWO}</Button>}
              <Button kind="quiet" data-ask="delete" onClick={() => unfold('delete')}>Delete page</Button>
              <Button kind="quiet" aria-pressed={!!page.aslOnly} onClick={() => { setError(null); change({ type: 'aslOnly', index, on: !page.aslOnly }); }}>
                {page.aslOnly && <Icon name="check" className="size-4" />}This page needs no English
              </Button>
            </div>
          )}
        </div>
      </>
    );
  }

  return (
    <div ref={root} className="space-y-2 px-(--in) pt-2 pb-2.5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <h2 tabIndex={-1} className="text-lg">Page {index + 1}</h2>
        {!page.aslOnly && !choosing && !cutting && english && <Origin page={page} who={who} />}
        <p className="max-sm:order-1 max-sm:basis-full sm:flex-1 sm:text-right">{answered}</p>
        {clip && <ClipButton player={player} clip={clip} className="min-h-11! max-sm:ml-auto" />}
      </div>
      {words && <p className="wrap-anywhere whitespace-pre-line">{who.Name} wrote: {words}</p>}
      {page.aslOnly && <PageLine line={{ kind: 'asl' }} checked={false} size="list" />}
      {choosing && (
        <div ref={student} tabIndex={-1} className={STUDENT}>
          <TwoReadings page={page} question={pickQuestion(page, who)} onPick={pick} onNeither={() => answer('no')} onUnsure={() => answer('unsure')} />
        </div>
      )}
      {!page.aslOnly && !choosing && !cutting && (
        <div className="space-y-1">
          <TextBox ref={box} label={<span className="sr-only">{`English for page ${index + 1}`}</span>} error={error} value={page.approvedText}
            maxLength={Math.max(MAX_SENTENCE_CHARS, page.approvedText.length)} onChange={(e) => type(e.target.value)} onBlur={leaveBox}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.preventDefault(); }}
            className="field-sizing-content resize-none text-[clamp(1.25rem,min(1.9vw,3.8svh),1.75rem)]/snug! text-pencil!" />
          {page.irisText && isEdited(page) && <p className={`wrap-anywhere text-soft ${asking ? 'max-sm:hidden' : ''}`}>AI draft: {page.irisText}</p>}
          {page.irisAgain && !sameText(page.irisAgain, page.approvedText) && <p className={`wrap-anywhere text-soft ${asking ? 'max-sm:hidden' : ''}`}>IRIS 5 also wrote: {page.irisAgain}</p>}
          {page.unconfirmed && (
            <p className="flex items-start gap-1.5"><Icon name="warn" className="mt-1 size-4 text-warn" />IRIS 5 was still working on this sentence. Check it against the video.</p>
          )}
        </div>
      )}
      {turn}
    </div>
  );
}
