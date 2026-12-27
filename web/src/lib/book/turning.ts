import { clamp, openPage, stripAt } from './strip';

/** The strip as numbers, measured in open leaves. This is what the styles get, and what moves when a page turns. */
export type Laid = {
  open: number;
  start: number; // the left end of the leaves, seen from the open page
  beside: number; // 1: the open page stands beside its cover, 0: in the middle of the window
  closed: number; // 1: a closed book
  widths: number[]; // of every leaf, clip and words by turns, and 0 for a page that is left out
};

/** `px` is the length of one pixel in open leaves. Only a closed book needs it: with 1, its leaves are counted in pixels. */
export function laid({ pages, at, cover, closed = false }: { pages: number; at: number; cover: boolean; closed?: boolean }, px: number): Laid {
  const open = openPage(pages, at);
  // One leaf is 1, and the open page stands at 0: there is no pad, and the window is as wide as the page.
  const { leaves } = stripAt({ pages, at, cover, closed, leaf: 1, height: 0, pad: 0, window: 2 });
  const widths = Array<number>(2 * pages).fill(0);
  for (const { page, side, width } of leaves) widths[2 * page + (side === 'words' ? 1 : 0)] = closed ? width * px : width;
  return { open, start: closed ? 0 : (leaves[0]?.x ?? 0), beside: cover && open === 0 ? 1 : 0, closed: closed ? 1 : 0, widths };
}

/** The left edges of all leaves, seen from the first one, and the right end of the last. */
export function edgesOf(widths: number[]): number[] {
  let x = 0;
  return [0, ...widths.map((width) => (x += width))];
}

/**
 * How a leaf looks by its width while it moves: its bend, its slope in % of its height, and how much its bars and its content show.
 * The bars and the content are never seen together, and a sliver has neither.
 */
export function lookOf(width: number, opening = false) {
  const bend = clamp(0, (1 - width) / 0.8, 1);
  return {
    bend,
    dip: bend * Math.min(1, width / 0.08) * 8,
    bars: Math.min(clamp(0, (0.5 - width) / 0.25, 1), clamp(0, (width - 0.06) / 0.02, 1)),
    content: opening ? clamp(0, (width - 0.35) / 0.4, 1) : clamp(0, (width - 0.6) / 0.35, 1),
  };
}

/** cubic-bezier(.45, .05, .2, 1): the one curve of everything that moves. */
export function ease(time: number): number {
  if (time <= 0) return 0;
  if (time >= 1) return 1;
  let t = time;
  for (let i = 0; i < 8; i++) {
    const x = 1.35 * (1 - t) ** 2 * t + 0.6 * (1 - t) * t ** 2 + t ** 3;
    const slope = 1.35 * (1 - t) ** 2 - 1.5 * (1 - t) * t + 2.4 * t ** 2;
    t -= (x - time) / slope;
  }
  return 0.15 * (1 - t) ** 2 * t + 3 * (1 - t) * t ** 2 + t ** 3;
}

/** One movement: to where, since when, how long, and how much later than the page before it a page starts. */
export type Move = { to: Laid; since: number; ms: number; step: number };

const STEP = 45;
/** Without `from` the book is there at once. */
export function moveTo(to: Laid, since: number, from?: Laid): Move {
  if (!from) return { to, since, ms: 0, step: 0 };
  if (from.closed > to.closed) return { to, since, ms: 550, step: STEP };
  return { to, since, ms: from.closed < to.closed ? 460 : 320, step: 0 };
}

const mix = (from: number, to: number, p: number) => from + (to - from) * p;

/** Where everything is at a moment. A new movement starts on top of the last one, which goes on, so the strip never stops on the way. */
export function laidAt(moves: Move[], now: number): Laid {
  return moves.slice(1).reduce((from, { to, since, ms, step }) => {
    const p = ease((now - since) / ms);
    const late = (page: number) => step * Math.min(Math.abs(page - to.open), 2);
    return {
      open: to.open,
      start: mix(from.start, to.start, p),
      beside: mix(from.beside, to.beside, p),
      closed: mix(from.closed, to.closed, p),
      widths: to.widths.map((width, i) => mix(from.widths[i] ?? 0, width, step ? ease((now - since - late(i >> 1)) / (ms - 2 * step)) : p)),
    };
  }, moves[0].to);
}
