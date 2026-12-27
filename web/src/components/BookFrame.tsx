'use client';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { StepId } from '@/lib/book/steps';
import type { Book, Page } from '@/lib/book/types';
import { useBookEditor } from '@/lib/book/useBookEditor';
import { focusHeading, hasOpenedByItself } from '@/lib/focusHeading';
import { SaveStatus } from './SaveStatus';
import { StepBar } from './StepBar';
import { BookHome, TopBar } from './look/TopBar';
import { ButtonLink } from './ui/Button';
import { Screen, type Desk } from './ui/Screen';

type FramedBook = Omit<ReturnType<typeof useBookEditor>, 'state' | 'retrySave'> & { book: Book; pages: Page[]; videoUrl: string | null };

const Framed = createContext<FramedBook | null>(null);

/** The book of the frame that stands around this screen. Null without a frame. */
export const useFramedBook = () => useContext(Framed);

const DESK: Record<StepId | 'read', Desk> = { check: 'student', write: 'student', read: 'student', review: 'teacher', share: 'family' };

/** Says why there is no book, and leads to the ones that are here. */
function NoBook({ children }: { children: ReactNode }) {
  return <Screen width="stage"><TopBar />{children}<ButtonLink kind="main" href="/">Your books</ButtonLink></Screen>;
}

/**
 * The frame of every screen of a book: it loads the book once, draws the desk, the bar and the steps, and says when it has saved.
 * It stays while the steps change. Then only the sheet in it is new, and the focus goes to the heading of that sheet.
 */
export function BookFrame({ id, here, children }: { id: string; here: StepId | 'read'; children: ReactNode }) {
  const { state, change, reread, saving, saveError, retrySave } = useBookEditor(id);
  const [step, setStep] = useState({ here, moved: false });
  if (step.here !== here) setStep({ here, moved: true });
  const desk = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!step.moved) return;
    const heading = desk.current?.querySelector('h1');
    if (!heading) return;
    heading.tabIndex = -1;
    const focus = () => heading.focus({ preventScroll: true }); // Next goes to the top of a new step, and the browser goes back to the old place
    focus();
    // On the way back to "#page-2" the browser takes the focus away again, right after this.
    const frame = requestAnimationFrame(() => { if (document.activeElement === document.body) focus(); });
    return () => cancelAnimationFrame(frame);
  }, [step]);

  const isOpen = state.kind === 'ready';
  useEffect(() => { if (isOpen && hasOpenedByItself(id)) focusHeading(desk.current); }, [isOpen, id]);

  if (state.kind === 'error') return <NoBook><p role="alert" className="text-lg">We could not open your saved books on this device.</p></NoBook>;
  if (state.kind === 'missing') return <NoBook><p className="text-lg">This book is not on this device.</p></NoBook>;

  const ready = state.kind === 'ready' ? state : null;
  const status = <SaveStatus saving={saving} saveError={saveError} onRetry={retrySave} />;
  return (
    <Screen ref={desk} width="stage" desk={DESK[here]} data-frame={step.moved ? 'moved' : 'new'} className="pb-0">
      <TopBar home={here === 'read' ? undefined : <BookHome title={ready?.book.title ?? ''} />}>
        {ready && !saveError && <div className="font-normal max-sm:w-24 max-sm:text-right max-sm:text-sm/tight">{status}</div>}
      </TopBar>
      {ready ? (
        <>
          {saveError && status}
          <StepBar book={ready.book} pages={ready.pages} here={here} />
          <Framed value={{ book: ready.book, pages: ready.pages, videoUrl: ready.videoUrl, change, reread, saving, saveError }}>{children}</Framed>
        </>
      ) : <p role="status" data-late className="text-lg">Opening your book…</p>}
    </Screen>
  );
}
