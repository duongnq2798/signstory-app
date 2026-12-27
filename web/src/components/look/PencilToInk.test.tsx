import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PencilToInk } from './PencilToInk';
import { nibWay, shares, writtenShape, WRITTEN, type Row } from './pen';

const pencil = { kind: 'pencil', text: 'We found tomatoes together.' } as const;
const ink = { kind: 'ink', text: 'We picked red tomatoes!' } as const;
const rows = (...ends: number[]): Row[] => ends.map((end, i) => ({ top: i * 43, bottom: (i + 1) * 43, end }));

describe('PencilToInk', () => {
  /** What a screen reader gets. Nothing that is hidden holds another element with the same name. */
  const said = (html: string) => html.replace(/<(p|svg|i)[^>]*aria-hidden="true"[^>]*>.*?<\/\1>/g, '').replace(/<[^>]+>/g, '');

  it('is one plain line when nothing changes', () => {
    expect(renderToStaticMarkup(<PencilToInk line={ink} />)).not.toContain('aria-hidden');
    expect(said(renderToStaticMarkup(<PencilToInk line={pencil} />))).toBe(pencil.text);
  });
  it('holds both lines, so that the place never changes its height, and says only the new one', () => {
    const html = renderToStaticMarkup(<PencilToInk line={ink} from={pencil} />);
    expect(html).toContain(pencil.text);
    expect(said(html)).toBe(ink.text);
    expect(said(renderToStaticMarkup(<PencilToInk line={pencil} from={ink} />))).toBe(pencil.text);
  });
  it('keeps the order of the lines when they change places, so that no element has to move', () => {
    const order = (html: string) => [...html.matchAll(/<p class="(pencil|ink)"/g)].map((m) => m[1]);
    expect(order(renderToStaticMarkup(<PencilToInk line={ink} from={pencil} />))).toEqual(['pencil', 'ink']);
    expect(order(renderToStaticMarkup(<PencilToInk line={pencil} from={ink} />))).toEqual(['pencil', 'ink']);
  });
  it('has nothing to change when both lines are the same', () => {
    expect(renderToStaticMarkup(<PencilToInk line={ink} from={{ ...ink }} />)).not.toContain('aria-hidden');
  });
});

describe('the way of the pen', () => {
  it('measures every row on one length, so that a short row takes less time', () => {
    expect(shares(rows(400, 200, 200))).toEqual([{ from: 0, to: 0.5 }, { from: 0.5, to: 0.75 }, { from: 0.75, to: 1 }]);
  });
  it('goes from the button along every row and leaves the page', () => {
    const way = nibWay(rows(400, 200), { x: 20, y: 300 });
    expect(way[0]).toMatchObject({ translate: '20px 300px', offset: 0 });
    expect(way.find((k) => k.translate === '200px 77.4px')?.offset).toBeCloseTo(WRITTEN);
    expect(way.at(-1)).toMatchObject({ offset: 1, opacity: 0 });
  });
  it.each([[1], [8]])('never goes back in time, also with %i rows and one short word at the end', (n) => {
    const ends = [...Array.from({ length: n - 1 }, () => 640), 3];
    const offsets = nibWay(rows(...ends), { x: 0, y: 0 }).map((k) => Number(k.offset));
    expect(offsets).toEqual([...offsets].sort((a, b) => a - b));
    expect(offsets.at(-1)).toBe(1);
  });
  it('shows of every row what the pen has passed', () => {
    const shape = writtenShape(rows(400, 200));
    expect(shape).toMatch(/^polygon\(.*\)$/);
    expect(shape.match(/clamp\(/g)).toHaveLength(4); // two corners for each row
    expect(shape).toContain('var(--lay) * 600px');
  });
});
