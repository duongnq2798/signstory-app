import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { SharedUntil } from './SharedUntil';

describe('MOCKED: SharedUntil', () => {
  it('keeps the line empty but at full height in the server HTML, which cannot know the reader\'s time zone', () => {
    const html = renderToStaticMarkup(<SharedUntil expiresAt={Date.UTC(2026, 11, 30, 2)} before="Open until" />);
    expect(html).toBe('<p class="min-h-[1lh]"></p>');
  });
});
