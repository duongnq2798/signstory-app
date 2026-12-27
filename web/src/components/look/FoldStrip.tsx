'use client';
import { useLayoutEffect, useRef, type CSSProperties } from 'react';
import type { Line } from '@/lib/book/line';
import { openPage } from '@/lib/book/strip';
import { Icon } from '../ui/Icon';

/** The way through a book: one small fold for each page, half cloth, half paper. `board` is the cover or the last page. */
export function FoldStrip({ label, folds, at: wanted, onGo }: {
  label: string;
  folds: { id: string; name: string; mark: string; voice: Line['kind'] | 'board'; done?: boolean }[];
  at: number;
  onGo: (i: number) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const at = openPage(folds.length, wanted); // like the book: the last one when there is no such page

  // Brings the open fold into view. It moves only this box: scrollIntoView would move the page as well.
  useLayoutEffect(() => {
    const el = box.current;
    const fold = el?.querySelector<HTMLElement>('[aria-current]');
    if (el && fold) el.scrollLeft = fold.offsetLeft + fold.offsetWidth / 2 - el.clientWidth / 2;
  }, [at, folds.length]);

  return (
    <nav aria-label={label} className="fold-strip">
      <div ref={box} className="fold-box">
        <ol style={{ '--count': folds.length, '--at': at } as CSSProperties}>
          {folds.map((fold, i) => (
            <li key={fold.id}>
              <button type="button" aria-label={fold.done ? `${fold.name}, done` : fold.name} aria-current={i === at ? 'page' : undefined} onClick={() => onGo(i)}>
                <span className="fold" data-voice={fold.voice}>{fold.voice !== 'board' && <><i data-side="clip" /><i data-side="words" /></>}</span>
                <span className="fold-mark">{fold.done && <Icon name="check" className="size-3.5" />}{fold.mark}</span>
              </button>
            </li>
          ))}
          <li aria-hidden data-line className="fold-line" />
        </ol>
      </div>
    </nav>
  );
}
