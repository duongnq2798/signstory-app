import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { LeavePrompt } from './LibraryLink';

describe('LeavePrompt', () => {
  it('says what is lost, and offers Stay before Leave', () => {
    const html = renderToStaticMarkup(<LeavePrompt onStay={() => {}} onLeave={() => {}} />);
    expect(html).toContain('Leave now? This recording will be lost.');
    expect([...html.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map((m) => m[1])).toEqual(['Stay', 'Leave']);
    expect(html.match(/\bmin-h-11!/g)).toHaveLength(2);
  });
});
