import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { Book, Page } from '@/lib/book/types';
import { AnswerButtons } from './AnswerButtons';
import { PageLine } from './PageLine';
import { NextStep, StepBar } from './StepBar';
import { Icon, type IconName } from './ui/Icon';

const book: Book = {
  id: 'b1', title: 'My Grandmother\'s Garden', source: 'live', status: 'draft', createdAt: 1, videoId: 'v1',
  recordingMime: 'video/webm', durationMs: 30_000, models: { final: 'iris.5.view' },
};
const page = (more: Partial<Page> = {}): Page => ({
  id: 'p1', bookId: 'b1', order: 0, startMs: 0, endMs: 2_500, irisText: 'We found tomatoes together.',
  approvedText: 'We found tomatoes together.', approved: false, segmentIds: [], ...more,
});
const text = (html: string) => html.replace(/<[^>]+>/g, '');
/** What a screen reader gets: the words that are not hidden from it. */
const said = (html: string) => text(html.replace(/<(p|span|svg)[^>]*aria-hidden="true"[^>]*>.*?<\/\1>/g, ''));

describe('StepBar', () => {
  const answered = page({ authorCheck: 'yes', authorSaw: 'We found tomatoes together.' });

  it('shows the five steps, and links to all but the first', () => {
    const html = renderToStaticMarkup(<StepBar book={book} pages={[page()]} here="check" />);
    expect([...html.matchAll(/<li/g)]).toHaveLength(5);
    expect([...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1])).toEqual(['/book/b1/check', '/book/b1/review', '/book/b1/write', '/book/b1/share']);
  });
  it('marks the step you are on and says whose turn it is', () => {
    const html = renderToStaticMarkup(<StepBar book={book} pages={[page()]} here="review" />);
    expect([...html.matchAll(/aria-current="step"/g)]).toHaveLength(1);
    expect(html).toMatch(/href="\/book\/b1\/review"[^>]*aria-current="step"|aria-current="step"[^>]*href="\/book\/b1\/review"/);
    expect(html).toContain("The teacher&#x27;s turn");
  });
  it('says "done" in words, not only with a mark', () => {
    expect(text(renderToStaticMarkup(<StepBar book={book} pages={[answered]} here="review" />))).toContain('Check, done');
    expect(text(renderToStaticMarkup(<StepBar book={book} pages={[page()]} here="review" />))).not.toContain('Check, done');
  });
  it('keeps the names of the links free of everything but the step', () => {
    const html = renderToStaticMarkup(<StepBar book={book} pages={[answered]} here="review" />);
    expect([...html.matchAll(/<a [^>]*>(.*?)<\/a>/g)].map((m) => said(m[1]))).toEqual(['Check, done', 'Review', 'Write', 'Share']);
  });
  it('folds and opens: what is done, the step you are on, what is to come', () => {
    const states = (here: 'check' | 'read') => [...renderToStaticMarkup(<StepBar book={book} pages={[answered]} here={here} />).matchAll(/data-step="(\w+)"/g)].map((m) => m[1]);
    expect(states('check')).toEqual(['done', 'open', 'later', 'later', 'later']);
    expect(states('read')).toEqual(['done', 'done', 'later', 'later', 'later']);
  });
  it('has one line for a narrow window, where the folds are too thin for words', () => {
    expect(text(renderToStaticMarkup(<StepBar book={book} pages={[page()]} here="check" />))).toContain('Step 2 of 5: Check');
    expect(text(renderToStaticMarkup(<StepBar book={book} pages={[page()]} here="share" />))).toContain('Step 5 of 5: Share');
  });
  it('marks no step on the page of the book itself', () => {
    const html = renderToStaticMarkup(<StepBar book={book} pages={[answered]} here="read" />);
    expect(html).not.toContain('aria-current');
    expect(html).not.toContain('turn');
    expect(html).not.toContain('Step 1');
  });
});

describe('NextStep', () => {
  it('leads on and says what is left', () => {
    const html = renderToStaticMarkup(<NextStep bookId="b1" to="review" left="1 page has no answer yet." />);
    expect(html).toContain('href="/book/b1/review"');
    expect(text(html)).toBe('1 page has no answer yet.Next: teacher review');
  });
  it('is plain while another button of the screen is the filled one', () => {
    const kind = (plain?: boolean) => /data-kind="(\w+)"/.exec(renderToStaticMarkup(<NextStep bookId="b1" to="write" plain={plain} />))?.[1];
    expect([kind(), kind(true)]).toEqual(['main', 'plain']);
  });
  it('says nothing about pages when none is left', () => {
    expect(text(renderToStaticMarkup(<NextStep bookId="b1" to="read" left={null} />))).toBe('Read the book');
  });
});

describe('AnswerButtons', () => {
  const pressed = (p: Page) => [...renderToStaticMarkup(<AnswerButtons page={p} question="Is this what you signed?" onAnswer={vi.fn()} />)
    .matchAll(/aria-pressed="(true|false)"/g)].map((m) => m[1]);

  it('names the group with the question and offers three answers', () => {
    const html = renderToStaticMarkup(<AnswerButtons page={page()} question="Is this what you signed?" onAnswer={vi.fn()} />);
    expect(html).toMatch(/<fieldset[^>]*><legend[^>]*>Is this what you signed\?<\/legend>/);
    for (const label of ['Yes, I signed that', 'Not quite', 'I&#x27;m not sure']) expect(html).toContain(label);
  });
  it('shows the answer that still counts', () => {
    expect(pressed(page())).toEqual(['false', 'false', 'false']);
    expect(pressed(page({ authorCheck: 'no', authorSaw: 'We found tomatoes together.' }))).toEqual(['false', 'true', 'false']);
  });
  it('has a check mark on the given answer and an empty ring in its place on the others, so no button changes its size', () => {
    const marks = (p: Page) => [...renderToStaticMarkup(<AnswerButtons page={p} question="Is this what you signed?" onAnswer={vi.fn()} />)
      .matchAll(/<button[^>]*><svg aria-hidden="true"[^>]*><path d="([^"]+)"/g)].map((m) => m[1]);
    const [ring, check] = ['ring', 'check'].map((name) => / d="([^"]+)"/.exec(renderToStaticMarkup(<Icon name={name as IconName} />))?.[1]);
    expect(marks(page())).toEqual([ring, ring, ring]);
    expect(marks(page({ authorCheck: 'no', authorSaw: 'We found tomatoes together.' }))).toEqual([ring, check, ring]);
  });
  it('shows no answer once the English has changed', () => {
    expect(pressed(page({ authorCheck: 'yes', authorSaw: 'We found potatoes together.' }))).toEqual(['false', 'false', 'false']);
  });
});

describe('PageLine', () => {
  const pencil = { kind: 'pencil', text: 'We found tomatoes together.', by: 'iris' } as const;
  const ink = { kind: 'ink', text: 'We picked red tomatoes!' } as const;

  it('says in words who wrote the line, before the line', () => {
    expect(text(renderToStaticMarkup(<PageLine line={pencil} checked={false} size="page" />))).toBe('AI draftWe found tomatoes together.');
    expect(text(renderToStaticMarkup(<PageLine line={ink} name="Maya" checked size="page" />))).toBe('Maya&#x27;s own EnglishWe picked red tomatoes!');
    expect(text(renderToStaticMarkup(<PageLine line={{ kind: 'asl' }} checked size="list" />))).toBe('This page is told in ASL.');
  });
  it('gives each voice its own class, and asks for no weight that is not there', () => {
    expect(renderToStaticMarkup(<PageLine line={pencil} checked size="page" />)).toMatch(/<p class="pencil"/);
    expect(renderToStaticMarkup(<PageLine line={ink} checked size="page" />)).toMatch(/<p class="ink"/);
    expect(renderToStaticMarkup(<PageLine line={ink} checked size="page" />)).not.toContain('font-bold');
  });
  it('hides the old line from screen readers while it is rubbed out', () => {
    const html = renderToStaticMarkup(<PageLine line={ink} checked size="page" swap={{ from: pencil }} />);
    expect(html).toContain('We found tomatoes together.');
    expect(said(html)).toBe('The student&#x27;s own EnglishWe picked red tomatoes!');
  });
  it('has nothing to rub out after a page that was told in ASL', () => {
    expect(renderToStaticMarkup(<PageLine line={ink} checked size="page" swap={{ from: { kind: 'asl' } }} />)).not.toMatch(/<p[^>]*aria-hidden/);
  });
});
