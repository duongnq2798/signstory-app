import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import type { Book } from '@/lib/book/types';
import { SignAgain } from './StoryLinks';

const link = (over: Partial<Book>) => renderToStaticMarkup(<SignAgain book={{ source: 'live', ...over } as Book} />);

it('signs again where the book was made', () => {
  expect(link({})).toContain('href="/sign"');
  expect(link({ sample: true })).toContain('href="/sample"');
});

it('keeps a book without AI away from the screen that sends the video', () => {
  expect(link({ noAi: true })).toContain('href="/record"');
});

it('has no link for an upload', () => {
  expect(link({ source: 'upload' })).toBe('');
});
