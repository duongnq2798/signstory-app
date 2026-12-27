import { describe, expect, it } from 'vitest';
import { MIN_CLIP_MS, WHOLE_STORY, clipEnded, clipIsGone, clipOf, clipProgress, clipStart, isWholeStory, storyFrom } from './clip';

const PAGE_3 = clipOf({ startMs: 4_000, endMs: 6_000 }, 2, 'p-3');

describe('clipOf', () => {
  it('names the page the way people count', () => {
    expect(PAGE_3).toEqual({ id: 'p-3', name: 'page 3', startMs: 4_000, endMs: 6_000 });
  });
  it('gives every page its own id when the page has none', () => {
    const ids = [0, 1, 2].map((i) => clipOf({ startMs: 0, endMs: 2_000 }, i).id);
    expect(new Set(ids).size).toBe(3);
  });
  it('extends a short piece at its end, never at its start', () => {
    expect(MIN_CLIP_MS).toBe(1_200);
    expect(clipOf({ startMs: 500, endMs: 950 }, 0)).toMatchObject({ startMs: 500, endMs: 1_700 });
    expect(clipOf({ startMs: 500, endMs: 500 }, 0).endMs).toBe(1_700);
    expect(clipOf({ startMs: 500, endMs: 100 }, 0).endMs).toBe(1_700);
  });
  it('leaves a piece alone that is just long enough', () => {
    expect(clipOf({ startMs: 500, endMs: 1_700 }, 0).endMs).toBe(1_700);
    expect(clipOf({ startMs: 500, endMs: 1_701 }, 0).endMs).toBe(1_701);
  });
});

describe('clipStart', () => {
  it('is the start of the page', () => expect(clipStart(PAGE_3, 60_000)).toBe(4_000));
  it('leaves room for the shortest clip when the page lies at or behind the end of the video', () => {
    expect(clipStart(PAGE_3, 5_200)).toBe(4_000);
    expect(clipStart(PAGE_3, 5_000)).toBe(3_800);
    expect(clipStart(PAGE_3, 3_000)).toBe(1_800);
    expect(clipStart(PAGE_3, 700)).toBe(0);
  });
  it('trusts the page while the length is not known', () => {
    for (const length of [NaN, Infinity, 0]) expect(clipStart(PAGE_3, length)).toBe(4_000);
  });
});

describe('clipIsGone', () => {
  const pages = [{ id: 'p-1' }, { id: PAGE_3.id }];
  it('is true when the pages were replaced and the clip is of none of them', () => {
    expect(clipIsGone(PAGE_3, pages)).toBe(false);
    expect(clipIsGone(PAGE_3, [{ id: 'new-1' }, { id: 'new-2' }, { id: 'new-3' }])).toBe(true);
    expect(clipIsGone(PAGE_3, [])).toBe(true);
  });
  it('is never true for the whole story or an empty stage', () => {
    expect(clipIsGone(WHOLE_STORY, pages)).toBe(false);
    expect(clipIsGone(storyFrom(8_000), pages)).toBe(false);
    expect(clipIsGone(null, pages)).toBe(false);
  });
});

describe('storyFrom', () => {
  it('is the whole story, without the waiting before it', () => {
    expect(storyFrom(8_000)).toEqual({ ...WHOLE_STORY, startMs: 8_000 });
    expect(storyFrom()).toEqual(WHOLE_STORY);
    expect([storyFrom(8_000), WHOLE_STORY, PAGE_3, null].map(isWholeStory)).toEqual([true, true, false, false]);
  });
});

describe('clipEnded', () => {
  it('is over exactly at the end, and after an overshoot', () => {
    expect(clipEnded(5_999, PAGE_3)).toBe(false);
    expect(clipEnded(6_000, PAGE_3)).toBe(true);
    expect(clipEnded(6_040, PAGE_3)).toBe(true);
  });
  it('is not over before the clip has begun', () => expect(clipEnded(0, PAGE_3)).toBe(false));
  it('leaves the end of the whole story to the video itself', () => {
    expect(WHOLE_STORY.name).toBe('the whole story');
    expect(clipEnded(290_000, WHOLE_STORY)).toBe(false);
  });
});

describe('clipProgress', () => {
  it('goes from 0 to 1', () => {
    expect(clipProgress(4_000, PAGE_3)).toBe(0);
    expect(clipProgress(5_000, PAGE_3)).toBe(0.5);
    expect(clipProgress(6_000, PAGE_3)).toBe(1);
  });
  it('stays between 0 and 1 outside the clip', () => {
    expect(clipProgress(0, PAGE_3)).toBe(0);
    expect(clipProgress(9_000, PAGE_3)).toBe(1);
  });
  it('is 0 while nobody knows how long the clip is', () => {
    expect(clipProgress(9_000, WHOLE_STORY)).toBe(0);
    expect(clipProgress(9_000, { ...PAGE_3, endMs: NaN })).toBe(0);
  });
});
