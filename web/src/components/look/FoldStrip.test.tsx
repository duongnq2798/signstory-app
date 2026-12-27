import { renderToStaticMarkup } from 'react-dom/server';
import type { ComponentProps } from 'react';
import { describe, expect, it } from 'vitest';
import { FoldStrip } from './FoldStrip';

const FOLDS: ComponentProps<typeof FoldStrip>['folds'] = [
  { id: 'cover', name: 'Cover', mark: 'Cover', voice: 'board' },
  { id: 'a', name: 'Page 1, AI draft', mark: '1', voice: 'pencil', done: true },
  { id: 'b', name: 'Page 2, in ink', mark: '2', voice: 'ink' },
  { id: 'c', name: 'Page 3, told in ASL', mark: '3', voice: 'asl' },
];
const strip = (at = 2) => renderToStaticMarkup(<FoldStrip label="Pages" folds={FOLDS} at={at} onGo={() => {}} />);
const buttons = (html: string) => [...html.matchAll(/<button([^>]*)>(.*?)<\/button>/g)].map(([, tag, inner]) => ({ tag, inner, text: inner.replace(/<[^>]+>/g, '') }));

describe('FoldStrip', () => {
  it('is a navigation with one button for each fold', () => {
    expect(strip()).toMatch(/^<nav aria-label="Pages"/);
    expect(buttons(strip()).map((b) => b.text)).toEqual(['Cover', '1', '2', '3']);
  });

  it('says the full name of a page, and the number on it is part of that name', () => {
    const names = buttons(strip()).map((b) => /aria-label="([^"]*)"/.exec(b.tag)?.[1]);
    expect(names).toEqual(['Cover', 'Page 1, AI draft, done', 'Page 2, in ink', 'Page 3, told in ASL']);
    buttons(strip()).forEach((b, i) => expect(names[i]).toContain(b.text));
  });

  it('marks the open page, and only that one', () => {
    expect(buttons(strip(2)).map((b) => b.tag.includes('aria-current="page"'))).toEqual([false, false, true, false]);
    expect(buttons(strip(0)).map((b) => b.tag.includes('aria-current="page"'))).toEqual([true, false, false, false]);
  });

  it('marks the last page when there is no such page, as the book does', () => {
    expect(strip(9)).toBe(strip(3));
    expect(strip(-2)).toBe(strip(0));
  });

  it('shows on each fold what is on the page', () => {
    expect(buttons(strip()).map((b) => /data-voice="(\w+)"/.exec(b.inner)?.[1])).toEqual(['board', 'pencil', 'ink', 'asl']);
  });

  it('draws a tick on a page that is done', () => {
    expect(buttons(strip()).map((b) => b.inner.includes('<svg'))).toEqual([false, true, false, false]);
  });

  it('has one line, under the open page', () => {
    expect(strip(2)).toMatch(/--at:2/);
    expect([...strip().matchAll(/data-line/g)]).toHaveLength(1);
  });
});
