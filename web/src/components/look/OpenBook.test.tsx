import { renderToStaticMarkup } from 'react-dom/server';
import type { ComponentProps } from 'react';
import { describe, expect, it } from 'vitest';
import { OpenBook } from './OpenBook';

const PAGES: ComponentProps<typeof OpenBook>['pages'] = [
  { id: 'a', voice: 'pencil', words: 8 }, { id: 'b', voice: 'ink', words: 5 }, { id: 'c', voice: 'asl', words: 0 }, { id: 'd', voice: 'ink', words: 12 },
];
const book = (over: Partial<ComponentProps<typeof OpenBook>> = {}) =>
  renderToStaticMarkup(<OpenBook pages={PAGES} at={0} clip={<b>the clip</b>} words={(page) => <b>the words of {page + 1}</b>} {...over} />);
const text = (html: string) => html.replace(/<[^>]+>/g, '|').replace(/\|+/g, '|');
const holder = (html: string, name: string) => new RegExp(`<div[^>]*class="${name}"[^>]*>`).exec(html)?.[0] ?? 'none';
/** The leaves that are folded away: which leaf, and what its bars say. */
const folded = (html: string) => [...html.matchAll(/<div [^>]*class="book-leaf"[^>]*><\/div>/g)].map(([tag]) =>
  [/data-leaf="(\d+)"/, /data-side="(\w+)"/, /data-voice="(\w+)"/].map((part) => part.exec(tag)?.[1]).filter(Boolean).join(' '));

describe('OpenBook', () => {
  it('is a group with the name of the page', () => {
    expect(book()).toContain('role="group" aria-label="Page 1 of 4"');
    expect(book({ at: 3 })).toContain('aria-label="Page 4 of 4"');
  });

  it('is read in the order cover, clip, words', () => {
    expect(text(book({ cover: <b>the cover</b> }))).toBe('|the cover|the clip|the words of 1|');
  });

  it('shows the clip and the words of one page, and nothing on the folded ones', () => {
    const html = book({ at: 1 });
    expect(text(html)).toBe('|the clip|the words of 2|');
    expect(folded(html)).toEqual(['0 clip', '1 words pencil', '4 clip', '5 words asl', '6 clip', '7 words ink']);
  });

  it('keeps the folded pages away from screen readers and from the keyboard', () => {
    const html = book({ at: 1, onGo: () => {} });
    const hidden = /<div aria-hidden="true" class="book-away">(?:<div [^>]*><\/div>)+<\/div>/.exec(html)?.[0] ?? '';
    expect(folded(hidden)).toHaveLength(6);
    expect(html).not.toMatch(/<button|<a |tabindex/i);
  });

  it('has its cover read only where it can be seen whole: beside the first page, and closed', () => {
    const cover = <b>the cover</b>;
    expect(holder(book({ cover }), 'book-cover')).not.toContain('aria-hidden');
    expect(holder(book({ cover, at: 1 }), 'book-cover')).toContain('aria-hidden="true"');
    expect(holder(book({ cover, at: 1, closed: true }), 'book-cover')).not.toContain('aria-hidden');
    expect(holder(book(), 'book-cover')).toBe('none');
  });

  it('can be opened by a link before any script is there: the page has its address and is not locked', () => {
    const html = book({ closed: true });
    expect(holder(html, 'book-open')).toContain('id="a"');
    expect(html).not.toContain('inert');
    expect(html).toContain('the words of 1');
    expect(holder(book({ closed: false, at: 2 }), 'book-open')).toContain('id="c"');
    expect(holder(book(), 'book-open')).not.toContain('id=');
  });

  it('has a place for every leaf when it is open and when it is closed', () => {
    const [clip] = /<div class="book-leaf" data-leaf="0"[^>]*>/.exec(book({ closed: true })) ?? [''];
    expect(clip).toContain('--leaf-k:1;');
    expect(clip).toContain('--shut-k:3.5');
  });

  it('waits with the clip until the new picture is there', () => {
    expect(book({ clipReady: false })).toContain('data-waits=""');
    expect(book()).not.toContain('data-waits');
  });

  it('has no folded pages when there is only one', () => {
    const html = book({ pages: PAGES.slice(0, 1) });
    expect(folded(html)).toEqual([]);
    expect(html).toContain('aria-label="Page 1 of 1"');
  });

  it('does not ask for the words of a page when it has none', () => {
    const html = book({ pages: [], words: (page) => <b>{PAGES[page + 9].id}</b> });
    expect(html).toContain('the clip');
    expect(html).not.toContain('Page 1 of 0');
  });

  it('opens the last page when there is no such page', () => {
    expect(book({ at: 9 })).toBe(book({ at: 3 }));
  });

  it('does not put sixty pages into the document', () => {
    const many = Array.from({ length: 60 }, (_, i) => ({ id: `p${i}`, voice: 'pencil' as const, words: 6 }));
    expect(folded(book({ pages: many, at: 30 }))).toHaveLength(24);
  });

  it('shows three thin folds on a phone, above and below, and the cover is one of them', () => {
    const bands = (html: string) => (html.match(/data-band=""/g) ?? []).length;
    const cover = <b>the cover</b>;
    expect([0, 1, 2, 3].map((at) => bands(book({ at, cover })))).toEqual([4, 6, 5, 3]);
  });
});
