'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { takesOver } from './takesOver';
import { keepTyping } from './unsaved';

const REST_MS = 600;

/**
 * Words that somebody types for a page. They are saved when the typing rests, when the field is left, and when the screen goes
 * away. The words of the last moment survive a reload and a closed tab, too: the store gives them back with the page.
 * `before`: what the box began with, when another window has put other words there since.
 */
export function useTypedText(pageId: string, stored: string, save: (text: string, before?: string) => void) {
  const [text, setText] = useState(stored);
  const [saved, setSaved] = useState(true);
  const [was, setWas] = useState({ stored, saved });
  if (was.stored !== stored || was.saved !== saved) {
    setWas({ stored, saved });
    if (was.stored !== stored && takesOver(text, stored, { waits: !saved, justSaved: !was.saved })) setText(stored);
  }
  const open = useRef<{ text: string; from: string; timer: ReturnType<typeof setTimeout> } | null>(null);
  const newest = useRef({ save, stored });
  useEffect(() => { newest.current = { save, stored }; });

  const flush = useCallback(() => {
    if (!open.current) return;
    clearTimeout(open.current.timer);
    const { text: typed, from } = open.current;
    open.current = null;
    newest.current.save(typed, from === newest.current.stored ? undefined : from);
    setSaved(true);
  }, []);

  const type = useCallback((next: string) => {
    clearTimeout(open.current?.timer);
    open.current = { text: next, from: open.current?.from ?? newest.current.stored, timer: setTimeout(flush, REST_MS) };
    keepTyping(pageId, next);
    setText(next);
    setSaved(false);
  }, [pageId, flush]);

  useEffect(() => flush, [flush]);

  return { text, setText, type, flush, saved };
}
