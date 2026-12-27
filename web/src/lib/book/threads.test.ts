import { describe, expect, it } from 'vitest';
import type { SharedPage } from '../share/sharedBook';
import { threadsOf, weave, weaveMs, weaveStart, type Band, type Thread } from './threads';

const shared = (over: Partial<SharedPage> = {}): SharedPage => ({ startMs: 1_000, endMs: 3_500, text: 'A frog jumped on my foot.', ...over });
const thread = (over: Partial<Thread> = {}): Thread => ({ ms: 3_000, words: 7, voice: 'pencil', ...over });
const many = (n: number, over: (i: number) => Partial<Thread> = () => ({})) => Array.from({ length: n }, (_, i) => thread(over(i)));
const places = (bands: Band[]) => bands.map((b) => [b.from, b.to]);
const width = (b: Band) => b.to - b.from;
const taken = (bands: Band[]) => bands.reduce((sum, b) => sum + width(b), 0);
/** The free places: before the first band, between two, and after the last one. */
const gaps = (bands: Band[]) => [0, ...bands.map((b) => b.to)].map((end, i) => (bands[i]?.from ?? 100) - end);

describe('threadsOf', () => {
  it('has the length of the clip, and the words of the line that a reader sees', () => {
    expect(threadsOf([shared()])).toEqual([{ ms: 2_500, words: 6, voice: 'pencil' }]);
    expect(threadsOf([shared({ ink: 'It landed on me!' })])).toEqual([{ ms: 2_500, words: 4, voice: 'ink' }]);
  });
  it('has no words on a page told in ASL, and none on a page without English', () => {
    expect(threadsOf([shared({ text: '', asl: true })])).toEqual([{ ms: 2_500, words: 0, voice: 'asl' }]);
    expect(threadsOf([shared({ text: '  ' })])).toEqual([{ ms: 2_500, words: 0, voice: 'asl' }]);
  });
  it('counts words, not spaces', () => {
    expect(threadsOf([shared({ text: '  We   found\nhim. ' })])[0].words).toBe(3);
  });
  it('keeps the order of the pages, and never gives a clip less than no length', () => {
    expect(threadsOf([shared({ endMs: 900 }), shared()]).map((t) => t.ms)).toEqual([0, 2_500]);
    expect(threadsOf([])).toEqual([]);
  });
});

describe('weave, down: one band for each page', () => {
  it('is as wide as the clip is long', () => {
    expect(places(weave([thread({ ms: 1_000 }), thread({ ms: 3_000 })]).down)).toEqual([[12.5, 25], [50, 87.5]]);
  });
  it('puts the only page in the middle', () => {
    expect(places(weave([thread()]).down)).toEqual([[25, 75]]);
  });
  it('takes half of the width, with equal gaps and half a gap at both ends', () => {
    const { down } = weave([thread({ ms: 3_620 }), thread({ ms: 4_210 }), thread({ ms: 3_080 }), thread({ ms: 5_100 })]);
    expect(taken(down)).toBeCloseTo(50, 1);
    const [first, ...rest] = gaps(down);
    const last = rest.pop()!;
    for (const gap of rest) expect(gap).toBeCloseTo(12.5, 1);
    expect(first).toBeCloseTo(6.25, 1);
    expect(last).toBeCloseTo(6.25, 1);
  });
  it('has a band for a page told in ASL, too', () => {
    expect(weave([thread(), thread({ words: 0, voice: 'asl' })]).down.map((b) => b.voice)).toEqual(['pencil', 'asl']);
  });
});

describe('weave, across: one thread for each page with English', () => {
  it('is as thick as the line has words', () => {
    const [a, b, c] = weave([thread({ words: 4 }), thread({ words: 8 }), thread({ words: 12 })]).across;
    expect(width(b) / width(a)).toBeCloseTo(2, 1);
    expect(width(c) / width(a)).toBeCloseTo(3, 1);
  });
  it('puts the only thread in the middle', () => {
    expect(places(weave([thread()]).across)).toEqual([[39.5, 60.5]]);
  });
  it.each([[1, 21], [2, 26], [4, 36], [7, 51], [8, 55], [60, 55]])('%i threads take %i percent of the field', (n, percent) => {
    expect(taken(weave(many(n)).across)).toBeCloseTo(percent, 0);
  });
  it('has the same gaps between all threads, and half a gap at both ends', () => {
    const [first, ...rest] = gaps(weave([thread({ words: 3 }), thread({ words: 9 }), thread({ words: 5 })]).across);
    const last = rest.pop()!;
    expect(first).toBeCloseTo(last, 1);
    for (const gap of rest) expect(gap).toBeCloseTo(first * 2, 1);
  });
  it('leaves out a page told in ASL, and closes the place', () => {
    const { across } = weave([thread({ voice: 'ink' }), thread({ words: 0, voice: 'asl' }), thread()]);
    expect(across.map((b) => b.voice)).toEqual(['ink', 'pencil']);
    expect(places(across)).toEqual(places(weave([thread(), thread()]).across));
  });
  it('is not moved by a change from pencil to ink with as many words', () => {
    const before = weave([thread(), thread(), thread()]).across;
    const after = weave([thread(), thread({ voice: 'ink' }), thread()]).across;
    expect(places(after)).toEqual(places(before));
    expect(after.map((b) => b.voice)).toEqual(['pencil', 'ink', 'pencil']);
  });
});

describe('weave, at the edges', () => {
  it('has nothing to show without a page, and without any length', () => {
    expect(weave([])).toEqual({ down: [], across: [] });
    expect(weave([thread({ ms: 0, words: 0, voice: 'asl' })])).toEqual({ down: [], across: [] });
  });
  it('leaves out a clip without a length, and nothing else', () => {
    const { down, across } = weave([thread({ ms: 0 }), thread()]);
    expect(places(down)).toEqual([[25, 75]]);
    expect(across).toHaveLength(2);
  });
  it.each([1, 2, 3, 7, 11, 30, 60, 200])('keeps %i pages apart, in their order, with two decimals and inside the cloth', (n) => {
    const woven = weave(many(n, (i) => ({ ms: 700 + ((i * 7_919) % 9_000), words: 1 + ((i * 31) % 24), voice: i % 3 ? 'pencil' : 'ink' })));
    for (const bands of [woven.down, woven.across]) {
      expect(bands).toHaveLength(n);
      for (const b of bands) {
        expect(b.to).toBeGreaterThan(b.from);
        for (const edge of [b.from, b.to]) expect(edge).toBe(Number(edge.toFixed(2)));
      }
      for (const gap of gaps(bands)) expect(gap).toBeGreaterThan(0);
      expect(bands.map((b) => b.voice)).toEqual(many(n, (i) => ({ voice: i % 3 ? 'pencil' : 'ink' })).map((t) => t.voice));
    }
  });
  it('keeps a thread for one word among sixty long lines', () => {
    const { down, across } = weave(many(60, (i) => (i === 30 ? { ms: 1, words: 1 } : { ms: 60_000, words: 300 })));
    expect(width(across[30])).toBeGreaterThan(0);
    expect(width(down[30])).toBeGreaterThan(0);
    for (const gap of [...gaps(down), ...gaps(across)]) expect(gap).toBeGreaterThan(0);
  });
});

describe('weaveMs', () => {
  it('takes no time without pages, 390 ms for one page, and 720 ms at most', () => {
    expect([0, 1, 2, 3, 4, 5, 11, 60].map((n) => weaveMs(many(n)))).toEqual([0, 390, 500, 610, 720, 720, 720, 720]);
  });
  it('starts one page after the other, closer together in a long book', () => {
    expect([0, 1, 2].map((page) => weaveStart(page, 3))).toEqual([0, 110, 220]);
    expect([0, 1, 11].map((page) => weaveStart(page, 12))).toEqual([0, 30, 330]);
    expect(weaveStart(0, 1)).toBe(0);
  });
});
