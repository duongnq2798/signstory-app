'use client';
import { useEffect, useRef, useState } from 'react';
import type { BookContext } from '@/components/BookScreen';
import { CompareView } from '@/components/CompareView';
import { Disclaimer } from '@/components/Disclaimer';
import { PageLine } from '@/components/PageLine';
import { Sheet } from '@/components/look/Sheet';
import { Button } from '@/components/ui/Button';
import { useLateConfirm } from '@/components/ui/useLateConfirm';
import { diffWords } from '@/lib/book/compareDiff';
import { displayLine, fromAi, type Line } from '@/lib/book/line';
import { seenBefore } from '@/lib/book/saveQueue';
import type { Page } from '@/lib/book/types';
import { forgetTyping } from '@/lib/book/unsaved';
import { useTypedText } from '@/lib/book/useTypedText';
import { inkChanges, isFinished, pencilChanges, pressOf } from '@/lib/book/writing';
import { clipOf } from '@/lib/clip';
import { toSharedPage } from '@/lib/share/sharedBook';
import { Slip, type Note } from './Slip';

/** Long enough to see that a press outside the box has started the clip. */
const LEFT_MS = 600;

/** One page as it will look in the book, and beside it the slip where the student writes it. */
export function WriteOnePage({ context, index, page, turned, onOpen }: {
  context: BookContext; index: number; page: Page; turned: boolean; onOpen: () => void;
}) {
  const { book, pages, change, player, saved } = context;
  const shown = toSharedPage(page);
  const line = displayLine(shown);
  const typed = useTypedText(page.id, page.myEnglish ?? page.inkText ?? '', (text, before) => {
    if ((page.myEnglish ?? '') === text.trim()) forgetTyping([page.id]); // the book has them, and nothing will be saved
    // With the pages of this screen: another tab may have taken this one away while its last words were typed.
    else change({ type: 'myEnglish', index, text }, seenBefore({ book, pages }, index, 'myEnglish', before));
  });
  const { text } = typed;
  const [seen, setSeen] = useState(!!text.trim());
  const [from, setFrom] = useState<Line>();
  const [comparing, setComparing] = useState(false);
  const [note, setNote] = useState<Note | null>(null);
  const [pressed, setPressed] = useState('');
  const leaf = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const [left, setLeft] = useState(false);
  const covered = line.kind === 'pencil' && !seen;
  const press = pressOf(page, text);
  const canWrite = useLateConfirm(press !== 'back');
  const canGoBack = useLateConfirm(press === 'back');

  const { show } = player;
  useEffect(() => {
    onOpen();
    show(clipOf(page, index, page.id));
    if (turned) leaf.current?.scrollIntoView({ block: 'nearest' });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each page
  }, []);

  // The flap lifts when the sentence is finished, and a moment after the student has left the box with words in it. Somebody who
  // only looks at the clip again is still writing. And nothing moves beside a person who signs, so a clip that plays comes first.
  const done = typed.saved && isFinished(text);
  const wrote = left && !!text.trim();
  useEffect(() => {
    if (!done && !wrote) return;
    const timer = player.playing ? setTimeout(() => setLeft(false), 0) : setTimeout(() => setSeen(true), done ? 0 : LEFT_MS);
    return () => clearTimeout(timer);
  }, [done, wrote, player.playing]);

  /** The page is about to change: the clip stops, and the page comes into view. */
  const watchPage = () => {
    if (player.playing) player.toggle();
    leaf.current?.scrollIntoView({ block: 'nearest' });
    setSeen(true);
    setNote(null);
  };
  const isEmpty = () => {
    typed.flush();
    if (text.trim()) return false;
    setNote('empty');
    field.current?.focus();
    return true;
  };
  const toInk = () => {
    if (isEmpty()) return;
    watchPage();
    setComparing(false);
    setFrom(line);
    inkChanges(page, index, text).forEach((c) => change(c));
    setPressed(`Page ${index + 1} is in ink now.`);
  };
  const toPencil = () => {
    typed.flush();
    watchPage();
    setComparing(false);
    setFrom(line);
    pencilChanges(index, text).forEach((c) => change(c));
    setPressed(`Page ${index + 1} is in pencil again.`);
    if (!text.trim()) typed.setText(page.inkText ?? '');
    button.current?.focus({ preventScroll: true });
  };
  const compare = () => {
    if (comparing) { setComparing(false); return; }
    if (isEmpty()) return;
    if (!page.approved) { setNote('waits'); return; }
    watchPage();
    setComparing(true);
  };

  const words = comparing ? diffWords(text, page.approvedText) : null;
  return (
    <>
      <Sheet ref={leaf} data-page>
        <div hidden={comparing} tabIndex={-1} data-covered={covered || undefined} className="under-flap space-y-3 text-pretty">
          <PageLine line={line} name={book.sample ? undefined : book.authorNickname} checked={page.approved} size="page"
            swap={from && { from, pen: button }} />
          {line.kind === 'pencil' && fromAi(shown) && <Disclaimer />}
          {line.kind === 'pencil' && (
            <div className="flap" data-open={!covered || undefined} inert={!covered}>
              <p className="text-lg/snug">The English is covered until you write.</p>
              <Button kind="quiet" className="-ml-2" onClick={(e) => { e.currentTarget.closest<HTMLElement>('[data-covered]')?.focus({ preventScroll: true }); watchPage(); }}>Show it now</Button>
            </div>
          )}
        </div>
        {words && <CompareView mine={words.mine} checked={words.approved} />}
      </Sheet>
      <Slip pages={pages} number={index + 1} told={line.kind === 'asl'} text={text} saved={saved && typed.saved} press={press} note={note} done={pressed}
        comparing={comparing} button={button} field={field}
        onType={(next) => { setNote(null); setPressed(''); setComparing(false); setLeft(false); typed.type(next); }}
        onLeave={(to) => { typed.flush(); setLeft(document.hasFocus() && !to?.closest('[data-stage]')); }}
        onPress={() => { if (press === 'back' ? canGoBack : canWrite) (press === 'back' ? toPencil : toInk)(); }}
        onBack={toPencil} onCompare={page.approvedText.trim() && !page.aslOnly ? compare : undefined} />
    </>
  );
}
