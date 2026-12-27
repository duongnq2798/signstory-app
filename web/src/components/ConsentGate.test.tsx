import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
vi.mock('@/lib/consent', async (original) => ({ ...(await original<typeof import('@/lib/consent')>()), useConsent: vi.fn() }));
import { useConsent, type ConsentFor } from '@/lib/consent';
import { ConsentGate } from './ConsentGate';

const consent = vi.mocked(useConsent);
beforeEach(() => consent.mockReset());

const page = (who: ConsentFor) => renderToStaticMarkup(<ConsentGate who={who}><p>The camera</p></ConsentGate>);
const inPlace = () => renderToStaticMarkup(<ConsentGate who="self" onCancel={() => {}}><p>The camera</p></ConsentGate>);
/** What a reader sees: no tags, and the apostrophes back as they were. */
const text = (html: string) => html.replace(/<[^>]+>/g, '\n').replaceAll('&#x27;', "'").split('\n').filter((line) => line.trim() !== '');

type Signer = Exclude<ConsentFor, 'sample'>;
const COPY: Record<Signer, string> = {
  self: 'After you stop, we send the whole video once more for a second reading. For that, a copy passes through our storage. We delete it after the reading, within about a day at the latest.',
  video: 'If we translate a whole video, a copy passes through our storage. We delete it after the translation, within about a day at the latest.',
};
const question = (who: Signer) => [
  'Before your video leaves this device',
  'Your video goes to Sign-Speak. Its AI turns the signing into English.',
  'Sign-Speak may keep the video and use it to train and improve its AI. You cannot take this back later, even if you delete your book here.',
  COPY[who],
  'Your book stays in this browser until you share it.',
  'Read them first:',
  'Sign-Speak user agreement (EULA)', ' (opens in a new tab)',
  'Sign-Speak privacy policy', ' (opens in a new tab)',
];
const SELF = "I am 13 or older. If I am under 18, my parent or guardian has accepted both documents for me. I accept Sign-Speak's user agreement and privacy policy.";
const VIDEO = "The person signing in this video agrees and is 13 or older. If they are under 18, their parent or guardian has accepted both documents for them. I accept Sign-Speak's user agreement and privacy policy.";

describe('ConsentGate', () => {
  it('shows an empty screen while the answer is not known, so nothing flashes and no camera opens', () => {
    consent.mockReturnValue(null);
    expect(page('self')).toMatch(/^(<meta [^>]*>)?<main [^>]*><\/main>$/);
  });

  it('asks before it lets anything through, about the person at this camera', () => {
    consent.mockReturnValue(false);
    expect(text(page('self'))).toEqual(['SignStory', ...question('self'), SELF, 'Continue', 'Make a book without AI']);
    expect(consent).toHaveBeenCalledWith('self');
  });

  it('asks about the person in the video on the way to an upload', () => {
    consent.mockReturnValue(false);
    expect(text(page('video'))).toEqual(['SignStory', ...question('video'), VIDEO, 'Continue']);
    expect(consent).toHaveBeenCalledWith('video');
  });

  it('asks who plays the sample in one press: two facts, the documents, one button and no box', () => {
    consent.mockReturnValue(false);
    const html = page('sample');
    expect(text(html)).toEqual([
      'SignStory',
      'This sample uses live translation',
      'The sample video goes to Sign-Speak. Its AI turns the signing into English.',
      'Nothing of you is sent. Your camera stays off.',
      'You need to be 13 or older. If you are under 18, your parent or guardian has to accept both documents for you.',
      'Sign-Speak user agreement (EULA)', ' (opens in a new tab)',
      'Sign-Speak privacy policy', ' (opens in a new tab)',
      'I accept both documents. Go on',
    ]);
    expect(html).not.toContain('<input');
    expect(html.match(/<button/g)).toHaveLength(1);
    expect(consent).toHaveBeenCalledWith('sample');
  });

  it('does not speak of stopping when the video of this person is recorded already', () => {
    consent.mockReturnValue(false);
    const html = text(renderToStaticMarkup(<ConsentGate who="self" recorded onCancel={() => {}}><p>The camera</p></ConsentGate>));
    expect(html).toEqual([...question('self').map((line) => (line === COPY.self ? COPY.video : line)), SELF, 'Continue', 'Not now']);
  });

  it('gets out of the way once the terms are accepted', () => {
    consent.mockReturnValue(true);
    expect(page('self')).toBe('<p>The camera</p>');
  });

  it('inside another page it offers "Not now", and is not a second <main>', () => {
    consent.mockReturnValue(false);
    const html = inPlace();
    expect(text(html)).toEqual([...question('self'), SELF, 'Continue', 'Not now']);
    expect(html).not.toContain('<main');
    expect(html).not.toContain('<h1');
  });

  it('says it in four list items, with the box empty and nothing marked as wrong yet', () => {
    consent.mockReturnValue(false);
    const html = page('self');
    for (const line of question('self').slice(1, 5)) expect(html).toContain(`<li>${line}</li>`);
    expect(html).toMatch(/<h1[^>]*>Before your video leaves this device<\/h1>/);
    expect(html.match(/<input[^>]*>/g)).toHaveLength(1);
    expect(html).not.toMatch(/checked|aria-invalid|role="alert"/);
  });

  it('opens both documents in a new tab, above the box and outside its label', () => {
    consent.mockReturnValue(false);
    const html = page('self');
    const links = html.match(/<a [^>]*target="_blank"[^>]*>/g) ?? [];
    expect(links.map((a) => /href="([^"]*)"/.exec(a)?.[1])).toEqual(['https://develop.sign-speak.com/eula', 'https://develop.sign-speak.com/privacy']);
    for (const a of links) expect(a).toContain('rel="noopener"');
    expect(html.match(/<span class="sr-only"> \(opens in a new tab\)<\/span>/g)).toHaveLength(2);
    const label = /<label.*<\/label>/.exec(html)?.[0] ?? '';
    expect(label).toContain('type="checkbox"');
    expect(label).not.toContain('<a ');
    expect(html.indexOf(links[1])).toBeLessThan(html.indexOf(label));
  });

  it('gives everything that can be pressed a target of 44 px', () => {
    consent.mockReturnValue(false);
    for (const html of [page('self'), inPlace()]) {
      for (const tag of html.match(/<(a|button|label) [^>]*>/g) ?? []) expect(tag).toMatch(/min-h-1[12]\b/);
    }
  });
});
