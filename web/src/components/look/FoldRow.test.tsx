import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FoldRow } from './FoldRow';

const row = (open: boolean) => renderToStaticMarkup(<FoldRow open={open} summary={<b>The line</b>}><p>The page</p></FoldRow>);
const inert = (html: string, part: string) => new RegExp(`class="${part}" inert`).test(html);

describe('FoldRow', () => {
  it('lets a person reach either the line or the page, and never both', () => {
    expect([inert(row(true), 'row-line'), inert(row(true), 'row-page')]).toEqual([true, false]);
    expect([inert(row(false), 'row-line'), inert(row(false), 'row-page')]).toEqual([false, true]);
  });
  it('keeps both in the page, so that what was typed is still there when it opens again', () => {
    for (const html of [row(true), row(false)]) {
      expect(html).toContain('The line');
      expect(html).toContain('The page');
    }
  });
});
