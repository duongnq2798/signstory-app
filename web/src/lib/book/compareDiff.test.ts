import { describe, expect, it } from 'vitest';
import { MAX_COMPARE_WORDS, diffWords, normalizeWord } from './compareDiff';

const kinds = (tokens: { text: string; kind: string }[]) => tokens.map((t) => `${t.text}:${t.kind === 'shared' ? 'S' : '-'}`).join(' ');

describe('normalizeWord', () => {
  it('ignores case, edge punctuation and curly apostrophes, but keeps inner apostrophes', () => {
    expect(normalizeWord('Big.')).toBe('big');
    expect(normalizeWord('"Hello,"')).toBe('hello');
    expect(normalizeWord('Don’t')).toBe("don't");
    expect(normalizeWord('—')).toBe('');
  });
});

describe('diffWords', () => {
  it('marks every word shared when only case and punctuation differ, keeping the original text', () => {
    const r = diffWords('my dog is BIG', 'My dog is big.');
    expect(kinds(r.mine)).toBe('my:S dog:S is:S BIG:S');
    expect(kinds(r.approved)).toBe('My:S dog:S is:S big.:S');
  });
  it('marks words that appear in only one sentence', () => {
    const r = diffWords('I go store', 'I went to the store.');
    expect(kinds(r.mine)).toBe('I:S go:- store:S');
    expect(kinds(r.approved)).toBe('I:S went:- to:- the:- store.:S');
  });
  it('matches repeated words once, earliest first', () => {
    const r = diffWords('the cat the', 'the dog');
    expect(kinds(r.mine)).toBe('the:S cat:- the:-');
    expect(kinds(r.approved)).toBe('the:S dog:-');
  });
  it('finds a word at any place, so the order of ASL is not pointed at', () => {
    const r = diffWords('Tomatoes we found.', 'We found tomatoes together.');
    expect(kinds(r.mine)).toBe('Tomatoes:S we:S found.:S');
    expect(kinds(r.approved)).toBe('We:S found:S tomatoes:S together.:-');
  });
  it('treats curly and straight apostrophes as the same word', () => {
    expect(kinds(diffWords('I don’t know', "I don't know").mine)).toBe('I:S don’t:S know:S');
  });
  it('never shares punctuation-only tokens', () => {
    expect(kinds(diffWords('a — b', 'a — b').mine)).toBe('a:S —:- b:S');
  });
  it('handles an empty answer', () => {
    const r = diffWords('   ', 'My dog.');
    expect(r.mine).toEqual([]);
    expect(kinds(r.approved)).toBe('My:- dog.:-');
  });
  it('bounds very long input', () => {
    const r = diffWords('word '.repeat(MAX_COMPARE_WORDS + 100), 'word');
    expect(r.mine).toHaveLength(MAX_COMPARE_WORDS);
  });
  it('returns tokens only: no score or count', () => {
    expect(Object.keys(diffWords('a', 'a')).sort()).toEqual(['approved', 'mine']);
  });
});
