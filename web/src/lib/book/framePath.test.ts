import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { stepOfPath } from './framePath';

describe('stepOfPath', () => {
  it.each([
    ['/book/b1', 'read'], ['/book/b1/', 'read'], ['/book/b1/check', 'check'], ['/book/b1/review', 'review'], ['/book/b1/write', 'write'],
    ['/book/b1/practice', 'write'], ['/book/b1/share', 'share'], ['/book/a%2Fb/write/', 'write'], ['/book/check', 'read'],
    ['/book/b1/toString', null], ['/book/b1/other', null], ['/book/b1/check/more', null], ['/book', null], ['/', null], ['/s/x', null],
  ])('%s: %s', (path, step) => expect(stepOfPath(path)).toBe(step));
});

describe('the screens of a book', () => {
  // The frame has the book. A screen that reads it again would load it twice and could save over the other one.
  it.each(['', 'check', 'review', 'write', 'practice', 'share'])('"%s" does not read the book by itself', (part) => {
    expect(readFileSync(new URL(`../../app/book/[id]/${part && `${part}/`}page.tsx`, import.meta.url), 'utf8')).not.toContain('useBookEditor');
  });
});
