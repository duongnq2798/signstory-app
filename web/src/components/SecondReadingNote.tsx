'use client';
import { useState } from 'react';
import type { SecondPhase } from '@/lib/batch/secondReading';
import { choiceOf, sameWords } from '@/lib/book/readings';
import { joinText } from '@/lib/book/review';
import { canRetranslate } from '@/lib/book/retranslate';
import type { Book, Page } from '@/lib/book/types';

const READING = 'IRIS 5 is reading your story a second time. You can go on.';
const SAME = 'IRIS 5 read your story twice and wrote the same words. They can still be wrong.';
const ELSEWHERE = 'IRIS 5 read your story twice. The second reading is under “Did the AI miss a lot?”.';
const OTHER = (pages: number) => `IRIS 5 read your story twice. On ${pages === 1 ? '1 page' : `${pages} pages`} it wrote something else. You decide.`;

function noteOf(book: Book, pages: Page[], phase: SecondPhase): string | null {
  if (phase === 'reading') return READING;
  if (!book.secondReading) return null; // also after it failed: the book is complete without it
  const other = pages.filter(choiceOf);
  if (other.length > 0) return other.some((p) => !p.pick && !p.approved && !p.inkText) ? OTHER(other.length) : null; // until all are settled
  const [first, second] = [pages.map((p) => p.irisText), book.secondReading.map((s) => s.text)];
  if (sameWords(joinText(...first), joinText(...second))) return SAME;
  return joinText(...second) && canRetranslate(book, true) === 'optional' ? ELSEWHERE : null; // only where that question is
}

/** One quiet line about the second reading. Once it is there, its place is as high as its longest words need, so nothing under it ever jumps. */
export function SecondReadingNote({ book, pages, phase }: { book: Book; pages: Page[]; phase: SecondPhase }) {
  const note = noteOf(book, pages, phase);
  const [seen, setSeen] = useState(false);
  if (note && !seen) setSeen(true);
  if (!note && !seen) return null;
  return (
    <div className="grid text-soft">
      {[SAME, ELSEWHERE, OTHER(pages.length)].map((longest) => <p key={longest} aria-hidden className="invisible col-start-1 row-start-1">{longest}</p>)}
      <p role="status" className="col-start-1 row-start-1">{note}</p>
    </div>
  );
}
