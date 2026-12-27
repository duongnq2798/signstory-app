import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
import SignPage from '../sign/page';
import SamplePage from './page';

const heading = (html: string) => html.match(/<h1[^>]*>(.*?)<\/h1>/)?.[1];
const picture = (html: string) => html.match(/<video[^>]*>/)?.[0] ?? '';
const CAMERA_WORDS = /Your camera|Opening your camera|Camera needed|inside the outline/;

describe('/sample', () => {
  const html = renderToStaticMarkup(<SamplePage />);

  it('says what it is: real translation, and a signer that is not a person', () => {
    expect(heading(html)).toBe('Try it live with a sample signer');
    expect(html).toContain('Live translation is real. The signer is a computer-made avatar, not a person.');
    expect(html).toContain('No camera needed.');
  });

  it('shows the clip as it is, and does not talk about the camera of the person who watches', () => {
    expect(picture(html)).toContain('aria-label="The sample signer"');
    expect(picture(html)).not.toContain('scale-x');
    expect(html).not.toContain('<svg aria-hidden="true" viewBox="0 0 400 240"');
    expect(html).not.toMatch(CAMERA_WORDS);
    expect(html).toContain('Loading the sample…');
  });
});

describe('/sign', () => {
  it('keeps the mirror, the outline and its own words', () => {
    const html = renderToStaticMarkup(<SignPage />);
    expect(heading(html)).toBe('Sign your story');
    expect(picture(html)).toContain('aria-label="Your camera"');
    expect(picture(html)).toContain('-scale-x-100');
    expect(html).toContain('viewBox="0 0 400 240"');
    expect(html).toContain('Keep your face and hands inside the outline.');
    expect(html).toContain('Opening your camera…');
    expect(html).toContain('Rest your hands for a moment after each sentence. Each sentence becomes a page.');
    expect(html).not.toMatch(/sample|avatar/i);
  });
});
