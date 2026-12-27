import { describe, expect, it } from 'vitest';
import { atTime, pieceOf } from './piece';

const none = { startMs: null, endMs: null };

describe('pieceOf', () => {
  it('is the last 5 seconds before the picture until something is marked', () => {
    expect(pieceOf(none, 8_000, 12_000)).toEqual({ startMs: 3_000, endMs: 8_000 });
    expect(pieceOf(none, 0, 12_000)).toEqual({ startMs: 0, endMs: 5_000 });
    expect(pieceOf(none, 1_000, 3_000)).toEqual({ startMs: 0, endMs: 3_000 });
  });
  it('keeps what was marked, and lets the other end follow the picture', () => {
    expect(pieceOf({ startMs: 2_000, endMs: null }, 6_000, 12_000)).toEqual({ startMs: 2_000, endMs: 6_000 });
    expect(pieceOf({ startMs: 9_000, endMs: null }, 9_000, 12_000)).toEqual({ startMs: 9_000, endMs: 12_000 });
    expect(pieceOf({ startMs: null, endMs: 7_000 }, 1_000, 12_000)).toEqual({ startMs: 2_000, endMs: 7_000 });
  });
  it('does not turn an end before the start around: the book refuses it and says why', () => {
    expect(pieceOf({ startMs: 6_000, endMs: 4_000 }, 0, 12_000)).toEqual({ startMs: 6_000, endMs: 4_000 });
  });
});

it('writes a place in the video as a clock', () => {
  expect([0, 7_900, 65_000].map(atTime)).toEqual(['0:00', '0:07', '1:05']);
});
