import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { Book, Page } from '@/lib/book/types';
import { SAMPLE_RUN } from '@/lib/sampleBook';
import { FirstScreen } from './FirstScreen';
import { ShelfBook } from './Shelf';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/\s+/g, ' ');

describe('the first screen before any script has run', () => {
  const html = renderToStaticMarkup(<FirstScreen watch={false} />);

  it('says whom it is for, says the promise and has one filled button', () => {
    expect(text(html)).toContain('For Deaf students who tell stories in ASL');
    expect(text(html)).toContain('Sign a story. Get a book.');
    expect(html.match(/data-kind="main"/g)).toHaveLength(1);
  });
  it('shows the AI line as it came, and an example that says it is one', () => {
    expect(html).toContain(SAMPLE_RUN.pages[0].irisText);
    expect(text(html)).toContain('Your turn. Example sentence. You can change it.');
  });
  it('shows a still picture and does not load the video', () => {
    expect(html).toContain(`poster="${SAMPLE_RUN.pages[0].still}"`);
    expect(html).toContain('preload="none"');
  });
  it('says that the signer is not a person', () => expect(text(html)).toContain('a computer-made avatar, not a person.'));
  it('leads to /sample only when it can show something', () => {
    expect(html).not.toContain('href="/sample"');
    expect(renderToStaticMarkup(<FirstScreen watch />)).toContain('href="/sample"');
  });
});

describe('a book on the shelf', () => {
  const book: Book = {
    id: 'b1', title: 'Snow', authorNickname: 'Maya', source: 'live', status: 'draft', createdAt: 1, videoId: 'v1', recordingMime: 'video/webm', durationMs: 5_000, models: { final: 'iris.5.view' },
  };
  const page: Page = { id: 'p1', bookId: 'b1', order: 0, startMs: 0, endMs: 2_500, irisText: 'It snowed.', approvedText: 'It snowed.', approved: false, segmentIds: [] };
  const share = { id: 's', url: '', expiresAt: Date.UTC(2027, 0, 3, 12), revokeToken: 't' };

  it('says who signed it and what comes next', () => {
    const html = renderToStaticMarkup(<ShelfBook book={book} pages={[page]} now={0} />);
    expect(text(html)).toContain('Signed by Maya');
    expect(html).toContain('href="/book/b1/check"');
  });
  it('says of a sample book that the signer is an avatar, not who signed it', () => {
    const html = text(renderToStaticMarkup(<ShelfBook book={{ ...book, sample: true }} pages={[page]} now={0} />));
    expect(html).toContain('Sample book. The signer is a computer-made avatar.');
  });
  it('names the last day of a link only while it works', () => {
    expect(text(renderToStaticMarkup(<ShelfBook book={{ ...book, share }} pages={[page]} now={0} />))).toContain('Link works until January 3.');
    expect(text(renderToStaticMarkup(<ShelfBook book={{ ...book, share }} pages={[page]} now={share.expiresAt} />))).not.toContain('Link works');
  });
});
