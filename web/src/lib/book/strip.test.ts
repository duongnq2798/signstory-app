import { describe, expect, it } from 'vitest';
import { barsOf, stripAt, type Strip } from './strip';

const LEAF = 400;
const COVER = 360; // the height of the cover, so it is 270 wide
const at1366 = { leaf: LEAF, height: COVER, pad: 75, window: 1366 };
const strip = (pages: number, at: number, more: Partial<Parameters<typeof stripAt>[0]> = {}) => stripAt({ pages, at, cover: true, ...at1366, ...more });

/** Everything on the strip from left to right. */
const parts = (s: Strip) => [...(s.cover ? [s.cover] : []), ...s.leaves, s.board];
const widthsOf = (s: Strip, page: number) => s.leaves.filter((l) => l.page === page).map((l) => l.width / LEAF);
const leftOf = (s: Strip, page: number) => s.leaves.find((l) => l.page === page)!.x;

describe('stripAt', () => {
  it('leaves no gap and no overlap, whatever page is open', () => {
    for (const cover of [true, false]) {
      for (const closed of [true, false]) {
        for (const pages of [1, 2, 4, 9, 30]) {
          for (let at = 0; at < pages; at++) {
            const s = strip(pages, at, { cover, closed });
            const all = parts(s);
            for (let i = 1; i < all.length; i++) expect(all[i].x).toBeCloseTo(all[i - 1].x + all[i - 1].width, 6);
            expect(s.from).toBe(all[0].x);
            expect(s.to).toBeCloseTo(s.board.x + s.board.width, 6);
          }
        }
      }
    }
  });

  it('gives every page its clip first and its words after it', () => {
    expect(strip(3, 1).leaves.map((l) => `${l.page} ${l.side}`)).toEqual(['0 clip', '0 words', '1 clip', '1 words', '2 clip', '2 words']);
  });

  it('makes a leaf narrower the further its page is from the open one', () => {
    const s = strip(30, 10);
    [1, 0.2, 0.135, 0.1, 0.08, 0.08, 0.08].forEach((width, distance) => {
      for (const page of [10 - distance, 10 + distance]) {
        for (const got of widthsOf(s, page)) expect(got).toBeCloseTo(width, 6);
      }
    });
  });

  it('lays only the open page flat', () => {
    for (const leaf of strip(9, 3).leaves) expect(leaf.bend).toBeCloseTo(leaf.page === 3 ? 0 : 1, 6);
  });

  it('opens the first page beside its cover, which stands at the edge of the column', () => {
    const s = strip(4, 0);
    expect(s.cover).toEqual({ x: 75, width: 270 });
    expect(leftOf(s, 0)).toBe(75 + 270);
  });

  it('opens every other page in the middle of the window, and the first one too when there is no cover', () => {
    const middle = (1366 - 2 * LEAF) / 2;
    for (const page of [1, 2, 3]) expect(leftOf(strip(4, page), page)).toBeCloseTo(middle, 6);
    expect(leftOf(strip(4, 0, { cover: false }), 0)).toBeCloseTo(middle, 6);
    expect(strip(4, 0, { cover: false }).cover).toBeNull();
  });

  it('keeps the width of the cover when it slides out at the left', () => {
    const s = strip(4, 1);
    expect(s.cover!.width).toBe(270);
    expect(s.cover!.x).toBeLessThan(0);
    expect(s.cover!.x + s.cover!.width).toBeGreaterThan(0);
  });

  it('ends with the board right after the last page', () => {
    const s = strip(4, 3);
    expect(s.board.x).toBeCloseTo(leftOf(s, 3) + 2 * LEAF, 6);
    expect(s.board.width).toBe(9);
  });

  it('is two leaves between two boards for a book of one page', () => {
    const s = strip(1, 0);
    expect(s.leaves).toHaveLength(2);
    expect(s.to).toBe(75 + 270 + 2 * LEAF + 9);
  });

  it('opens the first or the last page when there is no such page', () => {
    expect(strip(4, -3)).toEqual(strip(4, 0));
    expect(strip(4, 99)).toEqual(strip(4, 3));
    expect(strip(4, Number.NaN)).toEqual(strip(4, 0));
  });

  it('is only the boards when there are no pages', () => {
    expect(strip(0, 0)).toEqual({ leaves: [], cover: { x: 75, width: 270 }, board: { x: 345, width: 9 }, from: 75, to: 354 });
  });

  it('leaves out the pages that are more than six away, and closes the book there', () => {
    const s = strip(30, 10);
    expect([...new Set(s.leaves.map((l) => l.page))]).toEqual([4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]);
    expect(s.cover!.x + s.cover!.width).toBeCloseTo(s.leaves[0].x, 6);
    expect(s.board.x).toBeCloseTo(s.leaves.at(-1)!.x + s.leaves.at(-1)!.width, 6);
  });

  it('runs off the window at both sides before a page is left out', () => {
    for (const window of [1024, 1366, 1920]) {
      const s = strip(30, 15, { window, leaf: (window - 213) / 2.5625 });
      expect(s.leaves[0].x).toBeLessThan(0);
      expect(s.board.x).toBeGreaterThan(window);
    }
  });
});

describe('a closed book', () => {
  it('is the cover, slivers of paper and the board, in the middle of the window', () => {
    const s = strip(4, 0, { closed: true });
    expect(s.cover!.width).toBe(270);
    for (const leaf of s.leaves) expect(leaf).toMatchObject({ width: 3.5, bend: 1 });
    expect(s.to - s.from).toBeCloseTo(270 + 4 * 7 + 9, 6);
    expect((s.from + s.to) / 2).toBeCloseTo(1366 / 2, 6);
  });

  it('looks the same whatever page was open', () => {
    expect(strip(9, 5, { closed: true })).toEqual(strip(9, 0, { closed: true }));
  });

  it('draws eight pages at most', () => {
    expect(strip(30, 12, { closed: true }).leaves.map((l) => l.page).at(-1)).toBe(7);
  });
});

describe('barsOf', () => {
  it('gives a longer sentence longer bars, and always two', () => {
    const lengths = [1, 3, 5, 8, 12, 40].map(barsOf);
    for (const [first, second] of lengths) {
      expect(first).toBeLessThanOrEqual(1);
      expect(second).toBeLessThan(first);
      expect(second).toBeGreaterThanOrEqual(0.25);
    }
    for (let i = 1; i < lengths.length; i++) {
      expect(lengths[i][0]).toBeGreaterThanOrEqual(lengths[i - 1][0]);
      expect(lengths[i][1]).toBeGreaterThanOrEqual(lengths[i - 1][1]);
    }
  });
});
