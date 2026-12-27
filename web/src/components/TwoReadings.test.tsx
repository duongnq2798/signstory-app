import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { Page } from '@/lib/book/types';
import { TwoReadings, pickQuestion } from './TwoReadings';

const FIRST = "We're looking for her on Maple Lane.";
const SECOND = "We're looking for him on Maple Lane.";
const page = (over: Partial<Page> = {}): Page => ({
  id: 'p', bookId: 'b', order: 0, startMs: 0, endMs: 900, irisText: FIRST, approvedText: FIRST, approved: false, segmentIds: [], irisAgain: SECOND, ...over,
});
const added = (over: Partial<Page> = {}) => page({ irisText: '', approvedText: '', byHand: true, ...over });
const html = (p: Page) => renderToStaticMarkup(<TwoReadings page={p} question={pickQuestion(p)} onPick={vi.fn()} onNeither={vi.fn()} onUnsure={vi.fn()} />);
const text = (markup: string) => markup.replace(/<[^>]+>/g, '').replaceAll('&#x27;', "'");
const buttons = (markup: string) => [...markup.matchAll(/<button.*?<\/button>/g)].map((m) => text(m[0]));
const pressed = (p: Page) => [...html(p).matchAll(/<button[^>]*aria-pressed="(true|false)"[^>]*>(.*?)<\/button>/g)].filter((m) => m[1] === 'true').map((m) => text(m[2]));

describe('TwoReadings', () => {
  it('asks with two sentences of the same weight, the live one first, and two other answers', () => {
    const markup = html(page());
    expect(markup).toMatch(/^<fieldset[^>]*><legend[^>]*>Which one did you sign\?<\/legend>/);
    expect(buttons(markup)).toEqual([FIRST, SECOND, 'Neither', "I'm not sure"]);
    expect(pressed(page())).toEqual([]);
    const looks = [...markup.matchAll(/<button[^>]*class="([^"]*)"/g)].map((m) => m[1]);
    expect(looks[0]).toBe(looks[1]);
  });
  it('says in words who wrote them', () => {
    expect(text(html(page()))).toContain('Both are AI drafts.');
    expect(text(html(added()))).toContain('AI draft');
  });
  it('says why the readings differ, when it is only "he" or "she"', () => {
    const why = 'ASL points. English has to say “he” or “she”. Only you know which.';
    expect(text(html(page()))).toContain(why);
    expect(text(html(page({ irisAgain: "We're looking for him in Maple Lake." })))).not.toContain(why);
  });
  it('marks the words that differ with a line and with weight, not only with a colour', () => {
    const marks = [...html(page()).matchAll(/<strong class="([^"]*)">(.*?)<\/strong>/g)];
    expect(marks.map((m) => m[2])).toEqual(['her', 'him']);
    for (const [, look] of marks) expect(look).toMatch(/font-bold.*underline/);
  });
  it('shows what the student has answered, for as long as it counts', () => {
    const said = (authorCheck: Page['authorCheck'], authorSaw = FIRST) => ({ authorCheck, authorSaw });
    expect(pressed(page({ pick: 'second', approvedText: SECOND, ...said('yes', SECOND) }))).toEqual([SECOND]);
    expect(pressed(page(said('yes')))).toEqual([FIRST]); // a yes from before the second reading
    expect(pressed(page({ pick: 'neither', ...said('no') }))).toEqual(['Neither']);
    expect(pressed(page(said('unsure')))).toEqual(["I'm not sure"]);
    expect(pressed(page(said('yes', SECOND)))).toEqual([]);
  });
  it('asks about the one sentence of a page that was added without words', () => {
    const markup = html(added());
    expect(text(markup)).toContain(SECOND);
    expect(text(markup)).toContain('IRIS 5 wrote this for your page. Is it what you signed?');
    expect(buttons(markup)).toEqual(['Yes, I signed that', 'Not quite', "I'm not sure"]);
    expect(markup).not.toContain('<strong');
    expect(pressed(added({ approvedText: SECOND, pick: 'second', authorCheck: 'yes', authorSaw: SECOND }))).toEqual(['Yes, I signed that']);
  });
  it('is not there when there is nothing to pick', () => {
    expect(html(page({ irisAgain: undefined }))).toBe('');
    expect(html(page({ approvedText: 'We looked for him.' }))).toBe('');
  });
  it('gives every answer a target of 44 px or more', () => {
    for (const p of [page(), added()]) for (const [button] of html(p).matchAll(/<button[^>]*>/g)) expect(button).toMatch(/min-h-1[1-9]/);
  });
});
