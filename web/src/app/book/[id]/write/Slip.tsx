'use client';
import { useId, useMemo, useState, type RefObject } from 'react';
import { Cover } from '@/components/look/Cover';
import { Sheet } from '@/components/look/Sheet';
import { Button } from '@/components/ui/Button';
import { BOX } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { MAX_SENTENCE_CHARS } from '@/lib/book/review';
import { threadsOf } from '@/lib/book/threads';
import type { Page } from '@/lib/book/types';
import { toSharedPage } from '@/lib/share/sharedBook';

const NOTE = {
  empty: 'Write a few words first.',
  waits: 'Your teacher checks this page first. Your writing is saved.',
};
export type Note = keyof typeof NOTE;

/** The white slip: a small cover of this book, the field, and the button that puts the words into the book. */
export function Slip({ pages, number, told, text, saved, press, note, done, comparing, button, field, onType, onLeave, onPress, onBack, onCompare }: {
  pages: Page[]; number: number;
  /** The page is told in ASL. */
  told: boolean;
  text: string; saved: boolean; press: 'write' | 'update' | 'back'; note: Note | null;
  /** What the last press did to the page, for somebody who cannot see it change. */
  done: string; comparing: boolean;
  button: RefObject<HTMLButtonElement | null>; field: RefObject<HTMLTextAreaElement | null>;
  onType: (text: string) => void; onLeave: (to: Element | null) => void; onPress: () => void; onBack: () => void; onCompare?: () => void;
}) {
  const id = useId();
  const threads = useMemo(() => threadsOf(pages.map(toSharedPage)), [pages]);
  const [asked, setAsked] = useState(false);
  const [verb, setVerb] = useState(press); // what the button said last fades out, not something new
  if (press !== 'back' && press !== verb) setVerb(press);
  const closed = told && !asked && !text;
  return (
    <Sheet data-slip>
      <div className="flex items-end gap-3">
        <div aria-hidden className="w-18 shrink-0 max-sm:w-12"><Cover title="" line={null} threads={threads} /></div>
        {!closed && (
          <div className="min-w-0">
            <label htmlFor={id} className="block leading-tight font-semibold">{`Write page ${number} in English`}</label>
            <p className="min-h-6 text-soft">{saved && text.trim() && note !== 'waits' ? 'Saved.' : ''}</p>
          </div>
        )}
      </div>
      {closed ? <Button className="w-full" onClick={() => setAsked(true)}>Write English for it</Button> : (
        <>
          <textarea id={id} ref={field} autoFocus={asked} value={text} maxLength={Math.max(MAX_SENTENCE_CHARS, text.length)}
            aria-describedby={`${id}-note`} onChange={(e) => onType(e.target.value)} onBlur={(e) => onLeave(e.relatedTarget)}
            className={`${BOX} min-h-20 grow resize-none font-ink text-[1.3125rem]/[1.3] font-semibold max-lg:field-sizing-content max-sm:min-h-18`} />
          <p id={`${id}-note`} role="status" className="font-semibold empty:hidden">{note && NOTE[note]}</p>
          <p role="status" className="sr-only">{done}</p>
          <Button ref={button} kind={press === 'back' ? 'plain' : 'ink'} className="w-full" alt={{ label: 'Back to pencil', icon: 'pencil', on: press === 'back' }} onClick={onPress}>
            <Icon name="nib" />{verb === 'write' ? 'Write it in my book' : 'Update my page'}
          </Button>
          <div className="-mb-2 flex min-h-11 justify-between">
            {press === 'update' && <Button kind="quiet" onClick={onBack} className="-ml-2">Back to pencil</Button>}
            {onCompare && <Button kind="quiet" aria-pressed={comparing} onClick={onCompare} className="-mr-2 ml-auto aria-pressed:bg-mark">Compare</Button>}
          </div>
        </>
      )}
    </Sheet>
  );
}
