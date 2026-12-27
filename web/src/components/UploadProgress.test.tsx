import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { UploadProgress } from './UploadProgress';

type Props = Parameters<typeof UploadProgress>[0];
const render = (over: Partial<Props>) => renderToStaticMarkup(<UploadProgress what="video" percent={null} still={false} {...over} />);
/** What a reader sees: without the hidden line that keeps the place. */
const text = (html: string) => html.replace(/<p aria-hidden="true".*?<\/p>/, '').replace(/<[^>]+>/g, '');
const spoken = (html: string) => /<span role="status">(.*?)<\/span>/.exec(html)?.[1];
const SLOW = 'Your connection is slow. The upload is still trying. Your video is safe on this device.';

describe('UploadProgress', () => {
  it('says what is uploaded and how far it is', () => {
    expect(text(render({ percent: 42 }))).toBe('Uploading your video. 42 of 100 percent.');
    expect(text(render({ percent: 42, what: 'book' }))).toBe('Uploading the book for your family. 42 of 100 percent.');
  });
  it('says no number when there is none', () => {
    expect(text(render({}))).toBe('Uploading your video.');
    expect(render({})).not.toContain('value='); // no "0 percent" for a screen reader either
  });
  it('changes the words when nothing moves, and leaves the line where it is', () => {
    const html = render({ percent: 42, still: true });
    expect(text(html)).toBe(SLOW);
    expect(html).toContain('value="42"');
  });
  it('a screen reader is not told every number', () => {
    expect(spoken(render({ percent: 42 }))).toBe('Uploading your video.');
    expect(spoken(render({ percent: 42, still: true }))).toBe(SLOW);
  });
  it('has a button only when there is something to call', () => {
    expect(render({})).not.toContain('<button');
    expect(text(render({ onCancel: () => {} }))).toBe('Uploading your video.Cancel');
  });
});
