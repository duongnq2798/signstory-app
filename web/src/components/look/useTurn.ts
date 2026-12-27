import { useLayoutEffect, useRef } from 'react';
import { openPage } from '@/lib/book/strip';
import { laid, laidAt, moveTo, type Move } from '@/lib/book/turning';
import { fadePage, layLeaves, letGo, liftBook, lowerBook } from './moveBook';

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Below this width the strip hangs, as in globals.css. */
const hangs = () => matchMedia('(width < 40rem)').matches;
/** Somebody came with a link to a page. */
const linked = () => /^#page-\d+$/.test(location.hash);

/** A still picture of a part of the book. It is made in a document of its own, so a video in it does not load. */
function copyOf(part: Element): HTMLElement {
  const copy = document.implementation.createHTMLDocument('').importNode(part, true) as HTMLElement;
  copy.querySelectorAll('video').forEach((video) => video.removeAttribute('src'));
  copy.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
  copy.inert = true;
  copy.ariaHidden = 'true';
  copy.dataset.turning = ''; // no clip in it
  return copy;
}

/**
 * Turns the page, opens the book and closes it. React says where everything belongs, and the styles put it there.
 * This only shows the way from where everything is now, frame by frame and without React.
 * With `atOnce` there is no way to show: the book is simply there.
 * `book` goes on the book. `keep` has to be called right before the book changes: the old page keeps its words while it folds away.
 */
export function useTurn(now: Parameters<typeof laid>[0], atOnce = false) {
  const still = () => atOnce || calm();
  const book = useRef<HTMLDivElement>(null);
  const last = useRef<{ now: typeof now; moves: Move[]; stop: () => void } | null>(null);
  const leafWidth = useRef(1);
  /** The still words of pages that fold away, by the number of the page. */
  const words = useRef(new Map<number, HTMLElement>());
  /** The whole book as it stood, for a phone. */
  const whole = useRef<HTMLElement | null>(null);
  /** True until the book of a linked page has opened: it opens at once. */
  const arrives = useRef(false);

  const drop = () => {
    words.current.forEach((copy) => copy.remove());
    words.current.clear();
    whole.current?.remove();
    whole.current = null;
  };

  const keep = () => {
    const el = book.current;
    const was = last.current;
    if (!el || !was) return;
    const content = el.querySelector<HTMLElement>('.book-open .book-words:not([inert])')!;
    leafWidth.current = content.offsetWidth;
    if (still()) return;
    if (hangs()) drop();
    const { open } = was.moves[was.moves.length - 1].to;
    if (hangs() && !was.now.closed !== !now.closed) whole.current = copyOf(el);
    else if (!was.now.closed && open !== openPage(now.pages, now.at)) {
      words.current.get(open)?.remove();
      words.current.set(open, copyOf(content));
    }
  };

  useLayoutEffect(() => {
    const el = book.current;
    const was = last.current;
    if (!el || (was && was.now.at === now.at && !was.now.closed === !now.closed && was.now.pages === now.pages)) return;

    if (!was) {
      leafWidth.current = el.querySelector<HTMLElement>('.book-words')?.offsetWidth ?? 1;
      arrives.current = !!now.closed && linked();
    }
    const leaf = leafWidth.current;
    const time = performance.now();
    const to = laid(now, 1 / leaf);
    was?.stop();
    const end = () => {
      letGo(el, laid({ ...now, closed: false }, 1));
      drop();
      delete el.dataset.moving;
      delete el.dataset.turning;
      delete el.dataset.lifting;
    };
    last.current = { now, moves: [moveTo(to, time)], stop: () => {} };
    const jumps = !was || arrives.current || was.now.pages !== now.pages || still();
    if (was) arrives.current = false;
    if (!arrives.current) el.dataset.live = '';
    if (jumps) return end();

    const turns = !was.now.closed === !now.closed;
    if (turns) el.dataset.turning = '';
    else delete el.dataset.turning;

    if (hangs()) {
      const copy = whole.current;
      if (copy) el.dataset.lifting = '';
      const runs = turns || !copy ? fadePage(el, words.current.values().next().value) : now.closed ? lowerBook(el, copy) : liftBook(el, copy);
      last.current.stop = () => runs.forEach((run) => run.cancel());
      runs[0].onfinish = () => {
        last.current?.stop();
        end();
      };
      return;
    }

    // What is over needs no more thought: the book is where the last finished movement has put it.
    const from = was.moves[was.moves.length - 1].to;
    const over = was.moves.findLastIndex(({ since, ms }) => time >= since + ms);
    const moves = [...was.moves.slice(Math.max(over, 0)), moveTo(to, time, from)];
    const { ms } = moves[moves.length - 1];
    let frame = 0;
    const draw = (at: number) => {
      if (!el.isConnected) return;
      if (at >= time + ms) return end();
      layLeaves(el, laidAt(moves, at), leaf, from.closed > to.closed);
      frame = requestAnimationFrame(draw);
    };
    last.current = { now, moves, stop: () => cancelAnimationFrame(frame) };
    for (const [page, copy] of words.current) {
      const place = el.querySelector(`.book-away [data-leaf="${2 * page + 1}"]`);
      if (place) place.append(copy);
      else copy.remove();
    }
    el.dataset.moving = '';
    draw(time);
  });

  return { book, keep };
}
