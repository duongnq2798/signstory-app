import { describe, expect, it } from 'vitest';
import { cutAt, cutProblem, moveCut } from './cutting';

const page = { startMs: 1_000, endMs: 5_000 };

describe('the cut', () => {
  it('begins the second part with the picture on the screen, not with the one before it', () => {
    expect(cutAt(33.333)).toBe(34);
    expect(cutAt(2_000)).toBe(2_000);
  });
  it('says what to do when one part would be too short', () => {
    expect(cutProblem(page, 1_699)).toBe('That is too early. Play a little more, then cut.');
    expect(cutProblem(page, 1_700)).toBeNull();
    expect(cutProblem(page, 4_300)).toBeNull();
    expect(cutProblem(page, 4_301)).toBe('That is too late. Play the page again and cut earlier.');
  });
  it('moves by a tenth of a second and stops where a part would get too short', () => {
    expect(moveCut(page, 3_000, 1)).toBe(3_100);
    expect(moveCut(page, 3_000, -1)).toBe(2_900);
    expect(moveCut(page, 1_750, -1)).toBe(1_700);
    expect(moveCut(page, 4_250, 1)).toBe(4_300);
  });
});
