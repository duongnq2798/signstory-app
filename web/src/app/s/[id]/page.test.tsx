import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
vi.mock('next/headers', () => ({ headers: vi.fn() }));
vi.mock('@/lib/share/shareStore', () => ({ readShare: vi.fn() }));
import { headers } from 'next/headers';
import { readShare } from '@/lib/share/shareStore';
import SharedBookPage, { metadata } from './page';

const ID = 'E'.repeat(22);
const RETRY = 'We could not load this book';
const REVOKED = 'This book is no longer shared.';
const share = {
  meta: { createdAt: 0, expiresAt: Date.UTC(2026, 11, 30, 2), revokeHash: 'a'.repeat(64) },
  book: { title: 'The lost dog', authorNickname: 'Mia', pages: [{ text: 'My dog ran away.', startMs: 0, endMs: 900 }], videoMime: 'video/mp4' },
  videoUrl: 'https://s.example/v',
};
const readMock = vi.mocked(readShare);
const open = async (ip: string) => {
  vi.mocked(headers).mockResolvedValue(new Headers({ 'x-forwarded-for': ip }) as never);
  return renderToStaticMarkup(await SharedBookPage({ params: Promise.resolve({ id: ID }) }));
};

let error: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  readMock.mockReset();
  readMock.mockResolvedValue(share);
  error = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe('MOCKED: /s/[id] page', () => {
  it('shows the book', async () => {
    const html = await open('10.4.0.1');
    for (const s of ['The lost dog', 'Signed by Mia', 'A teacher checked the English.', 'My dog ran away.', 'https://s.example/v']) expect(html).toContain(s);
    expect(html).not.toMatch(/open this book until|Open until|December/); // the browser adds the date, in the reader's time zone
    expect(error).not.toHaveBeenCalled();
  });

  it('says that a sample book is one, and says it of no other book', async () => {
    const LABEL = 'Sample signer: a computer-made avatar, not a person.';
    expect(await open('10.4.0.4')).not.toContain(LABEL);
    readMock.mockResolvedValue({ ...share, book: { ...share.book, sample: true } });
    expect(await open('10.4.0.4')).toContain(LABEL);
  });

  it('gives the preview of a link the same words for every book', () => {
    expect(metadata.openGraph).toEqual({ title: 'A SignStory book', description: 'Made with SignStory, a book you sign and write.' });
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });

  it('shows the neutral page for a revoked, expired or unknown share', async () => {
    readMock.mockResolvedValue(null);
    const html = await open('10.4.0.2');
    expect(html).toContain(REVOKED);
    expect(html).toContain('Ask the person who sent it for a new link.');
    expect(html).not.toContain(RETRY);
  });

  it('asks to try again when the share cannot be read, and logs a fixed code only', async () => {
    readMock.mockRejectedValue(new Error('SECRET'));
    const html = await open('10.4.0.3');
    expect(html).toContain(RETRY);
    expect(html).toContain('Please try again in a minute.');
    expect(html).not.toContain('Too many');
    expect(html).toMatch(new RegExp(`<a href="/s/${ID}"[^>]*>Try again</a>`));
    expect(html).not.toContain(REVOKED);
    expect(error.mock.calls.map((c) => c[1])).toEqual([{ route: 's/[id]', code: 'share_read_failed' }]);
  });

  it('still shows a shared book with SHARE_DISABLED=1 and UPLOAD_DISABLED=1', async () => {
    vi.stubEnv('SHARE_DISABLED', '1');
    vi.stubEnv('UPLOAD_DISABLED', '1');
    expect(await open('10.4.0.4')).toContain('The lost dog');
  });

  it('after 120 views in an hour from one address asks to try again, never says revoked and does not reach Blob', async () => {
    for (let i = 0; i < 120; i++) expect(await open('10.4.9.9, 10.0.0.1')).toContain('The lost dog');
    readMock.mockClear();
    const html = await open('10.4.9.9, 10.0.0.2');
    expect(html).toContain(RETRY);
    expect(html).toContain('Too many books were opened from this network.');
    expect(html).not.toContain('>Try again<');
    expect(html).toContain('Please try again in 60 minutes.'); // not "in a minute": the limit lasts until the first view is an hour old
    expect(html).not.toContain(REVOKED);
    expect(html).not.toContain('The lost dog');
    expect(readMock).not.toHaveBeenCalled();
    expect(error.mock.calls.map((c) => c[1])).toEqual([{ route: 's/[id]', code: 'rate_limited' }]);
    expect(await open('10.4.9.10')).toContain('The lost dog'); // other addresses are not affected
  });
});
