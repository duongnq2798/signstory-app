import { describe, expect, it } from 'vitest';
import { STILL_AFTER_MS } from '../config';
import { firstStep, stepOf } from './progress';

const of = (loaded: number, total = 1000) => ({ loaded, total });
/** What the screen shows after each look, one second apart. */
const looks = (...seen: Array<ReturnType<typeof of> | null>) => {
  let step = firstStep(0);
  return seen.map((p, i) => (step = stepOf(p, (i + 1) * 1000, step)).percent);
};

describe('stepOf', () => {
  it('has no number until a byte has left', () => {
    expect(looks(null, of(0), of(10))).toEqual([null, null, 1]);
    expect(looks(of(5, 0))).toEqual([null]);
  });
  it('gives whole numbers, rounded down', () => expect(looks(of(429), of(439))).toEqual([42, 43]));
  it('never says 100: the caller knows when the upload has ended', () => expect(looks(of(999), of(1000))).toEqual([99, 99]));
  it('never goes back when a part is sent again', () => expect(looks(of(600), of(0), of(100), of(700))).toEqual([60, 60, 60, 70]));

  it('is still when no byte has moved for a while, and not any more when one does', () => {
    const moving = stepOf(of(300), 1000, firstStep(0));
    expect(stepOf(of(300), 1000 + STILL_AFTER_MS - 1, moving).still).toBe(false);
    const still = stepOf(of(300), 1000 + STILL_AFTER_MS, moving);
    expect(still).toMatchObject({ still: true, percent: 30 });
    expect(stepOf(of(301), 1100 + STILL_AFTER_MS, still)).toMatchObject({ still: false, percent: 30 });
  });
  it('is also still when nothing can be counted', () => {
    expect(stepOf(null, STILL_AFTER_MS, firstStep(0))).toMatchObject({ still: true, percent: null });
  });
  it('a part that is sent again counts as moving', () => {
    const moving = stepOf(of(600), 1000, firstStep(0));
    expect(stepOf(of(60), 1000 + STILL_AFTER_MS, moving)).toMatchObject({ still: false, percent: 60 });
  });
  it('gives back the same step when there is nothing new to draw', () => {
    const step = stepOf(of(300), 1000, firstStep(0));
    expect(stepOf(of(300), 1250, step)).toBe(step);
  });
});
