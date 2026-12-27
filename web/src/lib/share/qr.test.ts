import { describe, expect, it } from 'vitest';
import { qrMatrix } from './qr';

const rows = (m: boolean[][] | null) => m!.map((r) => r.map((on) => (on ? '#' : '.')).join(''));
const LINK = 'https://signstory.vercel.app/s/9f3KxQ-_ab12CD34ef56Gh';

describe('qrMatrix', () => {
  it('draws the code that an independent reader read back', () => {
    // Checked on 2026-12-26 with OpenCV's reader and with a strict bit-by-bit check, together with 214 other texts.
    expect(rows(qrMatrix('SignStory'))).toMatchInlineSnapshot(`
      [
        "#######..#..#.#######",
        "#.....#..#..#.#.....#",
        "#.###.#.#.#.#.#.###.#",
        "#.###.#.#..##.#.###.#",
        "#.###.#.###.#.#.###.#",
        "#.....#.#..#..#.....#",
        "#######.#.#.#.#######",
        "........##...........",
        "#.#####..#.#..#####..",
        ".....#.######...#...#",
        "...##.#..#..#.#..###.",
        ".#.#.#.##..###..#####",
        "..######..#.###.#....",
        "........#.#.#.######.",
        "#######...##.#...#.#.",
        "#.....#.#.#....#.###.",
        "#.###.#.####........#",
        "#.###.#.#..####.##...",
        "#.###.#.###.#.#......",
        "#.....#..######.###..",
        "#######.##..#..#.###.",
      ]
    `);
  });

  it('grows with the text and stops at 213 bytes', () => {
    const size = (n: number) => qrMatrix('x'.repeat(n))?.length;
    expect([size(1), size(14), size(15), size(26), size(27)]).toEqual([21, 21, 25, 25, 29]);
    expect(qrMatrix(LINK)).toHaveLength(33);
    expect([size(180), size(181), size(213), size(214)]).toEqual([53, 57, 57, undefined]);
  });

  it('counts bytes, not letters', () => {
    expect(qrMatrix('é'.repeat(7))).toHaveLength(21);
    expect(qrMatrix('é'.repeat(8))).toHaveLength(25);
  });

  it('has the three corner marks and the timing lines of every code', () => {
    const m = rows(qrMatrix(LINK));
    const n = m.length;
    const mark = ['#######', '#.....#', '#.###.#', '#.###.#', '#.###.#', '#.....#', '#######'];
    expect(m.slice(0, 7).map((r) => r.slice(0, 7))).toEqual(mark);
    expect(m.slice(0, 7).map((r) => r.slice(n - 7))).toEqual(mark);
    expect(m.slice(n - 7).map((r) => r.slice(0, 7))).toEqual(mark);
    expect(m[6].slice(7, n - 7)).toBe('.#'.repeat((n - 15) / 2) + '.');
  });
});
