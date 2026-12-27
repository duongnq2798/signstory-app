import { expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Disclaimer, DISCLAIMER_TEXT } from './Disclaimer';

it('says what the English is, that it can be wrong, and which language it reads', () => {
  expect(DISCLAIMER_TEXT).toBe('Draft English by AI, not an interpreter. It makes mistakes. ASL only.');
  const html = renderToStaticMarkup(<Disclaimer />);
  expect(html).toContain('role="note"');
  expect(html.replace(/<[^>]+>/g, '')).toBe(DISCLAIMER_TEXT);
});
