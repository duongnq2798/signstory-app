import { describe, expect, it } from 'vitest';
import { choiceOf, differInHeOrShe, extraSentences, markOther, mustPick, readingPerPage, sameWords, type Part } from './readings';
import type { Page, Segment } from './types';

const page = (startMs: number, endMs: number, irisText = 'First.', over: Partial<Page> = {}): Page => ({
  id: `p${startMs}`, bookId: 'b', order: 0, startMs, endMs, irisText, approvedText: irisText, approved: false, segmentIds: [], ...over,
});
const read = (startMs: number, endMs: number, text: string): Segment => ({ id: `seg_${startMs}`, startMs, endMs, text, status: 'final' });

/** REAL, 2026-12-26: Sign-Speak's avatar in the app. */
const LIVE = [
  page(17_187, 21_187, 'Please, my dog Rocky escaped.'), page(20_920, 25_454, "We're looking for her on Maple Lane."),
  page(25_987, 29_987, 'My cousin Chess found her under the bridge.'), page(31_587, 34_520, 'Now Ricky is sleeping in my room.'),
];
const SECOND = [
  read(17_970, 19_803, 'My dog Rocky escaped.'), read(21_937, 25_237, "We're looking for him on Maple Lane."),
  read(26_837, 29_870, 'My cousin Thea found him under the bridge.'), read(32_203, 34_170, 'Now Rocky is sleeping in my room.'),
];
/** REAL: what the live and the second reading wrote for the same signing. */
const MAPLE = ['We looked for her in Maple Lake.', "We're looking for him on Maple Lane."] as const;
const COUSIN = ['My cousin Thes found her under the bridge.', 'My cousin Thea found him under the bridge.'] as const;
const FROG = ['I found a little frog jumping on my shoes.', 'We found tomatoes together. A small frog jumped on my shoes.'] as const;

describe('sameWords', () => {
  it.each([
    ['Next week, I will bring my brother.', 'next week  I will\nbring my brother'],
    ["Next week, I'll bring my brother.", 'Next week I will bring my brother.'], // REAL
    ['We’re looking for him.', 'We are looking for him.'],
    ["Don't run, it isn't far!", 'Do not run. It is not far.'],
    ["I can't stay and I won't go.", 'I cannot stay and I will not go.'],
    ["I'm here. She's here. They've left. I'd like soup. Let's eat.", 'I am here. She is here. They have left. I would like soup. Let us eat.'],
    ['An ice-cream', 'An ice cream'],
    ["Rocky's sleeping in my room.", 'Rocky is sleeping in my room.'],
    ["My dad's been playing with his dad.", 'My dad has been playing with his dad.'], // REAL
    ["It's been a long day, and it's late.", 'It has been a long day and it is late.'],
    ["He'd gone home. We'd like soup.", 'He had gone home. We would like soup.'],
    ["My dog's bed is wet.", 'my dog’s bed is wet'],
    ['I am 10 years old. I have 2 dogs.', 'I am ten years old. I have two dogs.'],
    ["He's 12.", 'He is twelve.'],
    ['The constructor waved.', 'the constructor waved'],
    ['OK, we watched TV.', 'Okay, we watched T.V.'],
    ['', ' . '],
  ])('%j says the same as %j', (a, b) => {
    expect(sameWords(a, b)).toBe(true);
    expect(sameWords(b, a)).toBe(true);
  });
  it.each([
    MAPLE, COUSIN, FROG,
    ["We're here.", 'We were here.'],
    ['He is a dog.', 'He has a dog.'],
    ['He had come.', 'He would come.'],
    ["My dog's bed.", "My cat's bed."],
    ['I have 2 dogs.', 'I have three dogs.'],
    ['I am 1 year old.', 'I am 10 years old.'],
    ['A frog jumped.', 'A frog jumped jumped.'],
    ['', 'A frog jumped.'],
  ])('%j says something else than %j', (a, b) => {
    expect(sameWords(a, b)).toBe(false);
  });
});

describe('readingPerPage', () => {
  it('REAL: finds the sentence of every page, although live pages start early, end late and overlap', () => {
    expect(readingPerPage(LIVE, SECOND)).toEqual(SECOND.map((s) => s.text));
  });
  it('joins the sentences of one page in the order they were signed', () => {
    const second = [read(3_000, 4_500, ' A small frog jumped on my shoes. '), read(500, 2_500, 'We found tomatoes together.')];
    expect(readingPerPage([page(200, 4_800), page(5_000, 7_000)], second)).toEqual([FROG[1], null]);
  });
  it('gives a sentence that covers two pages to none of them, and nothing else to these pages either', () => {
    const pages = [page(0, 3_000), page(3_000, 6_000), page(6_000, 9_000)];
    const long = read(500, 5_000, 'A small goose jumped onto my shoes, and my grandma laughed and laughed.');
    expect(readingPerPage(pages, [long, read(5_100, 5_900, 'She smiled.'), read(6_500, 8_500, 'We made soup.')])).toEqual([null, null, 'We made soup.']);
  });
  it('REAL: gives neither page a sentence that covers one of them and stands mostly on the other', () => {
    const pages = [page(5_333, 7_500, 'We picked tomatoes together.'), page(7_067, 11_900, 'A little frog jumped onto my shoes, and my grandmother laughed and laughed.')];
    const long = read(5_633, 9_733, 'We found tomatoes together, and a little frog jumped on my shoes.');
    const all = [long, read(9_900, 11_600, 'My grandmother laughed and laughed.'), read(11_767, 13_600, "Next week, I'll bring my brother.")];
    expect(readingPerPage([...pages, page(11_467, 13_900)], all)).toEqual([null, null, "Next week, I'll bring my brother."]);
  });
  it('gives a sentence that only reaches into the next page to the first one', () => {
    expect(readingPerPage([page(0, 3_000), page(3_000, 6_000)], [read(200, 4_000, 'We made soup.')])).toEqual(['We made soup.', null]);
  });
  it('does not take the next sentence for a part of a short page that ends 2 seconds late', () => {
    const pages = [page(700, 4_300), page(1_900, 6_300)];
    expect(readingPerPage(pages, [read(1_000, 2_000, 'I ran.'), read(2_200, 6_000, 'My dog ran after me.')])).toEqual(['I ran.', 'My dog ran after me.']);
  });
  it('tells very short sentences apart that follow each other at once', () => {
    const pages = [page(700, 1_800), page(1_200, 2_100), page(1_500, 3_300)]; // 300 ms before and after the signing
    const second = [read(1_000, 1_500, 'Oh no!'), read(1_500, 1_800, 'Rocky!'), read(1_800, 3_000, 'He ran away.')];
    expect(readingPerPage(pages, second)).toEqual(second.map((s) => s.text));
  });
  it('knows that a live sentence is over when the next one begins, also when it ends after it', () => {
    const pages = [page(700, 6_300, 'I ran.'), page(3_500, 5_100, 'He barked.')];
    expect(readingPerPage(pages, [read(1_000, 3_300, 'I ran.'), read(3_400, 5_000, 'He barked.')])).toEqual(['I ran.', 'He barked.']);
  });
  it.each([
    ['end a third of a second before the next one, as in the REAL runs', [page(200, 1_467), page(1_200, 2_467), page(2_200, 4_300)]],
    ['run into the next one', [page(200, 2_500), page(1_100, 3_400), page(2_200, 4_300)]],
  ])('tells short sentences without a rest apart, although live ones begin half a second early and %s', (_how, pages) => {
    const second = [read(1_000, 2_000, 'I ran.'), read(2_000, 3_000, 'He ran.'), read(3_000, 4_000, 'We ran.')];
    expect(readingPerPage(pages, second)).toEqual(['I ran.', 'He ran.', 'We ran.']);
  });
  it('prefers the page that was added for a piece in the middle of a longer one, and leaves the rest where it was', () => {
    const pages = [page(0, 10_000), page(4_000, 6_000, '', { byHand: true })];
    const second = [read(500, 3_500, 'I ran.'), read(4_200, 5_800, 'He barked.'), read(6_500, 9_500, 'I found him.')];
    expect(readingPerPage(pages, second)).toEqual(['I ran. I found him.', 'He barked.']);
  });
  it('has nothing for a page without a sentence', () => {
    expect(readingPerPage(LIVE, [SECOND[0], SECOND[3]])).toEqual([SECOND[0].text, null, null, SECOND[3].text]);
    expect(readingPerPage(LIVE, [read(26_837, 29_870, '  ')])).toEqual([null, null, null, null]);
  });
  it('takes empty input', () => {
    expect(readingPerPage([], SECOND)).toEqual([]);
    expect(readingPerPage(LIVE, [])).toEqual([null, null, null, null]);
    expect(readingPerPage([page(0, 0)], [read(0, 0, 'Hm.')])).toEqual([null]);
  });
});

describe('extraSentences', () => {
  it('REAL: finds none when every sentence has its page, and the one whose page is not there', () => {
    expect(extraSentences(LIVE, SECOND)).toEqual([]);
    expect(extraSentences(LIVE.filter((_, i) => i !== 2), SECOND)).toEqual([SECOND[2]]);
  });
  it('are those that share less than a third of their time with any page', () => {
    const pages = [page(0, 3_300), page(6_000, 9_000)];
    const [less, more] = [read(2_100, 5_100, 'He barked.'), read(1_900, 4_900, 'He barked.')];
    expect(extraSentences(pages, [less, more])).toEqual([less]);
    expect(readingPerPage(pages, [less])).toEqual([null, null]); // it is not joined to that page either
  });
  it('are not those that cover two short pages, or have no words', () => {
    expect(extraSentences([page(1_000, 2_000), page(8_000, 9_000)], [read(0, 10_000, 'A very long sentence.'), read(4_000, 5_000, ' ')])).toEqual([]);
  });
  it('are all of them without pages, in the order they were signed', () => {
    expect(extraSentences([], [SECOND[1], SECOND[0]])).toEqual([SECOND[0], SECOND[1]]);
    expect(extraSentences(LIVE, [])).toEqual([]);
  });
});

describe('the two readings of a page', () => {
  const both = (over: Partial<Page> = {}) => page(0, 900, MAPLE[0], { irisAgain: MAPLE[1], ...over });
  const byHand: Partial<Page> = { irisText: '', approvedText: '', byHand: true };
  const yes = { authorCheck: 'yes', authorSaw: MAPLE[0] } as const;

  it('are a choice while the English is still one of them', () => {
    const choice = { first: MAPLE[0], second: MAPLE[1] };
    expect(choiceOf(both())).toEqual(choice);
    expect(choiceOf(both({ approvedText: MAPLE[1] }))).toEqual(choice);
    expect(choiceOf(both({ approvedText: 'We looked for him at Maple Lake.' }))).toBeNull();
    expect(choiceOf(both({ approvedText: '' }))).toBeNull();
  });
  it('are no choice without a second one, or on a page told in ASL', () => {
    expect(choiceOf(page(0, 900))).toBeNull();
    expect(choiceOf(both({ aslOnly: true }))).toBeNull();
  });
  it('are one sentence on a page that was added without words', () => {
    expect(choiceOf(both(byHand))).toEqual({ first: '', second: MAPLE[1] });
    expect(mustPick(both(byHand))).toBe(true);
    expect(choiceOf(both({ ...byHand, approvedText: 'We looked for him.' }))).toBeNull();
  });
  it.each<[boolean, string, Partial<Page>]>([
    [true, 'nobody has said anything', {}],
    [true, 'the student was not sure', { authorCheck: 'unsure', authorSaw: MAPLE[0] }],
    [true, 'the yes was to other words', { authorCheck: 'yes', authorSaw: 'We looked for him.' }],
    [false, 'the student said yes to the English', yes],
    [false, 'the student picked the first', { pick: 'first', ...yes }],
    [false, 'the student said neither', { pick: 'neither', authorCheck: 'no', authorSaw: MAPLE[0] }],
    [false, 'the student wrote what they signed', { authorCheck: 'no', authorSaw: MAPLE[0], authorWords: 'We looked for him at Maple Lake.' }],
    [false, 'a teacher has approved the page', { approved: true }],
    [false, 'the page is in ink', { inkText: 'We looked for Rocky.' }],
    [false, 'the page is told in ASL', { aslOnly: true }],
    [false, 'somebody wrote other English', { approvedText: 'We looked for Rocky.' }],
    [false, 'there is no second reading', { irisAgain: undefined }],
  ])('must be picked from: %s, when %s', (must, _when, over) => {
    expect(mustPick(both(over))).toBe(must);
  });
});

describe('markOther', () => {
  const show = (parts: Part[]) => parts.map((p) => (p.other ? `[${p.text}]` : p.text)).join('');
  it.each<[string, string, string, string]>([
    [...MAPLE, 'We [looked] for [her in] Maple [Lake].', "[We're looking] for [him on] Maple [Lane]."],
    [...COUSIN, 'My cousin [Thes] found [her] under the bridge.', 'My cousin [Thea] found [him] under the bridge.'],
    [...FROG, '[I] found a [little] frog [jumping] on my shoes.', '[We] found [tomatoes together]. A [small] frog [jumped] on my shoes.'],
  ])('REAL: %j and %j', (a, b, first, second) => {
    const marked = markOther(a, b);
    expect([show(marked.first), show(marked.second)]).toEqual([first, second]);
  });
  it('marks no short form, capital letter or comma', () => {
    const marked = markOther("Next week, I'll bring him.", 'next week I will bring her.');
    expect([show(marked.first), show(marked.second)]).toEqual(["Next week, I'll bring [him].", 'next week I will bring [her].']);
  });
  it('marks everything next to nothing', () => {
    expect(markOther('', ' Oh no! ')).toEqual({ first: [], second: [{ text: 'Oh no', other: true }, { text: '!', other: false }] });
    expect(markOther('', '')).toEqual({ first: [], second: [] });
  });
  it('loses no text, however long the sentences are', () => {
    const [a, b] = ['so ', 'very '].map((word) => `${word.repeat(300)}long.`);
    const marked = markOther(a, b);
    expect([marked.first, marked.second].map((parts) => parts.map((p) => p.text).join(''))).toEqual([a, b]);
  });
});

describe('differInHeOrShe', () => {
  it.each<[string, string, boolean]>([
    ['My cousin Thea found her under the bridge.', 'My cousin Thea found him under the bridge.', true], // REAL, 2026-12-27, the sample book
    ['She took his bag.', 'He took her bag.', true],
    ["He's home.", 'She is home.', true],
    ["We're looking for her on Maple Lane.", "We're looking for him in Maple Lane.", false],
    ['My cousin Thes found her under the bridge.', 'My cousin Thea found him under the bridge.', false],
    ['We found her.', 'We found it.', false],
    ['He ran.', 'he ran', false],
    ['', 'She ran.', false],
  ])('%j and %j: %s', (a, b, expected) => {
    expect(differInHeOrShe(a, b)).toBe(expected);
    expect(differInHeOrShe(b, a)).toBe(expected);
  });
});
