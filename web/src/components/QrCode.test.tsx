import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { QrCode } from './QrCode';

describe('QrCode', () => {
  it('has a name and an empty edge of four modules', () => {
    const html = renderToStaticMarkup(<QrCode value="SignStory" label="Open this book on a phone" />);
    expect(html).toContain('aria-label="Open this book on a phone"');
    expect(html).toContain('viewBox="0 0 29 29"');
    expect(html).toContain('M4 4h1v1h-1z');
    expect(html).not.toContain('M3 ');
  });

  it('shows nothing when the text does not fit', () => {
    expect(renderToStaticMarkup(<QrCode value={'x'.repeat(300)} label="x" />)).toBe('');
  });
});
