'use client';
import { useEffect, useRef, useState } from 'react';
import type { BookContext } from '@/components/BookScreen';
import { TextField } from '@/components/ui/Field';
import { CHANGE_ERROR_COPY } from '@/lib/book/editor';
import { MAX_TITLE_CHARS } from '@/lib/book/review';

const SAVE_AFTER_MS = 600;

/** It is saved a moment after the last key, when the field is left, and when the screen is left. */
export function BookTitle({ title, change }: { title: string; change: BookContext['change'] }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const waiting = useRef<{ text: string; timer: ReturnType<typeof setTimeout> } | null>(null);

  const save = () => {
    if (!waiting.current) return null;
    clearTimeout(waiting.current.timer);
    const { text } = waiting.current;
    waiting.current = null;
    return change({ type: 'title', title: text });
  };
  const leave = useRef(save);
  useEffect(() => { leave.current = save; });
  useEffect(() => () => { leave.current(); }, []);

  const type = (text: string) => {
    setDraft(text);
    setError(null);
    if (waiting.current) clearTimeout(waiting.current.timer);
    waiting.current = { text, timer: setTimeout(() => leave.current(), SAVE_AFTER_MS) };
  };
  const blur = () => {
    save();
    if (draft !== null && !draft.trim()) setError(CHANGE_ERROR_COPY.empty_title);
    else setDraft(null);
  };

  return (
    <div className="beside:*:flex beside:*:flex-wrap beside:*:items-center beside:*:gap-x-3 beside:*:*:m-0">
      <TextField label="Book title" value={draft ?? title} maxLength={MAX_TITLE_CHARS} error={error} autoComplete="off"
        onChange={(e) => type(e.target.value)} onBlur={blur} className="font-book font-semibold beside:w-0! beside:min-w-40 beside:grow" />
    </div>
  );
}
