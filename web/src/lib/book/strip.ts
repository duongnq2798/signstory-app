/**
 * The book is one strip of paper with one open page. Every page is two leaves, its clip and its words, that touch.
 * All lengths are in px, and x is measured from the left edge of the window.
 */
export type Leaf = { page: number; side: 'clip' | 'words'; x: number; width: number; bend: number }; // bend: 0 flat, 1 folded
export type Strip = {
  leaves: Leaf[];
  cover: { x: number; width: number } | null;
  board: { x: number; width: number };
  from: number;
  to: number;
};

/** The width of a leaf by the distance of its page from the open one, in parts of an open leaf. */
const WIDTH = [1, 0.2, 0.135, 0.1, 0.08];
/** Pages further away than this run off the window, so they are left out and the book ends there. */
const NEAR = 6;
/** In a closed book every leaf is a sliver, and the paper gets no thicker than this many pages. */
const SLIVER = 3.5;
export const THICKEST = 8;
const BOARD = 9;

export const clamp = (min: number, value: number, max: number) => Math.min(max, Math.max(min, value));

/** The page that opens for `at`: the first or the last one when there is no such page. */
export const openPage = (pages: number, at: number): number => clamp(0, Math.trunc(at) || 0, Math.max(0, pages - 1));

/**
 * `leaf` is the width of an open leaf, `height` the height of the cover, which is always 3:4.
 * The first page opens beside its cover, which stands at `pad`. Every other page opens in the middle of the window.
 * A closed book is the same strip pressed together, in the middle too.
 */
export function stripAt({ pages, at, leaf, height, cover, pad, window, closed = false }: {
  pages: number; at: number; leaf: number; height: number; cover: boolean; pad: number; window: number; closed?: boolean;
}): Strip {
  const open = openPage(pages, at);
  const drawn = Array.from({ length: pages }, (_, page) => page).filter((page) => (closed ? page < THICKEST : Math.abs(page - open) <= NEAR));
  const widthOf = (page: number) => (closed ? SLIVER : leaf * WIDTH[Math.min(Math.abs(page - open), WIDTH.length - 1)]);
  const coverWidth = cover ? (height * 3) / 4 : 0;

  const before = drawn.filter((page) => page < open).reduce((sum, page) => sum + 2 * widthOf(page), 0);
  let x = (cover && open === 0 ? pad + coverWidth : window / 2 - leaf) - before;
  if (closed) x = (window + coverWidth - drawn.length * 2 * SLIVER - BOARD) / 2;
  const from = x - coverWidth;

  const leaves = drawn.flatMap((page) => (['clip', 'words'] as const).map((side) => {
    const width = widthOf(page);
    x += width;
    return { page, side, x: x - width, width, bend: clamp(0, (1 - width / leaf) / 0.8, 1) };
  }));
  return { leaves, cover: cover ? { x: from, width: coverWidth } : null, board: { x, width: BOARD }, from, to: x + BOARD };
}

/** A folded page shows two bars for two rows of words. They are longer for a longer sentence. In parts of a full row. */
export const barsOf = (words: number): [number, number] => [clamp(0.55, words / 7, 1), clamp(0.3, (words - 4) / 7, 0.85)];
