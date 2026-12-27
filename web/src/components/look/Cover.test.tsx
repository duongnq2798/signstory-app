import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { defaultTitle } from '@/lib/book/review';
import { weave, weaveMs, type Thread } from '@/lib/book/threads';
import { ClosedBook } from './ClosedBook';
import { Cover } from './Cover';
import { MakersLabel } from './MakersLabel';
import { keepNumbers, linesAt, titleRoom, titleSize } from './titleSize';

const pencil: Thread = { ms: 3_000, words: 7, voice: 'pencil' };
const threads: Thread[] = [pencil, { ms: 4_000, words: 0, voice: 'asl' }, { ms: 2_000, words: 5, voice: 'ink' }];
const book = { title: 'My Grandmother\'s Garden', line: 'Signed by Maya', threads };
const withPages = (n: number) => ({ ...book, threads: Array.from({ length: n }, () => pencil) });

/** What stands in a part that is hidden from screen readers. */
const hidden = (html: string, part: string) => new RegExp(`<span aria-hidden="true" class="${part}">(.*?)</span>`).exec(html)?.[1] ?? '';
const words = (html: string) => html.replace(/<[^>]+>/g, '|').split('|').filter(Boolean);
const count = (html: string, part: RegExp) => [...html.matchAll(part)].length;

describe('Cover', () => {
  it('says the title, who made the book and the note, in this order', () => {
    const html = renderToStaticMarkup(<Cover {...book} note="You can open this book until January 3." />);
    expect(words(html)).toEqual(['My Grandmother&#x27;s Garden', 'Signed by Maya', 'You can open this book until January 3.']);
  });
  it('keeps no empty place for a line or a note that is not there', () => {
    const html = renderToStaticMarkup(<Cover {...book} line={null} />);
    expect(words(html)).toEqual(['My Grandmother&#x27;s Garden']);
    expect(count(html, /<p/g)).toBe(1);
  });
  it('puts the count of the pages on a line of its own, and never splits a name', () => {
    const foot = (line: string) => words(renderToStaticMarkup(<Cover {...book} line={line} />)).slice(1);
    expect(foot('Signed by Maya. 11 of 30 pages written by Maya.')).toEqual(['Signed by Maya.', '11 of 30 pages written by Maya.']);
    expect(foot('Signed by Class No. 4')).toEqual(['Signed by Class No. 4']);
  });
  it('has no words while nothing is known yet, and no empty heading', () => {
    const html = renderToStaticMarkup(<ClosedBook title="" line={null} threads={[]} as="h2" />);
    expect(words(html)).toEqual([]);
    expect(html).not.toMatch(/<(h2|p)/);
  });
  it('makes the title the heading that the screen asks for, and no heading by itself', () => {
    expect(renderToStaticMarkup(<Cover {...book} />)).not.toMatch(/<h\d/);
    for (const as of ['h1', 'h2', 'h3'] as const) {
      expect(renderToStaticMarkup(<Cover {...book} as={as} />)).toMatch(new RegExp(`<${as}[^>]*>My Grandmother&#x27;s Garden</${as}>`));
    }
  });
  it('is woven from the pages: a band for each clip, a thread for each line', () => {
    const html = renderToStaticMarkup(<Cover {...book} />);
    expect(count(hidden(html, 'cover-bands'), /<i /g)).toBe(3);
    expect([...hidden(html, 'cover-field').matchAll(/data-voice="(\w+)"/g)].map((m) => m[1])).toEqual(['pencil', 'ink']);
  });
  it('shows a page of one word beside long ones, and lets no thread touch the next one', () => {
    const html = renderToStaticMarkup(<Cover {...book} threads={[{ ms: 200, words: 1, voice: 'ink' }, { ms: 30_000, words: 60, voice: 'pencil' }]} />);
    expect(hidden(html, 'cover-bands')).toContain('min-width:min(2px, 10.00%)');
    expect(hidden(html, 'cover-field')).toContain('min-height:min(2px, 10.00%)');
    for (const n of [1, 2, 8, 30, 60]) {
      const least = Number(/min-height:min\(2px, ([\d.]+)%\)/.exec(renderToStaticMarkup(<Cover {...withPages(n)} />))![1]);
      const { across } = weave(withPages(n).threads);
      expect(least).toBeLessThan(across[0].from);
    }
  });
  it('is plain cloth when there is no page yet', () => {
    const html = renderToStaticMarkup(<Cover {...book} threads={[]} />);
    expect(html).not.toContain('<i');
    expect(words(html)).toHaveLength(2);
  });
  it('weaves itself only when it is told to, one page after the other', () => {
    const starts = (html: string) => [...html.matchAll(/--start:(\d+)ms/g)].map((m) => Number(m[1]));
    expect(starts(renderToStaticMarkup(<Cover {...book} />))).toEqual([]);
    const html = renderToStaticMarkup(<Cover {...book} weaving />);
    expect(html).toContain('data-weaving="true"');
    expect(starts(hidden(html, 'cover-bands'))).toEqual([0, 110, 220]);
    expect(starts(hidden(html, 'cover-field')), 'a thread comes with the band of its page').toEqual([0, 220]);
    expect(Math.max(...starts(renderToStaticMarkup(<Cover {...withPages(60)} weaving />)))).toBe(330);
  });
});

describe('the title on a cover', () => {
  it('has the full size when it is short', () => {
    for (const title of ['Rex', 'The Day Rocky Ran Away', 'How We Built the Tree House']) expect(titleSize(title)).toBe(12.6);
  });
  it('makes room for the longest word, so that it is not cut in two', () => {
    expect(titleSize('My Grandmother\'s Garden')).toBeLessThan(titleSize('My Grandpa\'s Garden'));
  });
  it('gets smaller when it is long, and stops where it can still be read', () => {
    const sizes = [2, 6, 10, 16, 24, 60].map((n) => titleSize('sunny '.repeat(n)));
    expect(sizes).toEqual(sizes.toSorted((a, b) => b - a));
    expect(sizes.at(-1)).toBe(6.6);
    expect(titleSize('x'.repeat(120))).toBe(6.6);
    expect([12.6, 6.6].map((size) => linesAt(size))).toEqual([3, 6]);
  });
  it('leaves room for who signed the book, however long the name is', () => {
    const title = 'How My Little Brother and I Built a Snow Fort Behind the Gym and Kept It All';
    const note = 'You can open this book until January 3.';
    const foot = (name: string) => [`Signed by ${name}.`, `3 of 6 pages written by ${name}.`, note];
    expect(titleRoom(foot('Maya')), 'a short name takes nothing').toBe(46);
    const rooms = ['Maya', 'Alexander', 'Christopher-Alexander Montgomery Smith'].map((name) => titleRoom(foot(name)));
    expect(rooms).toEqual(rooms.toSorted((a, b) => b - a));
    expect(rooms[1]).toBeLessThan(46);
    for (const room of rooms) {
      const size = titleSize(title, room);
      expect(linesAt(size, room) * size).toBeLessThanOrEqual(room);
      expect(linesAt(size, room)).toBeGreaterThanOrEqual(2);
    }
  });
  it('keeps the date of a new story on one line', () => {
    const title = keepNumbers(defaultTitle(new Date(2026, 11, 26, 21, 16)));
    expect(title.split(' ')).toEqual(['Story', '–', 'Dec\u00a026,\u00a09:16\u00a0PM']);
    expect(titleSize(title)).toBeGreaterThan(10);
    expect(keepNumbers('Grade 4 at the Zoo')).toBe('Grade\u00a04 at the Zoo');
  });
});

describe('ClosedBook', () => {
  it('is the cover, and everything beside it is a picture', () => {
    const html = renderToStaticMarkup(<ClosedBook {...book} as="h2" note="You can open this book until January 3." />);
    expect(count(html, /class="cover"/g)).toBe(1);
    expect(words(html)).toEqual(['My Grandmother&#x27;s Garden', 'Signed by Maya', 'You can open this book until January 3.']);
    expect(html).toMatch(/<h2/);
  });
  it('is no link and no button, so a screen can put one around it', () => {
    expect(renderToStaticMarkup(<ClosedBook {...book} />)).not.toMatch(/<(a|button)[ >]/);
  });
  it('has one fold of paper for each page, and eight at most', () => {
    const folds = (n: number) => count(hidden(renderToStaticMarkup(<ClosedBook {...withPages(n)} />), 'closed-book-paper'), /<i/g);
    expect([0, 1, 4, 8, 11, 60].map(folds)).toEqual([0, 1, 4, 8, 8, 8]);
  });
});

describe('MakersLabel', () => {
  it('has the title as a heading, the lines, and the ways on', () => {
    const html = renderToStaticMarkup(<MakersLabel title="Rocky" lines={['Signed by Maya', '4 of 6 pages are in ink.']}><a href="#b1">Open</a></MakersLabel>);
    expect(html).toMatch(/<h3[^>]*>Rocky<\/h3>/);
    expect(words(html)).toEqual(['Rocky', 'Signed by Maya', '4 of 6 pages are in ink.', 'Open']);
  });
  it('keeps no empty place without lines and ways on', () => {
    expect(renderToStaticMarkup(<MakersLabel title="Rocky" lines={[]} />)).toMatch(/^<div[^>]*><h3[^>]*>Rocky<\/h3><\/div>$/);
  });
});

describe('the cloth in globals.css', () => {
  const css = readFileSync(new URL('../../app/globals.css', import.meta.url), 'utf8');
  const block = css.slice(css.indexOf('Task L2')).split('---- Task L3')[0]; // the open book follows in the same file

  it('has the colours of the look in its tiles and no other', () => {
    const cloth = /--cloth: #(\w{6});/.exec(css)![1];
    expect(new Set([...block.matchAll(/fill='%23(\w+)'/g)].map((m) => m[1]))).toEqual(new Set(['fff', cloth]));
    expect(block.replace(/url\("[^"]*"\)/g, '')).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  });
  it('shows words only on a cover of 160 px or more, and keeps them for a screen reader', () => {
    const small = /@container cover \(width < 160px\) \{([^@]*?)\n  \}/.exec(block)?.[1] ?? '';
    expect(small).toMatch(/\.cover-title,\s+\.cover-foot \{[^}]*clip-path: inset\(50%\)/);
    expect(small).not.toContain('display: none');
  });
  it('is calmer beside a clip, and its shadow needs no filter', () => {
    expect(block).toContain('rgb(72 0 36 / var(--band, 0.3))');
    expect(block).not.toMatch(/\bfilter:/);
  });
  it('has white words on every desk, also where the words of a button are black', () => {
    expect(/\.cover \{([^}]*)\}/.exec(block)![1]).toMatch(/\bcolor: white;/);
    expect(block).not.toContain('--on-accent');
  });
  it('weaves as long as weaveMs says', () => {
    const [, band] = /animation: weave-down (\d+)ms/.exec(block)!;
    const [, thread, later] = /animation: weave-across (\d+)ms .* calc\(var\(--start\) \+ (\d+)ms\)/.exec(block)!;
    expect(Number(band)).toBeLessThanOrEqual(Number(later) + Number(thread));
    expect(Number(later) + Number(thread)).toBe(weaveMs([pencil]));
  });
  it('hides the cloth in high contrast mode, and draws the edges', () => {
    const forced = /@media \(forced-colors: active\) \{([\s\S]*?)\n  \}/.exec(block)![1];
    for (const part of ['.cover-bands', '.cover-field', '.cover-face::after', '.closed-book::after']) expect(forced).toContain(part);
    expect(forced).toMatch(/\.closed-book-board \{\s+border: 1px solid;/);
    expect(forced, 'a border would make a cover of 160 px too narrow for its words').toMatch(/\.cover \{\s+outline: 1px solid;/);
  });
  it('has a tile of whole pixels at each scale that Windows and a browser offer', () => {
    const rules = [...block.matchAll(/@media \(([\d.]+)dppx <= resolution <= ([\d.]+)dppx\) \{[^@]*?--tile: calc\((\d+)px \/ ([\d.]+)\)/g)];
    const scales = rules.map(([, from, to, , scale]) => {
      expect(Number(from)).toBeLessThan(Number(scale));
      expect(Number(to)).toBeGreaterThan(Number(scale));
      return Number(scale);
    });
    expect(scales).toEqual(expect.arrayContaining([1.1, 1.25, 1.5, 1.75]));
    expect(block, 'and 6 px at 1, 2 and 3').toContain('--tile: 6px;');
  });
});
