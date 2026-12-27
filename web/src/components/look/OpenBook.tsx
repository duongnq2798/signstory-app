'use client';
import { useState, type CSSProperties, type ReactNode } from 'react';
import type { Line } from '@/lib/book/line';
import { barsOf, THICKEST } from '@/lib/book/strip';
import { edgesOf, laid } from '@/lib/book/turning';
import { BeforeChange } from './BeforeChange';
import { useTurn } from './useTurn';

const SIDES = ['clip', 'words'] as const;

/** The pages that are drawn: those with a width in `strips`. One that was on the strip a moment ago stays until its leaves have slid away. */
function useDrawnPages(key: string, strips: number[][]): number[] {
  const [trail, setTrail] = useState([{ key, strips }]);
  if (trail[0].key !== key) setTrail([{ key, strips }, ...trail.slice(0, 2)]);
  const all = trail.flatMap((was) => was.strips);
  return Array.from({ length: strips[0].length / 2 }, (_, page) => page).filter((page) => all.some((widths) => widths[2 * page] > 0));
}

/** How many thin folds a phone shows above the open page and below it: three at most. The cover is one of them. */
const bandsAt = (open: number, pages: number, cover: boolean) => [Math.min(3, 2 * open + (cover ? 1 : 0)), Math.min(3, 2 * (pages - 1 - open))];

/**
 * The book as one strip of paper across the window, with one open page. The other pages are folded away at both sides.
 * Only the open page has content. `clip` stays in its place in the document when a page turns, so a video is not made again.
 * It is gone while the page turns, and comes back when the turn is over and `clipReady` is true: say false until the new picture is there.
 * `closed` is the same strip pressed together to a closed book. It is pulled open when `closed` becomes false.
 * A book with `closed` also opens by a link to the `id` of its page, before any script is there.
 * `onGo` makes the folded pages a shortcut for the mouse. The strip of folds is the way for everybody.
 */
export function OpenBook({ pages, at, clip, words, name, cover, closed, clipReady = true, atOnce, onGo }: {
  pages: { id: string; voice: Line['kind']; words: number }[];
  at: number;
  clip: ReactNode;
  words: (page: number) => ReactNode;
  /** What a screen reader calls the open page. */
  name?: string;
  cover?: ReactNode;
  closed?: boolean;
  clipReady?: boolean;
  /** Changes show no movement. For a reader who arrives in the middle of the book. */
  atOnce?: boolean;
  onGo?: (at: number) => void;
}) {
  const now = { pages: pages.length, at, cover: !!cover, closed };
  const flat = laid({ ...now, closed: false }, 1);
  const shut = laid({ ...now, closed: true }, 1);
  const { open, widths } = flat;
  const [edges, shutEdges] = [edgesOf(widths), edgesOf(shut.widths)];
  const drawn = useDrawnPages(`${open} ${!!closed} ${pages.length}`, closed ? [widths, shut.widths] : [widths]);
  const [above, below] = bandsAt(open, pages.length, !!cover);
  const [mostAbove] = bandsAt(pages.length - 1, pages.length, !!cover);
  const [, mostBelow] = bandsAt(0, pages.length, !!cover);
  const { book, keep } = useTurn(now, atOnce);

  // Two places for everything, and the styles choose: open, in open leaves, and shut, in pixels.
  const place = (i: number) => ({ '--leaf-x': edges[i], '--leaf-k': widths[i], '--shut-x': shutEdges[i], '--shut-k': shut.widths[i] }) as CSSProperties;
  const leaf = (i: number) => ({ className: 'book-leaf', 'data-leaf': i, 'data-side': SIDES[i % 2], style: place(i) });
  const end = widths.length;

  return (
    <div ref={book} className="open-book book-size" data-cover={cover ? '' : undefined} data-closes={closed === undefined ? undefined : ''}
      data-closed={closed ? '' : undefined} data-waits={clipReady ? undefined : ''}>
      <div className="book-strip" style={{
        '--book-start': flat.start, '--book-beside': flat.beside, '--sheets': Math.min(pages.length, THICKEST),
        '--free-above': mostAbove - above, '--free-below': mostBelow - below, '--sliver': cover && open < 2 ? '14px' : '0px',
      } as CSSProperties}>
        <div aria-hidden className="book-away">
          <div className="book-shadow" style={{ '--leaf-k': edges[end], '--shut-k': shutEdges[end] } as CSSProperties} />
          {drawn.filter((page) => page !== open).flatMap((page) => SIDES.map((side, s) => {
            const [first, second] = barsOf(pages[page].words);
            // The leaves between this one and the open page.
            const between = page < open ? 2 * (open - page) - 1 - s : 2 * (page - open) - 2 + s;
            const order = 2 * (page - open) + s;
            return (
              <div key={order} {...leaf(2 * page + s)} data-voice={side === 'words' ? pages[page].voice : undefined}
                data-band={between < 3 ? '' : undefined} data-press={onGo ? '' : undefined} onClick={onGo && (() => onGo(page))}
                style={{ ...place(2 * page + s), '--bar-1': first, '--bar-2': second, '--order': order } as CSSProperties} />
            );
          }))}
          <div className="book-board" style={{ '--leaf-x': edges[end], '--shut-x': shutEdges[end] } as CSSProperties} />
        </div>
        {cover && <div className="book-cover" aria-hidden={(open !== 0 && !closed) || undefined} data-band={open < 2 ? '' : undefined}>{cover}</div>}
        <BeforeChange of={`${open} ${!!closed}`} run={keep}>
          <div role="group" aria-label={name ?? (pages[open] && `Page ${open + 1} of ${pages.length}`)} id={closed === undefined ? undefined : pages[open]?.id} className="book-open">
            <div {...leaf(2 * open)}><div className="book-in book-clip">{clip}</div></div>
            <div {...leaf(2 * open + 1)}><div key={pages[open]?.id} className="book-in book-words">{pages[open] && words(open)}</div></div>
          </div>
        </BeforeChange>
      </div>
    </div>
  );
}
