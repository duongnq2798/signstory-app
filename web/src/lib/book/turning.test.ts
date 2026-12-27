import { describe, expect, it } from 'vitest';
import { ease, edgesOf, laid, laidAt, lookOf, moveTo, type Laid } from './turning';

const PX = 1 / 400; // an open leaf is 400 px wide
const book = (at: number, closed = false, pages = 9) => laid({ pages, at, closed, cover: true }, PX);

const numbers = ({ start, beside, closed, widths }: Laid) => [start, beside, closed, ...widths];
const same = (a: Laid, b: Laid) => numbers(a).forEach((n, i) => expect(n).toBeCloseTo(numbers(b)[i], 6));
/** The largest change of any number between two moments. */
const change = (a: Laid, b: Laid) => Math.max(...numbers(a).map((n, i) => Math.abs(n - numbers(b)[i])));

describe('ease', () => {
  it('starts at 0, ends at 1 and never goes back', () => {
    expect([-1, 0, 1, 2].map(ease)).toEqual([0, 0, 1, 1]);
    for (let t = 0.05; t <= 1; t += 0.05) expect(ease(t)).toBeGreaterThan(ease(t - 0.05));
  });

  it('is cubic-bezier(.45, .05, .2, 1)', () => {
    expect(ease(0.36875)).toBeCloseTo(0.51875, 6); // the point of that curve at half its length
  });
});

describe('laid', () => {
  it('is the strip in open leaves, and a page that is left out has no width', () => {
    const strip = book(0, false, 30);
    expect(strip).toMatchObject({ start: 0, beside: 1, closed: 0 });
    expect(strip.widths.slice(0, 6)).toEqual([1, 1, 0.2, 0.2, 0.135, 0.135]);
    expect(strip.widths).toHaveLength(60);
    expect(strip.widths[2 * 7]).toBe(0);
  });

  it('starts so far to the left that the open page stands at 0', () => {
    const strip = book(2);
    expect(strip.beside).toBe(0);
    expect(strip.start + edgesOf(strip.widths)[4]).toBeCloseTo(0, 6);
  });

  it('is made of slivers of 3.5 px when the book is closed', () => {
    expect(book(5, true)).toMatchObject({ start: 0, closed: 1 });
    expect(book(5, true).widths[0] / PX).toBeCloseTo(3.5, 6);
  });
});

describe('lookOf', () => {
  it('shows an open leaf flat with its content, and a folded one bent with its bars', () => {
    expect(lookOf(1)).toEqual({ bend: 0, dip: 0, bars: 0, content: 1 });
    for (const width of [0.2, 0.135, 0.1, 0.08]) expect(lookOf(width)).toEqual({ bend: 1, dip: 8, bars: 1, content: 0 });
  });

  it('never shows the bars and the content together', () => {
    for (let width = 0; width <= 1; width += 0.01) {
      const { bars, content } = lookOf(width);
      expect(bars * content).toBe(0);
    }
  });

  it('shows nothing on a sliver, which has hardly any slope', () => {
    expect(lookOf(3.5 * PX)).toMatchObject({ bend: 1, bars: 0, content: 0 });
    expect(lookOf(3.5 * PX).dip).toBeLessThan(1);
  });

  it('shows the content earlier when the book is pulled open', () => {
    expect(lookOf(0.55).content).toBe(0);
    expect(lookOf(0.55, true).content).toBeCloseTo(0.5, 6);
  });
});

describe('a movement', () => {
  it('starts where the book is and ends where it should be, after 320 ms', () => {
    const moves = [moveTo(book(0), 0), moveTo(book(1), 1000, book(0))];
    expect(moves[1].ms).toBe(320);
    same(laidAt(moves, 1000), book(0));
    same(laidAt(moves, 1320), book(1));
  });

  it('goes on from where it is when the page turns again, without a jump and without a stop', () => {
    const first = [moveTo(book(0), 0), moveTo(book(1), 1000, book(0))];
    const both = [...first, moveTo(book(2), 1120, book(1))];
    same(laidAt(both, 1120), laidAt(first, 1120));
    const before = change(laidAt(both, 1112), laidAt(both, 1120));
    expect(change(laidAt(both, 1120), laidAt(both, 1128))).toBeGreaterThan(before / 2);
    same(laidAt(both, 1440), book(2));
  });

  it('can be turned round halfway', () => {
    same(laidAt([moveTo(book(3), 0), moveTo(book(4), 1000, book(3)), moveTo(book(3), 1160, book(4))], 1480), book(3));
  });

  it('never makes a leaf narrower than nothing or wider than an open one', () => {
    const moves = [0, 1, 2, 3, 8, 0].map((at, i, all) => moveTo(book(at), i * 60, i ? book(all[i - 1]) : undefined));
    for (let now = 0; now < 700; now += 10) {
      for (const width of laidAt(moves, now).widths) {
        expect(width).toBeGreaterThanOrEqual(0);
        expect(width).toBeLessThanOrEqual(1);
      }
    }
  });

  it('pulls the book open one page after the other in 550 ms', () => {
    const shut = book(0, true);
    const moves = [moveTo(shut, 0), moveTo(book(0), 0, shut)];
    expect(moves[1].ms).toBe(550);
    const grown = (now: number) => laidAt(moves, now).widths.map((width, i) => width > shut.widths[i]).filter((_, i) => i % 2 === 0);
    expect(grown(40)).toEqual([true, ...Array(8).fill(false)]);
    expect(grown(85)).toEqual([true, true, ...Array(7).fill(false)]);
    expect(grown(120)).toEqual([...Array(7).fill(true), false, false]);
    same(laidAt(moves, 550), book(0));
  });

  it('closes the book in 460 ms, from any page', () => {
    const moves = [moveTo(book(8), 0), moveTo(book(8, true), 0, book(8))];
    expect(moves[1].ms).toBe(460);
    same(laidAt(moves, 460), book(8, true));
  });
});
