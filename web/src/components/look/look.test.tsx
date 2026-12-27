import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Mark } from './Mark';
import { Sheet } from './Sheet';
import { TopBar } from './TopBar';

const text = (html: string) => html.replace(/<[^>]+>/g, '');

describe('TopBar', () => {
  it('leads home with the mark and the name, as one link', () => {
    const html = renderToStaticMarkup(<TopBar />);
    expect([...html.matchAll(/<a /g)]).toHaveLength(1);
    const [, link] = /<a [^>]*href="\/"[^>]*>(.*?)<\/a>/.exec(html) ?? [];
    expect(link).toContain('<svg aria-hidden="true"');
    expect(text(link)).toBe('SignStory');
  });
  it('gives its place to a way home that has to ask first', () => {
    const html = renderToStaticMarkup(<TopBar home={<button type="button">← Library</button>}>Saved</TopBar>);
    expect(html).not.toContain('<a ');
    expect(text(html)).toBe('← LibrarySaved');
  });
  it('holds what a screen puts at the right, after the way home', () => {
    expect(text(renderToStaticMarkup(<TopBar><a href="/about">About</a></TopBar>))).toBe('SignStoryAbout');
  });
});

it('Sheet is a white box with square corners that passes on what it is given', () => {
  const html = renderToStaticMarkup(<Sheet id="slip" className="mt-2">Words</Sheet>);
  expect(html).toMatch(/^<div [^>]*id="slip"[^>]*>Words<\/div>$/);
  expect(html).toContain('bg-surface');
  expect(html).not.toContain('rounded');
});

describe('Mark', () => {
  const folds = (svg: string) => [...svg.matchAll(/ d="([^"]+)"/g)].map((m) => m[1]);

  it('is a decoration', () => {
    expect(renderToStaticMarkup(<Mark className="h-4" />)).toMatch(/^<svg aria-hidden="true"[^>]*class="[^"]*h-4/);
  });
  it('has the same four folds as the icon of the browser tab', () => {
    const icon = readFileSync(new URL('../../app/icon.svg', import.meta.url), 'utf8');
    expect(folds(renderToStaticMarkup(<Mark />))).toHaveLength(4);
    expect(folds(icon)).toEqual(folds(renderToStaticMarkup(<Mark />)));
  });
});
