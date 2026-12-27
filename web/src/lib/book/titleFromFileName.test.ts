import { describe, expect, it } from 'vitest';
import { defaultTitle, titleFromFileName } from './review';

describe('titleFromFileName', () => {
  const now = new Date(2026, 11, 22, 9, 5);
  it('drops the extension and tidies', () => {
    expect(titleFromFileName('Story_of  the_cat.final.MP4', now)).toBe('Story of the cat.final');
  });
  it('falls back to the dated default when nothing is left', () => {
    expect(titleFromFileName('.mp4', now)).toBe(defaultTitle(now));
    expect(titleFromFileName('   .mov', now)).toBe(defaultTitle(now));
  });
});
