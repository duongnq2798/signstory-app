import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { CompareView } from './CompareView';
import { diffWords } from '@/lib/book/compareDiff';

describe('CompareView', () => {
  it('gives shared words a hidden "in both" cue and only-here words none, with no score language', () => {
    const { mine, approved: checked } = diffWords('I found the dog', 'I found a cat');
    const html = renderToStaticMarkup(<CompareView mine={mine} checked={checked} />);
    expect(html).toContain('<mark');
    expect(html).toMatch(/<mark[^>]*>I found<span class="sr-only"> \(in both\)<\/span><\/mark>/);
    expect(html).not.toMatch(/dog<span class="sr-only">/);
    expect(html).not.toMatch(/cat<span class="sr-only">/);
    expect(html).toContain('Highlighted words are in both. The rest is your own choice, not a mistake.');
    expect(html.replace('not a mistake', '')).not.toMatch(/wrong|correct|mistake|score|%/i);
  });
  it('shows each sentence in the voice of the one who wrote it', () => {
    const html = renderToStaticMarkup(<CompareView mine={[{ text: 'Hi', kind: 'onlyHere' }]} checked={[{ text: 'Hello', kind: 'onlyHere' }]} />);
    expect(html).toMatch(/What you wrote.*class="ink[^"]*">Hi.*The checked English.*class="pencil[^"]*"><span>Hello/);
  });
});
