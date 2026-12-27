import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { CaptionStrip, EnglishSwitch } from './CaptionStrip';

const EMPTY = 'The AI draft appears here while you sign.';
const FROZEN = 'Keep signing. The rest of the English comes after you stop.';
/** Every paragraph, in order. */
const said = (lines: string[], frozen = false) =>
  [...renderToStaticMarkup(<CaptionStrip lines={lines} frozen={frozen} />).matchAll(/<p(?: [^>]*)?>(.*?)<\/p>/g)].map((m) => m[1]);

describe('CaptionStrip', () => {
  it('is labelled as a draft, and says what will be here', () => {
    const html = renderToStaticMarkup(<CaptionStrip lines={[]} frozen={false} />);
    const [, id] = html.match(/<section aria-labelledby="([^"]+)"/) ?? [];
    expect(html).toMatch(new RegExp(`id="${id}".*</svg>AI draft, still changing<`));
    expect(said([])).toEqual([EMPTY]);
  });
  it('shows the last two lines', () => {
    expect(said(['One.'])).toEqual(['One.']);
    expect(said(['One.', 'Two.', 'Three.'])).toEqual(['Two.', 'Three.']);
  });
  it('once it is frozen, says that the rest comes later', () => {
    expect(said(['One.', 'Two.', 'Three.'], true)).toEqual(['Two.', 'Three.', FROZEN]);
    expect(said([], true)).toEqual([FROZEN]);
  });
  it('on the sample page, does not ask the reader to sign', () => {
    const sample = (lines: string[], frozen: boolean) => renderToStaticMarkup(<CaptionStrip lines={lines} frozen={frozen} sample />);
    expect(sample([], false)).toContain('The AI draft appears here while the sample plays.');
    expect(sample(['One.'], true)).toContain('The rest of the English comes after the sample ends.');
    expect(sample([], false) + sample([], true)).not.toMatch(/you/i);
  });
  it('draws loose pencil, with dashes only under the sentence that can still change', () => {
    const html = renderToStaticMarkup(<CaptionStrip lines={['One.', 'Two.']} frozen={false} />);
    expect(html).toMatch(/<p class="pencil-loose[^"]*bg-none!">One\./);
    expect(html).toMatch(/<p class="pencil-loose(?![^"]*bg-none)[^"]*">Two\./);
  });
  it('has a switch that hides the English from who signs, and none on the sample page', () => {
    expect(renderToStaticMarkup(<EnglishSwitch />)).toContain('>Hide the English while I sign</button>');
    expect(renderToStaticMarkup(<CaptionStrip lines={[]} frozen={false} sample />)).not.toContain('<button');
  });
  it('explains no italic or bold any more, because nothing is locked before Stop', () => {
    expect(renderToStaticMarkup(<CaptionStrip lines={['One.']} frozen={false} />)).not.toMatch(/italic|bold<|locked/i);
  });
});
