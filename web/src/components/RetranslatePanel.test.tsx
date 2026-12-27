import { afterEach, describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { SecondPhase } from '@/lib/batch/secondReading';
import type { Book, Page, Segment } from '@/lib/book/types';
import { giveConsent, withdrawConsent } from '@/lib/consent';
import { RetranslatePanel } from './RetranslatePanel';

const book: Book = {
  id: 'b', title: 'The lost dog', source: 'live', status: 'draft', createdAt: 0, videoId: 'v',
  recordingMime: 'video/mp4', durationMs: 3000, models: { final: 'iris.5.view' }, live: 'complete',
};
const render = (over: Partial<Book> = {}, videoUrl: string | null = 'blob:x', pages: Page[] = [], second: SecondPhase = 'idle') =>
  renderToStaticMarkup(<RetranslatePanel book={{ ...book, ...over }} pages={pages} videoUrl={videoUrl} change={() => null} second={second} onBusy={() => {}} />);
const buttons = (html: string) => [...html.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map((m) => m[1]);

const NEEDED = 'Live translation did not finish. IRIS 5 can read the whole video instead. This can take a few minutes.';
const OPTIONAL = 'IRIS 5 can read the whole video again. This can take a few minutes.';
const BUTTON = 'Translate the whole video';

describe('RetranslatePanel', () => {
  it('offers the translation openly when live translation did not finish', () => {
    for (const live of ['not_started', 'partial'] as const) {
      const html = render({ live });
      expect(html).toContain(NEEDED);
      expect(html).not.toContain('<details');
      expect(buttons(html)).toEqual([BUTTON]);
    }
  });
  it('is the way on, and does not say again what went wrong, where the screen has said it', () => {
    const html = renderToStaticMarkup(
      <RetranslatePanel book={{ ...book, live: 'not_started' }} pages={[]} videoUrl="blob:x" change={() => null} second="idle" alone onBusy={() => {}} />);
    expect(html).not.toContain('did not finish');
    expect(html).toContain('IRIS 5 can read the whole video instead. This can take a few minutes.');
    expect(html).toContain('data-kind="main"');
  });
  it('keeps the offer behind a closed question when the book has its live English', () => {
    const html = render();
    expect(html).toMatch(/<details(?![^>]*\sopen)[^>]*><summary[^>]*>(?:<svg.*?<\/svg>)?Did the AI miss a lot\?<\/summary>/);
    expect(html).toContain(OPTIONAL);
    expect(html).not.toContain(NEEDED);
    expect(buttons(html)).toEqual([BUTTON]);
  });
  it('is not there for an approved book, a second time, or without a video', () => {
    expect(render({ status: 'approved' })).toBe('');
    expect(render({ models: { final: 'iris.5.gaze' } })).toBe('');
    expect(render({ live: 'partial', wantsBatch: true }, null)).toBe('');
  });
  describe('next to the second reading', () => {
    const secondReading: Segment[] = [{ id: 's', startMs: 0, endMs: 900, text: 'My dog.', status: 'final' }];
    it('is out of sight while that runs, and keeps its place, so nothing jumps', () => {
      expect(render({}, 'blob:x', [], 'reading')).toMatch(/<details class="[^"]*\binvisible\b/);
      for (const phase of ['idle', 'ready', 'failed'] as const) expect(render({}, 'blob:x', [], phase)).not.toContain('invisible');
    });
    it('offers that reading for every page, without a word about credit', () => {
      const html = render({ secondReading });
      expect(html).toContain('IRIS 5 has read the whole video again. You can take that reading for every page.');
      expect(buttons(html)).toEqual(['Take it for every page']);
      expect(html).toMatch(/<details(?![^>]*\sopen)/);
      expect(html).not.toMatch(/a few minutes/);
    });
    it('has nothing to offer when that reading found no sentence', () => {
      expect(render({ secondReading: [] })).toBe('');
    });
  });
  describe('for a book that asks for its translation', () => {
    const asking: Partial<Book> = { live: 'not_started', wantsBatch: true };
    const drafted: Page = { id: 'p', bookId: 'b', order: 0, startMs: 0, endMs: 900, irisText: 'My dog.', approvedText: 'My dog.', approved: false, segmentIds: ['s'] };
    afterEach(withdrawConsent);

    it('shows only the progress and Cancel, because it starts by itself', () => {
      giveConsent('self');
      for (const pages of [[], [drafted]]) {
        const html = render(asking, 'blob:x', pages);
        expect(html).toContain('<span role="status">Uploading your video.</span>');
        expect(html).not.toContain(NEEDED);
        expect(buttons(html)).toEqual(['Cancel']);
      }
    });
    it('does not start before the person at the camera has agreed that the video leaves the device', () => {
      giveConsent('video'); // for somebody else's video, on /upload
      const html = render(asking);
      expect(html).toContain(NEEDED);
      expect(html).not.toContain('Uploading your video.');
    });
    it('does not start over something a person has done, and offers it instead', () => {
      giveConsent('self');
      const done: Partial<Page>[] = [
        { approved: true }, { approvedText: 'My cat.' }, { authorCheck: 'yes', authorSaw: 'My dog.' }, { aslOnly: true }, { byHand: true },
        { myEnglish: 'Our dog.' }, { inkText: 'Our dog.' }, { authorWords: 'Our dog.' },
      ];
      for (const what of done) expect(buttons(render(asking, 'blob:x', [drafted, { ...drafted, id: 'q', ...what }]))).toEqual([BUTTON]);
    });
  });
});
