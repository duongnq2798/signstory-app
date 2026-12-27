'use client';
import { useEffect, useRef, useState } from 'react';
import { takesOver } from '@/lib/book/takesOver';
import { forgetTyping, keepTyping, unsavedTyping } from '@/lib/book/unsaved';

const REST_MS = 600;
/** By then the words are in the database, or the screen says that they are not. */
const SAVED_MS = 2_000;

/** What was typed at this place when the browser was closed or reloaded in the middle of a sentence. */
export const lastTyped = unsavedTyping;

export function forgetSoon(place: string, text: string) {
  setTimeout(() => { if (unsavedTyping(place) === text) forgetTyping([place]); }, SAVED_MS);
}

/**
 * A field that saves itself: 600 ms after the last key, when it is left, and when its screen goes. A reload does not wait for the
 * database, so until then the words stand under `place` too, and the screen takes them from `lastTyped` when it opens again.
 * `before`: what the field began with, when another window has put other words there since.
 */
export function useTyped(place: string, stored: string, save: (text: string, before?: string) => void) {
  const [typed, setTyped] = useState<string | null>(null);
  const [waits, setWaits] = useState(false);
  const [was, setWas] = useState({ stored, waits });
  if (was.stored !== stored || was.waits !== waits) {
    setWas({ stored, waits });
    if (typed !== null && was.stored !== stored && takesOver(typed, stored, { waits, justSaved: was.waits })) setTyped(null);
  }
  const waiting = useRef<{ text: string; from: string } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const now = useRef({ save, stored }); // the page can have another place in the book when the 600 ms are over
  useEffect(() => { now.current = { save, stored }; });

  const [flush] = useState(() => () => {
    clearTimeout(timer.current);
    if (!waiting.current) return;
    const { text, from } = waiting.current;
    waiting.current = null;
    now.current.save(text, from === now.current.stored ? undefined : from);
    setWaits(false);
    forgetSoon(place, text);
  });
  useEffect(() => flush, [flush]);

  const type = (text: string) => {
    setTyped(text);
    setWaits(true);
    waiting.current = { text, from: waiting.current?.from ?? now.current.stored };
    keepTyping(place, text);
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, REST_MS);
  };
  return { value: typed ?? stored, type, flush };
}
