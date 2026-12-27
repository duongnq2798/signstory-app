import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { lastSeconds } from '@/lib/session/storyClock';
import { StoryClock } from './StoryClock';

/** The text of the live region, and the markup without it. */
const parts = (html: string) => {
  const [region, announced] = html.match(/<p role="status"[^>]*>(.*?)<\/p>/) ?? ['', null];
  return { announced, rest: html.replace(region, '') };
};

describe('StoryClock', () => {
  it('shows the whole story time, and announces nothing, before the story starts', () => {
    const { announced, rest } = parts(renderToStaticMarkup(<StoryClock storyStartAt={null} recordingStartAt={0} />));
    expect(rest).toContain('3:00 left');
    // The empty region is there from the start: screen readers miss a region that arrives together with its text.
    expect(announced).toBe('');
  });
  it('says the real number of seconds, and nothing before the last 15', () => {
    expect([20_000, 15_001, 15_000, 14_800, 8_100, 1_000, 0].map(lastSeconds)).toEqual(['', '', '15 seconds left.', '15 seconds left.', '9 seconds left.', '1 second left.', '']);
  });
  it('keeps the ticking text out of the live region', () => {
    const { announced, rest } = parts(renderToStaticMarkup(<StoryClock storyStartAt={275_000} recordingStartAt={0} />));
    expect(rest).toContain('Almost full: 0:15 left');
    expect(rest).not.toMatch(/role="status"|aria-live/);
    expect(announced).toBe('');
  });
});
