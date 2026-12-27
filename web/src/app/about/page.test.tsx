import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { JOURNEYS } from '@/components/HowFar';
import { MODELS } from '@/lib/config';
import { whatHappens } from '@/lib/consentWords';
import { SAMPLE_PAGES } from '@/lib/sampleBook';
import AboutPage from './page';

const html = renderToStaticMarkup(<AboutPage />);
const text = html.replace(/<[^>]+>/g, ' ').replaceAll('&#x27;', "'").replaceAll('&amp;', '&').replace(/\s+/g, ' ');

describe('About', () => {
  it('has six sections at most, and every heading is a question', () => {
    const headings = [...html.matchAll(/<h2>(.*?)<\/h2>/g)].map(([, words]) => words);
    expect(headings.length).toBeGreaterThan(0);
    expect(headings.length).toBeLessThanOrEqual(6);
    for (const words of headings) expect(words).toMatch(/\?$/);
  });

  it('says about the video what the question before the camera says', () => {
    for (const line of whatHappens('self', false)) expect(text).toContain(line);
  });

  it('shows one sentence of the sample as the AI wrote it and as our team changed it, and never names a teacher or a student as its writer', () => {
    const page = SAMPLE_PAGES.find((p) => p.task === 'changed')!;
    for (const words of ['AI draft', page.irisText, 'Changed and checked by our team', page.text, 'Our example sentence']) expect(text).toContain(words);
    expect(text).not.toMatch(/by a teacher|student's own/);
  });

  it('says what the app is and whom it is for, and ends with one way on', () => {
    for (const words of ['signs a story in ASL', 'aged 13 and over', 'your parent or guardian accepts both documents']) expect(text).toContain(words);
    expect(html.match(/data-kind="main"/g)).toHaveLength(1);
    expect(html).toMatch(/href="\/#sample-book"[^>]*>Open the sample book<\/a><\/p><\/main>$/);
  });

  it('does not say that the line in ink stands in the sample book', () => {
    expect(text).toContain('The two lines in pencil are page');
    expect(SAMPLE_PAGES.find((p) => p.task === 'changed')!.ink).toBeUndefined();
  });

  it('names the three models that the app uses', () => {
    for (const model of Object.values(MODELS)) expect(text).toContain(model);
  });
});

describe('How far a story travels', () => {
  const [device, signSpeak, online] = [0, 1, 2].map((i) => JOURNEYS.filter(({ places }) => places[i].how).map(({ what }) => what));

  it('says which part of a story is where', () => {
    expect(device).toHaveLength(JOURNEYS.length);
    expect(signSpeak).toEqual(['Live signing', 'Second reading', 'Uploaded video']);
    expect(online).toEqual(['Second reading', 'Uploaded video', 'A shared book']);
  });

  it('never says that nothing of a book went to Sign-Speak, because its video did', () => {
    for (const { what, places } of JOURNEYS) if (what.includes('book')) expect(places[1].words).toBe('Nothing more');
  });

  it('says that Sign-Speak may keep the video, and that nothing online stays', () => {
    for (const { places: [, there, web] } of JOURNEYS) {
      if (there.how) expect(there).toEqual({ how: 'stays', words: 'May be kept and used to train its AI' });
      if (web.how) expect(web.how).toBe('passes');
    }
    expect(JOURNEYS.at(-1)!.places[2].words).toContain('7 days');
  });
});
