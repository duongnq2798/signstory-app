/** One row of a line, in px from its top left corner. `end` is where its last word ends. */
export type Row = { top: number; bottom: number; end: number };
export type Point = { x: number; y: number };

/** From the press to the last stroke. */
export const TURN_MS = 560;
/** The shares of that time after which the pencil is gone and the ink stands. The same numbers as in `globals.css`. */
export const RUBBED = 0.43;
export const WRITTEN = 0.88;

const OVERHANG_PX = 6; // a letter may be wider than its box
const BASELINE = 0.8;

const total = (rows: Row[]) => rows.reduce((sum, r) => sum + r.end, 0);

/** The pen and the words follow one length, so the pen stops at the last letter of every row. What is written before and after each row, from 0 to 1. */
export function shares(rows: Row[]): { from: number; to: number }[] {
  const all = total(rows);
  let before = 0;
  return rows.map(({ end }) => {
    const from = before / all;
    before += end;
    return { from, to: before / all };
  });
}

/** What the pen has written so far, as a clip-path. `--lay` goes from 0 to 1. */
export function writtenShape(rows: Row[]): string {
  const all = total(rows);
  let before = 0;
  const corners = rows.flatMap(({ top, bottom, end }, i) => {
    const right = `clamp(-${OVERHANG_PX}px, var(--lay) * ${all}px - ${before}px, ${end + OVERHANG_PX}px)`;
    before += end;
    // Accents and tails may leave the first and the last row.
    return [`${right} ${i === 0 ? top - 20 : top}px`, `${right} ${i === rows.length - 1 ? bottom + 20 : bottom}px`];
  });
  return `polygon(${[`-${OVERHANG_PX}px ${rows[0].top - 20}px`, ...corners, `-${OVERHANG_PX}px ${rows[rows.length - 1].bottom + 20}px`].join(', ')})`;
}

/** The way of the nib: from the button to the first letter while the pencil goes, then along every row, and off the page. */
export function nibWay(rows: Row[], button: Point): Keyframe[] {
  const at = (x: number, y: number) => `${x}px ${y}px`;
  const line = ({ top, bottom }: Row) => Math.round((top + (bottom - top) * BASELINE) * 100) / 100;
  const when = (share: number) => RUBBED + (WRITTEN - RUBBED) * share;
  const parts = shares(rows);
  const last = rows[rows.length - 1];
  return [
    { translate: at(button.x, button.y), offset: 0, easing: 'cubic-bezier(.65, 0, .35, 1)' },
    ...rows.flatMap((row, i) => {
      const { from, to } = parts[i];
      const lift = i === 0 ? 0 : Math.min(0.0005, (when(to) - when(from)) / 2); // it jumps to the next row
      return [{ translate: at(0, line(row)), offset: when(from) + lift }, { translate: at(row.end, line(row)), offset: when(to) }];
    }),
    { translate: at(last.end, line(last)), opacity: 1, offset: 0.94 },
    { translate: at(last.end + 5, line(last) - 7), opacity: 0, offset: 1 },
  ];
}
