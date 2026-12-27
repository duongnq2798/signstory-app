import type { ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { validateSharedBook } from '@/lib/share/shareCore';
import type { SharedBook } from '@/lib/share/sharedBook';
import { BookReader } from './BookReader';

const BOOK: SharedBook = {
  title: 'The lost dog', authorNickname: 'Maya', videoMime: 'video/mp4', checkedByStudent: true,
  pages: [
    { startMs: 0, endMs: 900, text: 'My dog ran away.', ink: 'One day my dog ran off.' },
    { startMs: 1_000, endMs: 1_900, text: 'I looked for him.' },
    { startMs: 2_000, endMs: 2_900, text: '', asl: true },
  ],
};
type Props = ComponentProps<typeof BookReader>;
const reader = (over: Partial<Props> = {}) => renderToStaticMarkup(<BookReader book={BOOK} videoUrl="https://example.test/v" mode="family" {...over} />);
/** The words on the open page, without the list of all pages. */
const openPage = (html: string) => html.slice(html.indexOf('class="book-open"'), html.indexOf('class="reader-under"')).replace(/<[^>]+>/g, '|');
const TEACHER = 'A teacher checked the English.';
const NOTICE = 'Draft English by AI, not an interpreter.';

describe('MOCKED: BookReader', () => {
  it('is closed first for the family and before sharing, with a link that works without a script', () => {
    for (const mode of ['family', 'preview'] as const) {
      const html = reader({ mode });
      expect(html).toMatch(/class="reader[^"]*" data-mode="\w+" data-closed=""/);
      expect(html).toMatch(/<a [^>]*href="#page-1"[^>]*>Open the book<\/a>/);
      expect(html).toContain('id="page-1"');
    }
  });

  it('is open first for the student and for a visitor, who has no cover to close', () => {
    expect(reader({ mode: 'own' })).not.toContain('data-closed');
    const sample = reader({ mode: 'sample' });
    expect(sample).not.toContain('data-closed');
    expect(sample).not.toContain('Open the book');
    expect(sample).not.toContain('aria-label="Cover"');
  });

  it('has every line in the first answer of the server, and never plays by itself', () => {
    const html = reader();
    for (const words of ['One day my dog ran off.', 'I looked for him.', 'This page is told in ASL.']) expect(html).toContain(words);
    expect(html).toContain('preload="metadata"');
    expect(html).not.toMatch(/autoplay/i);
  });

  it('puts ink first and offers the checked English under it, but not in the student\'s own book', () => {
    expect(openPage(reader())).toContain('One day my dog ran off.');
    expect(openPage(reader())).not.toContain('My dog ran away.');
    for (const mode of ['family', 'preview', 'sample'] as const) expect(openPage(reader({ mode }))).toContain('Show the checked English');
    expect(openPage(reader({ mode: 'own' }))).not.toContain('Show the checked English');
  });

  it('says under every pencil line that an AI drafted it, and under no other', () => {
    expect([0, 1, 2].map((start) => openPage(reader({ mode: 'sample', start })).includes(NOTICE))).toEqual([false, true, false]);
  });

  it('says whom to ask on every page that others read', () => {
    for (const start of [0, 1, 2]) expect(openPage(reader({ start }))).toContain('Ask Maya to show you this one.');
    expect(reader({ mode: 'own' })).not.toContain('to show you this one');
  });

  it('says that a teacher checked the English only where that is true', () => {
    expect(reader()).toContain(`>${TEACHER}</p>`);
    expect(reader({ mode: 'own' })).not.toContain(TEACHER);
    const sample = reader({ book: { ...BOOK, sample: true, authorNickname: undefined } });
    expect(sample).not.toContain('checked by a teacher');
    expect(sample).not.toContain(TEACHER);
    expect(sample).toContain('Sample signer: a computer-made avatar, not a person.');
  });

  it('ends with how the book was made', () => {
    const last = openPage(reader({ start: 3 }));
    for (const line of ['How this book was made', 'Signed by Maya.', 'Drafted by IRIS 5.', 'Maya compared every page with the signing.', TEACHER]) expect(last).toContain(line);
  });

  it('puts what a screen adds under the words of the open page', () => {
    expect(openPage(reader({ mode: 'sample', start: 1, after: (page) => <b>{`added to ${page}`}</b> }))).toContain('added to 1');
  });

  it('opens a book that was shared before there was pencil and ink', () => {
    const old = validateSharedBook({ title: 'The lost dog', pages: [{ text: 'My dog ran away.', startMs: 0, endMs: 900 }], videoMime: 'video/mp4' });
    if (!old.ok) throw new Error(old.reason);
    const html = openPage(reader({ book: old.book }));
    for (const words of ['AI draft, checked by a teacher', 'My dog ran away.', NOTICE, 'Ask the signer to show you this one.']) expect(html).toContain(words);
  });

  it('reads without a video, and every other button is still there', () => {
    const html = reader({ videoUrl: null });
    expect(html).toContain('The video for this book is not available.');
    expect(html).not.toContain('<video');
    expect(html).not.toContain('aria-label="Play');
    expect(html).toContain('Next');
  });
});
