import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { SecondPhase } from '@/lib/batch/secondReading';
import type { Book, Page, Segment } from '@/lib/book/types';
import { SecondReadingNote } from './SecondReadingNote';

const book: Book = {
  id: 'b', title: 'Rocky', source: 'live', status: 'draft', createdAt: 0, videoId: 'v',
  recordingMime: 'video/webm', durationMs: 9_000, models: { final: 'iris.5.view' }, live: 'complete',
};
const page = (i: number, irisText: string, over: Partial<Page> = {}): Page => ({
  id: `p${i}`, bookId: 'b', order: i, startMs: i * 1_000, endMs: i * 1_000 + 900, irisText, approvedText: irisText, approved: false, segmentIds: [], ...over,
});
const second = (...texts: string[]): Segment[] => texts.map((text, i) => ({ id: `s${i}`, startMs: i * 1_000, endMs: i * 1_000 + 900, text, status: 'final' }));
const pages = [page(0, 'My dog Rocky escaped.'), page(1, "We're looking for her."), page(2, 'Now Ricky is sleeping.')];

const html = (o: { pages?: Page[]; phase?: SecondPhase; reading?: Segment[]; book?: Partial<Book> }) =>
  renderToStaticMarkup(<SecondReadingNote book={{ ...book, ...o.book, ...(o.reading && { secondReading: o.reading }) }} pages={o.pages ?? pages} phase={o.phase ?? 'idle'} />);
/** What a reader sees: without the hidden lines that keep the place. */
const text = (markup: string) => markup.replace(/<p aria-hidden="true".*?<\/p>/g, '').replace(/<[^>]+>/g, '').replaceAll('&#x27;', "'");

const TWICE = 'IRIS 5 read your story twice.';
const ELSEWHERE = `${TWICE} The second reading is under “Did the AI miss a lot?”.`;

describe('SecondReadingNote', () => {
  it('says that it reads, and that nobody has to wait', () => {
    const markup = html({ phase: 'reading' });
    expect(text(markup)).toBe('IRIS 5 is reading your story a second time. You can go on.');
    expect(markup).toContain('role="status"');
  });
  it('says on how many pages the words are different', () => {
    const reading = second('My dog Rocky escaped.', "We're looking for him.", 'Now Rocky is sleeping.');
    const two = [pages[0], { ...pages[1], irisAgain: "We're looking for him." }, { ...pages[2], irisAgain: 'Now Rocky is sleeping.' }];
    expect(text(html({ pages: two, reading }))).toBe(`${TWICE} On 2 pages it wrote something else. You decide.`);
    expect(text(html({ pages: two.slice(0, 2), reading }))).toBe(`${TWICE} On 1 page it wrote something else. You decide.`);
  });
  it('says so until the student has decided on all of them', () => {
    const reading = second('My dog Rocky escaped.', "We're looking for him.", 'Now Rocky is sleeping.');
    const picked = { ...pages[1], irisAgain: "We're looking for him.", approvedText: "We're looking for him.", pick: 'second' as const };
    const open = { ...pages[2], irisAgain: 'Now Rocky is sleeping.' };
    expect(text(html({ pages: [pages[0], picked, open], reading }))).toContain('On 2 pages');
    expect(html({ pages: [pages[0], picked, { ...open, pick: 'neither' }], reading })).toBe('');
  });
  it('says so for a page that had its yes before, because the student can still change it', () => {
    const answered = { ...pages[1], irisAgain: "We're looking for him.", authorCheck: 'yes' as const, authorSaw: pages[1].approvedText };
    expect(text(html({ pages: [pages[0], answered], reading: second('My dog Rocky escaped.', "We're looking for him.") }))).toContain('On 1 page');
  });
  it.each([['an approved page', { approved: true }], ['a page in ink', { inkText: 'We looked for him.' }]])('does not ask about %s: nobody has to decide there', (_, done) => {
    const settled = { ...pages[1], irisAgain: "We're looking for him.", ...done };
    expect(html({ pages: [pages[0], settled], reading: second('My dog Rocky escaped.', "We're looking for him.") })).toBe('');
  });
  it('does not count a page where a person wrote the English', () => {
    const reworded = { ...pages[1], irisAgain: "We're looking for him.", approvedText: 'We looked for Rocky.' };
    expect(text(html({ pages: [pages[0], reworded], reading: second('My dog Rocky escaped.', "We're looking for him.") }))).toBe(ELSEWHERE);
  });
  it('says when the words are the same, and that this proves nothing', () => {
    const same = `IRIS 5 read your story twice and wrote the same words. They can still be wrong.`;
    expect(text(html({ reading: second('my dog Rocky escaped', 'We are looking for her.', 'Now Ricky is sleeping.') }))).toBe(same);
    expect(text(html({ reading: second("My dog Rocky escaped. We're looking for her.", 'Now Ricky is sleeping.') }))).toBe(same); // cut in another place
  });
  it('says where the reading is when its words are different, but no page has a choice', () => {
    const all = pages.map((p) => p.irisText);
    for (const reading of [second(...all.slice(1)), second(...all, 'He is happy.')]) expect(text(html({ reading }))).toBe(ELSEWHERE);
  });
  it('says nothing about a reading without words, or where the page does not offer it', () => {
    expect(html({ reading: second() })).toBe('');
    expect(html({ reading: second('He is happy.'), book: { status: 'approved' } })).toBe('');
  });
  it('does not count a page told in ASL, and does not call its words the same either', () => {
    const told = { ...pages[1], irisAgain: "We're looking for him.", aslOnly: true as const };
    expect(text(html({ pages: [pages[0], told], reading: second('My dog Rocky escaped.', "We're looking for him.") }))).toBe(ELSEWHERE);
  });
  it('is not there when there is nothing to say: no second reading, or one that failed', () => {
    for (const phase of ['idle', 'failed'] as const) expect(html({ phase })).toBe('');
  });
});
